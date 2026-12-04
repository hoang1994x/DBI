export interface SelfScoreInput {
  score: number | null;
  weight: number | null;
  status: string;
}

export interface AggregatedSelfScoreResult {
  exactScore: number | null;
  roundedScore: number | null;
  method: "AVERAGE" | "WEIGHTED";
  scoredCount: number;
  proposedNaCount: number;
  totalCount: number;
  allSubmitted: boolean;
  allProposedNa: boolean;
  minScore: number | null;
  maxScore: number | null;
  spread: number;
  hasDiscrepancy: boolean;
}

/**
 * Quy tắc tính điểm tổng hợp tự chấm từ nhiều phiếu độc lập:
 * - Chưa set trọng số (tất cả weight null hoặc <= 0): tính trung bình cộng đều.
 * - Đã set trọng số (ít nhất 1 người có weight > 0): tính trung bình gia quyền theo trọng số
 *   (người chưa set trọng số trong nhóm có trọng số mặc định = 1).
 * - Chỉ chuyển bước khi TẤT CẢ phiếu đều ở trạng thái SUBMITTED hoặc PROPOSED_NA.
 */
export function computeAggregatedSelfScore(
  entries: readonly SelfScoreInput[]
): AggregatedSelfScoreResult {
  const totalCount = entries.length;
  const submittedEntries = entries.filter(
    (e) => e.status === "SUBMITTED" || e.status === "PROPOSED_NA"
  );
  const allSubmitted = totalCount > 0 && submittedEntries.length === totalCount;

  const proposedNaCount = entries.filter((e) => e.status === "PROPOSED_NA").length;
  const allProposedNa = totalCount > 0 && proposedNaCount === totalCount;

  const scored = entries.filter(
    (e) => e.status === "SUBMITTED" && typeof e.score === "number"
  ) as Array<{ score: number; weight: number | null; status: string }>;

  if (scored.length === 0) {
    return {
      exactScore: null,
      roundedScore: null,
      method: "AVERAGE",
      scoredCount: 0,
      proposedNaCount,
      totalCount,
      allSubmitted,
      allProposedNa,
      minScore: null,
      maxScore: null,
      spread: 0,
      hasDiscrepancy: false,
    };
  }

  const hasCustomWeights = scored.some(
    (e) => typeof e.weight === "number" && Number.isFinite(e.weight) && e.weight > 0
  );

  let exactRaw: number;
  if (!hasCustomWeights) {
    const sum = scored.reduce((acc, cur) => acc + cur.score, 0);
    exactRaw = sum / scored.length;
  } else {
    let weightedSum = 0;
    let totalWeight = 0;
    for (const e of scored) {
      const w = typeof e.weight === "number" && Number.isFinite(e.weight) && e.weight > 0 ? e.weight : 1;
      weightedSum += e.score * w;
      totalWeight += w;
    }
    exactRaw = totalWeight > 0 ? weightedSum / totalWeight : 0;
  }

  const exactScore = Number(exactRaw.toFixed(2));
  const roundedScore = Math.round(exactRaw);

  const scores = scored.map((e) => e.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const spread = maxScore - minScore;

  return {
    exactScore,
    roundedScore,
    method: hasCustomWeights ? "WEIGHTED" : "AVERAGE",
    scoredCount: scored.length,
    proposedNaCount,
    totalCount,
    allSubmitted,
    allProposedNa,
    minScore,
    maxScore,
    spread,
    hasDiscrepancy: spread >= 2,
  };
}

export interface WeightedAssessorSpec {
  userId: number;
  weight: number | null;
}

/**
 * Chia ngẫu nhiên cân bằng danh sách tiêu chí cho tập nhân sự,
 * hỗ trợ chọn K người/tiêu chí (mỗi tiêu chí nhận K người khác nhau)
 * và phân bổ đều số lượng giữa các nhân sự.
 */
export function buildBalancedRandomAssignments(
  assessmentIds: readonly number[],
  pool: readonly WeightedAssessorSpec[],
  assessorsPerCriterion: number
): Map<number, WeightedAssessorSpec[]> {
  const result = new Map<number, WeightedAssessorSpec[]>();
  if (assessmentIds.length === 0 || pool.length === 0) return result;

  const k = Math.max(1, Math.min(Math.floor(assessorsPerCriterion), pool.length));
  const shuffledIds = [...assessmentIds];
  for (let i = shuffledIds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledIds[i], shuffledIds[j]] = [shuffledIds[j], shuffledIds[i]];
  }

  const loadCount = new Map<number, number>();
  for (const p of pool) loadCount.set(p.userId, 0);

  for (const aId of shuffledIds) {
    // Chọn K nhân sự có tải thấp nhất, xáo trộn ngẫu nhiên các nhân sự cùng mức tải
    const candidates = [...pool]
      .map((p) => ({ spec: p, load: loadCount.get(p.userId) || 0, rand: Math.random() }))
      .sort((a, b) => (a.load !== b.load ? a.load - b.load : a.rand - b.rand))
      .slice(0, k)
      .map((c) => c.spec);

    for (const chosen of candidates) {
      loadCount.set(chosen.userId, (loadCount.get(chosen.userId) || 0) + 1);
    }
    result.set(aId, candidates);
  }

  return result;
}
