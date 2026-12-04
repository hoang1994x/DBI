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

  const [selfCount, crossCheckCount, reviewCount, approveCount] = await Promise.all([
    prisma.assessment.count({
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
    }),
    prisma.assessment.count({
      where: {
        cycleId: cycle.id,
        status: AssessmentStatus.SUBMITTED,
        assignment: { crossCheckerId: user.id },
      },
    }),
    prisma.assessment.count({
      where: {
        cycleId: cycle.id,
        status: {
          in: [
            AssessmentStatus.CROSS_CHECKED,
            AssessmentStatus.RETURNED_REVIEWER,
            AssessmentStatus.NA_PENDING,
          ],
        },
        assignment: { reviewerId: user.id },
      },
    }),
    prisma.assessment.count({
      where: {
        cycleId: cycle.id,
        ...(cycle.approvalLevels === 1
          ? {
              status: { in: [AssessmentStatus.REVIEWED, AssessmentStatus.NA_PENDING] },
              assignment: { approverL1Id: user.id },
            }
          : {
              OR: [
                {
                  status: { in: [AssessmentStatus.REVIEWED, AssessmentStatus.NA_PENDING] },
                  assignment: { approverL1Id: user.id },
                },
                {
                  status: AssessmentStatus.APPROVAL_L1,
                  assignment: { approverL2Id: user.id },
                },
              ],
            }),
      },
    }),
  ]);

  return NextResponse.json({ selfCount, crossCheckCount, reviewCount, approveCount });
}
