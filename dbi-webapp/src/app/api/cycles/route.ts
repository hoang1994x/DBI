import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, requireAnyPermission } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cycles = await prisma.assessmentCycle.findMany({
    include: {
      version: { select: { id: true, code: true, name: true } },
      _count: { select: { assessments: true, capas: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ cycles });
}

export async function POST(req: NextRequest) {
  const auth = await requireAnyPermission(["config:manage", "admin:users_manage"]);
  if (auth.error) return auth.error;
  const { user } = auth;

  const body = await req.json();
  const {
    code,
    name,
    scope,
    evidencePeriod,
    versionId,
    defaultAssessorId,
    defaultCrossCheckerId,
    defaultReviewerId,
    defaultApproverL1Id,
  } = body;

  if (!code?.trim() || !name?.trim() || !versionId) {
    return NextResponse.json({ error: "Thiếu mã, tên đợt hoặc phiên bản bộ tiêu chí." }, { status: 400 });
  }

  const criteria = await prisma.criterion.findMany({
    where: { pillar: { versionId: Number(versionId) }, isActive: true },
    orderBy: { sortOrder: "asc" },
  });

  if (criteria.length === 0) {
    return NextResponse.json({ error: "Phiên bản bộ tiêu chí không có tiêu chí hoạt động." }, { status: 400 });
  }

  const cycle = await prisma.$transaction(async (tx) => {
    const newCycle = await tx.assessmentCycle.create({
      data: {
        code: code.trim(),
        name: name.trim(),
        scope: scope?.trim() || "Toàn công ty",
        evidencePeriod: evidencePeriod?.trim() || null,
        versionId: Number(versionId),
        status: "OPEN",
        targetPhases: { "2027": 3.2, "2030": 4.2 },
        createdById: user.id,
      },
    });

    for (const c of criteria) {
      const assign = await tx.criterionAssignment.create({
        data: {
          cycleId: newCycle.id,
          criterionId: c.id,
          assessorId: defaultAssessorId ? Number(defaultAssessorId) : null,
          crossCheckerId: defaultCrossCheckerId ? Number(defaultCrossCheckerId) : null,
          reviewerId: defaultReviewerId ? Number(defaultReviewerId) : null,
          approverL1Id: defaultApproverL1Id ? Number(defaultApproverL1Id) : null,
        },
      });
      await tx.assessment.create({
        data: {
          assignmentId: assign.id,
          cycleId: newCycle.id,
          criterionId: c.id,
          applicableScope: scope?.trim() || "Toàn công ty",
          target2027: 3,
          target2030: 4,
        },
      });
    }

    return newCycle;
  });

  return NextResponse.json({ cycle }, { status: 201 });
}
