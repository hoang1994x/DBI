import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export function getMaturityLevel(score: number | null): string {
  if (score === null) return "Chưa đủ dữ liệu";
  if (score < 1) return "Level 0 - Chưa hình thành";
  if (score < 2) return "Level 1 - Khởi động";
  if (score < 3) return "Level 2 - Thử nghiệm";
  if (score < 4) return "Level 3 - Triển khai";
  if (score < 5) return "Level 4 - Đồng bộ";
  return "Level 5 - Tối ưu";
}

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cycleIdParam = req.nextUrl.searchParams.get("cycleId");
  const cycle = cycleIdParam
    ? await prisma.assessmentCycle.findUnique({
        where: { id: Number(cycleIdParam) },
        include: {
          version: {
            include: {
              pillars: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
            },
          },
        },
      })
    : await prisma.assessmentCycle.findFirst({
        orderBy: { createdAt: "desc" },
        include: {
          version: {
            include: {
              pillars: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
            },
          },
        },
      });

  if (!cycle) {
    return NextResponse.json({ cycle: null, pillars: [], summary: null });
  }

  const assessments = await prisma.assessment.findMany({
    where: {
      cycleId: cycle.id,
      criterion: { pillar: { isActive: true } },
    },
    select: {
      id: true,
      criterionId: true,
      status: true,
      selfScore: true,
      selfScoreWeighted: true,
      crossCheckScore: true,
      finalScore: true,
      target2027: true,
      target2030: true,
      criterion: {
        select: {
          id: true,
          code: true,
          name: true,
          pillarId: true,
          pillar: { select: { code: true, weight: true } },
        },
      },
      assignment: {
        select: {
          assessor: {
            select: {
              department: { select: { id: true, code: true, name: true } },
            },
          },
        },
      },
      selfAssessments: {
        select: {
          assessorId: true,
          status: true,
          score: true,
          assessor: {
            select: {
              id: true,
              username: true,
              fullName: true,
              department: { select: { name: true } },
            },
          },
        },
      },
    },
  });

  const statusCounts: Record<string, number> = {};
  for (const a of assessments) {
    statusCounts[a.status] = (statusCounts[a.status] || 0) + 1;
  }

  // Tính điểm theo từng trụ cột
  const pillarStats = cycle.version.pillars.map((p) => {
    const items = assessments.filter((a) => a.criterion.pillarId === p.id);
    const lockedItems = items.filter((a) => a.status === "LOCKED" && a.finalScore !== null);
    const naApprovedItems = items.filter((a) => a.status === "NA_APPROVED");
    const applicableCount = items.length - naApprovedItems.length;

    const avgFinal =
      lockedItems.length > 0
        ? lockedItems.reduce((acc, cur) => acc + (cur.finalScore ?? 0), 0) / lockedItems.length
        : null;

    const selfScored = items.filter(
      (a) => a.selfScoreWeighted !== null || a.selfScore !== null
    );
    const avgSelf =
      selfScored.length > 0
        ? selfScored.reduce(
            (acc, cur) => acc + (cur.selfScoreWeighted ?? cur.selfScore ?? 0),
            0
          ) / selfScored.length
        : null;

    const target2027Items = items.filter((a) => a.target2027 !== null && a.status !== "NA_APPROVED");
    const avgTarget2027 =
      target2027Items.length > 0
        ? target2027Items.reduce((acc, cur) => acc + (cur.target2027 ?? 0), 0) / target2027Items.length
        : null;

    const target2030Items = items.filter((a) => a.target2030 !== null && a.status !== "NA_APPROVED");
    const avgTarget2030 =
      target2030Items.length > 0
        ? target2030Items.reduce((acc, cur) => acc + (cur.target2030 ?? 0), 0) / target2030Items.length
        : null;

    // Thống kê nhân sự được giao theo từng Trụ cột
    const userMap = new Map<
      number,
      {
        id: number;
        username: string;
        fullName: string;
        departmentName: string | null;
        assignedCriteria: number;
        completedCriteria: number;
        draftScoredCriteria: number;
      }
    >();

    for (const a of items) {
      for (const s of a.selfAssessments) {
        const cur = userMap.get(s.assessorId) || {
          id: s.assessor.id,
          username: s.assessor.username,
          fullName: s.assessor.fullName,
          departmentName: s.assessor.department?.name || null,
          assignedCriteria: 0,
          completedCriteria: 0,
          draftScoredCriteria: 0,
        };
        cur.assignedCriteria++;
        if (s.status === "SUBMITTED" || s.status === "PROPOSED_NA") {
          cur.completedCriteria++;
        } else if (s.score !== null) {
          cur.draftScoredCriteria++;
        }
        userMap.set(s.assessorId, cur);
      }
    }

    let completedUsersCount = 0;
    let inProgressUsersCount = 0;
    let notStartedUsersCount = 0;
    const pendingUsers: Array<{
      id: number;
      username: string;
      fullName: string;
      departmentName: string | null;
      assignedCriteria: number;
      completedCriteria: number;
      draftScoredCriteria: number;
      state: "NOT_STARTED" | "IN_PROGRESS";
    }> = [];

    for (const u of userMap.values()) {
      if (u.completedCriteria >= u.assignedCriteria) {
        completedUsersCount++;
      } else if (u.completedCriteria > 0 || u.draftScoredCriteria > 0) {
        inProgressUsersCount++;
        pendingUsers.push({ ...u, state: "IN_PROGRESS" });
      } else {
        notStartedUsersCount++;
        pendingUsers.push({ ...u, state: "NOT_STARTED" });
      }
    }

    pendingUsers.sort((a, b) => {
      if (a.state !== b.state) return a.state === "NOT_STARTED" ? -1 : 1;
      return a.fullName.localeCompare(b.fullName, "vi");
    });

    return {
      id: p.id,
      code: p.code,
      name: p.name,
      weight: p.weight,
      totalCriteria: items.length,
      applicableCount,
      lockedCount: lockedItems.length,
      naCount: naApprovedItems.length,
      avgSelf: avgSelf !== null ? Number(avgSelf.toFixed(2)) : null,
      avgFinal: avgFinal !== null ? Number(avgFinal.toFixed(2)) : null,
      avgTarget2027: avgTarget2027 !== null ? Number(avgTarget2027.toFixed(2)) : null,
      avgTarget2030: avgTarget2030 !== null ? Number(avgTarget2030.toFixed(2)) : null,
      assignedUsersCount: userMap.size,
      completedUsersCount,
      inProgressUsersCount,
      notStartedUsersCount,
      pendingUsersCount: inProgressUsersCount + notStartedUsersCount,
      pendingUsers,
    };
  });

  // Tính điểm DBI tổng hợp gia quyền (chuẩn hóa trọng số nếu toàn bộ trụ cột N/A)
  const activePillars = pillarStats.filter((p) => p.applicableCount > 0 && p.avgFinal !== null);
  const activeWeightSum = activePillars.reduce((acc, p) => acc + p.weight, 0);
  const dbiOfficial =
    activeWeightSum > 0 && assessments.every((a) => a.status === "LOCKED" || a.status === "NA_APPROVED")
      ? Number(
          (
            activePillars.reduce((acc, p) => acc + (p.avgFinal ?? 0) * p.weight, 0) /
            activeWeightSum
          ).toFixed(2)
        )
      : null;

  const provisionalPillars = pillarStats.filter(
    (p) => p.applicableCount > 0 && (p.avgFinal ?? p.avgSelf) !== null
  );
  const provisionalWeightSum = provisionalPillars.reduce((acc, p) => acc + p.weight, 0);
  const dbiProvisional =
    provisionalWeightSum > 0
      ? Number(
          (
            provisionalPillars.reduce(
              (acc, p) => acc + ((p.avgFinal ?? p.avgSelf ?? 0) * p.weight),
              0
            ) / provisionalWeightSum
          ).toFixed(2)
        )
      : null;

  const capaCount = await prisma.capaAction.count({ where: { cycleId: cycle.id } });
  const openCapaCount = await prisma.capaAction.count({
    where: { cycleId: cycle.id, status: { in: ["PLANNED", "IN_PROGRESS"] } },
  });

  // Heatmap Phòng ban x Trụ cột
  const deptMap = new Map<string, { code: string; name: string; scores: Record<string, number[]> }>();
  for (const a of assessments) {
    const dept = a.assignment.assessor?.department;
    if (!dept) continue;
    const score = a.finalScore ?? a.crossCheckScore ?? a.selfScore;
    if (score === null) continue;
    if (!deptMap.has(dept.code)) {
      deptMap.set(dept.code, { code: dept.code, name: dept.name, scores: {} });
    }
    const entry = deptMap.get(dept.code)!;
    const pCode = a.criterion.pillar.code;
    if (!entry.scores[pCode]) entry.scores[pCode] = [];
    entry.scores[pCode].push(score);
  }

  const heatmap = Array.from(deptMap.values()).map((d) => {
    const pillarAvgs: Record<string, number | null> = {};
    for (const p of cycle.version.pillars) {
      const arr = d.scores[p.code];
      pillarAvgs[p.code] =
        arr && arr.length > 0
          ? Number((arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(1))
          : null;
    }
    return { code: d.code, name: d.name, pillarAvgs };
  });

  // Top Gap Priority (Gap 2027 * Trọng số trụ cột)
  const topGaps = assessments
    .filter((a) => a.status !== "NA_APPROVED" && (a.finalScore !== null || a.selfScore !== null))
    .map((a) => {
      const current = a.finalScore ?? a.selfScore ?? 0;
      const target = a.target2027 ?? 3;
      const gap = Math.max(0, target - current);
      const priorityScore = Number((gap * a.criterion.pillar.weight).toFixed(1));
      return {
        assessmentId: a.id,
        criterionId: a.criterion.id,
        code: a.criterion.code,
        name: a.criterion.name,
        pillarCode: a.criterion.pillar.code,
        pillarWeight: a.criterion.pillar.weight,
        currentScore: current,
        target2027: target,
        gap,
        priorityScore,
      };
    })
    .filter((x) => x.gap > 0)
    .sort((a, b) => b.priorityScore - a.priorityScore)
    .slice(0, 8);

  return NextResponse.json({
    cycle: {
      id: cycle.id,
      code: cycle.code,
      name: cycle.name,
      scope: cycle.scope,
      status: cycle.status,
      evidencePeriod: cycle.evidencePeriod,
      targetPhases: cycle.targetPhases,
    },
    summary: {
      totalCriteria: assessments.length,
      lockedCount: statusCounts["LOCKED"] || 0,
      naApprovedCount: statusCounts["NA_APPROVED"] || 0,
      inProgressCount:
        assessments.length - (statusCounts["LOCKED"] || 0) - (statusCounts["NA_APPROVED"] || 0),
      dbiOfficial,
      dbiProvisional,
      maturityLevel: getMaturityLevel(dbiOfficial ?? dbiProvisional),
      capaCount,
      openCapaCount,
      statusCounts,
    },
    pillars: pillarStats,
    heatmap,
    topGaps,
  });
}
