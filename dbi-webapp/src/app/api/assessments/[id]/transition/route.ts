import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { AssessmentStatus, SelfEntryStatus, UserRole } from "@prisma/client";
import { computeAggregatedSelfScore } from "@/lib/self-assessment";

type TransitionAction =
  | "SAVE_DRAFT"
  | "SUBMIT"
  | "CROSS_CHECK_PASS"
  | "CROSS_CHECK_RETURN"
  | "REVIEW_PASS"
  | "REVIEW_RETURN"
  | "APPROVE_L1"
  | "APPROVE_FINAL"
  | "APPROVE_RETURN"
  | "PROPOSE_NA"
  | "APPROVE_NA"
  | "REJECT_NA";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const assessmentId = Number(id);
  const body = await req.json();

  const {
    action,
    selfScore,
    crossCheckScore,
    finalScore,
    target2027,
    target2030,
    applicableScope,
    naReason,
    notes,
    comment,
    evidenceIds,
  } = body as {
    action: TransitionAction;
    selfScore?: number | null;
    crossCheckScore?: number | null;
    finalScore?: number | null;
    target2027?: number | null;
    target2030?: number | null;
    applicableScope?: string;
    naReason?: string;
    notes?: string;
    comment?: string;
    evidenceIds?: number[];
  };

  const assessment = await prisma.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      cycle: { select: { approvalLevels: true } },
      assignment: true,
      evidences: true,
      selfAssessments: {
        include: { evidences: true },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!assessment) {
    return NextResponse.json({ error: "Không tìm thấy phiếu đánh giá." }, { status: 404 });
  }

  const assign = assessment.assignment;
  const isAdmin = user.role === UserRole.ADMIN;
  const mySelfEntry = assessment.selfAssessments.find((s) => s.assessorId === user.id) || null;
  const isAssessor = Boolean(mySelfEntry) || assign.assessorId === user.id || isAdmin;
  const isCrossChecker = assign.crossCheckerId === user.id || isAdmin;
  const isReviewer = assign.reviewerId === user.id || isAdmin;
  const isApproverL1 = assign.approverL1Id === user.id || isAdmin;
  const isApproverL2 = assign.approverL2Id === user.id || isAdmin;

  // Kiểm tra xung đột lợi ích (SoD): bất kỳ ai tham gia tự chấm tiêu chí này đều không được tự kiểm tra chéo / phê duyệt
  if (
    !isAdmin &&
    (assign.assessorId === user.id || Boolean(mySelfEntry)) &&
    ["CROSS_CHECK_PASS", "CROSS_CHECK_RETURN", "APPROVE_L1", "APPROVE_FINAL", "APPROVE_NA"].includes(
      action
    )
  ) {
    return NextResponse.json(
      {
        error:
          "Vi phạm nguyên tắc tách biệt nhiệm vụ (SoD): Người tự chấm không được tự kiểm tra chéo hoặc phê duyệt.",
      },
      { status: 403 }
    );
  }

  const validateScore = (s: unknown) =>
    typeof s === "number" && Number.isInteger(s) && s >= 0 && s <= 5;

  const ipAddress =
    req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "127.0.0.1";

  // --- NHÁNH BƯỚC 1: TỰ ĐÁNH GIÁ ĐỘC LẬP THEO TỪNG PHIẾU (MULTI-ASSESSOR + TRỌNG SỐ) ---
  if (action === "SAVE_DRAFT" || action === "SUBMIT" || action === "PROPOSE_NA") {
    if (!isAssessor) {
      return NextResponse.json(
        { error: "Bạn không phải nhân sự được phân công tự chấm tiêu chí này." },
        { status: 403 }
      );
    }

    if (action === "PROPOSE_NA") {
      if (!naReason || !naReason.trim()) {
        return NextResponse.json(
          { error: "Bắt buộc nhập lý do khi đề xuất N/A." },
          { status: 400 }
        );
      }
    } else {
      if (selfScore !== undefined && selfScore !== null && !validateScore(selfScore)) {
        return NextResponse.json(
          { error: "Điểm tự chấm phải là số nguyên từ 0 đến 5." },
          { status: 400 }
        );
      }
    }

    const effectiveSelfScore =
      action === "PROPOSE_NA"
        ? null
        : selfScore !== undefined
        ? selfScore
        : mySelfEntry?.score ?? assessment.selfScore;

    const myEvidenceCount = Array.isArray(evidenceIds)
      ? evidenceIds.length
      : mySelfEntry
      ? mySelfEntry.evidences.length
      : assessment.evidences.length;

    if (action === "SUBMIT") {
      if (effectiveSelfScore === null) {
        return NextResponse.json(
          { error: "Vui lòng nhập điểm tự chấm trước khi nộp." },
          { status: 400 }
        );
      }
      if (myEvidenceCount === 0) {
        return NextResponse.json(
          { error: "Bắt buộc đính kèm ít nhất 1 bằng chứng trước khi nộp." },
          { status: 400 }
        );
      }
    }

    const nextEntryStatus: SelfEntryStatus =
      action === "SUBMIT"
        ? SelfEntryStatus.SUBMITTED
        : action === "PROPOSE_NA"
        ? SelfEntryStatus.PROPOSED_NA
        : SelfEntryStatus.DRAFT;

    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Lưu phiếu tự chấm riêng của user hiện tại
      const savedEntry = await tx.selfAssessment.upsert({
        where: {
          assessmentId_assessorId: {
            assessmentId,
            assessorId: user.id,
          },
        },
        update: {
          score: effectiveSelfScore,
          naReason: naReason !== undefined ? naReason : mySelfEntry?.naReason ?? null,
          comment: comment !== undefined ? comment : mySelfEntry?.comment ?? null,
          status: nextEntryStatus,
          submittedAt:
            nextEntryStatus === SelfEntryStatus.SUBMITTED ||
            nextEntryStatus === SelfEntryStatus.PROPOSED_NA
              ? new Date()
              : null,
        },
        create: {
          assessmentId,
          assessorId: user.id,
          weight: null,
          score: effectiveSelfScore,
          naReason: naReason || null,
          comment: comment || null,
          status: nextEntryStatus,
          submittedAt:
            nextEntryStatus === SelfEntryStatus.SUBMITTED ||
            nextEntryStatus === SelfEntryStatus.PROPOSED_NA
              ? new Date()
              : null,
        },
      });

      // 2. Lưu bằng chứng gắn cho riêng phiếu tự chấm này
      if (Array.isArray(evidenceIds)) {
        await tx.selfAssessmentEvidence.deleteMany({
          where: { selfAssessmentId: savedEntry.id },
        });
        if (evidenceIds.length > 0) {
          await tx.selfAssessmentEvidence.createMany({
            data: evidenceIds.map((evId) => ({
              selfAssessmentId: savedEntry.id,
              evidenceId: evId,
            })),
            skipDuplicates: true,
          });
        }
      }

      // 3. Đọc lại TẤT CẢ phiếu tự đánh giá của tiêu chí này để kiểm tra điều kiện chuyển bước & tính tổng hợp
      const allEntries = await tx.selfAssessment.findMany({
        where: { assessmentId },
        include: { evidences: true },
        orderBy: { id: "asc" },
      });

      const agg = computeAggregatedSelfScore(allEntries);

      // Gom tất cả bằng chứng từ mọi phiếu tự đánh giá vào AssessmentEvidence để bước 2-4 đối chiếu đủ
      const unionEvIds = Array.from(
        new Set([
          ...allEntries.flatMap((e) => e.evidences.map((ev) => ev.evidenceId)),
          ...(Array.isArray(evidenceIds) ? evidenceIds : []),
        ])
      );
      if (unionEvIds.length > 0) {
        await tx.assessmentEvidence.createMany({
          data: unionEvIds.map((evId) => ({ assessmentId, evidenceId: evId })),
          skipDuplicates: true,
        });
      }

      // Chỉ chuyển sang Bước 2 (SUBMITTED / NA_PENDING) khi TẤT CẢ người được phân công đều đã nộp!
      let nextStatus: AssessmentStatus = assessment.status;
      if (agg.allSubmitted) {
        nextStatus = agg.allProposedNa
          ? AssessmentStatus.NA_PENDING
          : AssessmentStatus.SUBMITTED;
      } else {
        nextStatus = AssessmentStatus.DRAFT;
      }

      const nextTarget2027 = target2027 !== undefined ? target2027 : assessment.target2027;
      const nextTarget2030 = target2030 !== undefined ? target2030 : assessment.target2030;

      const updated = await tx.assessment.update({
        where: { id: assessmentId },
        data: {
          selfScore: agg.roundedScore,
          selfScoreWeighted: agg.exactScore,
          status: nextStatus,
          applicableScope:
            applicableScope !== undefined ? applicableScope : assessment.applicableScope,
          naReason:
            action === "PROPOSE_NA" && naReason
              ? naReason
              : assessment.naReason,
          notes: notes !== undefined ? notes : assessment.notes,
          target2027: nextTarget2027,
          target2030: nextTarget2030,
          lastUpdatedById: user.id,
        },
      });

      await tx.assessmentLog.create({
        data: {
          assessmentId,
          actorId: user.id,
          actorRole: user.role,
          action,
          fromStatus: assessment.status,
          toStatus: nextStatus,
          oldSelfScore: mySelfEntry?.score ?? assessment.selfScore,
          newSelfScore: effectiveSelfScore,
          oldCrossScore: assessment.crossCheckScore,
          newCrossScore: assessment.crossCheckScore,
          oldFinalScore: assessment.finalScore,
          newFinalScore: assessment.finalScore,
          comment: comment || null,
          ipAddress,
        },
      });

      return { updated, agg };
    });

    const waitingForPeers =
      !txResult.agg.allSubmitted && (action === "SUBMIT" || action === "PROPOSE_NA");

    return NextResponse.json({
      assessment: txResult.updated,
      aggregatedSelf: txResult.agg,
      waitingForPeers,
      message: waitingForPeers
        ? `Đã nộp phiếu của bạn (${txResult.agg.scoredCount + txResult.agg.proposedNaCount}/${txResult.agg.totalCount} người). Tiêu chí sẽ tự động chuyển sang Kiểm tra chéo khi tất cả thành viên hoàn tất.`
        : undefined,
    });
  }

  // --- NHÁNH BƯỚC 2, 3, 4 ---
  const attachedEvidenceCount = Array.isArray(evidenceIds)
    ? evidenceIds.length
    : assessment.evidences.length;

  let nextStatus: AssessmentStatus = assessment.status;
  const newSelf = assessment.selfScore;
  let newCross = assessment.crossCheckScore;
  let newFinal = assessment.finalScore;
  let lockedAt = assessment.lockedAt;
  let resetSelfStatus: SelfEntryStatus | null = null;

  switch (action) {
    case "CROSS_CHECK_PASS":
    case "CROSS_CHECK_RETURN": {
      if (!isCrossChecker) {
        return NextResponse.json(
          { error: "Bạn không được phân công kiểm tra chéo tiêu chí này." },
          { status: 403 }
        );
      }
      if (action === "CROSS_CHECK_PASS") {
        if (
          crossCheckScore !== undefined &&
          crossCheckScore !== null &&
          !validateScore(crossCheckScore)
        ) {
          return NextResponse.json(
            { error: "Điểm kiểm tra chéo phải từ 0 đến 5." },
            { status: 400 }
          );
        }
        newCross = crossCheckScore ?? assessment.selfScore;
        nextStatus = AssessmentStatus.CROSS_CHECKED;
      } else {
        if (!comment?.trim()) {
          return NextResponse.json(
            { error: "Vui lòng ghi rõ lý do trả về để đơn vị bổ sung." },
            { status: 400 }
          );
        }
        nextStatus = AssessmentStatus.RETURNED_ASSESSOR;
        resetSelfStatus = SelfEntryStatus.RETURNED;
      }
      break;
    }

    case "REVIEW_PASS":
    case "REVIEW_RETURN": {
      if (!isReviewer) {
        return NextResponse.json(
          { error: "Bạn không thuộc đơn vị rà soát tiêu chí này." },
          { status: 403 }
        );
      }
      if (action === "REVIEW_PASS") {
        const candidateFinal = finalScore ?? assessment.crossCheckScore ?? assessment.selfScore;
        if (!validateScore(candidateFinal)) {
          return NextResponse.json(
            { error: "Điểm đề xuất chốt phải là số nguyên 0-5." },
            { status: 400 }
          );
        }
        newFinal = candidateFinal;
        nextStatus = AssessmentStatus.REVIEWED;
      } else {
        if (!comment?.trim()) {
          return NextResponse.json({ error: "Vui lòng ghi rõ lý do trả về." }, { status: 400 });
        }
        nextStatus = AssessmentStatus.RETURNED_ASSESSOR;
        resetSelfStatus = SelfEntryStatus.RETURNED;
      }
      break;
    }

    case "APPROVE_L1": {
      if (assessment.cycle.approvalLevels < 2) {
        return NextResponse.json(
          { error: "Đợt đánh giá hiện tại chỉ cấu hình 1 cấp duyệt." },
          { status: 400 }
        );
      }
      if (!isApproverL1 || assessment.status !== AssessmentStatus.REVIEWED) {
        return NextResponse.json(
          { error: "Chỉ người duyệt Cấp 1 mới được duyệt chuyển tiếp từ trạng thái REVIEWED." },
          { status: 403 }
        );
      }
      nextStatus = AssessmentStatus.APPROVAL_L1;
      break;
    }

    case "APPROVE_FINAL": {
      const levels = assessment.cycle.approvalLevels;
      if (levels === 1) {
        if (!isApproverL1 || assessment.status !== AssessmentStatus.REVIEWED) {
          return NextResponse.json(
            { error: "Chỉ người duyệt Cấp 1 mới được chốt điểm ở mô hình 1 cấp." },
            { status: 403 }
          );
        }
      } else {
        if (!isApproverL2 || assessment.status !== AssessmentStatus.APPROVAL_L1) {
          return NextResponse.json(
            {
              error:
                "Chỉ người duyệt Cấp 2 mới được chốt điểm sau khi Cấp 1 đã duyệt chuyển tiếp.",
            },
            { status: 403 }
          );
        }
      }
      const resolvedFinal =
        finalScore ?? assessment.finalScore ?? assessment.crossCheckScore ?? assessment.selfScore;
      if (!validateScore(resolvedFinal)) {
        return NextResponse.json(
          { error: "Điểm chốt cuối cùng phải là số nguyên 0-5." },
          { status: 400 }
        );
      }
      if (attachedEvidenceCount === 0) {
        return NextResponse.json(
          { error: "Không thể chốt điểm khi chưa có bằng chứng." },
          { status: 400 }
        );
      }
      newFinal = resolvedFinal;
      nextStatus = AssessmentStatus.LOCKED;
      lockedAt = new Date();
      break;
    }

    case "APPROVE_RETURN": {
      if (!isApproverL1 && !isApproverL2) {
        return NextResponse.json({ error: "Không có quyền trả về." }, { status: 403 });
      }
      if (!comment?.trim()) {
        return NextResponse.json(
          { error: "Vui lòng ghi rõ lý do trả về rà soát lại." },
          { status: 400 }
        );
      }
      nextStatus = AssessmentStatus.RETURNED_REVIEWER;
      break;
    }

    case "APPROVE_NA": {
      if (!isReviewer && !isApproverL1 && !isApproverL2) {
        return NextResponse.json({ error: "Không có quyền duyệt N/A." }, { status: 403 });
      }
      newFinal = null;
      nextStatus = AssessmentStatus.NA_APPROVED;
      lockedAt = new Date();
      break;
    }

    case "REJECT_NA": {
      if (!isReviewer && !isApproverL1 && !isApproverL2) {
        return NextResponse.json({ error: "Không có quyền từ chối N/A." }, { status: 403 });
      }
      nextStatus = AssessmentStatus.DRAFT;
      resetSelfStatus = SelfEntryStatus.DRAFT;
      break;
    }

    default:
      return NextResponse.json({ error: "Hành động không hợp lệ." }, { status: 400 });
  }

  const nextTarget2027 = target2027 !== undefined ? target2027 : assessment.target2027;
  const nextTarget2030 = target2030 !== undefined ? target2030 : assessment.target2030;
  const gap2027 =
    nextStatus === AssessmentStatus.LOCKED && newFinal !== null && nextTarget2027 !== null
      ? nextTarget2027 - newFinal
      : assessment.gap2027;
  const gap2030 =
    nextStatus === AssessmentStatus.LOCKED && newFinal !== null && nextTarget2030 !== null
      ? nextTarget2030 - newFinal
      : assessment.gap2030;

  const updated = await prisma.$transaction(async (tx) => {
    if (Array.isArray(evidenceIds)) {
      await tx.assessmentEvidence.deleteMany({ where: { assessmentId } });
      if (evidenceIds.length > 0) {
        await tx.assessmentEvidence.createMany({
          data: evidenceIds.map((evId) => ({ assessmentId, evidenceId: evId })),
        });
      }
    }

    if (resetSelfStatus) {
      await tx.selfAssessment.updateMany({
        where: { assessmentId },
        data: { status: resetSelfStatus },
      });
    }

    const res = await tx.assessment.update({
      where: { id: assessmentId },
      data: {
        selfScore: newSelf,
        crossCheckScore: newCross,
        finalScore: newFinal,
        status: nextStatus,
        applicableScope:
          applicableScope !== undefined ? applicableScope : assessment.applicableScope,
        naReason: naReason !== undefined ? naReason : assessment.naReason,
        notes: notes !== undefined ? notes : assessment.notes,
        target2027: nextTarget2027,
        target2030: nextTarget2030,
        gap2027,
        gap2030,
        lockedAt,
        lastUpdatedById: user.id,
      },
    });

    await tx.assessmentLog.create({
      data: {
        assessmentId,
        actorId: user.id,
        actorRole: user.role,
        action,
        fromStatus: assessment.status,
        toStatus: nextStatus,
        oldSelfScore: assessment.selfScore,
        newSelfScore: newSelf,
        oldCrossScore: assessment.crossCheckScore,
        newCrossScore: newCross,
        oldFinalScore: assessment.finalScore,
        newFinalScore: newFinal,
        comment: comment || null,
        ipAddress,
      },
    });

    return res;
  });

  return NextResponse.json({ assessment: updated });
}
