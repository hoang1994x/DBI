import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { AssessmentStatus } from "@prisma/client";
import { computeAggregatedSelfScore } from "@/lib/self-assessment";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const cycleId = sp.get("cycleId") ? Number(sp.get("cycleId")) : undefined;
  const pillarCode = sp.get("pillar") || undefined;
  const statusParam = sp.get("status");
  const mineOnly = sp.get("mine") === "true";
  const stage = sp.get("stage"); // SELF | CROSS_CHECK | REVIEW | APPROVE
  const search = sp.get("q")?.trim() || undefined;

  const cycle = cycleId
    ? await prisma.assessmentCycle.findUnique({ where: { id: cycleId } })
    : await prisma.assessmentCycle.findFirst({ orderBy: { createdAt: "desc" } });

  if (!cycle) {
    return NextResponse.json({ assessments: [], cycle: null, pillars: [] });
  }

  const andConditions: Array<Record<string, unknown>> = [
    { cycleId: cycle.id },
    { criterion: { pillar: { isActive: true } } },
  ];

  if (statusParam) {
    const statuses = statusParam.split(",").filter(Boolean) as AssessmentStatus[];
    andConditions.push({
      status: statuses.length > 1 ? { in: statuses } : statuses[0],
    });
  }

  if (stage) {
    if (stage === "SELF") {
      // Hiển thị toàn bộ tiêu chí được phân công cho nhân sự (cả nháp, đã hoàn tất và N/A) để tự theo dõi & cập nhật
      andConditions.push({
        OR: [
          {
            selfAssessments: {
              some: {
                assessorId: user.id,
              },
            },
          },
          {
            selfAssessments: { none: {} },
            assignment: { assessorId: user.id },
          },
        ],
      });
    } else if (stage === "CROSS_CHECK") {
      andConditions.push({ status: AssessmentStatus.SUBMITTED });
      andConditions.push({ assignment: { crossCheckerId: user.id } });
    } else if (stage === "REVIEW") {
      andConditions.push({
        status: {
          in: [
            AssessmentStatus.CROSS_CHECKED,
            AssessmentStatus.RETURNED_REVIEWER,
            AssessmentStatus.NA_PENDING,
          ],
        },
      });
      andConditions.push({ assignment: { reviewerId: user.id } });
    } else if (stage === "APPROVE") {
      if (cycle.approvalLevels === 1) {
        andConditions.push({
          status: { in: [AssessmentStatus.REVIEWED, AssessmentStatus.NA_PENDING] },
        });
        andConditions.push({ assignment: { approverL1Id: user.id } });
      } else {
        andConditions.push({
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
        });
      }
    }
  }

  if (pillarCode && pillarCode !== "ALL") {
    andConditions.push({
      criterion: { pillar: { isActive: true, code: pillarCode } },
    });
  }

  if (search) {
    andConditions.push({
      OR: [
        { criterion: { code: { contains: search } } },
        { criterion: { name: { contains: search } } },
      ],
    });
  }

  if (mineOnly) {
    andConditions.push({
      OR: [
        { selfAssessments: { some: { assessorId: user.id } } },
        {
          assignment: {
            OR: [
              { assessorId: user.id },
              { crossCheckerId: user.id },
              { reviewerId: user.id },
              { approverL1Id: user.id },
              { approverL2Id: user.id },
            ],
          },
        },
      ],
    });
  }

  const [assessments, pillars] = await Promise.all([
    prisma.assessment.findMany({
      where: { AND: andConditions },
      include: {
        criterion: {
          include: { pillar: true },
        },
        assignment: {
          include: {
            assessor: { select: { id: true, fullName: true, username: true } },
            crossChecker: { select: { id: true, fullName: true, username: true } },
            reviewer: { select: { id: true, fullName: true, username: true } },
            approverL1: { select: { id: true, fullName: true, username: true } },
            approverL2: { select: { id: true, fullName: true, username: true } },
          },
        },
        selfAssessments: {
          include: {
            assessor: {
              select: {
                id: true,
                fullName: true,
                username: true,
                department: { select: { name: true } },
              },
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
          orderBy: { id: "asc" },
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
        logs: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: {
            actor: { select: { id: true, fullName: true, username: true, role: true } },
          },
        },
      },
      orderBy: { criterion: { sortOrder: "asc" } },
    }),
    prisma.pillar.findMany({
      where: { versionId: cycle.versionId, isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  // Chuẩn hóa dữ liệu trả về: ở bước SELF ẩn điểm/nhận xét của người cùng nhóm để chấm độc lập
  const formatted = assessments.map((a) => {
    const agg = computeAggregatedSelfScore(a.selfAssessments);
    const myEntry = a.selfAssessments.find((s) => s.assessorId === user.id) || null;
    const submittedPeers = a.selfAssessments.filter(
      (s) => s.status === "SUBMITTED" || s.status === "PROPOSED_NA"
    ).length;

    if (stage === "SELF") {
      return {
        ...a,
        selfAssessments: undefined,
        selfScore: myEntry ? myEntry.score : a.selfScore,
        selfScoreWeighted: myEntry ? myEntry.score : a.selfScoreWeighted,
        naReason: myEntry ? myEntry.naReason : a.naReason,
        evidences: myEntry ? [] : a.evidences,
        logs: [],
        mySelfEntry: myEntry
          ? {
              id: myEntry.id,
              weight: myEntry.weight,
              score: myEntry.score,
              naReason: myEntry.naReason,
              comment: myEntry.comment,
              status: myEntry.status,
              evidences: myEntry.evidences.map((e) => e.evidence),
            }
          : null,
        selfProgress: {
          total: a.selfAssessments.length || 1,
          submitted: submittedPeers,
        },
      };
    }

    return {
      ...a,
      selfSummary: agg,
      selfProgress: {
        total: a.selfAssessments.length || 1,
        submitted: submittedPeers,
      },
    };
  });

  return NextResponse.json(
    { cycle, assessments: formatted, pillars },
    { headers: { "Cache-Control": "no-store" } }
  );
}
