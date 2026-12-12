"use client";

import React, { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { loadSessionCached } from "@/lib/session-cache";
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from "recharts";
import { Award, CheckCircle2, Clock, AlertTriangle, Download, Users } from "lucide-react";

interface PendingPillarUser {
  id: number;
  username: string;
  fullName: string;
  departmentName: string | null;
  assignedCriteria: number;
  completedCriteria: number;
  draftScoredCriteria: number;
  state: "NOT_STARTED" | "IN_PROGRESS";
}

interface PillarStat {
  id: number;
  code: string;
  name: string;
  weight: number;
  totalCriteria: number;
  applicableCount: number;
  lockedCount: number;
  naCount: number;
  avgSelf: number | null;
  avgFinal: number | null;
  avgTarget2027: number | null;
  avgTarget2030: number | null;
  assignedUsersCount?: number;
  completedUsersCount?: number;
  inProgressUsersCount?: number;
  notStartedUsersCount?: number;
  pendingUsersCount?: number;
  pendingUsers?: PendingPillarUser[];
}

interface DashboardData {
  cycle: {
    id: number;
    code: string;
    name: string;
    scope: string;
    status: string;
    evidencePeriod: string | null;
    targetPhases?: Record<string, number> | null;
  } | null;
  summary: {
    totalCriteria: number;
    lockedCount: number;
    naApprovedCount: number;
    inProgressCount: number;
    dbiOfficial: number | null;
    dbiProvisional: number | null;
    maturityLevel: string;
    capaCount: number;
    openCapaCount: number;
    statusCounts: Record<string, number>;
  } | null;
  pillars: PillarStat[];
  heatmap?: Array<{
    code: string;
    name: string;
    pillarAvgs: Record<string, number | null>;
  }>;
  topGaps?: Array<{
    assessmentId: number;
    criterionId: number;
    code: string;
    name: string;
    pillarCode: string;
    pillarWeight: number;
    currentScore: number;
    target2027: number;
    gap: number;
    priorityScore: number;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedPendingPillar, setSelectedPendingPillar] = useState<PillarStat | null>(null);

  useEffect(() => {
    let active = true;
    loadSessionCached()
      .then(() => fetch("/api/dashboard"))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        setData(d);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const milestoneEntries =
    data?.cycle?.targetPhases && typeof data.cycle.targetPhases === "object"
      ? Object.entries(data.cycle.targetPhases)
          .filter(([k, v]) => k.trim() !== "" && Number.isFinite(Number(v)))
          .sort(([a], [b]) => a.localeCompare(b))
      : [];

  const radarMilestones =
    milestoneEntries.length > 0
      ? milestoneEntries.map(([year, val]) => ({
          key: `Mục tiêu ${year}`,
          value: Number(val),
        }))
      : [
          { key: "Mục tiêu 2027", value: null as number | null },
          { key: "Mục tiêu 2030", value: null as number | null },
        ];

  const MILESTONE_COLORS = ["#f59e0b", "#10b981", "#8b5cf6", "#ec4899", "#06b6d4"];

  const radarData =
    data?.pillars?.map((p) => {
      const point: Record<string, string | number> = {
        pillar: p.code,
        fullName: p.name,
        "Hiện trạng": p.avgFinal ?? p.avgSelf ?? 0,
      };
      if (milestoneEntries.length > 0) {
        for (const m of radarMilestones) {
          point[m.key] = m.value ?? 0;
        }
      } else {
        point["Mục tiêu 2027"] = p.avgTarget2027 ?? 3;
        point["Mục tiêu 2030"] = p.avgTarget2030 ?? 4;
      }
      return point;
    }) || [];

  return (
    <AppShell>
      {loading ? (
        <div className="text-slate-500">Đang tải dữ liệu tổng hợp...</div>
      ) : !data?.cycle ? (
        <div className="bg-white p-8 rounded-xl border border-slate-200 text-center text-slate-600">
          Chưa có đợt đánh giá nào. Vui lòng tạo đợt đánh giá hoặc chạy seed dữ liệu.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-blue-600">
                Đợt đánh giá: {data.cycle.code} • {data.cycle.scope}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 mt-0.5">
                {data.cycle.name}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/export/excel?cycleId=${data.cycle.id}`}>
                  <Download className="w-3.5 h-3.5" /> Xuất Excel
                </a>
              </Button>
              <Badge variant="success">Trạng thái: {data.cycle.status}</Badge>
            </div>
          </div>

          {/* KPI Cards */}
          {data.summary && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
                    <span>ĐIỂM DBI HIỆN TRẠNG</span>
                    <Award className="w-4 h-4 text-blue-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-3xl font-bold text-foreground">
                      {data.summary.dbiOfficial ?? data.summary.dbiProvisional ?? "—"}
                    </span>
                    <span className="text-xs text-muted-foreground">/ 5.0</span>
                  </div>
                  <div className="mt-1 text-xs font-medium text-blue-700">
                    {data.summary.maturityLevel}
                    {data.summary.dbiOfficial === null && " (Tạm tính)"}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
                    <span>ĐÃ CHỐT / N/A HỢP LỆ</span>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div className="mt-2 text-3xl font-bold text-foreground">
                    {data.summary.lockedCount + data.summary.naApprovedCount}
                    <span className="text-base font-normal text-muted-foreground">
                      {" "}
                      / {data.summary.totalCriteria}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Chốt: {data.summary.lockedCount} • N/A: {data.summary.naApprovedCount}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
                    <span>ĐANG XỬ LÝ / CHỜ DUYỆT</span>
                    <Clock className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="mt-2 text-3xl font-bold text-foreground">
                    {data.summary.inProgressCount}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5">
                  <div className="flex items-center justify-between text-muted-foreground text-xs font-medium">
                    <span>HÀNH ĐỘNG KHẮC PHỤC (CAPA)</span>
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                  </div>
                  <div className="mt-2 text-3xl font-bold text-foreground">
                    {data.summary.openCapaCount}
                    <span className="text-base font-normal text-muted-foreground">
                      {" "}
                      / {data.summary.capaCount}
                    </span>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Radar Chart & Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="text-base">
                  Biểu đồ Radar {data.pillars.length} Trụ cột Chuyển đổi số
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData}>
                    <PolarGrid />
                    <PolarAngleAxis dataKey="pillar" tick={{ fontSize: 12 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 5]} tick={{ fontSize: 10 }} />
                    <Radar
                      name="Hiện trạng"
                      dataKey="Hiện trạng"
                      stroke="#2563eb"
                      fill="#2563eb"
                      fillOpacity={0.35}
                    />
                    {radarMilestones.map((m, idx) => {
                      const color = MILESTONE_COLORS[idx % MILESTONE_COLORS.length];
                      return (
                        <Radar
                          key={m.key}
                          name={m.key}
                          dataKey={m.key}
                          stroke={color}
                          fill={color}
                          fillOpacity={idx === 0 ? 0.1 : 0.05}
                        />
                      );
                    })}
                    <Tooltip />
                    <Legend />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
              </CardContent>
            </Card>

            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">
                  Chi tiết Điểm & Trọng số theo {data.pillars.length} Trụ cột
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Trụ cột</TableHead>
                      <TableHead className="text-right">Trọng số</TableHead>
                      <TableHead className="text-right">Tiến độ chốt</TableHead>
                      <TableHead className="text-right">Tự chấm</TableHead>
                      <TableHead className="text-right">Điểm chốt</TableHead>
                      <TableHead className="text-right">MT 2027</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.pillars.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="py-2.5 font-medium text-foreground">
                          <span className="inline-block w-11 text-xs font-bold text-blue-700">
                            {p.code}
                          </span>
                          {p.name}
                        </TableCell>
                        <TableCell className="py-2.5 text-right text-muted-foreground">
                          {p.weight}%
                        </TableCell>
                        <TableCell className="py-2.5 text-right text-muted-foreground">
                          {p.lockedCount}/{p.applicableCount}
                        </TableCell>
                        <TableCell className="py-2.5 text-right font-medium">
                          {p.avgSelf ?? "—"}
                        </TableCell>
                        <TableCell className="py-2.5 text-right font-bold text-blue-700">
                          {p.avgFinal ?? "—"}
                        </TableCell>
                        <TableCell className="py-2.5 text-right text-emerald-700">
                          {p.avgTarget2027 ?? "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          {/* Heatmap Đơn vị x Trụ cột */}
          {data.heatmap && data.heatmap.length > 0 && (
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
              <h2 className="text-base font-semibold text-slate-900 mb-3">
                Heatmap Mức độ Trưởng thành theo Đơn vị × {data.pillars.length} Trụ cột
              </h2>
              <table className="w-full text-xs text-center">
                <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3 text-left">Đơn vị / Phòng ban</th>
                    {data.pillars.map((p) => (
                      <th key={p.code} className="py-2.5 px-2">
                        {p.code}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.heatmap.map((dept) => (
                    <tr key={dept.code}>
                      <td className="py-2.5 px-3 text-left font-semibold text-slate-800 whitespace-nowrap">
                        {dept.name}
                      </td>
                      {data.pillars.map((p) => {
                        const val = dept.pillarAvgs[p.code];
                        let cls = "bg-slate-50 text-slate-400";
                        if (val !== null) {
                          if (val < 2) cls = "bg-rose-100 text-rose-800 font-bold";
                          else if (val < 3) cls = "bg-amber-100 text-amber-800 font-bold";
                          else cls = "bg-emerald-100 text-emerald-800 font-bold";
                        }
                        return (
                          <td key={p.code} className="p-1.5">
                            <div className={`py-1.5 rounded ${cls}`}>
                              {val !== null ? val : "—"}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Thống kê Nhân sự được giao nhưng chưa đánh giá theo Trụ cột */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600" />
                  Thống kê Nhân sự Đánh giá theo Trụ cột
                </CardTitle>
                <span className="text-xs text-muted-foreground">
                  Tổng lượt chưa hoàn tất:{" "}
                  <strong className="text-rose-600">
                    {data.pillars.reduce((acc, p) => acc + (p.pendingUsersCount ?? 0), 0)}
                  </strong>
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Trụ cột</TableHead>
                    <TableHead className="text-center">Được giao</TableHead>
                    <TableHead className="text-center">Đã hoàn tất</TableHead>
                    <TableHead className="text-center">Đang làm dở</TableHead>
                    <TableHead className="text-center">Chưa đánh giá</TableHead>
                    <TableHead className="text-right">Danh sách còn thiếu</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.pillars.map((p) => {
                    const pendingCount = p.pendingUsersCount ?? 0;
                    const assignedCount = p.assignedUsersCount ?? 0;
                    return (
                      <TableRow key={`staff-${p.id}`}>
                        <TableCell className="py-2.5 font-medium">
                          <span className="inline-block w-11 text-xs font-bold text-blue-700">
                            {p.code}
                          </span>
                          {p.name}
                        </TableCell>
                        <TableCell className="py-2.5 text-center font-semibold">
                          {assignedCount}
                        </TableCell>
                        <TableCell className="py-2.5 text-center">
                          <Badge variant="success">{p.completedUsersCount ?? 0}</Badge>
                        </TableCell>
                        <TableCell className="py-2.5 text-center">
                          <Badge variant={(p.inProgressUsersCount ?? 0) > 0 ? "warning" : "secondary"}>
                            {p.inProgressUsersCount ?? 0}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 text-center">
                          <Badge
                            variant={(p.notStartedUsersCount ?? 0) > 0 ? "destructive" : "secondary"}
                          >
                            {p.notStartedUsersCount ?? 0}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2.5 text-right">
                          {assignedCount === 0 ? (
                            <span className="text-xs text-muted-foreground italic">Chưa phân công</span>
                          ) : pendingCount === 0 ? (
                            <Badge variant="success">Đã xong 100%</Badge>
                          ) : (
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => setSelectedPendingPillar(p)}
                            >
                              Xem {pendingCount} người chưa xong
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Top Gap Priority */}
          {data.topGaps && data.topGaps.length > 0 && (
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Top Tiêu chí Ưu tiên Khắc phục (Gap 2027 × Trọng số Trụ cột)
                </h2>
                <a
                  href="/roadmap"
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Lập hành động CAPA →
                </a>
              </div>
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Mã</th>
                    <th className="py-2.5 px-3">Trụ cột</th>
                    <th className="py-2.5 px-3">Tiêu chí</th>
                    <th className="py-2.5 px-2 text-center">Hiện trạng</th>
                    <th className="py-2.5 px-2 text-center">MT 2027</th>
                    <th className="py-2.5 px-2 text-center">Gap</th>
                    <th className="py-2.5 px-3 text-right">Điểm Ưu tiên</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.topGaps.map((g) => (
                    <tr key={g.assessmentId} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-bold text-blue-700">{g.code}</td>
                      <td className="py-2 px-3 text-xs text-slate-600">
                        {g.pillarCode} ({g.pillarWeight}%)
                      </td>
                      <td className="py-2 px-3 text-slate-800 max-w-md truncate">{g.name}</td>
                      <td className="py-2 px-2 text-center font-semibold">{g.currentScore}</td>
                      <td className="py-2 px-2 text-center text-emerald-700">{g.target2027}</td>
                      <td className="py-2 px-2 text-center font-bold text-rose-600">-{g.gap}</td>
                      <td className="py-2 px-3 text-right font-bold text-rose-700">
                        {g.priorityScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Dialog
        open={Boolean(selectedPendingPillar)}
        onOpenChange={(open) => {
          if (!open) setSelectedPendingPillar(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-base">
              Nhân sự chưa hoàn tất — {selectedPendingPillar?.code} ({selectedPendingPillar?.name})
            </DialogTitle>
          </DialogHeader>
          {selectedPendingPillar && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="destructive">
                  Chưa đánh giá: {selectedPendingPillar.notStartedUsersCount ?? 0}
                </Badge>
                <Badge variant="warning">
                  Đang làm dở: {selectedPendingPillar.inProgressUsersCount ?? 0}
                </Badge>
                <Badge variant="success">
                  Đã hoàn tất: {selectedPendingPillar.completedUsersCount ?? 0}
                </Badge>
              </div>
              <div className="border border-border rounded-lg overflow-hidden max-h-[55vh] overflow-y-auto">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mã NV</TableHead>
                      <TableHead>Họ và tên</TableHead>
                      <TableHead>Phòng ban</TableHead>
                      <TableHead className="text-center">Tiến độ</TableHead>
                      <TableHead className="text-right">Trạng thái</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(selectedPendingPillar.pendingUsers || []).map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="py-2 font-semibold text-blue-700">
                          {u.username}
                        </TableCell>
                        <TableCell className="py-2 font-medium">{u.fullName}</TableCell>
                        <TableCell className="py-2 text-muted-foreground">
                          {u.departmentName || "—"}
                        </TableCell>
                        <TableCell className="py-2 text-center font-semibold">
                          {u.completedCriteria}/{u.assignedCriteria}
                          {u.draftScoredCriteria > 0 && (
                            <span className="text-muted-foreground font-normal">
                              {" "}
                              (+{u.draftScoredCriteria} nháp)
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="py-2 text-right">
                          <Badge
                            variant={u.state === "NOT_STARTED" ? "destructive" : "warning"}
                          >
                            {u.state === "NOT_STARTED" ? "Chưa đánh giá" : "Đang làm dở"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
