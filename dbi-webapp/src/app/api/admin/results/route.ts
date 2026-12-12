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
  const pillarParam = sp.get("pillar") || "ALL";
  const progressParam = sp.get("progress") || "ALL";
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
      pillars: [],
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

  const [users, pillars, assessments, evidenceCounts, cycleLogs] = await Promise.all([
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
    prisma.pillar.findMany({
      where: { versionId: activeCycle.versionId, isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.assessment.findMany({
      where: {
        cycleId: activeCycle.id,
        criterion: {
          pillar: {
            isActive: true,
            ...(pillarParam !== "ALL" ? { code: pillarParam } : {}),
          },
        },
      },
      select: {
        id: true,
        status: true,
        criterion: { select: { pillar: { select: { code: true } } } },
        assignment: {
          select: {
            assessorId: true,
            crossCheckerId: true,
            reviewerId: true,
            approverL1Id: true,
            approverL2Id: true,
          },
        },
        selfAssessments: {
          select: {
            assessorId: true,
            status: true,
            score: true,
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

  const summaryRows = filteredUsers
    .map((u) => {
      let assignedCount = 0;
      let completedSelfCount = 0;
      let draftScoredCount = 0;
      const assignedPillarSet = new Set<string>();

      for (const a of assessments) {
        const myEntry = a.selfAssessments.find((s) => s.assessorId === u.id);
        const legacyMatch =
          a.selfAssessments.length === 0 && a.assignment.assessorId === u.id;
        if (myEntry || legacyMatch) {
          assignedCount++;
          assignedPillarSet.add(a.criterion.pillar.code);
          if (myEntry) {
            if (myEntry.status === "SUBMITTED" || myEntry.status === "PROPOSED_NA") {
              completedSelfCount++;
            } else if (myEntry.score !== null) {
              draftScoredCount++;
            }
          }
        }
      }

      const evaluatedMap = userLatestByAssessment.get(u.id);
      const evaluatedEntries = evaluatedMap
        ? Array.from(evaluatedMap.values()).filter(
            (e) => pillarParam === "ALL" || e.pillarCode === pillarParam
          )
        : [];
      const evaluatedCount = Math.max(completedSelfCount, evaluatedEntries.length);
      const scores = evaluatedEntries
        .filter((e) => e.score !== null)
        .map((e) => e.score as number);
      const pillarCodes = Array.from(new Set(evaluatedEntries.map((e) => e.pillarCode)));
      const lastEvaluatedAt =
        evaluatedEntries.length > 0
          ? evaluatedEntries.reduce(
              (max, cur) => (cur.createdAt > max ? cur.createdAt : max),
              evaluatedEntries[0].createdAt
            )
          : null;

      const completionRate =
        assignedCount > 0 ? Math.min(100, Math.round((completedSelfCount / assignedCount) * 100)) : 0;

      const progressStatus: "UNASSIGNED" | "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" =
        assignedCount === 0
          ? "UNASSIGNED"
          : completedSelfCount >= assignedCount
          ? "COMPLETED"
          : completedSelfCount > 0 || draftScoredCount > 0 || evaluatedEntries.length > 0
          ? "IN_PROGRESS"
          : "NOT_STARTED";

      return {
        ...u,
        assignedCount,
        evaluatedCount: assignedCount > 0 ? completedSelfCount : evaluatedCount,
        draftScoredCount,
        completionRate,
        progressStatus,
        avgUserScore: averageNumbers(scores),
        scoredCount: scores.length,
        pillarCodes,
        assignedPillarCodes: Array.from(assignedPillarSet),
        uploadedEvidenceCount: evMap.get(u.id) || 0,
        actionsCount: userActionCount.get(u.id) || 0,
        lastEvaluatedAt,
      };
    })
    .filter((row) => {
      if (pillarParam !== "ALL" && row.assignedCount === 0 && row.evaluatedCount === 0) {
        return false;
      }
      if (progressParam === "NOT_STARTED") return row.progressStatus === "NOT_STARTED";
      if (progressParam === "IN_PROGRESS") return row.progressStatus === "IN_PROGRESS";
      if (progressParam === "COMPLETED") return row.progressStatus === "COMPLETED";
      if (progressParam === "PENDING") {
        return row.progressStatus === "NOT_STARTED" || row.progressStatus === "IN_PROGRESS";
      }
      return true;
    });

  return NextResponse.json({
    cycles,
    activeCycle,
    departments,
    pillars,
    users: summaryRows,
  });
}
