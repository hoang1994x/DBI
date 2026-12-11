"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Loader2, AlertCircle } from "lucide-react";
import { clearSessionCache } from "@/lib/session-cache";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const HRM_ROOT_URL =
  process.env.NEXT_PUBLIC_HRM_URL || "https://hrmserver.dkpharma.io.vn";

function extractTokensFromUrl(): {
  accessToken: string | null;
  refreshToken: string | null;
} {
  if (typeof window === "undefined") {
    return { accessToken: null, refreshToken: null };
  }
  const accessKeys = ["accessToken", "access_token", "token", "jwt", "auth_token", "sso_token"];
  const refreshKeys = ["refreshToken", "refresh_token"];
  const query = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.replace(/^#/, "");
  const hashQuery = rawHash.includes("?") ? rawHash.slice(rawHash.indexOf("?") + 1) : rawHash;
  const hash = new URLSearchParams(hashQuery);

  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  let touched = false;

  for (const params of [query, hash]) {
    for (const k of accessKeys) {
      const val = params.get(k);
      if (val) {
        accessToken = val;
        params.delete(k);
        touched = true;
      }
    }
    for (const k of refreshKeys) {
      const val = params.get(k);
      if (val) {
        refreshToken = val;
        params.delete(k);
        touched = true;
      }
    }
  }

  if (touched) {
    const cleanUrl =
      window.location.pathname + (query.size > 0 ? `?${query.toString()}` : "");
    window.history.replaceState({}, document.title, cleanUrl);
  }

  return { accessToken, refreshToken };
}

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [ssoChecking, setSsoChecking] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policyTab, setPolicyTab] = useState<"terms" | "privacy">("terms");
  const ssoAttemptedRef = useRef(false);

  // Tự động nhận diện phiên đăng nhập chung qua cookie .dkpharma.io.vn hoặc token từ Portal (chỉ chạy 1 lần)
  useEffect(() => {
    if (ssoAttemptedRef.current) return;
    ssoAttemptedRef.current = true;

    let active = true;
    const params = new URLSearchParams(window.location.search);
    const isLoggedOut = params.get("logout") === "1";
    const rawRedirect = params.get("redirect") || "/";
    const safeRedirect =
      rawRedirect.startsWith("/") &&
      !rawRedirect.startsWith("//") &&
      !rawRedirect.startsWith("/login")
        ? rawRedirect
        : "/";
    const { accessToken, refreshToken } = extractTokensFromUrl();

    if (!accessToken && !refreshToken && isLoggedOut) {
      return;
    }

    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!accessToken && !refreshToken && isLocalhost) {
      return;
    }

    Promise.resolve().then(async () => {
      if (!active) return;
      if (accessToken || refreshToken) {
        setSsoChecking(true);
      }
      try {
        const res = await fetch("/api/auth/sso", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            accessToken || refreshToken ? { accessToken, refreshToken } : {}
          ),
        });
        if (!active) return;
        if (res.ok) {
          clearSessionCache();
          window.location.replace(safeRedirect);
          return;
        }
        if (accessToken || refreshToken) {
          const d = await res.json().catch(() => ({}));
          setError(d.error || "Phiên đăng nhập chung từ HRM không còn hiệu lực.");
        }
      } catch {
        // Bỏ qua lỗi mạng nền, để người dùng đăng nhập trực tiếp
      } finally {
        if (active) setSsoChecking(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sai tên đăng nhập hoặc mật khẩu.");
        setLoading(false);
        return;
      }
      clearSessionCache();
      window.location.replace("/");
    } catch {
      setError("Không thể kết nối tới máy chủ.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-muted/60 flex items-center justify-center p-4">
      <Card className="w-full max-w-[420px] shadow-md">
        <CardContent className="px-8 pt-9 pb-7">
          {/* Logo DK Pharma */}
          <div className="flex items-center justify-center mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/dkpharmalogo.png"
              alt="DKPharma Logo"
              className="h-12 w-auto object-contain"
            />
          </div>

          <h1 className="text-center text-xl font-bold text-foreground mb-6">
            Đăng Nhập Vào DKPharma
          </h1>

          {error && (
            <Alert variant="destructive" className="mb-4 text-[13px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="username" className="text-[13px] font-semibold">
                Username
              </Label>
              <Input
                id="username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Username"
                autoComplete="username"
                autoFocus
                disabled={loading || ssoChecking}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-[13px] font-semibold">
                Password
              </Label>
              <div className="relative flex items-center">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  autoComplete="current-password"
                  disabled={loading || ssoChecking}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  className="absolute right-2.5 p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading || ssoChecking || !username || !password}
              className="w-full mt-1.5 h-10 font-semibold"
            >
              {(loading || ssoChecking) && <Loader2 className="w-4 h-4 animate-spin" />}
              Đăng Nhập
            </Button>
          </form>

          <div className="text-center mt-5 space-y-1.5 text-[13px]">
            <p className="text-muted-foreground">
              Bạn chưa có tài khoản?{" "}
              <a href={`${HRM_ROOT_URL}/register`} className="text-blue-600 hover:underline font-medium">
                Đăng ký
              </a>
            </p>
            <a
              href={`${HRM_ROOT_URL}/forgot-password`}
              className="text-blue-600 hover:underline font-medium inline-block"
            >
              Lấy lại mật khẩu
            </a>
          </div>

          <p className="text-center text-[12px] text-muted-foreground mt-5 leading-relaxed">
            Đăng nhập đồng nghĩa với đã đồng ý{" "}
            <button
              type="button"
              onClick={() => setShowPolicyModal(true)}
              className="text-blue-600 hover:underline font-medium cursor-pointer"
            >
              Điều khoản và chính sách
            </button>{" "}
            của chúng tôi
          </p>
        </CardContent>
      </Card>

      <Dialog open={showPolicyModal} onOpenChange={setShowPolicyModal}>
        <DialogContent className="sm:max-w-2xl p-0 overflow-hidden gap-0">
          <DialogHeader className="px-6 pt-5 pb-3 border-b border-border">
            <DialogTitle className="text-base font-bold">
              Điều khoản Sử dụng &amp; Chính sách Bảo vệ Dữ liệu Cá nhân
            </DialogTitle>
            <p className="text-[11.5px] text-muted-foreground mt-0.5">
              Áp dụng cho Hệ thống Phần mềm Nội bộ DK Pharma • Cập nhật hiệu lực: 2026
            </p>
          </DialogHeader>

          <div className="px-6 py-2.5 border-b border-border bg-muted/40">
            <Tabs
              value={policyTab}
              onValueChange={(v) => setPolicyTab(v as "terms" | "privacy")}
            >
              <TabsList>
                <TabsTrigger value="terms">1. Điều khoản Sử dụng</TabsTrigger>
                <TabsTrigger value="privacy">2. Chính sách Bảo vệ Dữ liệu Cá nhân (NĐ 13/2023/NĐ-CP)</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Scrollable Body */}
          <div className="px-6 py-4 overflow-y-auto max-h-[58vh] text-[12.5px] text-slate-700 space-y-3.5 leading-relaxed">
              {policyTab === "terms" ? (
                <>
                  <p className="text-slate-600">
                    Bằng việc đăng nhập và sử dụng hệ thống phần mềm của{" "}
                    <strong>Công ty Cổ phần Dược phẩm DK Pharma</strong> (&ldquo;Hệ thống&rdquo;),
                    người dùng xác nhận đã đọc, hiểu và đồng ý tuân thủ đầy đủ các điều khoản dưới
                    đây theo quy định của pháp luật Việt Nam (Luật Giao dịch điện tử 2023, Luật An
                    ninh mạng 2018, Luật An toàn thông tin mạng 2015).
                  </p>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      Điều 1. Phạm vi áp dụng &amp; Đối tượng sử dụng
                    </h3>
                    <p>
                      Hệ thống được cung cấp dành riêng cho cán bộ, nhân viên và các đối tượng được
                      DK Pharma cấp phép truy cập hợp lệ phục vụ công tác quản trị, vận hành, đánh
                      giá và báo cáo nội bộ.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      Điều 2. Tài khoản, Xác thực &amp; Trách nhiệm bảo mật
                    </h3>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>
                        Mỗi người dùng được cấp định danh duy nhất đồng bộ từ hệ thống Quản trị Nhân
                        sự (HRM). Người dùng chịu trách nhiệm toàn bộ đối với mọi thao tác phát sinh
                        từ tài khoản của mình.
                      </li>
                      <li>
                        Nghiêm cấm chia sẻ mật khẩu, cho mượn tài khoản hoặc sử dụng trái phép phiên
                        đăng nhập của người khác. Khi phát hiện dấu hiệu lộ lọt thông tin hoặc truy
                        cập bất thường, người dùng phải thông báo ngay cho Bộ phận CNTT để khóa phiên
                        kịp thời.
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      Điều 3. Quyền hạn truy cập &amp; Các hành vi nghiêm cấm
                    </h3>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>
                        Người dùng chỉ được phép thao tác trong phạm vi vai trò và phân quyền (RBAC)
                        được Ban Chỉ đạo / Quản trị viên cấp phép.
                      </li>
                      <li>
                        Nghiêm cấm các hành vi: cố ý vượt quyền, can thiệp trái phép vào mã nguồn, cơ
                        sở dữ liệu, giả mạo tài liệu bằng chứng, phát tán mã độc hoặc làm gián đoạn
                        hoạt động bình thường của Hệ thống.
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      Điều 4. Quyền sở hữu trí tuệ &amp; Bảo mật thông tin doanh nghiệp
                    </h3>
                    <p>
                      Toàn bộ phần mềm, giao diện, cơ sở dữ liệu, tài liệu hướng dẫn, biểu mẫu đánh
                      giá và báo cáo trên Hệ thống thuộc quyền sở hữu hợp pháp của DK Pharma. Người
                      dùng không được sao chép, trích xuất, công bố hoặc chuyển giao dữ liệu nội bộ ra
                      bên ngoài khi chưa có sự phê duyệt bằng văn bản của cấp có thẩm quyền.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      Điều 5. Lưu vết điện tử &amp; Bảo trì hệ thống
                    </h3>
                    <p>
                      Mọi hành động tạo, sửa, nộp, kiểm tra chéo, phê duyệt và tải tệp đều được ghi
                      nhận nhật ký kiểm toán điện tử (Audit Log) kèm thời gian và địa chỉ IP để phục
                      vụ đối soát và kiểm soát minh bạch. DK Pharma có quyền tạm ngừng hệ thống định
                      kỳ để nâng cấp, bảo trì kỹ thuật sau khi thông báo cho người dùng.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      Điều 6. Luật áp dụng &amp; Xử lý vi phạm
                    </h3>
                    <p>
                      Điều khoản này được điều chỉnh và giải thích theo pháp luật nước Cộng hòa Xã
                      hội Chủ nghĩa Việt Nam. Mọi hành vi vi phạm tùy theo tính chất và mức độ sẽ bị
                      thu hồi quyền truy cập, xử lý theo Nội quy lao động của DK Pharma hoặc quy định
                      pháp luật hiện hành.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-slate-600">
                    Chính sách này quy định cách thức <strong>DK Pharma</strong> thu thập, xử lý,
                    lưu trữ và bảo vệ dữ liệu cá nhân của người dùng trên Hệ thống tuân thủ{" "}
                    <strong>Nghị định số 13/2023/NĐ-CP</strong> của Chính phủ về bảo vệ dữ liệu cá
                    nhân.
                  </p>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      1. Loại dữ liệu cá nhân được thu thập và xử lý
                    </h3>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>
                        <strong>Dữ liệu cá nhân cơ bản:</strong> Mã định danh HRM, tên đăng nhập
                        (username), họ và tên, email công vụ, phòng ban/đơn vị, chức danh, ảnh đại
                        diện (nếu có).
                      </li>
                      <li>
                        <strong>Dữ liệu kỹ thuật &amp; nhật ký phiên:</strong> Cookie phiên xác thực
                        (HttpOnly), địa chỉ IP truy cập, thời điểm đăng nhập và nhật ký thao tác
                        nghiệp vụ (Audit Log).
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      2. Mục đích xử lý dữ liệu
                    </h3>
                    <ul className="list-disc pl-5 space-y-1">
                      <li>Xác thực danh tính và hỗ trợ đăng nhập tập trung (SSO) qua hệ thống HRM.</li>
                      <li>Phân quyền truy cập theo vai trò (RBAC) và phân công nhiệm vụ đánh giá.</li>
                      <li>Lưu vết lịch sử kiểm tra, phê duyệt và tổng hợp báo cáo quản trị nội bộ.</li>
                      <li>Đảm bảo an toàn thông tin, phòng chống truy cập trái phép.</li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      3. Chia sẻ và liên thông dữ liệu
                    </h3>
                    <p>
                      Dữ liệu chỉ được liên thông giữa các hệ thống phần mềm nội bộ thuộc hệ sinh thái
                      DK Pharma (như cổng HRM và các ứng dụng quản trị nội bộ). DK Pharma cam kết
                      không mua bán, trao đổi hoặc tiết lộ dữ liệu cá nhân cho bên thứ ba, trừ trường
                      hợp có yêu cầu hợp pháp từ cơ quan nhà nước có thẩm quyền.
                    </p>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      4. Thời gian lưu trữ &amp; Biện pháp bảo vệ
                    </h3>
                    <p>
                      Dữ liệu được lưu trữ trong suốt thời gian nhân sự làm việc tại DK Pharma và theo
                      thời hạn lưu trữ hồ sơ kiểm toán nội bộ của doanh nghiệp. Hệ thống áp dụng mã
                      hóa mật khẩu một chiều, cookie bảo mật, phân quyền RBAC nhiều lớp và nguyên tắc
                      tách biệt nhiệm vụ (SoD).
                    </p>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900 mb-1">
                      5. Quyền của Chủ thể dữ liệu &amp; Đầu mối liên hệ
                    </h3>
                    <p>
                      Theo Điều 9 Nghị định 13/2023/NĐ-CP, người dùng có quyền được biết, quyền truy
                      cập, quyền yêu cầu chỉnh sửa hoặc hạn chế xử lý dữ liệu cá nhân không chính xác.
                      Mọi yêu cầu liên quan đến dữ liệu cá nhân và tài khoản, vui lòng liên hệ{" "}
                      <strong>Phòng CNTT / Ban Quản trị Hệ thống DK Pharma</strong> để được tiếp nhận
                      và giải quyết.
                    </p>
                  </div>
                </>
              )}
            </div>

          <div className="px-6 py-3.5 border-t border-border bg-muted/40 flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              © {new Date().getFullYear()} Công ty Cổ phần Dược phẩm DK Pharma
            </span>
            <Button size="sm" onClick={() => setShowPolicyModal(false)}>
              Tôi đã đọc và đồng ý
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
