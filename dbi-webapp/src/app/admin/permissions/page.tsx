"use client";

import React, { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { clearSessionCache } from "@/lib/session-cache";
import {
  ALL_PERMISSIONS,
  ALL_ROLES,
  LOCKED_ADMIN_PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
  ROLE_LABELS,
  type Permission,
  type RoleName,
} from "@/lib/rbac";
import {
  KeyRound,
  Save,
  RotateCcw,
  Lock,
  Users,
  ShieldCheck,
  Search,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Plus,
} from "lucide-react";

interface UserRecord {
  id: number;
  username: string;
  email: string | null;
  fullName: string;
  role: RoleName;
  isActive: boolean;
  departmentId: number | null;
  department: { id: number; code: string; name: string } | null;
}

interface DeptRecord {
  id: number;
  code: string;
  name: string;
}

const ROLE_HEADER_STYLE: Record<RoleName, string> = {
  ADMIN: "bg-slate-900 text-white",
  APPROVER: "bg-emerald-50 text-emerald-900 border-emerald-200",
  REVIEWER: "bg-amber-50 text-amber-900 border-amber-200",
  CROSS_CHECKER: "bg-indigo-50 text-indigo-900 border-indigo-200",
  ASSESSOR: "bg-blue-50 text-blue-900 border-blue-200",
};

export default function RbacPermissionsPage() {
  const [tab, setTab] = useState<"matrix" | "users">("matrix");
  const [matrix, setMatrix] = useState<Record<RoleName, Permission[]> | null>(null);
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [departments, setDepartments] = useState<DeptRecord[]>([]);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [savingUserId, setSavingUserId] = useState<number | null>(null);
  const [syncingHrm, setSyncingHrm] = useState(false);
  const [showAddUser, setShowAddUser] = useState(false);
  const [uUsername, setUUsername] = useState("");
  const [uFullName, setUFullName] = useState("");
  const [uRole, setURole] = useState<RoleName>("ASSESSOR");
  const [uDeptId, setUDeptId] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fetchRbacData = useCallback(async () => {
    const res = await fetch("/api/admin/rbac");
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { error: err.error || "Không thể tải dữ liệu phân quyền RBAC." };
    }
    return { data: await res.json() };
  }, []);

  useEffect(() => {
    let active = true;
    fetchRbacData().then((res) => {
      if (!active) return;
      if (res.error) {
        setMsg({ type: "err", text: res.error });
      } else if (res.data) {
        setMatrix(res.data.matrix);
        setUsers(res.data.users || []);
        setDepartments(res.data.departments || []);
        if (res.data.departments?.length > 0) {
          setUDeptId((prev) => prev || String(res.data.departments[0].id));
        }
        setCurrentUserId(res.data.currentUserId ?? null);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchRbacData]);

  const togglePermission = (role: RoleName, perm: Permission) => {
    if (!matrix) return;
    if (role === "ADMIN" && LOCKED_ADMIN_PERMISSIONS.includes(perm)) return;

    setMatrix((prev) => {
      if (!prev) return prev;
      const current = prev[role] || [];
      const next = current.includes(perm)
        ? current.filter((p) => p !== perm)
        : [...current, perm];
      return { ...prev, [role]: next };
    });
    setDirty(true);
    setMsg(null);
  };

  const handleSaveMatrix = async () => {
    if (!matrix) return;
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/admin/rbac", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matrix }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      setMsg({ type: "err", text: d.error || "Lưu ma trận phân quyền thất bại." });
      return;
    }
    setMatrix(d.matrix);
    setDirty(false);
    clearSessionCache();
    setMsg({
      type: "ok",
      text: "Đã lưu Ma trận Phân quyền RBAC vào hệ thống. Quyền mới có hiệu lực ngay lập tức.",
    });
  };

  const handleResetMatrix = async () => {
    if (!confirm("Khôi phục toàn bộ Ma trận Phân quyền về cấu hình mặc định chuẩn?")) return;
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/admin/rbac", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetToDefault: true }),
    });
    const d = await res.json();
    setSaving(false);
    if (!res.ok) {
      setMsg({ type: "err", text: d.error || "Không thể khôi phục mặc định." });
      return;
    }
    setMatrix(d.matrix);
    setDirty(false);
    clearSessionCache();
    setMsg({ type: "ok", text: "Đã khôi phục Ma trận Phân quyền về mặc định." });
  };

  const handleUpdateUser = async (
    userId: number,
    patch: { role?: RoleName; departmentId?: number | null; isActive?: boolean }
  ) => {
    setSavingUserId(userId);
    setMsg(null);
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: userId, ...patch }),
    });
    const d = await res.json();
    setSavingUserId(null);
    if (!res.ok) {
      setMsg({ type: "err", text: d.error || "Cập nhật nhân sự thất bại." });
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, ...d.user } : u)));
    setMsg({
      type: "ok",
      text: `Đã cập nhật phân quyền cho tài khoản ${d.user.fullName}.`,
    });
  };

  const handleSyncHrm = async () => {
    setSyncingHrm(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/users/sync-hrm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: d.error || "Đồng bộ HRM thất bại." });
      } else {
        setMsg({
          type: "ok",
          text: `Đồng bộ HRM thành công: ${d.syncedCount} nhân sự (${d.createdCount} tạo mới, ${d.updatedCount} cập nhật, ${d.deactivatedCount} ngừng hoạt động).`,
        });
        const refreshed = await fetchRbacData();
        if (refreshed.data) {
          setUsers(refreshed.data.users || []);
          setDepartments(refreshed.data.departments || []);
        }
      }
    } catch {
      setMsg({ type: "err", text: "Không thể kết nối API đồng bộ HRM." });
    }
    setSyncingHrm(false);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    setMsg(null);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: uUsername,
        fullName: uFullName,
        role: uRole,
        departmentId: uDeptId ? Number(uDeptId) : null,
      }),
    });
    const d = await res.json();
    setCreatingUser(false);
    if (!res.ok) {
      setMsg({ type: "err", text: d.error || "Lỗi tạo tài khoản nhân sự." });
      return;
    }
    setMsg({
      type: "ok",
      text: `Đã tạo tài khoản ${uUsername} (mật khẩu mặc định: Dbi@2026).`,
    });
    setUUsername("");
    setUFullName("");
    setShowAddUser(false);
    const refreshed = await fetchRbacData();
    if (refreshed.data) {
      setUsers(refreshed.data.users || []);
    }
  };

  const filteredUsers = userSearch.trim()
    ? users.filter(
        (u) =>
          u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
          u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
          (u.department?.name.toLowerCase().includes(userSearch.toLowerCase()) ?? false)
      )
    : users;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-6 h-6 text-blue-600" />
              Phân quyền (RBAC) & Quản lý Nhân sự
            </h1>
          </div>
          {tab === "users" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddUser((v) => !v)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm nhân sự
              </button>
              <button
                type="button"
                disabled={syncingHrm}
                onClick={() => void handleSyncHrm()}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingHrm ? "animate-spin" : ""}`} />
                {syncingHrm ? "Đang đồng bộ từ HRM..." : "Đồng bộ Nhân sự từ HRM"}
              </button>
            </div>
          )}
          {tab === "matrix" && matrix && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleResetMatrix()}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Khôi phục mặc định
              </button>
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={() => void handleSaveMatrix()}
                className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                  dirty
                    ? "bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
                    : "bg-slate-200 text-slate-500"
                }`}
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? "Đang lưu..." : dirty ? "Lưu thay đổi phân quyền" : "Đã đồng bộ"}
              </button>
            </div>
          )}
        </div>

        {msg && (
          <div
            className={`p-3 rounded-lg text-sm flex items-center gap-2 ${
              msg.type === "err"
                ? "bg-rose-50 text-rose-700 border border-rose-200"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
            }`}
          >
            {msg.type === "err" ? (
              <XCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setTab("matrix")}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "matrix"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Ma trận Vai trò × Quyền hạn ({ALL_PERMISSIONS.length} quyền)
          </button>
          <button
            type="button"
            onClick={() => setTab("users")}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "users"
                ? "border-blue-600 text-blue-700"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            <Users className="w-4 h-4" />
            Gán Vai trò & Trạng thái Nhân sự ({users.length})
          </button>
        </div>

        {loading ? (
          <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-slate-500">
            Đang tải cấu hình phân quyền RBAC...
          </div>
        ) : tab === "matrix" && matrix ? (
          <div className="space-y-5">
            {/* Tổng quan số quyền theo vai trò */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {ALL_ROLES.map((role) => {
                const count = matrix[role]?.length || 0;
                const userCount = users.filter((u) => u.role === role && u.isActive).length;
                return (
                  <div
                    key={role}
                    className={`p-3.5 rounded-xl border ${
                      role === "ADMIN"
                        ? "bg-slate-900 text-white border-slate-800"
                        : "bg-white border-slate-200"
                    }`}
                  >
                    <div className="text-xs font-bold truncate">{ROLE_LABELS[role]}</div>
                    <div className="mt-1.5 flex items-baseline justify-between">
                      <span className="text-xl font-bold">
                        {count}
                        <span
                          className={`text-xs font-normal ${
                            role === "ADMIN" ? "text-slate-400" : "text-slate-400"
                          }`}
                        >
                          /{ALL_PERMISSIONS.length}
                        </span>
                      </span>
                      <span
                        className={`text-[11px] ${
                          role === "ADMIN" ? "text-slate-300" : "text-slate-500"
                        }`}
                      >
                        {userCount} tài khoản
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bảng Ma trận RBAC */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-3.5 px-4 text-xs font-bold uppercase text-slate-600 min-w-[280px]">
                      Nhóm & Quyền hạn chi tiết
                    </th>
                    {ALL_ROLES.map((role) => (
                      <th
                        key={role}
                        className="py-3 px-3 text-center text-xs font-bold min-w-[125px]"
                      >
                        <div
                          className={`px-2 py-1 rounded-lg border text-[11px] leading-tight ${ROLE_HEADER_STYLE[role]}`}
                        >
                          {ROLE_LABELS[role]}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {PERMISSION_GROUPS.map((group) => (
                    <React.Fragment key={group.group}>
                      <tr className="bg-slate-50/90">
                        <td
                          colSpan={ALL_ROLES.length + 1}
                          className="py-2.5 px-4 border-y border-slate-200"
                        >
                          <div className="text-xs font-bold uppercase tracking-wide text-slate-800">
                            {group.group}
                          </div>
                        </td>
                      </tr>
                      {group.permissions.map((perm) => (
                        <tr key={perm} className="hover:bg-blue-50/30">
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900 text-xs">
                              {PERMISSION_LABELS[perm]}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              {perm}
                            </div>
                          </td>
                          {ALL_ROLES.map((role) => {
                            const checked = (matrix[role] || []).includes(perm);
                            const isLocked =
                              role === "ADMIN" && LOCKED_ADMIN_PERMISSIONS.includes(perm);
                            return (
                              <td key={role} className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  disabled={isLocked}
                                  onClick={() => togglePermission(role, perm)}
                                  title={
                                    isLocked
                                      ? "Quyền cốt lõi của Admin — không thể tắt để tránh tự khóa"
                                      : `${checked ? "Thu hồi" : "Cấp"} quyền ${perm} cho ${ROLE_LABELS[role]}`
                                  }
                                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                                    isLocked
                                      ? "bg-slate-700 cursor-not-allowed opacity-80"
                                      : checked
                                      ? "bg-blue-600 cursor-pointer"
                                      : "bg-slate-200 hover:bg-slate-300 cursor-pointer"
                                  }`}
                                >
                                  <span
                                    className={`inline-flex h-4 w-4 items-center justify-center rounded-full bg-white shadow-xs transition-transform ${
                                      checked ? "translate-x-6" : "translate-x-1"
                                    }`}
                                  >
                                    {isLocked && <Lock className="w-2.5 h-2.5 text-slate-700" />}
                                  </span>
                                </button>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* TAB 2: GÁN VAI TRÒ & TRẠNG THÁI NHÂN SỰ */
          <div className="space-y-4">
            {showAddUser && (
              <form
                onSubmit={handleCreateUser}
                className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Username *</label>
                  <input
                    type="text"
                    value={uUsername}
                    onChange={(e) => setUUsername(e.target.value)}
                    required
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Họ và tên *</label>
                  <input
                    type="text"
                    value={uFullName}
                    onChange={(e) => setUFullName(e.target.value)}
                    required
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Vai trò</label>
                  <select
                    value={uRole}
                    onChange={(e) => setURole(e.target.value as RoleName)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Phòng ban</label>
                  <select
                    value={uDeptId}
                    onChange={(e) => setUDeptId(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
                  >
                    <option value="">-- Chưa gán --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={creatingUser}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" /> {creatingUser ? "Đang tạo..." : "Tạo tài khoản"}
                </button>
              </form>
            )}

            <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm nhân sự theo họ tên, username, phòng ban..."
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <span className="text-xs text-slate-500">
                Hiển thị {Math.min(filteredUsers.length, 100)} / {filteredUsers.length} nhân sự
              </span>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Nhân sự</th>
                    <th className="py-3 px-3">Phòng ban</th>
                    <th className="py-3 px-3">Vai trò (RBAC Role)</th>
                    <th className="py-3 px-3 text-center">Số quyền hiệu lực</th>
                    <th className="py-3 px-4 text-center">Trạng thái tài khoản</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredUsers.slice(0, 100).map((u) => {
                    const isSelf = u.id === currentUserId;
                    const isBusy = savingUserId === u.id;
                    const permCount = matrix?.[u.role]?.length ?? 0;
                    return (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span>{u.fullName}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold">
                                Bạn
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            @{u.username} {u.email ? `• ${u.email}` : ""}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            disabled={isBusy}
                            value={u.departmentId ?? ""}
                            onChange={(e) =>
                              void handleUpdateUser(u.id, {
                                departmentId: e.target.value ? Number(e.target.value) : null,
                              })
                            }
                            className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs bg-white"
                          >
                            <option value="">-- Chưa gán --</option>
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3">
                          <select
                            disabled={isBusy || isSelf}
                            value={u.role}
                            onChange={(e) =>
                              void handleUpdateUser(u.id, {
                                role: e.target.value as RoleName,
                              })
                            }
                            className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white disabled:bg-slate-100 disabled:text-slate-500"
                          >
                            {ALL_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
                            {permCount} / {ALL_PERMISSIONS.length}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            disabled={isBusy || isSelf}
                            onClick={() =>
                              void handleUpdateUser(u.id, { isActive: !u.isActive })
                            }
                            className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                              u.isActive
                                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                : "bg-rose-100 text-rose-700 hover:bg-rose-200"
                            }`}
                          >
                            {u.isActive ? "Đang hoạt động" : "Đang tạm khóa"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
