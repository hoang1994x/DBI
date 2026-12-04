import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import {
  averageNumbers,
  extractUserScoreFromLog,
  getActionLabel,
  getLevelDesc,
} from "@/lib/user-evaluation";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> }
) {
  const auth = await requirePermission("results:view_all");
  if (auth.error) return auth.error;

  const { userId } = await context.params;
  const targetUserId = Number(userId);
  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return NextResponse.json({ error: "userId không hợp lệ." }, { status: 400 });
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      username: true,
      email: true,
      fullName: true,
      role: true,
      isActive: true,
      department: { select: { id: true, code: true, name: true } },
    },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "Không tìm thấy nhân sự." }, { status: 404 });
  }

  const sp = req.nextUrl.searchParams;
  const cycleIdParam = sp.get("cycleId");
  const pillarCode = sp.get("pillar") || "ALL";
  const search = sp.get("q")?.trim().toLowerCase() || "";

  const cycle = cycleIdParam
    ? await prisma.assessmentCycle.findUnique({
        where: { id: Number(cycleIdParam) },
        select: { id: true, code: true, name: true, status: true, versionId: true },
      })
    : await prisma.assessmentCycle.findFirst({
        orderBy: { createdAt: "desc" },
        select: { id: true, code: true, name: true, status: true, versionId: true },
      });

  if (!cycle) {
    return NextResponse.json({
      user: targetUser,
      cycle: null,
      pillars: [],
      pillarBreakdown: [],
      stats: null,
      evaluatedItems: [],
      uploadedEvidences: [],
      logs: [],
    });
  }

  const [pillars, assignedCount, userLogs, uploadedEvidences] = await Promise.all([
    prisma.pillar.findMany({
      where: { versionId: cycle.versionId, isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true },
    }),
    prisma.assessment.count({
      where: {
        cycleId: cycle.id,
        criterion: { pillar: { isActive: true } },
        assignment: {
          OR: [
            { assessorId: targetUserId },
            { crossCheckerId: targetUserId },
            { reviewerId: targetUserId },
            { approverL1Id: targetUserId },
            { approverL2Id: targetUserId },
          ],
        },
      },
    }),
    prisma.assessmentLog.findMany({
      where: {
        actorId: targetUserId,
        assessment: {
          cycleId: cycle.id,
          criterion: { pillar: { isActive: true } },
        },
      },
      include: {
        assessment: {
          include: {
            criterion: {
              include: { pillar: { select: { id: true, code: true, name: true, sortOrder: true } } },
            },
            evidences: {
              include: {
                evidence: {
                  include: {
                    uploadedBy: { select: { id: true, fullName: true, role: true } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.evidence.findMany({
      where: { uploadedById: targetUserId },
      include: {
        _count: { select: { assessments: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  // Lấy đánh giá mới nhất của chính nhân sự này trên từng tiêu chí
  const latestByAssessment = new Map<number, (typeof userLogs)[number]>();
  for (const log of userLogs) {
    if (!latestByAssessment.has(log.assessmentId)) {
      latestByAssessment.set(log.assessmentId, log);
    }
  }

  const allEvaluatedItems = Array.from(latestByAssessment.values())
    .map((log) => {
      const a = log.assessment;
      const userScore = extractUserScoreFromLog(log);
      return {
        assessmentId: a.id,
        status: a.status,
        action: log.action,
        actionLabel: getActionLabel(log.action),
        userScore,
        scoreDesc: getLevelDesc(a.criterion, userScore),
        userComment: log.comment,
        naReason: a.naReason,
        evaluatedAt: log.createdAt,
        currentFinalScore: a.finalScore,
        criterion: {
          id: a.criterion.id,
          code: a.criterion.code,
          name: a.criterion.name,
          groupName: a.criterion.groupName,
          sortOrder: a.criterion.sortOrder,
          pillar: a.criterion.pillar,
        },
        evidences: a.evidences.map((e) => e.evidence),
      };
    })
    .sort((a, b) => a.criterion.sortOrder - b.criterion.sortOrder);

  // Tổng hợp điểm của riêng nhân sự này theo từng trụ cột
  const pillarBreakdown = pillars
    .map((p) => {
      const items = allEvaluatedItems.filter((i) => i.criterion.pillar.code === p.code);
      const scores = items
        .filter((i) => i.userScore !== null)
        .map((i) => i.userScore as number);
      return {
        pillarId: p.id,
        pillarCode: p.code,
        pillarName: p.name,
        evaluatedCount: items.length,
        scoredCount: scores.length,
        avgScore: averageNumbers(scores),
      };
    })
    .filter((p) => p.evaluatedCount > 0);

  const filteredItems = allEvaluatedItems.filter((item) => {
    if (pillarCode !== "ALL" && item.criterion.pillar.code !== pillarCode) return false;
    if (
      search &&
      !item.criterion.code.toLowerCase().includes(search) &&
      !item.criterion.name.toLowerCase().includes(search) &&
      !(item.userComment?.toLowerCase().includes(search) ?? false)
    ) {
      return false;
    }
    return true;
  });

  const allScores = allEvaluatedItems
    .filter((i) => i.userScore !== null)
    .map((i) => i.userScore as number);

  return NextResponse.json({
    user: targetUser,
    cycle,
    pillars,
    pillarBreakdown,
    stats: {
      assignedCount,
      evaluatedCount: allEvaluatedItems.length,
      scoredCount: allScores.length,
      avgUserScore: averageNumbers(allScores),
      pillarsEvaluatedCount: pillarBreakdown.length,
      uploadedEvidenceCount: uploadedEvidences.length,
      actionsLogged: userLogs.length,
      lastEvaluatedAt: userLogs[0]?.createdAt || null,
    },
    evaluatedItems: filteredItems,
    uploadedEvidences,
    logs: userLogs.slice(0, 150).map((log) => ({
      id: log.id,
      action: log.action,
      actionLabel: getActionLabel(log.action),
      fromStatus: log.fromStatus,
      toStatus: log.toStatus,
      userScore: extractUserScoreFromLog(log),
      comment: log.comment,
      createdAt: log.createdAt,
      criterion: {
        code: log.assessment.criterion.code,
        name: log.assessment.criterion.name,
      },
    })),
  });
}
