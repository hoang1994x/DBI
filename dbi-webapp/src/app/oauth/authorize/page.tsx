"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Lock, UserCheck, AlertCircle, CheckCircle2, Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { ROLE_LABELS, type RoleName } from "@/lib/rbac";

interface AuthContextResponse {
  valid: boolean;
  error?: string;
  clientName?: string;
  redirectUri?: string;
  scope?: string;
  hasMcpPermission?: boolean;
  user?: {
    id: number;
    username: string;
    fullName: string;
    role: RoleName;
    department?: { name: string } | null;
  } | null;
}

export default function OAuthAuthorizePage() {
  const [ctx, setCtx] = useState<AuthContextResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchContext = useCallback(async () => {
    const res = await fetch(`/api/oauth/authorize${window.location.search}`);
    return (await res
      .json()
      .catch(() => ({ valid: false, error: "Yêu cầu không hợp lệ." }))) as AuthContextResponse;
  }, []);

  const reloadContext = useCallback(async () => {
    setLoading(true);
    const data = await fetchContext();
    setCtx(data);
    setLoading(false);
  }, [fetchContext]);

  useEffect(() => {
    let active = true;
    fetchContext().then((data) => {
      if (!active) return;
      setCtx(data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchContext]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      setSubmitting(false);
      if (!res.ok) {
        setErrorMsg(data.error || "Sai tên đăng nhập hoặc mật khẩu.");
        return;
      }
      setLoginPassword("");
      await reloadContext();
    } catch {
      setSubmitting(false);
      setErrorMsg("Không thể kết nối tới máy chủ đăng nhập.");
    }
  };

  const handleSwitchAccount = async () => {
    setSubmitting(true);
    await fetch("/api/auth/logout", { method: "POST" });
    setSubmitting(false);
    await reloadContext();
  };

  const handleDecision = async (approve: boolean) => {
    setSubmitting(true);
    setErrorMsg(null);
    const sp = new URLSearchParams(window.location.search);
    try {
      const res = await fetch("/api/oauth/authorize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approve,
          clientId: sp.get("client_id") || "",
          redirectUri: sp.get("redirect_uri") || "",
          responseType: sp.get("response_type") || "",
          codeChallenge: sp.get("code_challenge") || "",
          codeChallengeMethod: sp.get("code_challenge_method") || "",
          state: sp.get("state") || undefined,
          scope: sp.get("scope") || undefined,
          resource: sp.get("resource") || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.redirectTo) {
        setSubmitting(false);
        setErrorMsg(data.error || "Không thể hoàn tất cấp quyền OAuth.");
        return;
      }
      window.location.href = data.redirectTo;
    } catch {
      setSubmitting(false);
      setErrorMsg("Lỗi kết nối khi xác nhận cấp quyền.");
    }
  };

  return (
    <div className="min-h-screen bg-muted/60 flex items-center justify-center p-4">
      <Card className="w-full max-w-[460px] shadow-lg">
        <CardHeader className="text-center pb-3">
          <div className="flex justify-center mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/dkpharmalogo.png" alt="DKPharma" className="h-10 w-auto object-contain" />
          </div>
          <CardTitle className="text-lg font-bold flex items-center justify-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            Ủy quyền Truy cập MCP — DK.DBI
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" /> Đang kiểm tra yêu cầu kết nối MCP...
            </div>
          ) : !ctx?.valid ? (
            <Alert variant="destructive">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Yêu cầu OAuth MCP không hợp lệ</div>
                <div className="text-xs mt-0.5">{ctx?.error || "Thiếu tham số bắt buộc."}</div>
              </div>
            </Alert>
          ) : (
            <>
              {errorMsg && (
                <Alert variant="destructive" className="text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </Alert>
              )}

              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
                <div className="text-muted-foreground">Ứng dụng đang xin kết nối:</div>
                <div className="font-bold text-foreground text-sm">{ctx.clientName}</div>
                <div className="text-[11px] text-muted-foreground truncate">
                  Callback: {ctx.redirectUri}
                </div>
              </div>

              {!ctx.user ? (
                <form onSubmit={handleLogin} className="space-y-3 pt-1">
                  <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" /> Đăng nhập tài khoản DKPharma để cấp quyền MCP
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mcp-user">Username / Mã nhân viên</Label>
                    <Input
                      id="mcp-user"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      required
                      autoFocus
                      placeholder="Nhập mã NV hoặc username..."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="mcp-pass">Mật khẩu</Label>
                    <Input
                      id="mcp-pass"
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      placeholder="Nhập mật khẩu..."
                    />
                  </div>
                  <Button type="submit" disabled={submitting} className="w-full">
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Đăng nhập &amp; Tiếp tục
                  </Button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-lg border border-border p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-semibold">
                        <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{ctx.user.fullName}</span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">
                        @{ctx.user.username} • {ctx.user.department?.name || "DK Pharma"}
                      </div>
                      <Badge variant="info" className="mt-1.5 text-[10px]">
                        {ROLE_LABELS[ctx.user.role] || ctx.user.role}
                      </Badge>
                    </div>
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={submitting}
                      onClick={() => void handleSwitchAccount()}
                    >
                      <LogOut className="w-3 h-3" /> Đổi tài khoản
                    </Button>
                  </div>

                  <div className="rounded-lg border border-border p-3 space-y-1.5 text-xs">
                    <div className="font-semibold text-foreground">
                      Quyền truy cập được yêu cầu ({ctx.scope || "dbi:read"}):
                    </div>
                    <ul className="space-y-1 text-muted-foreground">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        Xem điểm DBI tổng hợp, biểu đồ &amp; thống kê trụ cột
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        Tra cứu tiến độ &amp; danh sách nhân sự chưa đánh giá
                      </li>
                    </ul>
                  </div>

                  {!ctx.hasMcpPermission && (
                    <Alert variant="destructive" className="text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Vai trò của tài khoản này không có quyền RBAC xem dữ liệu DBI (<code>dashboard:view</code>) nên không thể cấp quyền truy cập MCP.
                      </span>
                    </Alert>
                  )}

                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      variant="outline"
                      className="flex-1"
                      disabled={submitting}
                      onClick={() => void handleDecision(false)}
                    >
                      Từ chối
                    </Button>
                    <Button
                      className="flex-1 bg-blue-600 hover:bg-blue-700 text-white"
                      disabled={submitting || !ctx.hasMcpPermission}
                      onClick={() => void handleDecision(true)}
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      Cho phép truy cập
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
