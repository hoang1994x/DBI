import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { AssessmentStatus, SelfEntryStatus, UserRole } from "@prisma/client";
import { computeAggregatedSelfScore } from "@/lib/self-assessment";

interface BatchItemInput {
  assessmentId: number;
  score: number | null;
  isNa?: boolean;
  naReason?: string | null;
  comment?: string | null;
  evidenceIds?: number[];
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "SAVE_DRAFT" | "SUBMIT";
    items?: BatchItemInput[];
    sharedEvidenceIds?: number[];
  };

  const action = body.action === "SUBMIT" ? "SUBMIT" : "SAVE_DRAFT";
  const items = Array.isArray(body.items) ? body.items : [];
  const sharedEvidenceIds = Array.isArray(body.sharedEvidenceIds)
    ? body.sharedEvidenceIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0)
    : [];

  if (items.length === 0) {
    return NextResponse.json(
      { error: "Không có tiêu chí nào để lưu." },
      { status: 400 }
    );
  }

  for (const item of items) {
    if (
      !item.isNa &&
      item.score !== null &&
      (typeof item.score !== "number" ||
        !Number.isInteger(item.score) ||
        item.score < 0 ||
        item.score > 5)
    ) {
      return NextResponse.json(
        { error: "Điểm đánh giá phải là số nguyên từ 0 đến 5." },
        { status: 400 }
      );
    }
    if (action === "SUBMIT" && !item.isNa && item.score === null) {
      return NextResponse.json(
        { error: "Vui lòng chọn điểm (0–5) hoặc N/A cho tất cả tiêu chí cần lưu hoàn tất." },
        { status: 400 }
      );
    }
  }

  const assessmentIds = Array.from(
    new Set(items.map((i) => Number(i.assessmentId)).filter((n) => Number.isInteger(n) && n > 0))
  );

  const assessments = await prisma.assessment.findMany({
    where: { id: { in: assessmentIds } },
    include: {
      assignment: true,
      selfAssessments: {
        include: { evidences: true },
        orderBy: { id: "asc" },
      },
    },
  });

  const assessmentMap = new Map(assessments.map((a) => [a.id, a]));
  const isAdmin = user.role === UserRole.ADMIN;

  for (const item of items) {
    const a = assessmentMap.get(Number(item.assessmentId));
    if (!a) {
      return NextResponse.json(
        { error: `Không tìm thấy phiếu đánh giá #${item.assessmentId}.` },
        { status: 404 }
      );
    }
    const hasEntry = a.selfAssessments.some((s) => s.assessorId === user.id);
    if (!isAdmin && !hasEntry && a.assignment.assessorId !== user.id) {
      return NextResponse.json(
        { error: `Bạn không được phân công đánh giá phiếu #${item.assessmentId}.` },
        { status: 403 }
      );
    }
  }

  const nextEntryStatus: SelfEntryStatus =
    action === "SUBMIT" ? SelfEntryStatus.SUBMITTED : SelfEntryStatus.DRAFT;

  try {
    await prisma.$transaction(
      async (tx) => {
        for (const item of items) {
          const aId = Number(item.assessmentId);
          const a = assessmentMap.get(aId)!;
          const mySelfEntry = a.selfAssessments.find((s) => s.assessorId === user.id) || null;

          const effectiveScore = item.isNa ? null : item.score;
          const effectiveEntryStatus: SelfEntryStatus = item.isNa
            ? SelfEntryStatus.PROPOSED_NA
            : nextEntryStatus;
          const effectiveNaReason = item.isNa
            ? (item.naReason ?? item.comment ?? mySelfEntry?.naReason ?? "Không áp dụng (N/A)")
            : null;

          const savedEntry = await tx.selfAssessment.upsert({
            where: {
              assessmentId_assessorId: {
                assessmentId: aId,
                assessorId: user.id,
              },
            },
            update: {
              score: effectiveScore,
              naReason: effectiveNaReason,
              comment:
                item.comment !== undefined ? item.comment : mySelfEntry?.comment ?? null,
              status: effectiveEntryStatus,
              submittedAt:
                effectiveEntryStatus === SelfEntryStatus.SUBMITTED ||
                effectiveEntryStatus === SelfEntryStatus.PROPOSED_NA
                  ? new Date()
                  : null,
            },
            create: {
              assessmentId: aId,
              assessorId: user.id,
              weight: null,
              score: effectiveScore,
              naReason: effectiveNaReason,
              comment: item.comment || null,
              status: effectiveEntryStatus,
              submittedAt:
                effectiveEntryStatus === SelfEntryStatus.SUBMITTED ||
                effectiveEntryStatus === SelfEntryStatus.PROPOSED_NA
                  ? new Date()
                  : null,
            },
          });

          const rowEvIds = Array.isArray(item.evidenceIds)
            ? item.evidenceIds.map((x) => Number(x)).filter((n) => Number.isInteger(n) && n > 0)
            : null;

          if (rowEvIds !== null) {
            await tx.selfAssessmentEvidence.deleteMany({
              where: { selfAssessmentId: savedEntry.id },
            });
            if (rowEvIds.length > 0) {
              await tx.selfAssessmentEvidence.createMany({
                data: rowEvIds.map((evId) => ({
                  selfAssessmentId: savedEntry.id,
                  evidenceId: evId,
                })),
                skipDuplicates: true,
              });
            }
          }

          const combinedEvIds = Array.from(new Set([...sharedEvidenceIds, ...(rowEvIds || [])]));
          if (combinedEvIds.length > 0) {
            if (rowEvIds === null) {
              await tx.selfAssessmentEvidence.createMany({
                data: combinedEvIds.map((evId) => ({
                  selfAssessmentId: savedEntry.id,
                  evidenceId: evId,
                })),
                skipDuplicates: true,
              });
            }
            await tx.assessmentEvidence.createMany({
              data: combinedEvIds.map((evId) => ({
                assessmentId: aId,
                evidenceId: evId,
              })),
              skipDuplicates: true,
            });
          }

          const allEntries = await tx.selfAssessment.findMany({
            where: { assessmentId: aId },
            orderBy: { id: "asc" },
          });
          const agg = computeAggregatedSelfScore(allEntries);

          const nextStatus: AssessmentStatus = agg.allSubmitted
            ? agg.allProposedNa
              ? AssessmentStatus.NA_PENDING
              : AssessmentStatus.SUBMITTED
            : AssessmentStatus.DRAFT;

          await tx.assessment.update({
            where: { id: aId },
            data: {
              selfScore: agg.roundedScore,
              selfScoreWeighted: agg.exactScore,
              naReason: effectiveNaReason ?? a.naReason,
              status: nextStatus,
              lastUpdatedById: user.id,
            },
          });

          await tx.assessmentLog.create({
            data: {
              assessmentId: aId,
              actorId: user.id,
              actorRole: user.role,
              action,
              fromStatus: a.status,
              toStatus: nextStatus,
              oldSelfScore: mySelfEntry?.score ?? a.selfScore,
              newSelfScore: item.score,
              oldCrossScore: a.crossCheckScore,
              newCrossScore: a.crossCheckScore,
              oldFinalScore: a.finalScore,
              newFinalScore: a.finalScore,
              comment: item.comment || null,
            },
          });
        }
      },
      { maxWait: 10000, timeout: 60000 }
    );

    return NextResponse.json({ updatedCount: items.length, action });
  } catch (err) {
    console.error("Batch assessment save error:", err);
    return NextResponse.json(
      { error: "Lỗi máy chủ khi lưu đánh giá hàng loạt." },
      { status: 500 }
    );
  }
}
