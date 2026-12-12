"use client";

import React, { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { ROLE_LABELS, type RoleName } from "@/lib/rbac";
import {
  Search,
  Download,
  ArrowLeft,
  UserCheck,
  FileText,
  ExternalLink,
  History,
  Award,
  CheckCircle2,
  FolderArchive,
  BarChart3,
} from "lucide-react";

interface CycleOption {
  id: number;
  code: string;
  name: string;
  status: string;
}

interface DeptOption {
  id: number;
  code: string;
  name: string;
}

interface UserSummaryRow {
  id: number;
  username: string;
  email: string | null;
  fullName: string;
  role: RoleName;
  isActive: boolean;
  department: { id: number; code: string; name: string } | null;
  assignedCount: number;
  evaluatedCount: number;
  draftScoredCount?: number;
  completionRate: number;
  progressStatus?: "UNASSIGNED" | "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";
  avgUserScore: number | null;
  scoredCount: number;
  pillarCodes: string[];
  assignedPillarCodes?: string[];
  uploadedEvidenceCount: number;
  actionsCount: number;
  lastEvaluatedAt: string | null;
}

interface UserDetailResponse {
  user: {
    id: number;
    username: string;
    email: string | null;
    fullName: string;
    role: RoleName;
    isActive: boolean;
    department: { id: number; code: string; name: string } | null;
  };
  cycle: CycleOption | null;
  pillars: Array<{ id: number; code: string; name: string }>;
  pillarBreakdown: Array<{
    pillarId: number;
    pillarCode: string;
    pillarName: string;
    evaluatedCount: number;
    scoredCount: number;
    avgScore: number | null;
  }>;
  stats: {
    assignedCount: number;
    evaluatedCount: number;
    scoredCount: number;
    avgUserScore: number | null;
    pillarsEvaluatedCount: number;
    uploadedEvidenceCount: number;
    actionsLogged: number;
    lastEvaluatedAt: string | null;
  } | null;
  evaluatedItems: Array<{
    assessmentId: number;
    status: string;
    action: string;
    actionLabel: string;
    userScore: number | null;
    scoreDesc: string | null;
    userComment: string | null;
    naReason: string | null;
    evaluatedAt: string;
    currentFinalScore: number | null;
    criterion: {
      id: number;
      code: string;
      name: string;
      groupName: string;
      pillar: { code: string; name: string };
    };
    evidences: Array<{
      id: number;
      code: string;
      title: string;
      referenceUrl: string | null;
      uploadedBy: { id: number; fullName: string; role: string } | null;
    }>;
  }>;
  uploadedEvidences: Array<{
    id: number;
    code: string;
    title: string;
    periodScope: string | null;
    referenceUrl: string | null;
    createdAt: string;
    _count: { assessments: number };
  }>;
  logs: Array<{
    id: number;
    action: string;
    actionLabel: string;
    fromStatus: string | null;
    toStatus: string | null;
    userScore: number | null;
    comment: string | null;
    createdAt: string;
    criterion: { code: string; name: string };
  }>;
}

const ROLE_BADGE: Record<RoleName, string> = {
  ADMIN: "bg-slate-800 text-white",
  APPROVER: "bg-emerald-100 text-emerald-800",
  REVIEWER: "bg-amber-100 text-amber-800",
  CROSS_CHECKER: "bg-indigo-100 text-indigo-800",
  ASSESSOR: "bg-blue-100 text-blue-800",
};

export default function AdminUserResultsPage() {
  const [cycles, setCycles] = useState<CycleOption[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [resolvedCycleId, setResolvedCycleId] = useState("");
  const [departments, setDepartments] = useState<DeptOption[]>([]);
  const [pillars, setPillars] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [pillarFilter, setPillarFilter] = useState("ALL");
  const [progressFilter, setProgressFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<UserSummaryRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [detail, setDetail] = useState<UserDetailResponse | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<"evaluated" | "evidences" | "logs">("evaluated");
  const [detailPillar, setDetailPillar] = useState("ALL");
  const [detailSearch, setDetailSearch] = useState("");

  const effectiveCycleId = selectedCycleId || resolvedCycleId;

  const fetchSummary = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedCycleId) params.set("cycleId", selectedCycleId);
    if (deptFilter !== "ALL") params.set("departmentId", deptFilter);
    if (roleFilter !== "ALL") params.set("role", roleFilter);
    if (pillarFilter !== "ALL") params.set("pillar", pillarFilter);
    if (progressFilter !== "ALL") params.set("progress", progressFilter);
    if (search.trim()) params.set("q", search.trim());

    const res = await fetch(`/api/admin/results?${params.toString()}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return { error: err.error || "Không thể tải danh sách kết quả nhân sự." };
    }
    const data = await res.json();
    return { data };
  }, [selectedCycleId, deptFilter, roleFilter, pillarFilter, progressFilter, search]);

  useEffect(() => {
    let active = true;
    fetchSummary().then((res) => {
      if (!active) return;
      if (res.error) {
        setErrorMsg(res.error);
      } else if (res.data) {
        setErrorMsg(null);
        setCycles(res.data.cycles || []);
        setDepartments(res.data.departments || []);
        setPillars(res.data.pillars || []);
        setRows(res.data.users || []);
        if (res.data.activeCycle) {
          setResolvedCycleId(String(res.data.activeCycle.id));
        }
      }
      setLoadingList(false);
    });
    return () => {
      active = false;
    };
  }, [fetchSummary]);

  const fetchUserDetail = useCallback(
    async (uid: number) => {
      const params = new URLSearchParams();
      if (effectiveCycleId) params.set("cycleId", effectiveCycleId);
      if (detailPillar !== "ALL") params.set("pillar", detailPillar);
      if (detailSearch.trim()) params.set("q", detailSearch.trim());

      const res = await fetch(`/api/admin/results/${uid}?${params.toString()}`);
      if (!res.ok) return null;
      return (await res.json()) as UserDetailResponse;
    },
    [effectiveCycleId, detailPillar, detailSearch]
  );

  useEffect(() => {
    if (!selectedUserId) return;
    let active = true;
    fetchUserDetail(selectedUserId).then((d) => {
      if (!active) return;
      if (d) setDetail(d);
      setLoadingDetail(false);
    });
    return () => {
      active = false;
    };
  }, [selectedUserId, fetchUserDetail]);

  const openUserDetail = (uid: number) => {
    setSelectedUserId(uid);
    setDetail(null);
    setLoadingDetail(true);
    setDetailTab("evaluated");
    setDetailPillar("ALL");
    setDetailSearch("");
  };

  const closeUserDetail = () => {
    setSelectedUserId(null);
    setDetail(null);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="w-6 h-6 text-blue-600" />
              Kết quả Đánh giá theo từng Nhân sự
            </h1>
          </div>
          {!selectedUserId ? (
            <a
              href={`/api/admin/results/export${effectiveCycleId ? `?cycleId=${effectiveCycleId}` : ""}`}
              className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Xuất Excel Tổng hợp
            </a>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeUserDetail}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Quay lại danh sách
              </button>
              <a
                href={`/api/admin/results/export?userId=${selectedUserId}${
                  effectiveCycleId ? `&cycleId=${effectiveCycleId}` : ""
                }`}
                className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Xuất Excel kết quả của nhân sự này
              </a>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {errorMsg}
          </div>
        )}

        {/* TẦNG 1: DANH SÁCH NHÂN SỰ */}
        {!selectedUserId ? (
          <>
            <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <select
                value={effectiveCycleId}
                onChange={(e) => setSelectedCycleId(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    Đợt: {c.code} ({c.status})
                  </option>
                ))}
              </select>

              <select
                value={pillarFilter}
                onChange={(e) => setPillarFilter(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              >
                <option value="ALL">Tất cả trụ cột ({pillars.length})</option>
                {pillars.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.code} - {p.name}
                  </option>
                ))}
              </select>

              <select
                value={progressFilter}
                onChange={(e) => setProgressFilter(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-medium"
              >
                <option value="ALL">Mọi trạng thái tiến độ</option>
                <option value="PENDING">Còn thiếu (Chưa đánh giá + Đang dở)</option>
                <option value="NOT_STARTED">Chưa đánh giá (0%)</option>
                <option value="IN_PROGRESS">Đang làm dở</option>
                <option value="COMPLETED">Đã hoàn tất (100%)</option>
              </select>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              >
                <option value="ALL">Tất cả phòng ban</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              >
                <option value="ALL">Tất cả vai trò (RBAC)</option>
                {(Object.keys(ROLE_LABELS) as RoleName[]).map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm họ tên, username..."
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>

            {!loadingList && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
                  Tổng khớp lọc: {rows.length} nhân sự
                </span>
                <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
                  Chưa đánh giá: {rows.filter((r) => r.progressStatus === "NOT_STARTED").length}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                  Đang làm dở: {rows.filter((r) => r.progressStatus === "IN_PROGRESS").length}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                  Đã hoàn tất: {rows.filter((r) => r.progressStatus === "COMPLETED").length}
                </span>
              </div>
            )}

            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              {loadingList ? (
                <div className="p-8 text-center text-slate-500">
                  Đang tải danh sách kết quả theo nhân sự...
                </div>
              ) : rows.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  Không có nhân sự nào khớp bộ lọc hiện tại.
                </div>
              ) : (
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Nhân sự / Phòng ban</th>
                      <th className="py-3 px-3">Vai trò</th>
                      <th className="py-3 px-3">Tiêu chí đã đánh giá</th>
                      <th className="py-3 px-3 text-center">Điểm TB đã chấm</th>
                      <th className="py-3 px-3">Trụ cột đã chấm</th>
                      <th className="py-3 px-2 text-center">Tài liệu</th>
                      <th className="py-3 px-3">Lần đánh giá gần nhất</th>
                      <th className="py-3 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{u.fullName}</div>
                          <div className="text-xs text-slate-500">
                            @{u.username} • {u.department?.name || "Chưa gán phòng ban"}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                              ROLE_BADGE[u.role] || "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {ROLE_LABELS[u.role] || u.role}
                          </span>
                        </td>
                        <td className="py-3 px-3 min-w-[150px]">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-bold text-slate-800">
                              {u.evaluatedCount} tiêu chí
                            </span>
                            {u.assignedCount > 0 && (
                              <span className="text-slate-400">
                                / {u.assignedCount} giao ({u.completionRate}%)
                              </span>
                            )}
                          </div>
                          {u.assignedCount > 0 && (
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-blue-600 rounded-full"
                                style={{ width: `${u.completionRate}%` }}
                              />
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          {u.avgUserScore !== null ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700">
                              {u.avgUserScore} / 5
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          {u.pillarCodes.length === 0 ? (
                            <span className="text-xs text-slate-400">Chưa đánh giá</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {u.pillarCodes.map((code) => (
                                <span
                                  key={code}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold"
                                >
                                  {code}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center text-xs font-semibold text-slate-700">
                          {u.uploadedEvidenceCount}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                          {u.lastEvaluatedAt
                            ? new Date(u.lastEvaluatedAt).toLocaleString("vi-VN")
                            : "—"}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openUserDetail(u.id)}
                              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                            >
                              Xem đánh giá
                            </button>
                            <a
                              href={`/api/admin/results/export?userId=${u.id}${
                                effectiveCycleId ? `&cycleId=${effectiveCycleId}` : ""
                              }`}
                              title="Xuất Excel kết quả của riêng nhân sự này"
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <Download className="w-3.5 h-3.5" /> Excel
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        ) : loadingDetail || !detail ? (
          <div className="bg-white p-10 rounded-xl border border-slate-200 text-center text-slate-500">
            Đang tải kết quả đánh giá của nhân sự...
          </div>
        ) : (
          /* TẦNG 2: CHI TIẾT KẾT QUẢ CỦA RIÊNG 1 NHÂN SỰ */
          <div className="space-y-5">
            {/* Thông tin nhân sự */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {detail.user.fullName}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      ROLE_BADGE[detail.user.role]
                    }`}
                  >
                    {ROLE_LABELS[detail.user.role]}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  @{detail.user.username} • {detail.user.department?.name || "Toàn công ty"}
                  {detail.cycle && ` • Đợt đánh giá: ${detail.cycle.code}`}
                </p>
              </div>
              <select
                value={effectiveCycleId}
                onChange={(e) => {
                  setLoadingDetail(true);
                  setSelectedCycleId(e.target.value);
                }}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    Đợt: {c.code}
                  </option>
                ))}
              </select>
            </div>

            {/* 4 KPI của riêng nhân sự này */}
            {detail.stats && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>TIÊU CHÍ ĐÃ ĐÁNH GIÁ</span>
                    <CheckCircle2 className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="text-2xl font-bold text-slate-900 mt-1">
                    {detail.stats.evaluatedCount}
                    {detail.stats.assignedCount > 0 && (
                      <span className="text-sm font-normal text-slate-400">
                        {" "}
                        / {detail.stats.assignedCount} được giao
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Trải trên {detail.stats.pillarsEvaluatedCount} trụ cột
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>ĐIỂM TB NHÂN SỰ CHẤM</span>
                    <Award className="w-4 h-4 text-indigo-600" />
                  </div>
                  <div className="text-2xl font-bold text-indigo-700 mt-1">
                    {detail.stats.avgUserScore ?? "—"}
                    <span className="text-sm font-normal text-slate-400"> / 5.0</span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Tính trên {detail.stats.scoredCount} tiêu chí có điểm
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>TÀI LIỆU ĐÃ TẢI LÊN</span>
                    <FolderArchive className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="text-2xl font-bold text-emerald-700 mt-1">
                    {detail.stats.uploadedEvidenceCount}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Hồ sơ / bằng chứng do nhân sự này tải
                  </div>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-200">
                  <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                    <span>LẦN ĐÁNH GIÁ GẦN NHẤT</span>
                    <History className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-2">
                    {detail.stats.lastEvaluatedAt
                      ? new Date(detail.stats.lastEvaluatedAt).toLocaleString("vi-VN")
                      : "Chưa thực hiện"}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    Tổng lượt thao tác: {detail.stats.actionsLogged}
                  </div>
                </div>
              </div>
            )}

            {/* Tổng hợp điểm nhân sự này chấm theo từng Trụ cột */}
            {detail.pillarBreakdown.length > 0 && (
              <div className="bg-white p-5 rounded-xl border border-slate-200">
                <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-600" />
                  Điểm Trung bình {detail.user.fullName} đã đánh giá theo từng Trụ cột
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {detail.pillarBreakdown.map((pb) => {
                    const pct = pb.avgScore !== null ? Math.round((pb.avgScore / 5) * 100) : 0;
                    return (
                      <div
                        key={pb.pillarId}
                        className="p-3 rounded-lg border border-slate-200 bg-slate-50/70"
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-bold text-slate-800 truncate">
                            <span className="text-blue-700 mr-1.5">{pb.pillarCode}</span>
                            {pb.pillarName}
                          </span>
                          <span className="font-bold text-blue-700 shrink-0 ml-2">
                            {pb.avgScore ?? "—"} / 5
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Đã đánh giá {pb.evaluatedCount} tiêu chí
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3 Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setDetailTab("evaluated")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 cursor-pointer ${
                  detailTab === "evaluated"
                    ? "border-blue-600 text-blue-700"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                Kết quả đã đánh giá ({detail.evaluatedItems.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab("evidences")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                  detailTab === "evidences"
                    ? "border-blue-600 text-blue-700"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <FolderArchive className="w-4 h-4" />
                Tài liệu đã tải ({detail.uploadedEvidences.length})
              </button>
              <button
                type="button"
                onClick={() => setDetailTab("logs")}
                className={`px-4 py-2 text-sm font-semibold border-b-2 inline-flex items-center gap-1.5 cursor-pointer ${
                  detailTab === "logs"
                    ? "border-blue-600 text-blue-700"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <History className="w-4 h-4" />
                Nhật ký thao tác ({detail.logs.length})
              </button>
            </div>

            {detailTab === "evaluated" && (
              <div className="space-y-3">
                <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center gap-3">
                  <select
                    value={detailPillar}
                    onChange={(e) => {
                      setLoadingDetail(true);
                      setDetailPillar(e.target.value);
                    }}
                    className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    <option value="ALL">Tất cả trụ cột</option>
                    {detail.pillars.map((p) => (
                      <option key={p.id} value={p.code}>
                        {p.code} - {p.name}
                      </option>
                    ))}
                  </select>

                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2" />
                    <input
                      type="text"
                      value={detailSearch}
                      onChange={(e) => setDetailSearch(e.target.value)}
                      placeholder="Tìm mã tiêu chí, nội dung hoặc nhận xét..."
                      className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                  {detail.evaluatedItems.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-sm">
                      Nhân sự này chưa thực hiện đánh giá tiêu chí nào phù hợp bộ lọc trong đợt này.
                    </div>
                  ) : (
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4">Mã / Trụ cột</th>
                          <th className="py-3 px-3">Nội dung tiêu chí</th>
                          <th className="py-3 px-3">Đánh giá của nhân sự</th>
                          <th className="py-3 px-3">Giải trình / Nhận xét</th>
                          <th className="py-3 px-4">Bằng chứng & Thời gian</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detail.evaluatedItems.map((item) => (
                          <tr key={item.assessmentId} className="hover:bg-slate-50 align-top">
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-bold text-blue-700">{item.criterion.code}</div>
                              <div className="text-[11px] text-slate-500">
                                {item.criterion.pillar.code}
                              </div>
                            </td>
                            <td className="py-3 px-3 max-w-xs">
                              <div className="text-[11px] text-slate-400">
                                {item.criterion.groupName}
                              </div>
                              <div className="font-medium text-slate-900">
                                {item.criterion.name}
                              </div>
                            </td>
                            <td className="py-3 px-3 max-w-xs space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                {item.userScore !== null ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                                    Mức {item.userScore} / 5
                                  </span>
                                ) : item.action === "PROPOSE_NA" ? (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-orange-100 text-orange-800">
                                    Đề xuất N/A
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                                <span className="text-[11px] font-medium text-slate-600">
                                  {item.actionLabel}
                                </span>
                              </div>
                              {item.scoreDesc && (
                                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-2 rounded border border-slate-100">
                                  {item.scoreDesc}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-700 max-w-xs">
                              {item.userComment ? (
                                <p className="whitespace-pre-wrap">{item.userComment}</p>
                              ) : item.naReason ? (
                                <p className="text-orange-700">Lý do N/A: {item.naReason}</p>
                              ) : (
                                <span className="text-slate-400 italic">Không có ghi chú</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs space-y-1.5 min-w-[210px]">
                              {item.evidences.length === 0 ? (
                                <span className="text-slate-400 italic">Chưa đính kèm tệp</span>
                              ) : (
                                item.evidences.map((ev) => (
                                  <div
                                    key={ev.id}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span className="truncate text-slate-700">
                                      <strong className="text-blue-700">{ev.code}</strong>:{" "}
                                      {ev.title}
                                    </span>
                                    {ev.referenceUrl && (
                                      <a
                                        href={ev.referenceUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-blue-600 hover:underline inline-flex items-center gap-0.5 shrink-0 font-medium"
                                      >
                                        Mở <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                  </div>
                                ))
                              )}
                              <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                                {new Date(item.evaluatedAt).toLocaleString("vi-VN")} •{" "}
                                <span className="font-medium text-slate-500">{item.status}</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {detailTab === "evidences" && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                {detail.uploadedEvidences.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-sm">
                    Nhân sự này chưa tải lên tài liệu bằng chứng nào.
                  </div>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Mã</th>
                        <th className="py-3 px-3">Tên tài liệu / tệp</th>
                        <th className="py-3 px-3">Kỳ dữ liệu</th>
                        <th className="py-3 px-3 text-center">Số tiêu chí gắn</th>
                        <th className="py-3 px-3">Ngày tải lên</th>
                        <th className="py-3 px-4 text-right">Xem / Tải</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detail.uploadedEvidences.map((ev) => (
                        <tr key={ev.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-bold text-blue-700">{ev.code}</td>
                          <td className="py-3 px-3 font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                              <span>{ev.title}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-600">{ev.periodScope || "—"}</td>
                          <td className="py-3 px-3 text-center font-semibold">
                            {ev._count.assessments}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-500">
                            {new Date(ev.createdAt).toLocaleString("vi-VN")}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {ev.referenceUrl ? (
                              <a
                                href={ev.referenceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline font-medium"
                              >
                                Mở tệp <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {detailTab === "logs" && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
                {detail.logs.length === 0 ? (
                  <div className="p-8 text-center text-slate-500 text-sm">
                    Chưa có nhật ký thao tác nào trong đợt đánh giá này.
                  </div>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Thời gian</th>
                        <th className="py-3 px-3">Tiêu chí</th>
                        <th className="py-3 px-3">Hành động</th>
                        <th className="py-3 px-3 text-center">Điểm đã chấm</th>
                        <th className="py-3 px-3">Trạng thái</th>
                        <th className="py-3 px-4">Ghi chú / Lý do</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {detail.logs.map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString("vi-VN")}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-blue-700">{log.criterion.code}</span>{" "}
                            <span className="text-slate-700">{log.criterion.name}</span>
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800">
                            {log.actionLabel}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-blue-700">
                            {log.userScore ?? "—"}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                            {log.fromStatus || "—"} → {log.toStatus || "—"}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600">{log.comment || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
