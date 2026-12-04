"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { ArrowRight } from "lucide-react";

interface PipelineItem {
  id: number;
  status: string;
  selfScore: number | null;
  crossCheckScore: number | null;
  finalScore: number | null;
  criterion: { code: string; name: string; pillar: { code: string; name: string } };
  assignment: {
    assessor?: { fullName: string } | null;
    crossChecker?: { fullName: string } | null;
    reviewer?: { fullName: string } | null;
  };
}

export default function AssessmentsPipelinePage() {
  const [items, setItems] = useState<PipelineItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/assessments")
      .then((r) => r.json())
      .then((d) => {
        setItems(d.assessments || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const countPending = items.filter((i) => ["DRAFT", "RETURNED_ASSESSOR"].includes(i.status)).length;
  const countSubmitted = items.filter((i) =>
    ["SUBMITTED", "CROSS_CHECKED", "REVIEWED", "APPROVAL_L1", "LOCKED"].includes(i.status)
  ).length;
  const countNa = items.filter((i) => ["NA_PENDING", "NA_APPROVED"].includes(i.status)).length;

  const cards = [
    { step: "Chờ / Đang tự đánh giá", count: countPending, href: "/assessments/self", cls: "border-blue-200 bg-blue-50/50 text-blue-800" },
    { step: "Đã hoàn thành tự đánh giá", count: countSubmitted, href: "/assessments/self", cls: "border-emerald-200 bg-emerald-50/50 text-emerald-800" },
    { step: "Đề xuất N/A", count: countNa, href: "/assessments/self", cls: "border-amber-200 bg-amber-50/50 text-amber-800" },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tiến độ Tự đánh giá Nội bộ
          </h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {cards.map((c) => (
            <Link
              key={c.step}
              href={c.href}
              className={`p-4 rounded-xl border ${c.cls} hover:shadow-sm transition-shadow flex flex-col justify-between`}
            >
              <div className="text-xs font-bold uppercase">{c.step}</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-2xl font-bold">{c.count}</span>
                <span className="text-xs flex items-center gap-1 font-medium">
                  Mở bước <ArrowRight className="w-3 h-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-slate-500">Đang tải tiến độ...</div>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Mã</th>
                  <th className="py-3 px-3">Tiêu chí</th>
                  <th className="py-3 px-3">Người tự chấm</th>
                  <th className="py-3 px-3 text-center">Điểm tự chấm</th>
                  <th className="py-3 px-4">Trạng thái hiện tại</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((i) => (
                  <tr key={i.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-blue-700">{i.criterion.code}</td>
                    <td className="py-2.5 px-3 max-w-md truncate">{i.criterion.name}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {i.assignment.assessor?.fullName || "—"}
                    </td>
                    <td className="py-2.5 px-3 text-center font-bold text-emerald-700">
                      {i.finalScore ?? i.selfScore ?? "—"}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-semibold text-slate-700">
                      {i.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AppShell>
  );
}
