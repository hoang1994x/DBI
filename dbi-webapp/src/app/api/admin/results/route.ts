import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { averageNumbers, extractUserScoreFromLog } from "@/lib/user-evaluation";

export async function GET(req: NextRequest) {
  const auth = await requirePermission("results:view_all");
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const cycleIdParam = sp.get("cycleId");
  const departmentIdParam = sp.get("departmentId");
  const roleParam = sp.get("role");
  const search = sp.get("q")?.trim().toLowerCase() || "";

  const [cycles, departments] = await Promise.all([
    prisma.assessmentCycle.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, code: true, name: true, status: true, versionId: true },
    }),
    prisma.department.findMany({
      orderBy: { id: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const activeCycle = cycleIdParam
    ? cycles.find((c) => c.id === Number(cycleIdParam)) || null
    : cycles[0] || null;

  if (!activeCycle) {
    return NextResponse.json({
      cycles,
      activeCycle: null,
      departments,
      users: [],
    });
  }

  const userWhere: Record<string, unknown> = {};
  if (departmentIdParam && departmentIdParam !== "ALL") {
    userWhere.departmentId = Number(departmentIdParam);
  }
  if (roleParam && roleParam !== "ALL") {
    userWhere.role = roleParam as UserRole;
  }

  const [users, assessments, evidenceCounts, cycleLogs] = await Promise.all([
    prisma.user.findMany({
      where: userWhere,
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        department: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ role: "asc" }, { id: "asc" }],
    }),
    prisma.assessment.findMany({
      where: {
        cycleId: activeCycle.id,
        criterion: { pillar: { isActive: true } },
      },
      select: {
        id: true,
        assignment: {
          select: {
            assessorId: true,
            crossCheckerId: true,
            reviewerId: true,
            approverL1Id: true,
            approverL2Id: true,
          },
        },
      },
    }),
    prisma.evidence.groupBy({
      by: ["uploadedById"],
      _count: { id: true },
    }),
    prisma.assessmentLog.findMany({
      where: {
        assessment: {
          cycleId: activeCycle.id,
          criterion: { pillar: { isActive: true } },
        },
      },
      select: {
        actorId: true,
        assessmentId: true,
        action: true,
        newSelfScore: true,
        newCrossScore: true,
        newFinalScore: true,
        createdAt: true,
        assessment: {
          select: {
            criterion: { select: { pillar: { select: { code: true } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const evMap = new Map<number, number>();
  for (const e of evidenceCounts) {
    evMap.set(e.uploadedById, e._count.id);
  }

  // Nhóm log mới nhất theo từng (actorId, assessmentId) để phản ánh đúng kết quả nhân sự đó đánh giá
  const userLatestByAssessment = new Map<
    number,
    Map<
      number,
      {
        action: string;
        score: number | null;
        pillarCode: string;
        createdAt: Date;
      }
    >
  >();
  const userActionCount = new Map<number, number>();

  for (const log of cycleLogs) {
    userActionCount.set(log.actorId, (userActionCount.get(log.actorId) || 0) + 1);
    let inner = userLatestByAssessment.get(log.actorId);
    if (!inner) {
      inner = new Map();
      userLatestByAssessment.set(log.actorId, inner);
    }
    if (!inner.has(log.assessmentId)) {
      inner.set(log.assessmentId, {
        action: log.action,
        score: extractUserScoreFromLog(log),
        pillarCode: log.assessment.criterion.pillar.code,
        createdAt: log.createdAt,
      });
    }
  }

  const filteredUsers = search
    ? users.filter(
        (u) =>
          u.fullName.toLowerCase().includes(search) ||
          u.username.toLowerCase().includes(search) ||
          (u.department?.name.toLowerCase().includes(search) ?? false)
      )
    : users;

  const summaryRows = filteredUsers.map((u) => {
    const assignedCount = assessments.filter((a) => {
      const asg = a.assignment;
      return (
        asg.assessorId === u.id ||
        asg.crossCheckerId === u.id ||
        asg.reviewerId === u.id ||
        asg.approverL1Id === u.id ||
        asg.approverL2Id === u.id
      );
    }).length;

    const evaluatedMap = userLatestByAssessment.get(u.id);
    const evaluatedEntries = evaluatedMap ? Array.from(evaluatedMap.values()) : [];
    const evaluatedCount = evaluatedEntries.length;
    const scores = evaluatedEntries
      .filter((e) => e.score !== null)
      .map((e) => e.score as number);
    const pillarCodes = Array.from(new Set(evaluatedEntries.map((e) => e.pillarCode)));
    const lastEvaluatedAt =
      evaluatedEntries.length > 0
        ? evaluatedEntries.reduce((max, cur) =>
            cur.createdAt > max ? cur.createdAt : max
          , evaluatedEntries[0].createdAt)
        : null;

    const completionRate =
      assignedCount > 0 ? Math.min(100, Math.round((evaluatedCount / assignedCount) * 100)) : 0;

    return {
      ...u,
      assignedCount,
      evaluatedCount,
      completionRate,
      avgUserScore: averageNumbers(scores),
      scoredCount: scores.length,
      pillarCodes,
      uploadedEvidenceCount: evMap.get(u.id) || 0,
      actionsCount: userActionCount.get(u.id) || 0,
      lastEvaluatedAt,
    };
  });

  return NextResponse.json({
    cycles,
    activeCycle,
    departments,
    users: summaryRows,
  });
}
