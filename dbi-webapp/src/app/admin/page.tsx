"use client";

import React, { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import UserSearchSelect from "@/components/UserSearchSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { NativeSelect } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  UserCheck,
  Shuffle,
  ListChecks,
  Layers,
  Search,
  X,
  Eye,
} from "lucide-react";

interface UserItem {
  id: number;
  hrmId?: string | null;
  username: string;
  fullName: string;
  role: string;
  dataSource?: string;
  position?: string | null;
  department?: { id: number; name: string } | null;
}

interface CycleItem {
  id: number;
  code: string;
  name: string;
  scope: string;
  status: string;
  version: { id: number; code: string; name: string };
  _count: { assessments: number; capas: number };
}

interface MatrixRow {
  pillarId: number;
  pillarCode: string;
  pillarName: string;
  criteriaCount: number;
  multiAssessorCriteriaCount?: number;
  pendingUsersCount?: number;
  assessors?: Array<{
    id: number;
    fullName: string;
    count: number;
    completedCount?: number;
    weight: number | null;
  }>;
  assessor?: { fullName: string; department?: { name: string } | null } | null;
  crossChecker?: { fullName: string; department?: { name: string } | null } | null;
  reviewer?: { fullName: string; department?: { name: string } | null } | null;
  approverL1?: { fullName: string; department?: { name: string } | null } | null;
  approverL2?: { fullName: string; department?: { name: string } | null } | null;
}

interface CriterionAssignRow {
  assessmentId: number;
  criterionId: number;
  code: string;
  name: string;
  groupName: string;
  pillarCode: string;
  pillarName: string;
  status: string;
  selfAssessors: Array<{
    userId: number;
    fullName: string;
    username: string;
    weight: number | null;
    status: string;
    score: number | null;
  }>;
  crossChecker?: { id: number; fullName: string } | null;
}

interface SelectedAssessor {
  userId: number;
  weight: string; // "" = chưa set trọng số (tính trung bình)
}

interface RandomPreview {
  totalCriteria: number;
  perUserCounts: Array<{
    userId: number;
    fullName: string;
    weight: number | null;
    count: number;
  }>;
  sample: Array<{
    code: string;
    pillarCode: string;
    name: string;
    assessors: Array<{ userId: number; fullName: string; weight: number | null }>;
  }>;
}

export default function AdminPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [cycles, setCycles] = useState<CycleItem[]>([]);
  const [versions, setVersions] = useState<
    Array<{
      id: number;
      code: string;
      name: string;
      pillars?: Array<{ id: number; code: string; name: string; isActive: boolean }>;
    }>
  >([]);
  const [matrix, setMatrix] = useState<MatrixRow[]>([]);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Assignment Studio (3 chế độ: PILLAR | CRITERIA | RANDOM)
  const [assignMode, setAssignMode] = useState<"PILLAR" | "CRITERIA" | "RANDOM">("PILLAR");
  const [aCycleId, setACycleId] = useState("");
  const [selectedPillars, setSelectedPillars] = useState<string[]>([]);
  const [selectedAssessors, setSelectedAssessors] = useState<SelectedAssessor[]>([]);
  const [mergeMode, setMergeMode] = useState<"REPLACE" | "APPEND">("REPLACE");

  // Tab CRITERIA: danh sách tiêu chí & tick chọn lẻ
  const [criteriaItems, setCriteriaItems] = useState<CriterionAssignRow[]>([]);
  const [critSearch, setCritSearch] = useState("");
  const [selectedCriterionIds, setSelectedCriterionIds] = useState<number[]>([]);

  // Tab RANDOM: cấu hình chia ngẫu nhiên
  const [assessorsPerCriterion, setAssessorsPerCriterion] = useState("1");
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const [randomLimit, setRandomLimit] = useState("");
  const [randomPreview, setRandomPreview] = useState<RandomPreview | null>(null);
  const [submittingAssign, setSubmittingAssign] = useState(false);

  const fetchAdminData = useCallback(async (cycleParam?: string) => {
    const qCycle = cycleParam ? `?cycleId=${cycleParam}` : "";
    const [uRes, cRes, fRes, mRes] = await Promise.all([
      fetch("/api/admin/users"),
      fetch("/api/cycles"),
      fetch("/api/config/framework"),
      fetch(`/api/admin/assignments/matrix${qCycle}`),
    ]);
    return {
      uData: uRes.ok ? await uRes.json() : null,
      cData: cRes.ok ? await cRes.json() : null,
      fData: fRes.ok ? await fRes.json() : null,
      mData: mRes.ok ? await mRes.json() : null,
    };
  }, []);

  const applyAdminData = useCallback((data: Awaited<ReturnType<typeof fetchAdminData>>) => {
    if (data.uData) {
      setUsers(data.uData.users || []);
    }
    if (data.cData) {
      setCycles(data.cData.cycles || []);
      if (data.cData.cycles?.length > 0) {
        setACycleId((prev) => prev || String(data.cData.cycles[0].id));
      }
    }
    if (data.fData) {
      setVersions(data.fData.versions || []);
    }
    if (data.mData) {
      setMatrix(data.mData.matrix || []);
    }
  }, []);

  const load = async (cycleOverride?: string) => {
    const data = await fetchAdminData(cycleOverride ?? (aCycleId || undefined));
    applyAdminData(data);
  };

  useEffect(() => {
    let active = true;
    fetchAdminData().then((data) => {
      if (active) applyAdminData(data);
    });
    return () => {
      active = false;
    };
  }, [fetchAdminData, applyAdminData]);

  // Tải danh sách tiêu chí cho chế độ chọn lẻ (CRITERIA)
  const fetchCriteriaList = useCallback(async () => {
    if (!aCycleId) return [];
    const pillarParam = selectedPillars.length > 0 ? selectedPillars.join(",") : "ALL";
    const params = new URLSearchParams({ cycleId: aCycleId, pillar: pillarParam });
    if (critSearch.trim()) params.set("q", critSearch.trim());
    const res = await fetch(`/api/admin/assignments/criteria?${params.toString()}`);
    if (!res.ok) return [];
    const d = await res.json();
    return (d.items || []) as CriterionAssignRow[];
  }, [aCycleId, selectedPillars, critSearch]);

  useEffect(() => {
    if (assignMode !== "CRITERIA" || !aCycleId) return;
    let active = true;
    fetchCriteriaList().then((items) => {
      if (active) setCriteriaItems(items);
    });
    return () => {
      active = false;
    };
  }, [assignMode, aCycleId, fetchCriteriaList]);

  const activePillars = (
    versions.find((v) => v.id === cycles.find((c) => String(c.id) === aCycleId)?.version.id)
      ?.pillars ||
    versions[0]?.pillars ||
    []
  ).filter((p) => p.isActive);

  const addAssessorToList = (uidStr: string) => {
    const uid = Number(uidStr);
    if (!uid) return;
    setSelectedAssessors((prev) =>
      prev.some((x) => x.userId === uid) ? prev : [...prev, { userId: uid, weight: "" }]
    );
    setRandomPreview(null);
  };

  const removeAssessorFromList = (uid: number) => {
    setSelectedAssessors((prev) => prev.filter((x) => x.userId !== uid));
    setRandomPreview(null);
  };

  const updateAssessorWeight = (uid: number, weight: string) => {
    setSelectedAssessors((prev) =>
      prev.map((x) => (x.userId === uid ? { ...x, weight } : x))
    );
    setRandomPreview(null);
  };

  const togglePillarCode = (code: string) => {
    setSelectedPillars((prev) =>
      prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]
    );
    setRandomPreview(null);
  };

  const toggleCriterionId = (cid: number) => {
    setSelectedCriterionIds((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
    );
  };

  const buildAssignmentPayload = (previewOnly = false) => {
    const payload: Record<string, unknown> = {
      cycleId: Number(aCycleId),
      mode: assignMode,
      pillarCodes: selectedPillars,
      mergeMode,
      previewOnly,
    };

    if (assignMode === "CRITERIA") {
      payload.criterionIds = selectedCriterionIds;
    }

    if (assignMode === "RANDOM") {
      payload.assessorsPerCriterion = Number(assessorsPerCriterion || 1);
      payload.onlyUnassigned = onlyUnassigned;
      if (randomLimit.trim()) payload.randomLimit = Number(randomLimit);
    }

    if (selectedAssessors.length > 0) {
      payload.assessors = selectedAssessors.map((a) => ({
        userId: a.userId,
        weight: a.weight.trim() === "" ? null : Number(a.weight),
      }));
    }

    return payload;
  };

  const handlePreviewRandom = async () => {
    setMsg(null);
    setSubmittingAssign(true);
    try {
      const res = await fetch("/api/admin/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAssignmentPayload(true)),
      });
      const d = await res.json().catch(() => ({}));
      setSubmittingAssign(false);
      if (!res.ok) {
        setMsg({
          type: "err",
          text: d.error || `Không thể xem trước phân công ngẫu nhiên (HTTP ${res.status}).`,
        });
        return;
      }
      setRandomPreview(d);
    } catch {
      setSubmittingAssign(false);
      setMsg({ type: "err", text: "Không thể kết nối tới máy chủ." });
    }
  };

  const handleApplyAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSubmittingAssign(true);
    try {
      const res = await fetch("/api/admin/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAssignmentPayload(false)),
      });
      const d = await res.json().catch(() => ({}));
      setSubmittingAssign(false);
      if (!res.ok) {
        setMsg({ type: "err", text: d.error || `Lỗi phân công (HTTP ${res.status}).` });
        return;
      }
      setRandomPreview(null);
      setSelectedAssessors([]);
      setMsg({
        type: "ok",
        text: `Đã áp dụng phân công (${assignMode}) thành công cho ${d.updatedCount} tiêu chí.`,
      });
      await load();
      if (assignMode === "CRITERIA") {
        const refreshed = await fetchCriteriaList();
        setCriteriaItems(refreshed);
      }
    } catch {
      setSubmittingAssign(false);
      setMsg({ type: "err", text: "Không thể kết nối tới máy chủ khi lưu phân công." });
    }
  };

  const hasCustomWeights = selectedAssessors.some(
    (a) => a.weight.trim() !== "" && Number(a.weight) > 0
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Phân công Đánh giá
            </h1>
          </div>
        </div>

        {msg && (
          <Alert variant={msg.type === "err" ? "destructive" : "success"}>
            <span>{msg.text}</span>
          </Alert>
        )}

        {/* THẺ MA TRẬN PHÂN CÔNG HIỆN TẠI (Ở TRÊN) */}
        {matrix.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Ma trận Phân công hiện tại
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Trụ cột</TableHead>
                    <TableHead>Nhân sự Đánh giá (Nhân sự &amp; Trọng số)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrix.map((row) => (
                    <TableRow
                      key={row.pillarId}
                      onClick={() => setSelectedPillars([row.pillarCode])}
                      className="cursor-pointer hover:bg-blue-50/50"
                    >
                      <TableCell className="py-2 font-semibold text-foreground whitespace-nowrap">
                        <span className="text-blue-700 font-bold">{row.pillarCode}</span> -{" "}
                        {row.pillarName} ({row.criteriaCount})
                        {row.assessors && row.assessors.length > 0 && (
                          row.pendingUsersCount && row.pendingUsersCount > 0 ? (
                            <Badge variant="destructive" className="ml-1.5 text-[10px]">
                              Còn {row.pendingUsersCount}/{row.assessors.length} chưa xong
                            </Badge>
                          ) : (
                            <Badge variant="success" className="ml-1.5 text-[10px]">
                              Xong 100%
                            </Badge>
                          )
                        )}
                        {Boolean(row.multiAssessorCriteriaCount) && (
                          <Badge variant="info" className="ml-1.5 text-[10px]">
                            {row.multiAssessorCriteriaCount} đa chấm
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        {row.assessors && row.assessors.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {row.assessors.map((a) => {
                              const done = a.completedCount ?? 0;
                              const badgeVariant =
                                done >= a.count
                                  ? "success"
                                  : done > 0
                                  ? "warning"
                                  : "destructive";
                              return (
                                <Badge
                                  key={a.id}
                                  variant={badgeVariant}
                                  className="font-normal text-[11px]"
                                >
                                  <span className="font-medium">{a.fullName}</span>
                                  <span className="ml-1 opacity-85">
                                    ({done}/{a.count}
                                    {a.weight ? ` • W=${a.weight}` : ""})
                                  </span>
                                </Badge>
                              );
                            })}
                          </div>
                        ) : (
                          row.assessor?.fullName || "—"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {/* BỐ CỤC 2 THẺ: BÊN TRÁI DANH SÁCH - BÊN PHẢI NHÂN SỰ CHỊU TRÁCH NHIỆM */}
        <form onSubmit={handleApplyAssign} className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* THẺ TRÁI: DANH SÁCH PHẠM VI / TIÊU CHÍ */}
          <Card className="lg:col-span-7">
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  Danh sách Tiêu chí Phân công
                </h2>
                <NativeSelect
                  value={aCycleId}
                  onChange={(e) => {
                    setACycleId(e.target.value);
                    void load(e.target.value);
                  }}
                  className="w-auto h-8 text-xs font-semibold"
                >
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      Đợt: {c.code}
                    </option>
                  ))}
                </NativeSelect>
              </div>

            {/* 3 Tab Chế độ chọn */}
            <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
              <button
                type="button"
                onClick={() => {
                  setAssignMode("PILLAR");
                  setRandomPreview(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  assignMode === "PILLAR"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Layers className="w-3.5 h-3.5" /> 1. Theo Trụ cột
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignMode("CRITERIA");
                  setRandomPreview(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  assignMode === "CRITERIA"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" /> 2. Chọn tiêu chí ({selectedCriterionIds.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setAssignMode("RANDOM");
                  setRandomPreview(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  assignMode === "RANDOM"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Shuffle className="w-3.5 h-3.5" /> 3. Chia ngẫu nhiên
              </button>
            </div>

            {/* Bộ lọc / tích chọn phạm vi Trụ cột */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Chọn Trụ cột ({selectedPillars.length}/{activePillars.length})
                  {assignMode !== "PILLAR" && selectedPillars.length === 0 && (
                    <span className="ml-1.5 font-normal text-slate-400">
                      (Không tích = tất cả trụ cột)
                    </span>
                  )}
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPillars(activePillars.map((p) => p.code));
                      setRandomPreview(null);
                    }}
                    className="text-blue-600 hover:underline font-medium cursor-pointer"
                  >
                    Chọn tất cả
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPillars([]);
                      setRandomPreview(null);
                    }}
                    className="text-slate-500 hover:underline cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activePillars.map((p) => {
                  const checked = selectedPillars.includes(p.code);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? "bg-blue-50/70 border-blue-300 text-blue-900 font-semibold"
                          : "bg-slate-50/60 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePillarCode(p.code)}
                        />
                        <span className="font-bold text-blue-700 shrink-0">{p.code}</span>
                        <span className="truncate">{p.name}</span>
                      </span>
                      {matrix.find((m) => m.pillarCode === p.code) && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 shrink-0">
                          {matrix.find((m) => m.pillarCode === p.code)?.criteriaCount} TC
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

            {assignMode === "RANDOM" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Người / tiêu chí
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, selectedAssessors.length || 5)}
                      value={assessorsPerCriterion}
                      onChange={(e) => {
                        setAssessorsPerCriterion(e.target.value);
                        setRandomPreview(null);
                      }}
                      className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Số tiêu chí lấy
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={randomLimit}
                      onChange={(e) => {
                        setRandomLimit(e.target.value);
                        setRandomPreview(null);
                      }}
                      placeholder="Tất cả"
                      className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Nội dung danh sách theo từng chế độ */}

            {assignMode === "CRITERIA" && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 justify-between">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                    <input
                      type="text"
                      value={critSearch}
                      onChange={(e) => setCritSearch(e.target.value)}
                      placeholder="Tìm mã hoặc tên tiêu chí..."
                      className="w-full pl-8 pr-3 py-1 border border-slate-300 bg-white rounded-md text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCriterionIds((prev) =>
                          Array.from(new Set([...prev, ...criteriaItems.map((i) => i.criterionId)]))
                        )
                      }
                      className="text-blue-600 hover:underline font-medium cursor-pointer"
                    >
                      Chọn tất cả ({criteriaItems.length})
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setSelectedCriterionIds([])}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
                <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100">
                  {criteriaItems.map((c) => {
                    const checked = selectedCriterionIds.includes(c.criterionId);
                    return (
                      <label
                        key={c.criterionId}
                        className={`flex items-start gap-2.5 px-3 py-2 text-xs cursor-pointer ${
                          checked ? "bg-blue-50/60" : "hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCriterionId(c.criterionId)}
                          className="mt-0.5"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-blue-700">{c.code}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">
                              {c.pillarCode}
                            </span>
                            <span className="text-slate-800 leading-snug">{c.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Đánh giá:{" "}
                            {c.selfAssessors.length === 0 ? (
                              <span className="italic text-slate-400">Chưa phân công</span>
                            ) : (
                              c.selfAssessors.map((s, idx) => (
                                <span key={s.userId}>
                                  {idx > 0 && ", "}
                                  <strong className="text-slate-700">{s.fullName}</strong>
                                  {s.weight ? ` (W=${s.weight})` : ""}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {assignMode === "RANDOM" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyUnassigned}
                      onChange={(e) => {
                        setOnlyUnassigned(e.target.checked);
                        setRandomPreview(null);
                      }}
                    />
                    Chỉ lấy tiêu chí chưa có người đánh giá
                  </label>
                  <button
                    type="button"
                    disabled={submittingAssign}
                    onClick={() => void handlePreviewRandom()}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Eye className="w-3.5 h-3.5" /> Xem trước chia ngẫu nhiên
                  </button>
                </div>

                {randomPreview && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="font-bold text-amber-900">
                      Phân bổ dự kiến ({randomPreview.totalCriteria} tiêu chí):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {randomPreview.perUserCounts.map((u) => (
                        <span
                          key={u.userId}
                          className="px-2 py-1 rounded-lg bg-white border border-amber-200 font-semibold text-slate-800"
                        >
                          {u.fullName}
                          {u.weight ? ` (W=${u.weight})` : ""}:{" "}
                          <strong className="text-blue-700">{u.count}</strong>
                        </span>
                      ))}
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                      {randomPreview.sample.map((s) => (
                        <div
                          key={s.code}
                          className="bg-white/90 px-2.5 py-1.5 rounded border border-amber-100"
                        >
                          <strong className="text-blue-700">{s.code}</strong> →{" "}
                          {s.assessors
                            .map((a) => `${a.fullName}${a.weight ? ` (W=${a.weight})` : ""}`)
                            .join(", ")}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            </CardContent>
          </Card>

          {/* THẺ PHẢI: NHÂN SỰ CHỊU TRÁCH NHIỆM */}
          <Card className="lg:col-span-5 lg:sticky lg:top-[76px]">
            <CardContent className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-blue-600" />
                Nhân sự Chịu trách nhiệm
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                {assignMode === "CRITERIA"
                  ? `${selectedCriterionIds.length} tiêu chí lẻ`
                  : selectedPillars.length === 0
                  ? assignMode === "PILLAR"
                    ? "Chưa chọn trụ cột"
                    : "Tất cả trụ cột"
                  : selectedPillars.length === activePillars.length
                  ? "Tất cả trụ cột"
                  : `${selectedPillars.length} trụ cột (${selectedPillars.join(", ")})`}
              </span>
            </div>

            {/* Tự đánh giá nội bộ (nhiều người + trọng số) */}
            <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-blue-900">
                    Nhân sự Đánh giá ({selectedAssessors.length})
                  </span>
                  {selectedAssessors.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-white border border-blue-200 text-[10px] font-semibold text-blue-700">
                      {hasCustomWeights ? "Theo trọng số" : "Trung bình đều"}
                    </span>
                  )}
                </div>
                <select
                  value={mergeMode}
                  onChange={(e) => setMergeMode(e.target.value as "REPLACE" | "APPEND")}
                  className="border border-slate-300 bg-white rounded-md px-2 py-1 text-[11px]"
                >
                  <option value="REPLACE">Ghi đè cũ</option>
                  <option value="APPEND">Thêm vào cũ</option>
                </select>
              </div>

              <UserSearchSelect
                users={users}
                value=""
                onChange={addAssessorToList}
                excludeIds={selectedAssessors.map((s) => s.userId)}
                clearOnSelect
                placeholder="+ Gõ tên hoặc mã NV để thêm người đánh giá..."
              />

              {selectedAssessors.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {selectedAssessors.map((item) => {
                    const u = users.find((x) => x.id === item.userId);
                    return (
                      <div
                        key={item.userId}
                        className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">
                            {u?.fullName || `User #${item.userId}`}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {u?.department?.name || u?.role}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            value={item.weight}
                            onChange={(e) => updateAssessorWeight(item.userId, e.target.value)}
                            placeholder="Trọng số"
                            className="w-18 border border-slate-300 rounded px-2 py-1 text-xs text-right"
                          />
                          <button
                            type="button"
                            onClick={() => removeAssessorFromList(item.userId)}
                            className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                            title="Bỏ"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <Button
              type="submit"
              disabled={submittingAssign}
              className="w-full text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
            >
              {submittingAssign
                ? "Đang lưu phân công..."
                : assignMode === "RANDOM"
                ? "Xác nhận Chia ngẫu nhiên & Lưu"
                : assignMode === "CRITERIA"
                ? `Lưu phân công cho ${selectedCriterionIds.length} tiêu chí đã chọn`
                : "Áp dụng Phân công theo Trụ cột"}
            </Button>
          </CardContent>
        </Card>
        </form>

      </div>
    </AppShell>
  );
}
