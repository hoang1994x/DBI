"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { History, Award, CheckSquare, GitCompare } from "lucide-react";

interface MyHistoryData {
  user: {
    id: number;
    username: string;
    fullName: string;
    role: string;
    department?: { name: string } | null;
  };
  stats: {
    totalAssigned: number;
    totalActionsLogged: number;
    selfScoredCount: number;
    lockedCount: number;
    avgMySelfScore: number | null;
    avgFinalOnMyItems: number | null;
    adjustedCount: number;
  };
  assignedAssessments: Array<{
    id: number;
    status: string;
    selfScore: number | null;
    crossCheckScore: number | null;
    finalScore: number | null;
    target2027: number | null;
    cycle: { code: string; name: string };
    criterion: { code: string; name: string; pillar: { code: string; name: string } };
  }>;
  logs: Array<{
    id: number;
    action: string;
    actorRole: string;
    fromStatus: string | null;
    toStatus: string | null;
    oldSelfScore: number | null;
    newSelfScore: number | null;
    oldFinalScore: number | null;
    newFinalScore: number | null;
    comment: string | null;
    createdAt: string;
    assessment: {
      cycle: { code: string };
      criterion: { code: string; name: string };
    };
  }>;
}

export default function MyHistoryPage() {
  const [data, setData] = useState<MyHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"results" | "logs">("results");

  useEffect(() => {
    fetch("/api/my-history")
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      {loading ? (
        <div className="text-slate-500">Đang tải lịch sử đánh giá cá nhân...</div>
      ) : !data ? (
        <div className="text-red-600">Không thể tải dữ liệu.</div>
      ) : (
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Lịch sử & Kết quả Đánh giá theo Người đăng nhập
            </h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Tài khoản: <strong>{data.user.fullName}</strong> ({data.user.username}) •{" "}
              {data.user.department?.name || "Toàn công ty"}
            </p>
          </div>

          {/* Stats cards */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>TIÊU CHÍ ĐƯỢC GIAO</span>
                <CheckSquare className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {data.stats.totalAssigned}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Đã chốt: {data.stats.lockedCount}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>ĐIỂM TB TỰ CHẤM</span>
                <Award className="w-4 h-4 text-indigo-600" />
              </div>
              <div className="text-2xl font-bold text-indigo-700 mt-1">
                {data.stats.avgMySelfScore ?? "—"}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Trên {data.stats.selfScoredCount} tiêu chí đã chấm
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>ĐIỂM CHỐT CHÍNH THỨC</span>
                <GitCompare className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">
                {data.stats.avgFinalOnMyItems ?? "—"}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Số tiêu chí bị điều chỉnh: {data.stats.adjustedCount}
              </div>
            </div>

            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
                <span>TỔNG THAO TÁC ĐÃ GHI</span>
                <History className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {data.stats.totalActionsLogged}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Nhật ký kiểm toán bất biến
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-2 border-b border-slate-200">
            <button
              onClick={() => setTab("results")}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                tab === "results"
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Kết quả đánh giá của tôi ({data.assignedAssessments.length})
            </button>
            <button
              onClick={() => setTab("logs")}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
                tab === "logs"
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              Nhật ký thao tác của tôi ({data.logs.length})
            </button>
          </div>

          {tab === "results" ? (
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Đợt</th>
                    <th className="py-3 px-3">Mã</th>
                    <th className="py-3 px-3">Tiêu chí</th>
                    <th className="py-3 px-2 text-center">Tự chấm</th>
                    <th className="py-3 px-2 text-center">Điểm chốt</th>
                    <th className="py-3 px-3">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.assignedAssessments.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {a.cycle.code}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-blue-700">{a.criterion.code}</td>
                      <td className="py-2.5 px-3 text-slate-800 max-w-md truncate">
                        {a.criterion.name}
                      </td>
                      <td className="py-2.5 px-2 text-center font-medium">
                        {a.selfScore ?? "—"}
                      </td>
                      <td className="py-2.5 px-2 text-center font-bold text-emerald-700">
                        {a.finalScore ?? "—"}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-semibold text-slate-700">
                        {a.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
              {data.logs.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-sm">
                  Tài khoản này chưa thực hiện thao tác đánh giá nào.
                </div>
              ) : (
                data.logs.map((lg) => (
                  <div key={lg.id} className="p-4 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-bold text-blue-700">
                          {lg.assessment.criterion.code}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
                          {lg.action}
                        </span>
                        <span className="text-xs text-slate-500">
                          ({lg.fromStatus || "—"} → {lg.toStatus || "—"})
                        </span>
                      </div>
                      <div className="text-xs text-slate-700 mt-1">
                        {lg.assessment.criterion.name}
                      </div>
                      {lg.comment && (
                        <div className="text-xs text-slate-500 italic mt-1">
                          Ghi chú: “{lg.comment}”
                        </div>
                      )}
                    </div>
                    <div className="text-right text-xs text-slate-500">
                      <div>{new Date(lg.createdAt).toLocaleString("vi-VN")}</div>
                      <div className="text-[11px] text-slate-400">Vai trò: {lg.actorRole}</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
