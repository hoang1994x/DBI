import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAnyPermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requireAnyPermission(["admin:users_manage", "results:view_all"]);
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const cycleIdParam = sp.get("cycleId");
  const pillarCode = sp.get("pillar") || "ALL";
  const q = sp.get("q")?.trim() || "";

  const cycle = cycleIdParam
    ? await prisma.assessmentCycle.findUnique({ where: { id: Number(cycleIdParam) } })
    : await prisma.assessmentCycle.findFirst({ orderBy: { createdAt: "desc" } });

  if (!cycle) {
    return NextResponse.json({ cycleId: null, items: [] });
  }

  const pillarCodes =
    pillarCode && pillarCode !== "ALL"
      ? pillarCode
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const whereClause: Record<string, unknown> = {
    cycleId: cycle.id,
    criterion: {
      pillar: {
        isActive: true,
        ...(pillarCodes.length > 0 ? { code: { in: pillarCodes } } : {}),
      },
    },
  };

  if (q) {
    whereClause.OR = [
      { criterion: { code: { contains: q } } },
      { criterion: { name: { contains: q } } },
      { criterion: { groupName: { contains: q } } },
    ];
  }

  const assessments = await prisma.assessment.findMany({
    where: whereClause,
    include: {
      criterion: {
        select: {
          id: true,
          code: true,
          name: true,
          groupName: true,
          sortOrder: true,
          pillar: { select: { id: true, code: true, name: true } },
        },
      },
      assignment: {
        include: {
          crossChecker: { select: { id: true, fullName: true } },
          reviewer: { select: { id: true, fullName: true } },
          approverL1: { select: { id: true, fullName: true } },
          approverL2: { select: { id: true, fullName: true } },
        },
      },
      selfAssessments: {
        include: {
          assessor: { select: { id: true, username: true, fullName: true } },
        },
        orderBy: { id: "asc" },
      },
    },
    orderBy: { criterion: { sortOrder: "asc" } },
  });

  return NextResponse.json({
    cycleId: cycle.id,
    items: assessments.map((a) => ({
      assessmentId: a.id,
      criterionId: a.criterion.id,
      code: a.criterion.code,
      name: a.criterion.name,
      groupName: a.criterion.groupName,
      pillarCode: a.criterion.pillar.code,
      pillarName: a.criterion.pillar.name,
      status: a.status,
      selfAssessors: a.selfAssessments.map((s) => ({
        userId: s.assessorId,
        fullName: s.assessor.fullName,
        username: s.assessor.username,
        weight: s.weight,
        status: s.status,
        score: s.score,
      })),
      crossChecker: a.assignment.crossChecker,
      reviewer: a.assignment.reviewer,
      approverL1: a.assignment.approverL1,
      approverL2: a.assignment.approverL2,
    })),
  });
}
