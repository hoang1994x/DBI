"use client";

import React, { useCallback, useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { Plus, Route } from "lucide-react";

interface CapaItem {
  id: number;
  code: string;
  title: string;
  description: string | null;
  actionType: string;
  priority: string;
  status: string;
  kpi: string | null;
  budget: string | null;
  targetDate: string | null;
  criterion: { code: string; name: string; pillar: { code: string } };
  owner?: { fullName: string } | null;
}

export default function RoadmapPage() {
  const [capas, setCapas] = useState<CapaItem[]>([]);
  const [cycleId, setCycleId] = useState<number | null>(null);
  const [criteriaOptions, setCriteriaOptions] = useState<Array<{ id: number; code: string; name: string }>>([]);

  const [title, setTitle] = useState("");
  const [criterionId, setCriterionId] = useState("");
  const [actionType, setActionType] = useState("DATA_FIX");
  const [priority, setPriority] = useState("HIGH");
  const [kpi, setKpi] = useState("");
  const [budget, setBudget] = useState("");

  const fetchRoadmapData = useCallback(async () => {
    const [cRes, aRes] = await Promise.all([
      fetch("/api/capas"),
      fetch("/api/assessments"),
    ]);
    return {
      cData: cRes.ok ? await cRes.json() : null,
      aData: aRes.ok ? await aRes.json() : null,
    };
  }, []);

  const applyRoadmapData = useCallback((data: Awaited<ReturnType<typeof fetchRoadmapData>>) => {
    if (data.cData) {
      setCapas(data.cData.capas || []);
      if (data.cData.cycle) setCycleId(data.cData.cycle.id);
    }
    if (data.aData) {
      const opts = (data.aData.assessments || []).map(
        (x: { criterion: { id: number; code: string; name: string } }) => x.criterion
      );
      setCriteriaOptions(opts);
      if (opts.length > 0) {
        setCriterionId((prev) => prev || String(opts[0].id));
      }
    }
  }, []);

  const load = async () => {
    const data = await fetchRoadmapData();
    applyRoadmapData(data);
  };

  useEffect(() => {
    let active = true;
    fetchRoadmapData().then((data) => {
      if (active) applyRoadmapData(data);
    });
    return () => {
      active = false;
    };
  }, [fetchRoadmapData, applyRoadmapData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cycleId || !criterionId) return;
    const res = await fetch("/api/capas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cycleId,
        criterionId: Number(criterionId),
        title,
        actionType,
        priority,
        kpi,
        budget,
      }),
    });
    if (res.ok) {
      setTitle("");
      setKpi("");
      setBudget("");
      load();
    }
  };

  const updateStatus = async (id: number, status: string) => {
    await fetch("/api/capas", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    load();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Hành động Khắc phục (CAPA) & Lộ trình CĐS
          </h1>
        </div>

        <form
          onSubmit={handleCreate}
          className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tên hành động khắc phục / dự án *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              placeholder="VD: Chuẩn hóa dữ liệu tồn kho ERP..."
              className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Tiêu chí liên quan
            </label>
            <select
              value={criterionId}
              onChange={(e) => setCriterionId(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
            >
              {criteriaOptions.slice(0, 50).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} - {c.name.slice(0, 30)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Loại xử lý</label>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
            >
              <option value="DATA_FIX">Xử lý dữ liệu</option>
              <option value="PROCESS_SOP">Quy trình / SOP</option>
              <option value="SYSTEM_IT">Hệ thống CNTT</option>
              <option value="TRAINING">Đào tạo nhân sự</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Ưu tiên</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
            >
              <option value="CRITICAL">Rất cao (Critical)</option>
              <option value="HIGH">Cao (High)</option>
              <option value="MEDIUM">Trung bình</option>
              <option value="LOW">Thấp</option>
            </select>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Tạo CAPA
          </button>
        </form>

        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Mã CAPA</th>
                <th className="py-3 px-3">Tiêu chí</th>
                <th className="py-3 px-3">Hành động / Dự án cải tiến</th>
                <th className="py-3 px-3">Loại / Ưu tiên</th>
                <th className="py-3 px-3">KPI / Ngân sách</th>
                <th className="py-3 px-4">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {capas.map((cp) => (
                <tr key={cp.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-bold text-blue-700 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <Route className="w-4 h-4 text-slate-400" />
                      {cp.code}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-700">
                    {cp.criterion.code}
                  </td>
                  <td className="py-3 px-3 max-w-md">
                    <div className="font-medium text-slate-900">{cp.title}</div>
                    {cp.description && (
                      <div className="text-xs text-slate-500 mt-0.5">{cp.description}</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-xs">
                    <div className="font-semibold text-slate-700">{cp.actionType}</div>
                    <div className="text-rose-600 font-medium">{cp.priority}</div>
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-600">
                    <div>{cp.kpi || "—"}</div>
                    {cp.budget && <div className="text-slate-400">Ngân sách: {cp.budget}</div>}
                  </td>
                  <td className="py-3 px-4">
                    <select
                      value={cp.status}
                      onChange={(e) => updateStatus(cp.id, e.target.value)}
                      className="border border-slate-300 rounded-lg px-2 py-1 text-xs font-medium"
                    >
                      <option value="PLANNED">Kế hoạch (PLANNED)</option>
                      <option value="IN_PROGRESS">Đang thực hiện</option>
                      <option value="COMPLETED">Hoàn thành</option>
                      <option value="VERIFIED">Đã nghiệm thu</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
