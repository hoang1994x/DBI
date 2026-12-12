import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAnyPermission } from "@/lib/auth";

// Trả về ma trận phân công hiện tại theo từng trụ cột (hỗ trợ nhiều người tự đánh giá + trọng số)
export async function GET(req: NextRequest) {
  const auth = await requireAnyPermission(["admin:users_manage", "results:view_all"]);
  if (auth.error) return auth.error;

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

  if (!cycle) return NextResponse.json({ matrix: [] });

  const assignments = await prisma.criterionAssignment.findMany({
    where: { cycleId: cycle.id },
    include: {
      criterion: { select: { pillarId: true } },
      assessor: { select: { id: true, fullName: true, department: { select: { name: true } } } },
      crossChecker: { select: { id: true, fullName: true, department: { select: { name: true } } } },
      reviewer: { select: { id: true, fullName: true, department: { select: { name: true } } } },
      approverL1: { select: { id: true, fullName: true, department: { select: { name: true } } } },
      approverL2: { select: { id: true, fullName: true, department: { select: { name: true } } } },
      assessment: {
        select: {
          selfAssessments: {
            include: {
              assessor: { select: { id: true, fullName: true } },
            },
          },
        },
      },
    },
  });

  const matrix = cycle.version.pillars.map((p) => {
    const items = assignments.filter((a) => a.criterion.pillarId === p.id);
    const first = items[0];

    // Tổng hợp tất cả nhân sự tham gia đánh giá trong trụ cột này kèm tiến độ & trọng số
    const assessorSummaryMap = new Map<
      number,
      {
        id: number;
        fullName: string;
        count: number;
        completedCount: number;
        weights: Set<number | null>;
      }
    >();
    let multiAssessorCriteriaCount = 0;

    for (const item of items) {
      const entries = item.assessment?.selfAssessments || [];
      if (entries.length > 1) multiAssessorCriteriaCount++;
      for (const s of entries) {
        const cur = assessorSummaryMap.get(s.assessorId) || {
          id: s.assessorId,
          fullName: s.assessor.fullName,
          count: 0,
          completedCount: 0,
          weights: new Set<number | null>(),
        };
        cur.count++;
        if (s.status === "SUBMITTED" || s.status === "PROPOSED_NA") {
          cur.completedCount++;
        }
        cur.weights.add(s.weight);
        assessorSummaryMap.set(s.assessorId, cur);
      }
    }

    const assessors = Array.from(assessorSummaryMap.values()).map((x) => ({
      id: x.id,
      fullName: x.fullName,
      count: x.count,
      completedCount: x.completedCount,
      weight: x.weights.size === 1 ? Array.from(x.weights)[0] : null,
    }));

    const pendingUsersCount = assessors.filter((a) => a.completedCount < a.count).length;

    return {
      pillarId: p.id,
      pillarCode: p.code,
      pillarName: p.name,
      criteriaCount: items.length,
      multiAssessorCriteriaCount,
      pendingUsersCount,
      assessors,
      assessor: first?.assessor || null,
      crossChecker: first?.crossChecker || null,
      reviewer: first?.reviewer || null,
      approverL1: first?.approverL1 || null,
      approverL2: first?.approverL2 || null,
    };
  });

  return NextResponse.json({ cycleId: cycle.id, matrix });
}
