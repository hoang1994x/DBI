import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { AssessmentStatus, SelfEntryStatus } from "@prisma/client";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cycle = await prisma.assessmentCycle.findFirst({
    orderBy: { createdAt: "desc" },
  });

  if (!cycle) {
    return NextResponse.json({ selfCount: 0, crossCheckCount: 0, reviewCount: 0, approveCount: 0 });
  }

  const selfCount = await prisma.assessment.count({
    where: {
      cycleId: cycle.id,
      criterion: { pillar: { isActive: true } },
      status: { in: [AssessmentStatus.DRAFT, AssessmentStatus.RETURNED_ASSESSOR] },
      OR: [
        {
          selfAssessments: {
            some: {
              assessorId: user.id,
              status: { in: [SelfEntryStatus.DRAFT, SelfEntryStatus.RETURNED] },
            },
          },
        },
        {
          selfAssessments: { none: {} },
          assignment: { assessorId: user.id },
        },
      ],
    },
  });

  return NextResponse.json(
    {
      selfCount,
      crossCheckCount: 0,
      reviewCount: 0,
      approveCount: 0,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
