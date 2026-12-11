import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import {
  buildBalancedRandomAssignments,
  type WeightedAssessorSpec,
} from "@/lib/self-assessment";

interface IncomingAssessor {
  userId: number | string;
  weight?: number | string | null;
}

function normalizeAssessors(
  assessors?: IncomingAssessor[],
  legacyAssessorId?: number | string | null
): WeightedAssessorSpec[] | null {
  if (Array.isArray(assessors)) {
    const map = new Map<number, number | null>();
    for (const item of assessors) {
      const uid = Number(item?.userId);
      if (!Number.isInteger(uid) || uid <= 0) continue;
      let w: number | null = null;
      if (item.weight !== undefined && item.weight !== null && String(item.weight).trim() !== "") {
        const parsed = Number(item.weight);
        if (Number.isFinite(parsed) && parsed > 0) w = parsed;
      }
      map.set(uid, w);
    }
    return Array.from(map.entries()).map(([userId, weight]) => ({ userId, weight }));
  }
  if (legacyAssessorId !== undefined) {
    const uid = Number(legacyAssessorId);
    if (Number.isInteger(uid) && uid > 0) {
      return [{ userId: uid, weight: null }];
    }
    return [];
  }
  return null;
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission("admin:users_manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const {
    cycleId,
    mode = "PILLAR", // PILLAR | CRITERIA | RANDOM
    pillarCode,
    pillarCodes,
    criterionIds,
    assessors: rawAssessors,
    assessorId,
    crossCheckerId,
    reviewerId,
    approverL1Id,
    approverL2Id,
    mergeMode = "REPLACE", // REPLACE | APPEND
    assessorsPerCriterion = 1,
    onlyUnassigned = false,
    randomLimit,
    previewOnly = false,
  } = body as {
    cycleId?: number | string;
    mode?: "PILLAR" | "CRITERIA" | "RANDOM";
    pillarCode?: string;
    pillarCodes?: string[];
    criterionIds?: Array<number | string>;
    assessors?: IncomingAssessor[];
    assessorId?: number | string | null;
    crossCheckerId?: number | string | null;
    reviewerId?: number | string | null;
    approverL1Id?: number | string | null;
    approverL2Id?: number | string | null;
    mergeMode?: "REPLACE" | "APPEND";
    assessorsPerCriterion?: number;
    onlyUnassigned?: boolean;
    randomLimit?: number | string | null;
    previewOnly?: boolean;
  };

  if (!cycleId) {
    return NextResponse.json({ error: "Thiếu cycleId." }, { status: 400 });
  }

  const normalizedAssessors = normalizeAssessors(rawAssessors, assessorId);
  const cId = Number(cycleId);
  const crossId = crossCheckerId ? Number(crossCheckerId) : undefined;
  const app1Id = approverL1Id ? Number(approverL1Id) : undefined;
  const app2Id = approverL2Id ? Number(approverL2Id) : undefined;

  // Kiểm tra SoD trong chính payload gửi lên
  if (normalizedAssessors && normalizedAssessors.length > 0) {
    const assessorSet = new Set(normalizedAssessors.map((a) => a.userId));
    if (
      (crossId && assessorSet.has(crossId)) ||
      (app1Id && assessorSet.has(app1Id)) ||
      (app2Id && assessorSet.has(app2Id))
    ) {
      return NextResponse.json(
        {
          error:
            "Vi phạm SoD: Người tự đánh giá không được trùng với người kiểm tra chéo hoặc người phê duyệt.",
        },
        { status: 400 }
      );
    }
  }

  // Lấy tập phiếu mục tiêu theo mode
  const whereClause: Record<string, unknown> = {
    cycleId: cId,
    criterion: { pillar: { isActive: true } },
  };

  if (mode === "CRITERIA") {
    const ids = Array.isArray(criterionIds)
      ? criterionIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn ít nhất 1 tiêu chí để phân công." },
        { status: 400 }
      );
    }
    whereClause.criterionId = { in: ids };
  } else if (Array.isArray(pillarCodes)) {
    const cleanCodes = pillarCodes.map((c) => c.trim()).filter((c) => c && c !== "ALL");
    if (mode === "PILLAR" && cleanCodes.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng tích chọn ít nhất 1 trụ cột để phân công." },
        { status: 400 }
      );
    }
    if (cleanCodes.length > 0) {
      whereClause.criterion = { pillar: { isActive: true, code: { in: cleanCodes } } };
    }
  } else if (pillarCode && pillarCode !== "ALL") {
    whereClause.criterion = { pillar: { isActive: true, code: pillarCode } };
  }

  let targetAssessments = await prisma.assessment.findMany({
    where: whereClause,
    include: {
      criterion: { select: { id: true, code: true, name: true, pillar: { select: { code: true } } } },
      assignment: true,
      selfAssessments: true,
    },
    orderBy: { criterion: { sortOrder: "asc" } },
  });

  if (mode === "RANDOM") {
    if (!normalizedAssessors || normalizedAssessors.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng chọn danh sách nhân sự tham gia chia ngẫu nhiên." },
        { status: 400 }
      );
    }
    if (onlyUnassigned) {
      targetAssessments = targetAssessments.filter((a) => a.selfAssessments.length === 0);
    }
    const limitNum =
      randomLimit !== undefined && randomLimit !== null && String(randomLimit).trim() !== ""
        ? Number(randomLimit)
        : null;
    if (limitNum && Number.isFinite(limitNum) && limitNum > 0 && limitNum < targetAssessments.length) {
      // Xáo trộn chọn ngẫu nhiên đúng limitNum tiêu chí
      const shuffled = [...targetAssessments];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      targetAssessments = shuffled.slice(0, Math.floor(limitNum));
    }
  }

  if (targetAssessments.length === 0) {
    return NextResponse.json(
      { error: "Không có tiêu chí nào phù hợp điều kiện phân công." },
      { status: 400 }
    );
  }

  // Xây dựng bản đồ phân công từng assessmentId -> danh sách người tự chấm
  const assignmentPlan = new Map<number, WeightedAssessorSpec[]>();
  if (mode === "RANDOM" && normalizedAssessors) {
    const planned = buildBalancedRandomAssignments(
      targetAssessments.map((a) => a.id),
      normalizedAssessors,
      Number(assessorsPerCriterion || 1)
    );
    for (const [aId, list] of planned.entries()) {
      assignmentPlan.set(aId, list);
    }
  } else if (normalizedAssessors !== null) {
    for (const a of targetAssessments) {
      assignmentPlan.set(a.id, normalizedAssessors);
    }
  }

  // Nếu previewOnly (cho chế độ chia ngẫu nhiên) -> trả về thống kê xem trước
  if (previewOnly && mode === "RANDOM") {
    const userIds = Array.from(new Set((normalizedAssessors || []).map((x) => x.userId)));
    const userRecords = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, fullName: true, username: true },
    });
    const userNameMap = new Map(userRecords.map((u) => [u.id, u.fullName]));

    const counts = new Map<number, number>();
    for (const uid of userIds) counts.set(uid, 0);
    for (const list of assignmentPlan.values()) {
      for (const spec of list) {
        counts.set(spec.userId, (counts.get(spec.userId) || 0) + 1);
      }
    }

    const previewItems = targetAssessments.slice(0, 12).map((a) => ({
      code: a.criterion.code,
      pillarCode: a.criterion.pillar.code,
      name: a.criterion.name,
      assessors: (assignmentPlan.get(a.id) || []).map((spec) => ({
        userId: spec.userId,
        fullName: userNameMap.get(spec.userId) || `#${spec.userId}`,
        weight: spec.weight,
      })),
    }));

    return NextResponse.json({
      preview: true,
      totalCriteria: targetAssessments.length,
      perUserCounts: userIds.map((uid) => ({
        userId: uid,
        fullName: userNameMap.get(uid) || `#${uid}`,
        weight: (normalizedAssessors || []).find((x) => x.userId === uid)?.weight ?? null,
        count: counts.get(uid) || 0,
      })),
      sample: previewItems,
    });
  }

  // Thực thi lưu DB trong transaction
  const assignmentIds = targetAssessments.map((a) => a.assignmentId);
  const scalarUpdate: Record<string, number | null> = {};
  if (crossCheckerId !== undefined) scalarUpdate.crossCheckerId = crossCheckerId ? Number(crossCheckerId) : null;
  if (reviewerId !== undefined) scalarUpdate.reviewerId = reviewerId ? Number(reviewerId) : null;
  if (approverL1Id !== undefined) scalarUpdate.approverL1Id = approverL1Id ? Number(approverL1Id) : null;
  if (approverL2Id !== undefined) scalarUpdate.approverL2Id = approverL2Id ? Number(approverL2Id) : null;

  let skippedSodCount = 0;

  try {
    await prisma.$transaction(
      async (tx) => {
        if (Object.keys(scalarUpdate).length > 0) {
          await tx.criterionAssignment.updateMany({
            where: { id: { in: assignmentIds } },
            data: scalarUpdate,
          });
        }

        if (assignmentPlan.size > 0) {
          const assessmentIds = targetAssessments.map((a) => a.id);

          if (mode !== "RANDOM" && normalizedAssessors !== null) {
            // Bulk path cho PILLAR / CRITERIA để tránh timeout khi phân công nhiều tiêu chí
            const incomingIds = normalizedAssessors.map((s) => s.userId);
            if (mergeMode === "REPLACE") {
              await tx.selfAssessment.deleteMany({
                where: {
                  assessmentId: { in: assessmentIds },
                  ...(incomingIds.length > 0 ? { assessorId: { notIn: incomingIds } } : {}),
                },
              });
            }

            if (incomingIds.length > 0) {
              const createRows: Array<{
                assessmentId: number;
                assessorId: number;
                weight: number | null;
                status: "DRAFT";
              }> = [];

              for (const a of targetAssessments) {
                const effectiveCross = crossId ?? a.assignment.crossCheckerId;
                const effectiveApp1 = app1Id ?? a.assignment.approverL1Id;
                const effectiveApp2 = app2Id ?? a.assignment.approverL2Id;
                for (const spec of normalizedAssessors) {
                  if (
                    spec.userId === effectiveCross ||
                    spec.userId === effectiveApp1 ||
                    spec.userId === effectiveApp2
                  ) {
                    skippedSodCount++;
                    continue;
                  }
                  createRows.push({
                    assessmentId: a.id,
                    assessorId: spec.userId,
                    weight: spec.weight,
                    status: "DRAFT",
                  });
                }
              }

              if (createRows.length > 0) {
                await tx.selfAssessment.createMany({
                  data: createRows,
                  skipDuplicates: true,
                });
                for (const spec of normalizedAssessors) {
                  await tx.selfAssessment.updateMany({
                    where: {
                      assessmentId: { in: assessmentIds },
                      assessorId: spec.userId,
                    },
                    data: { weight: spec.weight },
                  });
                }
              }
            }

            const firstRows = await tx.selfAssessment.findMany({
              where: { assessmentId: { in: assessmentIds } },
              orderBy: { id: "asc" },
              select: { assessmentId: true, assessorId: true },
            });
            const firstByAssessment = new Map<number, number>();
            for (const r of firstRows) {
              if (!firstByAssessment.has(r.assessmentId)) {
                firstByAssessment.set(r.assessmentId, r.assessorId);
              }
            }
            const nullAssignmentIds = targetAssessments
              .filter((a) => !firstByAssessment.has(a.id))
              .map((a) => a.assignmentId);
            if (nullAssignmentIds.length > 0) {
              await tx.criterionAssignment.updateMany({
                where: { id: { in: nullAssignmentIds } },
                data: { assessorId: null },
              });
            }
            const byFirstAssessor = new Map<number, number[]>();
            for (const a of targetAssessments) {
              const firstUid = firstByAssessment.get(a.id);
              if (firstUid) {
                const list = byFirstAssessor.get(firstUid) || [];
                list.push(a.assignmentId);
                byFirstAssessor.set(firstUid, list);
              }
            }
            for (const [uid, aIds] of byFirstAssessor.entries()) {
              await tx.criterionAssignment.updateMany({
                where: { id: { in: aIds } },
                data: { assessorId: uid },
              });
            }
          } else {
            for (const a of targetAssessments) {
              const specs = assignmentPlan.get(a.id);
              if (!specs) continue;

              const effectiveCross = crossId ?? a.assignment.crossCheckerId;
              const effectiveApp1 = app1Id ?? a.assignment.approverL1Id;
              const effectiveApp2 = app2Id ?? a.assignment.approverL2Id;
              const safeSpecs = specs.filter(
                (s) =>
                  s.userId !== effectiveCross &&
                  s.userId !== effectiveApp1 &&
                  s.userId !== effectiveApp2
              );
              skippedSodCount += specs.length - safeSpecs.length;

              const incomingIds = safeSpecs.map((s) => s.userId);

              if (mergeMode === "REPLACE") {
                await tx.selfAssessment.deleteMany({
                  where: {
                    assessmentId: a.id,
                    ...(incomingIds.length > 0 ? { assessorId: { notIn: incomingIds } } : {}),
                  },
                });
              }

              for (const spec of safeSpecs) {
                await tx.selfAssessment.upsert({
                  where: {
                    assessmentId_assessorId: {
                      assessmentId: a.id,
                      assessorId: spec.userId,
                    },
                  },
                  update: { weight: spec.weight },
                  create: {
                    assessmentId: a.id,
                    assessorId: spec.userId,
                    weight: spec.weight,
                    status: "DRAFT",
                  },
                });
              }

              const firstAfter = await tx.selfAssessment.findFirst({
                where: { assessmentId: a.id },
                orderBy: { id: "asc" },
                select: { assessorId: true },
              });
              await tx.criterionAssignment.update({
                where: { id: a.assignmentId },
                data: { assessorId: firstAfter?.assessorId ?? null },
              });
            }
          }
        }
      },
      { maxWait: 10000, timeout: 60000 }
    );

    return NextResponse.json({
      updatedCount: targetAssessments.length,
      skippedSodCount,
      mode,
    });
  } catch (err) {
    console.error("Assignment save error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi lưu phân công. Vui lòng thử lại." },
      { status: 500 }
    );
  }
}
