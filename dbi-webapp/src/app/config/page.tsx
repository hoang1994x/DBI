"use client";

import React, { useEffect, useState, useCallback } from "react";
import AppShell from "@/components/AppShell";
import { Save, Sliders, Plus, Trash2, CalendarPlus } from "lucide-react";

interface VersionOption {
  id: number;
  code: string;
  name: string;
  pillars?: PillarConfig[];
}

interface CycleSummary {
  id: number;
  code: string;
  name: string;
  scope: string;
  status: string;
  version: { id: number; code: string; name: string };
  _count: { assessments: number; capas: number };
}

interface PillarConfig {
  id: number;
  code: string;
  name: string;
  weight: number;
  isActive: boolean;
  _count: { criteria: number };
}

interface CriterionConfig {
  id: number;
  code: string;
  groupName: string;
  name: string;
  weight: number;
  isActive: boolean;
  pillar: { code: string; name: string };
}

interface MilestoneItem {
  year: string;
  target: string;
}

export default function ConfigPage() {
  const [pillars, setPillars] = useState<PillarConfig[]>([]);
  const [versions, setVersions] = useState<VersionOption[]>([]);
  const [cycles, setCycles] = useState<CycleSummary[]>([]);
  const [versionId, setVersionId] = useState<number | null>(null);
  const [versionName, setVersionName] = useState("");
  const [cycleId, setCycleId] = useState<number | null>(null);
  const [approvalLevels, setApprovalLevels] = useState<number>(2);

  // Form khởi tạo đợt đánh giá mới
  const [cCode, setCCode] = useState("");
  const [cName, setCName] = useState("");
  const [cScope, setCScope] = useState("Toàn công ty");
  const [cVersionId, setCVersionId] = useState("");

  // Mốc mục tiêu lộ trình động
  const [milestones, setMilestones] = useState<MilestoneItem[]>([
    { year: "2027", target: "3.2" },
    { year: "2030", target: "4.2" },
  ]);
  const [newMilestoneYear, setNewMilestoneYear] = useState("");
  const [newMilestoneTarget, setNewMilestoneTarget] = useState("");

  // Thêm trụ cột mới
  const [newPillarCode, setNewPillarCode] = useState("");
  const [newPillarName, setNewPillarName] = useState("");
  const [newPillarWeight, setNewPillarWeight] = useState("0");

  // Thêm tiêu chí mới
  const [newCritPillarId, setNewCritPillarId] = useState("");
  const [newCritCode, setNewCritCode] = useState("");
  const [newCritGroup, setNewCritGroup] = useState("");
  const [newCritName, setNewCritName] = useState("");
  const [newCritHint, setNewCritHint] = useState("");
  const [newCritLv0, setNewCritLv0] = useState("");
  const [newCritLv3, setNewCritLv3] = useState("");
  const [newCritLv5, setNewCritLv5] = useState("");

  // Danh sách tiêu chí theo trụ cột
  const [criteriaList, setCriteriaList] = useState<CriterionConfig[]>([]);
  const [critPillar, setCritPillar] = useState("CL");

  // Nhân bản phiên bản
  const [newVerCode, setNewVerCode] = useState("");
  const [newVerName, setNewVerName] = useState("");

  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const fetchConfigData = useCallback(async (pillarCode: string) => {
    const [res, cyclesRes] = await Promise.all([
      fetch("/api/config/framework"),
      fetch("/api/cycles"),
    ]);
    if (!res.ok) return null;
    const d = await res.json();
    const cyclesData = cyclesRes.ok ? await cyclesRes.json() : null;
    let criteria: CriterionConfig[] | null = null;
    if (d.versions && d.versions.length > 0) {
      const ver = d.versions[0];
      const cRes = await fetch(`/api/config/criteria?versionId=${ver.id}&pillar=${pillarCode}`);
      if (cRes.ok) {
        const c = await cRes.json();
        criteria = c.criteria || [];
      }
    }
    return { framework: d, criteria, cycles: (cyclesData?.cycles || []) as CycleSummary[] };
  }, []);

  const applyConfigData = useCallback(
    (payload: Awaited<ReturnType<typeof fetchConfigData>>) => {
      if (!payload) return;
      const { framework: d, criteria, cycles: cycleList } = payload;
      setCycles(cycleList);
      if (d.versions && d.versions.length > 0) {
        setVersions(d.versions);
        const ver = d.versions[0];
        setVersionId(ver.id);
        setVersionName(ver.name);
        setPillars(ver.pillars || []);
        setCVersionId((prev) => prev || String(ver.id));
        if (ver.pillars?.length > 0) {
          setNewCritPillarId((prev) => prev || String(ver.pillars[0].id));
        }
        if (criteria !== null) {
          setCriteriaList(criteria);
        }
      }
      if (d.activeCycle) {
        setCycleId(d.activeCycle.id);
        setApprovalLevels(d.activeCycle.approvalLevels || 2);
        if (d.activeCycle.targetPhases && typeof d.activeCycle.targetPhases === "object") {
          const entries = Object.entries(d.activeCycle.targetPhases as Record<string, number>).map(
            ([year, target]) => ({ year, target: String(target) })
          );
          if (entries.length > 0) setMilestones(entries);
        }
      }
    },
    []
  );

  const loadConfig = useCallback(async () => {
    const payload = await fetchConfigData(critPillar);
    applyConfigData(payload);
  }, [critPillar, fetchConfigData, applyConfigData]);

  useEffect(() => {
    let active = true;
    fetchConfigData(critPillar).then((payload) => {
      if (active) applyConfigData(payload);
    });
    return () => {
      active = false;
    };
  }, [critPillar, fetchConfigData, applyConfigData]);

  const totalActiveWeight = pillars
    .filter((p) => p.isActive)
    .reduce((acc, p) => acc + Number(p.weight || 0), 0);

  const handleSaveWeightsAndTargets = async () => {
    setMsg(null);
    const targetPhases: Record<string, number> = {};
    for (const m of milestones) {
      if (m.year.trim()) targetPhases[m.year.trim()] = Number(m.target || 0);
    }

    const res = await fetch("/api/config/framework", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pillars: pillars.map((p) => ({
          id: p.id,
          weight: Number(p.weight),
          isActive: p.isActive,
        })),
        cycleId,
        targetPhases,
        approvalLevels,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: data.error || "Lưu cấu hình thất bại." });
      return;
    }
    setMsg({ type: "ok", text: "Đã lưu cấu hình trọng số trụ cột và các mốc mục tiêu lộ trình." });
  };

  const handleAddMilestone = () => {
    if (!newMilestoneYear.trim() || !newMilestoneTarget.trim()) return;
    setMilestones((prev) => [
      ...prev.filter((m) => m.year !== newMilestoneYear.trim()),
      { year: newMilestoneYear.trim(), target: newMilestoneTarget.trim() },
    ]);
    setNewMilestoneYear("");
    setNewMilestoneTarget("");
  };

  const handleAddPillar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionId) return;
    setMsg(null);
    const res = await fetch("/api/config/pillars", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        versionId,
        code: newPillarCode,
        name: newPillarName,
        weight: Number(newPillarWeight),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setMsg({ type: "err", text: d.error || "Lỗi thêm trụ cột." });
    setMsg({ type: "ok", text: `Đã thêm trụ cột ${newPillarCode.toUpperCase()}. Hãy điều chỉnh lại tổng trọng số = 100% và bấm Lưu cấu hình.` });
    setNewPillarCode("");
    setNewPillarName("");
    setNewPillarWeight("0");
    loadConfig();
  };

  const handleAddCriterion = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/config/criteria", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pillarId: Number(newCritPillarId),
        code: newCritCode,
        groupName: newCritGroup,
        name: newCritName,
        evidenceHint: newCritHint,
        level0Desc: newCritLv0,
        level3Desc: newCritLv3,
        level5Desc: newCritLv5,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setMsg({ type: "err", text: d.error || "Lỗi thêm tiêu chí." });
    setMsg({ type: "ok", text: `Đã thêm tiêu chí ${newCritCode.toUpperCase()} và tự động đưa vào đợt đánh giá đang mở.` });
    setNewCritCode("");
    setNewCritGroup("");
    setNewCritName("");
    setNewCritHint("");
    setNewCritLv0("");
    setNewCritLv3("");
    setNewCritLv5("");
    loadConfig();
  };

  const handleToggleCriterion = async (c: CriterionConfig) => {
    const res = await fetch("/api/config/criteria", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, isActive: !c.isActive }),
    });
    if (res.ok) {
      setCriteriaList((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, isActive: !c.isActive } : item))
      );
    }
  };

  const handleCloneVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!versionId || !newVerCode.trim() || !newVerName.trim()) return;
    setMsg(null);
    const res = await fetch("/api/config/versions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sourceVersionId: versionId,
        newCode: newVerCode,
        newName: newVerName,
      }),
    });
    const d = await res.json();
    if (!res.ok) return setMsg({ type: "err", text: d.error || "Lỗi nhân bản phiên bản." });
    setMsg({ type: "ok", text: `Đã tạo phiên bản bộ tiêu chí mới: ${newVerCode}` });
    setNewVerCode("");
    setNewVerName("");
    loadConfig();
  };

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/cycles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: cCode,
        name: cName,
        scope: cScope,
        versionId: Number(cVersionId || versionId),
      }),
    });
    const d = await res.json();
    if (!res.ok) return setMsg({ type: "err", text: d.error || "Lỗi khởi tạo đợt đánh giá." });
    setMsg({ type: "ok", text: `Đã khởi tạo đợt đánh giá mới: ${cCode}.` });
    setCCode("");
    setCName("");
    loadConfig();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Cấu hình Đợt Đánh giá, Trụ cột & Bộ Chỉ tiêu
            </h1>
            <p className="text-sm text-slate-500">
              Phiên bản hiện hành: <strong>{versionName || "—"}</strong>
            </p>
          </div>
          <button
            onClick={handleSaveWeightsAndTargets}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" /> Lưu Trọng số & Mốc Mục tiêu
          </button>
        </div>

        {msg && (
          <div
            className={`p-3 rounded-lg text-sm ${
              msg.type === "err"
                ? "bg-red-50 text-red-700 border border-red-200"
                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
            }`}
          >
            {msg.text}
          </div>
        )}

        {/* 0. Khởi tạo & Danh sách Đợt Đánh giá */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <CalendarPlus className="w-4 h-4 text-emerald-600" />
            Khởi tạo Đợt Đánh giá Mới
          </h2>
          <form onSubmit={handleCreateCycle} className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mã đợt *</label>
              <input
                type="text"
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="VD: DBI-2027-Q2"
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Tên đợt đánh giá *</label>
              <input
                type="text"
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                placeholder="VD: Đánh giá định kỳ Q2/2027"
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phạm vi</label>
              <input
                type="text"
                value={cScope}
                onChange={(e) => setCScope(e.target.value)}
                placeholder="Toàn công ty"
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Phiên bản tiêu chí</label>
              <select
                value={cVersionId}
                onChange={(e) => setCVersionId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.code}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium cursor-pointer"
            >
              + Mở đợt mới
            </button>
          </form>

          {cycles.length > 0 && (
            <div className="overflow-x-auto pt-2 border-t border-slate-100">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Mã đợt</th>
                    <th className="py-2 px-3">Tên đợt đánh giá</th>
                    <th className="py-2 px-3">Phạm vi</th>
                    <th className="py-2 px-3">Phiên bản</th>
                    <th className="py-2 px-3 text-center">Số tiêu chí</th>
                    <th className="py-2 px-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cycles.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-bold text-blue-700">{c.code}</td>
                      <td className="py-2 px-3 font-medium text-slate-800">{c.name}</td>
                      <td className="py-2 px-3 text-slate-600">{c.scope}</td>
                      <td className="py-2 px-3 text-slate-600">{c.version.code}</td>
                      <td className="py-2 px-3 text-center font-semibold">{c._count.assessments}</td>
                      <td className="py-2 px-3">
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 1. Mốc Mục tiêu Lộ trình Động & Cấu hình Số cấp Phê duyệt */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-600" />
              Cấu hình Quy trình Duyệt & Các Mốc Mục tiêu Lộ trình
            </h2>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-slate-700">Số cấp phê duyệt:</label>
              <select
                value={approvalLevels}
                onChange={(e) => setApprovalLevels(Number(e.target.value))}
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-medium bg-blue-50 text-blue-900"
              >
                <option value={1}>1 cấp (Cấp 1 chốt điểm trực tiếp)</option>
                <option value={2}>2 cấp (Cấp 1 duyệt chuyển → Cấp 2 chốt điểm)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {milestones.map((m, idx) => (
              <div
                key={m.year}
                className="flex items-center gap-2 p-3 rounded-lg border border-slate-200 bg-slate-50"
              >
                <div className="flex-1">
                  <div className="text-xs font-bold text-slate-700">Mốc năm / giai đoạn: {m.year}</div>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={5}
                    value={m.target}
                    onChange={(e) => {
                      const next = [...milestones];
                      next[idx].target = e.target.value;
                      setMilestones(next);
                    }}
                    className="mt-1 w-full border border-slate-300 rounded px-2.5 py-1 text-sm bg-white"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setMilestones((prev) => prev.filter((x) => x.year !== m.year))}
                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  title="Xóa mốc"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-2 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Tên mốc / Năm mới
              </label>
              <input
                type="text"
                value={newMilestoneYear}
                onChange={(e) => setNewMilestoneYear(e.target.value)}
                placeholder="VD: 2028 hoặc Q4-2026"
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Điểm mục tiêu (0 - 5.0)
              </label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={5}
                value={newMilestoneTarget}
                onChange={(e) => setNewMilestoneTarget(e.target.value)}
                placeholder="VD: 3.6"
                className="border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={handleAddMilestone}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-sm font-medium flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm mốc lộ trình
            </button>
          </div>
        </div>

        {/* 2. Trụ cột & Thêm Trụ cột mới */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-4 overflow-x-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Danh mục Trụ cột & Trọng số ({pillars.length} trụ cột)
            </h2>
            <span
              className={`text-sm font-bold ${
                Math.abs(totalActiveWeight - 100) < 0.01 ? "text-emerald-700" : "text-rose-600"
              }`}
            >
              Tổng trọng số đang bật: {totalActiveWeight}% (Yêu cầu: 100%)
            </span>
          </div>

          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Áp dụng</th>
                <th className="py-2.5 px-3">Mã</th>
                <th className="py-2.5 px-3">Tên trụ cột</th>
                <th className="py-2.5 px-3 text-center">Số tiêu chí</th>
                <th className="py-2.5 px-3 text-right">Trọng số (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pillars.map((p, idx) => (
                <tr key={p.id}>
                  <td className="py-2 px-3">
                    <input
                      type="checkbox"
                      checked={p.isActive}
                      onChange={(e) => {
                        const next = [...pillars];
                        next[idx].isActive = e.target.checked;
                        setPillars(next);
                      }}
                    />
                  </td>
                  <td className="py-2 px-3 font-bold text-blue-700">{p.code}</td>
                  <td className="py-2 px-3 font-medium text-slate-800">{p.name}</td>
                  <td className="py-2 px-3 text-center text-slate-600">{p._count.criteria}</td>
                  <td className="py-2 px-3 text-right">
                    <input
                      type="number"
                      step="0.5"
                      min={0}
                      max={100}
                      value={p.weight}
                      onChange={(e) => {
                        const next = [...pillars];
                        next[idx].weight = Number(e.target.value);
                        setPillars(next);
                      }}
                      className="w-24 text-right border border-slate-300 rounded px-2 py-1 text-sm"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <form
            onSubmit={handleAddPillar}
            className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end pt-3 border-t border-slate-100"
          >
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mã trụ cột mới *</label>
              <input
                type="text"
                value={newPillarCode}
                onChange={(e) => setNewPillarCode(e.target.value)}
                placeholder="VD: AI"
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Tên trụ cột mới *</label>
              <input
                type="text"
                value={newPillarName}
                onChange={(e) => setNewPillarName(e.target.value)}
                placeholder="VD: Trí tuệ nhân tạo & Tự động hóa"
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Trọng số (%)</label>
              <input
                type="number"
                step="0.5"
                value={newPillarWeight}
                onChange={(e) => setNewPillarWeight(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Thêm Trụ cột
            </button>
          </form>
        </div>

        {/* 3. Thêm Chỉ tiêu / Tiêu chí mới cho từng trụ cột */}
        <form
          onSubmit={handleAddCriterion}
          className="bg-white p-5 rounded-xl border border-slate-200 space-y-3"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Thêm Chỉ tiêu / Tiêu chí mới cho Trụ cột
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Thuộc Trụ cột *</label>
              <select
                value={newCritPillarId}
                onChange={(e) => setNewCritPillarId(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
              >
                {pillars.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} - {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mã tiêu chí *</label>
              <input
                type="text"
                value={newCritCode}
                onChange={(e) => setNewCritCode(e.target.value)}
                placeholder="VD: CL025"
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1">Nhóm tiêu chí</label>
              <input
                type="text"
                value={newCritGroup}
                onChange={(e) => setNewCritGroup(e.target.value)}
                placeholder="VD: Quản trị chiến lược"
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Nội dung tiêu chí *</label>
              <input
                type="text"
                value={newCritName}
                onChange={(e) => setNewCritName(e.target.value)}
                placeholder="Mô tả yêu cầu của tiêu chí..."
                required
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Bằng chứng gợi ý</label>
              <input
                type="text"
                value={newCritHint}
                onChange={(e) => setNewCritHint(e.target.value)}
                placeholder="VD: Quy trình phê duyệt, báo cáo..."
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={newCritLv0}
              onChange={(e) => setNewCritLv0(e.target.value)}
              placeholder="Mô tả Mức 0 (Chưa có)"
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newCritLv3}
              onChange={(e) => setNewCritLv3(e.target.value)}
              placeholder="Mô tả Mức 3 (Triển khai)"
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
            />
            <input
              type="text"
              value={newCritLv5}
              onChange={(e) => setNewCritLv5(e.target.value)}
              placeholder="Mô tả Mức 5 (Tối ưu)"
              className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Thêm Tiêu chí vào Trụ cột
          </button>
        </form>

        {/* 4. Bật/tắt tiêu chí theo trụ cột */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3 overflow-x-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Danh mục Tiêu chí áp dụng ({criteriaList.length})
            </h2>
            <select
              value={critPillar}
              onChange={(e) => setCritPillar(e.target.value)}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
            >
              {pillars.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} - {p.name}
                </option>
              ))}
            </select>
          </div>
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2 px-3">Áp dụng</th>
                <th className="py-2 px-3">Mã</th>
                <th className="py-2 px-3">Nhóm</th>
                <th className="py-2 px-3">Nội dung tiêu chí</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {criteriaList.map((c) => (
                <tr key={c.id} className={!c.isActive ? "opacity-50 bg-slate-50" : ""}>
                  <td className="py-2 px-3">
                    <input
                      type="checkbox"
                      checked={c.isActive}
                      onChange={() => handleToggleCriterion(c)}
                    />
                  </td>
                  <td className="py-2 px-3 font-bold text-blue-700">{c.code}</td>
                  <td className="py-2 px-3 text-xs text-slate-500">{c.groupName}</td>
                  <td className="py-2 px-3 text-slate-800">{c.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 5. Nhân bản phiên bản */}
        <form
          onSubmit={handleCloneVersion}
          className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Mã phiên bản mới *</label>
            <input
              type="text"
              value={newVerCode}
              onChange={(e) => setNewVerCode(e.target.value)}
              placeholder="VD: v3.0-2027"
              required
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">Tên phiên bản mới *</label>
            <input
              type="text"
              value={newVerName}
              onChange={(e) => setNewVerName(e.target.value)}
              placeholder="VD: Bộ tiêu chí DBI Giai đoạn 2027-2028"
              required
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-sm font-medium cursor-pointer"
          >
            Nhân bản sang giai đoạn mới
          </button>
        </form>
      </div>
    </AppShell>
  );
}
