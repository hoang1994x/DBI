export const ACTION_LABELS: Record<string, string> = {
  SAVE_DRAFT: "Lưu nháp tự đánh giá",
  SUBMIT: "Tự đánh giá & Nộp",
  SUBMIT_SELF_ASSESSMENT: "Tự đánh giá & Nộp",
  PROPOSE_NA: "Đề xuất không áp dụng (N/A)",
  CROSS_CHECK_PASS: "Kiểm tra chéo — Đạt",
  CROSS_CHECK_RETURN: "Kiểm tra chéo — Trả về",
  REVIEW_PASS: "Rà soát — Đạt",
  REVIEW_RETURN: "Rà soát — Trả về",
  APPROVE_L1: "Phê duyệt Cấp 1",
  APPROVE_FINAL: "Phê duyệt Chốt điểm",
  APPROVE_RETURN: "Cấp duyệt — Trả về",
  APPROVE_NA: "Phê duyệt N/A",
  REJECT_NA: "Từ chối N/A",
};

export function getActionLabel(action: string): string {
  return ACTION_LABELS[action] || action;
}

export function extractUserScoreFromLog(log: {
  action: string;
  newSelfScore: number | null;
  newCrossScore: number | null;
  newFinalScore: number | null;
}): number | null {
  switch (log.action) {
    case "SAVE_DRAFT":
    case "SUBMIT":
    case "SUBMIT_SELF_ASSESSMENT":
      return log.newSelfScore;
    case "PROPOSE_NA":
    case "APPROVE_NA":
      return null;
    case "CROSS_CHECK_PASS":
    case "CROSS_CHECK_RETURN":
      return log.newCrossScore ?? log.newSelfScore;
    case "REVIEW_PASS":
    case "REVIEW_RETURN":
    case "APPROVE_L1":
    case "APPROVE_FINAL":
    case "APPROVE_RETURN":
      return log.newFinalScore ?? log.newCrossScore ?? log.newSelfScore;
    default:
      return log.newFinalScore ?? log.newCrossScore ?? log.newSelfScore;
  }
}

export const STANDARD_LEVEL_RUBRIC = [
  { level: 0, name: "Không có", desc: "Không tồn tại hoặc chưa có bằng chứng." },
  { level: 1, name: "Khởi động", desc: "Có ý tưởng, nhu cầu hoặc kế hoạch sơ bộ." },
  { level: 2, name: "Thử nghiệm", desc: "Đang triển khai thử nghiệm/cục bộ." },
  { level: 3, name: "Triển khai", desc: "Đã triển khai chính thức tại một bộ phận/quy trình." },
  { level: 4, name: "Đồng bộ", desc: "Đã triển khai đồng bộ nhiều bộ phận và có dữ liệu theo dõi." },
  { level: 5, name: "Tối ưu", desc: "Được đo lường, chuẩn hóa và cải tiến liên tục." },
] as const;

export function getLevelDesc(
  criterion: {
    level0Desc: string | null;
    level1Desc: string | null;
    level2Desc: string | null;
    level3Desc: string | null;
    level4Desc: string | null;
    level5Desc: string | null;
  },
  score: number | null
): string | null {
  if (score === null) return null;
  const standard = STANDARD_LEVEL_RUBRIC.find((r) => r.level === score);
  if (standard) return `${standard.name}: ${standard.desc}`;
  const map: Record<number, string | null> = {
    0: criterion.level0Desc,
    1: criterion.level1Desc,
    2: criterion.level2Desc,
    3: criterion.level3Desc,
    4: criterion.level4Desc,
    5: criterion.level5Desc,
  };
  return map[score] ?? null;
}

export function averageNumbers(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return Number((nums.reduce((s, n) => s + n, 0) / nums.length).toFixed(2));
}
