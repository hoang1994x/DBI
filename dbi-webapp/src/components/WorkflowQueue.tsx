"use client";

import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import AppShell from "@/components/AppShell";
import { invalidateTaskCounts } from "@/lib/session-cache";
import { STANDARD_LEVEL_RUBRIC } from "@/lib/user-evaluation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import {
  Search,
  CheckCircle,
  XCircle,
  Send,
  ShieldAlert,
  FileText,
  ArrowRight,
  Upload,
  ExternalLink,
  Trash2,
  Link2,
  FolderOpen,
  Users,
  AlertTriangle,
  Save,
  CheckCircle2,
  Clock,
} from "lucide-react";

export type WorkflowStage = "SELF" | "CROSS_CHECK" | "REVIEW" | "APPROVE";

interface EvidenceItem {
  id: number;
  code: string;
  title: string;
  referenceUrl?: string | null;
  filePath?: string | null;
  uploadedBy?: { id: number; fullName: string; role: string } | null;
}

interface SelfEntryDetail {
  id: number;
  assessorId: number;
  weight: number | null;
  score: number | null;
  naReason: string | null;
  comment: string | null;
  status: string;
  submittedAt: string | null;
  assessor: {
    id: number;
    fullName: string;
    username: string;
    department?: { name: string } | null;
  };
  evidences: Array<{ evidence: EvidenceItem }>;
}

interface SelfSummaryInfo {
  exactScore: number | null;
  roundedScore: number | null;
  method: "AVERAGE" | "WEIGHTED";
  scoredCount: number;
  totalCount: number;
  minScore: number | null;
  maxScore: number | null;
  spread: number;
  hasDiscrepancy: boolean;
}

interface LogItem {
  id: number;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  comment: string | null;
  createdAt: string;
  actor: { fullName: string; role: string };
}

interface AssessmentItem {
  id: number;
  status: string;
  selfScore: number | null;
  selfScoreWeighted?: number | null;
  crossCheckScore: number | null;
  finalScore: number | null;
  naReason: string | null;
  mySelfEntry?: {
    id: number;
    weight: number | null;
    score: number | null;
    naReason: string | null;
    comment: string | null;
    status: string;
    evidences: EvidenceItem[];
  } | null;
  selfProgress?: {
    total: number;
    submitted: number;
  };
  selfAssessments?: SelfEntryDetail[];
  selfSummary?: SelfSummaryInfo;
  criterion: {
    id: number;
    code: string;
    groupName: string;
    name: string;
    evidenceHint: string | null;
    level0Desc: string | null;
    level1Desc: string | null;
    level2Desc: string | null;
    level3Desc: string | null;
    level4Desc: string | null;
    level5Desc: string | null;
    pillar: { code: string; name: string };
  };
  evidences: Array<{ evidence: EvidenceItem }>;
  logs: LogItem[];
}

const STAGE_META: Record<
  WorkflowStage,
  { step: number; title: string; subtitle: string; badge: string }
> = {
  SELF: {
    step: 1,
    title: "Đánh giá Năng lực Chuyển đổi số",
    subtitle: "Chấm điểm hiện trạng (0–5), đính kèm bằng chứng hoặc đề xuất N/A để ghi nhận kết quả đánh giá nội bộ.",
    badge: "bg-blue-100 text-blue-800",
  },
  CROSS_CHECK: {
    step: 2,
    title: "Bước 2: Đơn vị Kiểm tra chéo Độc lập",
    subtitle: "Đối chiếu điểm tự chấm với bằng chứng đính kèm. Xác nhận đạt để chuyển Rà soát hoặc trả về bổ sung.",
    badge: "bg-indigo-100 text-indigo-800",
  },
  REVIEW: {
    step: 3,
    title: "Bước 3: Đơn vị Rà soát & Thẩm định (PMO/QA)",
    subtitle: "Kiểm tra tính nhất quán liên phòng ban, thẩm định N/A và đề xuất Điểm chốt trình cấp duyệt.",
    badge: "bg-amber-100 text-amber-800",
  },
  APPROVE: {
    step: 4,
    title: "Bước 4: Cấp Duyệt Phê duyệt theo Lộ trình",
    subtitle: "Xem xét hồ sơ đã qua 3 tuyến kiểm soát, thực hiện Duyệt Cấp 1 hoặc Phê duyệt Chốt điểm chính thức.",
    badge: "bg-emerald-100 text-emerald-800",
  },
};

function getStoredIsNa(item: AssessmentItem): boolean {
  if (item.mySelfEntry) return item.mySelfEntry.status === "PROPOSED_NA";
  return item.status === "NA_PENDING" || item.status === "NA_APPROVED";
}

function getStoredScore(item: AssessmentItem): number | null {
  if (item.mySelfEntry) return item.mySelfEntry.score ?? null;
  return item.selfScore ?? null;
}

function getStoredEvidences(item: AssessmentItem): EvidenceItem[] {
  if (item.mySelfEntry) return item.mySelfEntry.evidences || [];
  return item.evidences.map((x) => x.evidence);
}

type ItemEvalState = "UNSCORED" | "DRAFT" | "SUBMITTED";

function isStoredSubmitted(item: AssessmentItem): boolean {
  if (item.mySelfEntry) {
    return item.mySelfEntry.status === "SUBMITTED" || item.mySelfEntry.status === "PROPOSED_NA";
  }
  return (
    item.status === "SUBMITTED" ||
    item.status === "LOCKED" ||
    item.status === "NA_PENDING" ||
    item.status === "NA_APPROVED"
  );
}

export default function WorkflowQueue({ stage }: { stage: WorkflowStage }) {
  const meta = STAGE_META[stage];
  const [items, setItems] = useState<AssessmentItem[]>([]);
  const [pillars, setPillars] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [approvalLevels, setApprovalLevels] = useState<number>(2);
  const [evidences, setEvidences] = useState<EvidenceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [pillar, setPillar] = useState("ALL");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<AssessmentItem | null>(null);

  const [formScore, setFormScore] = useState("");
  const [formNaReason, setFormNaReason] = useState("");
  const [formComment, setFormComment] = useState("");
  const [attachedEvidences, setAttachedEvidences] = useState<EvidenceItem[]>([]);
  const [initialEvidenceIds, setInitialEvidenceIds] = useState<number[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [showRepoPicker, setShowRepoPicker] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [queueBanner, setQueueBanner] = useState<string | null>(null);

  // Chế độ đánh giá nhanh theo Trụ cột (cho stage === "SELF")
  const [activePillarCode, setActivePillarCode] = useState<string>("");
  const [scoreFilter, setScoreFilter] = useState<"ALL" | "UNSCORED" | "DRAFT" | "SUBMITTED">("ALL");
  const [inlineScores, setInlineScores] = useState<Record<number, number | null>>({});
  const [inlineNa, setInlineNa] = useState<Record<number, boolean>>({});
  const [inlineComments, setInlineComments] = useState<Record<number, string>>({});
  const [batchSaving, setBatchSaving] = useState(false);
  const [uploadingRowId, setUploadingRowId] = useState<number | null>(null);

  const fetchAssessments = useCallback(async () => {
    const params = new URLSearchParams({ stage });
    if (stage !== "SELF" && pillar !== "ALL") params.set("pillar", pillar);
    if (stage !== "SELF" && search.trim()) params.set("q", search.trim());

    const aRes = await fetch(`/api/assessments?${params.toString()}`);
    return aRes.ok ? await aRes.json() : null;
  }, [stage, pillar, search]);

  const load = useCallback(async () => {
    setLoading(true);
    const aData = await fetchAssessments();
    if (aData) {
      setItems(aData.assessments || []);
      setPillars(aData.pillars || []);
      if (aData.cycle?.approvalLevels) setApprovalLevels(aData.cycle.approvalLevels);
    }
    setLoading(false);
  }, [fetchAssessments]);

  useEffect(() => {
    let active = true;
    fetch("/api/evidences")
      .then((res) => (res.ok ? res.json() : null))
      .then((eData) => {
        if (active && eData) setEvidences(eData.evidences || []);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      fetchAssessments().then((aData) => {
        if (!active) return;
        if (aData) {
          setItems(aData.assessments || []);
          setPillars(aData.pillars || []);
          if (aData.cycle?.approvalLevels) setApprovalLevels(aData.cycle.approvalLevels);
        }
        setLoading(false);
      });
    }, search.trim() ? 220 : 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [fetchAssessments, search]);

  const openItem = (item: AssessmentItem) => {
    setSelected(item);
    if (stage === "SELF") {
      const myScore = item.mySelfEntry ? item.mySelfEntry.score : item.selfScore;
      setFormScore(myScore !== null && myScore !== undefined ? String(myScore) : "");
      setFormNaReason(item.mySelfEntry?.naReason || item.naReason || "");
      setFormComment(item.mySelfEntry?.comment || "");
      const existingEvs = item.mySelfEntry
        ? item.mySelfEntry.evidences
        : item.evidences.map((e) => e.evidence);
      setAttachedEvidences(existingEvs);
      setInitialEvidenceIds(existingEvs.map((e) => e.id));
    } else if (stage === "CROSS_CHECK") {
      setFormScore(
        item.crossCheckScore !== null
          ? String(item.crossCheckScore)
          : item.selfScore !== null
          ? String(item.selfScore)
          : ""
      );
      setFormNaReason(item.naReason || "");
      setFormComment("");
      const existingEvs = item.evidences.map((e) => e.evidence);
      setAttachedEvidences(existingEvs);
      setInitialEvidenceIds(existingEvs.map((e) => e.id));
    } else {
      setFormScore(
        item.finalScore !== null
          ? String(item.finalScore)
          : item.crossCheckScore !== null
          ? String(item.crossCheckScore)
          : item.selfScore !== null
          ? String(item.selfScore)
          : ""
      );
      setFormNaReason(item.naReason || "");
      setFormComment("");
      const existingEvs = item.evidences.map((e) => e.evidence);
      setAttachedEvidences(existingEvs);
      setInitialEvidenceIds(existingEvs.map((e) => e.id));
    }

    setShowLinkForm(false);
    setLinkTitle("");
    setLinkUrl("");
    setShowRepoPicker(false);
    setMsg(null);
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setMsg(null);

    const uploaded: EvidenceItem[] = [];
    const errors: string[] = [];

    for (const file of Array.from(fileList)) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", file.name);
      try {
        const res = await fetch("/api/evidences/upload", {
          method: "POST",
          body: fd,
        });
        const d = await res.json();
        if (!res.ok) {
          errors.push(`${file.name}: ${d.error || "Tải lên thất bại"}`);
        } else if (d.evidence) {
          uploaded.push(d.evidence);
        }
      } catch {
        errors.push(`${file.name}: Lỗi kết nối khi tải lên`);
      }
    }

    if (uploaded.length > 0) {
      setAttachedEvidences((prev) => {
        const existingIds = new Set(prev.map((e) => e.id));
        return [...prev, ...uploaded.filter((u) => !existingIds.has(u.id))];
      });
      setEvidences((prev) => [...uploaded, ...prev]);
    }
    if (errors.length > 0) {
      setMsg({ type: "err", text: errors.join("; ") });
    } else if (uploaded.length > 0) {
      setMsg({
        type: "ok",
        text: `Đã tải lên và đính kèm ${uploaded.length} tệp bằng chứng.`,
      });
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
    setUploading(false);
  };

  const handleAddLinkEvidence = async () => {
    if (!linkTitle.trim()) {
      setMsg({ type: "err", text: "Vui lòng nhập tên tài liệu." });
      return;
    }
    setUploading(true);
    setMsg(null);
    try {
      const res = await fetch("/api/evidences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: linkTitle.trim(),
          referenceUrl: linkUrl.trim() || null,
          periodScope: "Q4/2026",
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: d.error || "Không thể thêm tài liệu." });
      } else if (d.evidence) {
        setAttachedEvidences((prev) => [...prev, d.evidence]);
        setEvidences((prev) => [d.evidence, ...prev]);
        setLinkTitle("");
        setLinkUrl("");
        setShowLinkForm(false);
        setMsg({ type: "ok", text: "Đã thêm và đính kèm tài liệu bằng chứng." });
      }
    } catch {
      setMsg({ type: "err", text: "Lỗi kết nối khi thêm tài liệu." });
    }
    setUploading(false);
  };

  const toggleRepoEvidence = (ev: EvidenceItem) => {
    setAttachedEvidences((prev) =>
      prev.some((x) => x.id === ev.id)
        ? prev.filter((x) => x.id !== ev.id)
        : [...prev, ev]
    );
  };

  const removeAttachedEvidence = (id: number) => {
    setAttachedEvidences((prev) => prev.filter((e) => e.id !== id));
  };

  const runAction = async (action: string) => {
    if (!selected || uploading) return;
    setMsg(null);
    const payload: Record<string, unknown> = {
      action,
      comment: formComment,
      naReason: formNaReason,
    };

    if (stage === "SELF") {
      payload.selfScore = formScore === "" ? null : Number(formScore);
      payload.evidenceIds = attachedEvidences.map((e) => e.id);
    } else if (stage === "CROSS_CHECK") {
      payload.crossCheckScore = formScore === "" ? null : Number(formScore);
      payload.evidenceIds = attachedEvidences.map((e) => e.id);
    } else {
      payload.finalScore = formScore === "" ? null : Number(formScore);
    }

    const res = await fetch(`/api/assessments/${selected.id}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      setMsg({ type: "err", text: d.error || "Thao tác không hợp lệ." });
      return;
    }
    setQueueBanner(d.message || null);
    setSelected(null);
    invalidateTaskCounts();
    window.dispatchEvent(new Event("dbi:refresh-counts"));
    await load();
  };

  // Nhóm tiêu chí theo từng Trụ cột (cho stage === "SELF")
  const pillarGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        code: string;
        name: string;
        items: AssessmentItem[];
        submittedCount: number;
        draftCount: number;
        unscoredCount: number;
      }
    >();
    for (const item of items) {
      const code = item.criterion.pillar.code;
      const name = item.criterion.pillar.name;
      const cur = map.get(code) || {
        code,
        name,
        items: [],
        submittedCount: 0,
        draftCount: 0,
        unscoredCount: 0,
      };
      cur.items.push(item);

      const hasInlineEdit =
        inlineScores[item.id] !== undefined || inlineNa[item.id] !== undefined;
      const effIsNa =
        inlineNa[item.id] !== undefined ? inlineNa[item.id] : getStoredIsNa(item);
      const effScore = effIsNa
        ? null
        : inlineScores[item.id] !== undefined
        ? inlineScores[item.id]
        : getStoredScore(item);
      const hasAnyValue = effScore !== null || effIsNa;

      if (!hasInlineEdit && isStoredSubmitted(item) && hasAnyValue) {
        cur.submittedCount++;
      } else if (hasAnyValue) {
        cur.draftCount++;
      } else {
        cur.unscoredCount++;
      }
      map.set(code, cur);
    }
    return Array.from(map.values());
  }, [items, inlineScores, inlineNa]);

  const effectivePillarCode = useMemo(() => {
    if (activePillarCode && pillarGroups.some((g) => g.code === activePillarCode)) {
      return activePillarCode;
    }
    return pillarGroups[0]?.code || "";
  }, [activePillarCode, pillarGroups]);

  const activeGroup = useMemo(
    () => pillarGroups.find((g) => g.code === effectivePillarCode) || null,
    [pillarGroups, effectivePillarCode]
  );

  const getItemState = useCallback(
    (item: AssessmentItem): ItemEvalState => {
      const hasInlineEdit =
        inlineScores[item.id] !== undefined || inlineNa[item.id] !== undefined;
      const effIsNa =
        inlineNa[item.id] !== undefined ? inlineNa[item.id] : getStoredIsNa(item);
      const effScore = effIsNa
        ? null
        : inlineScores[item.id] !== undefined
        ? inlineScores[item.id]
        : getStoredScore(item);
      const hasAnyValue = effScore !== null || effIsNa;
      if (!hasInlineEdit && isStoredSubmitted(item) && hasAnyValue) return "SUBMITTED";
      if (hasAnyValue) return "DRAFT";
      return "UNSCORED";
    },
    [inlineScores, inlineNa]
  );

  const filteredPillarItems = useMemo(() => {
    if (!activeGroup) return [];
    const q = search.trim().toLowerCase();
    return activeGroup.items.filter((item) => {
      if (q) {
        const hay = `${item.criterion.code} ${item.criterion.groupName} ${item.criterion.name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const st = getItemState(item);
      if (scoreFilter !== "ALL" && st !== scoreFilter) return false;
      return true;
    });
  }, [activeGroup, search, scoreFilter, getItemState]);

  const dirtyItemsInPillar = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.items.filter(
      (item) =>
        inlineScores[item.id] !== undefined ||
        inlineNa[item.id] !== undefined ||
        inlineComments[item.id] !== undefined
    );
  }, [activeGroup, inlineScores, inlineNa, inlineComments]);

  const handleRowFileUpload = async (item: AssessmentItem, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingRowId(item.id);
    setQueueBanner(null);

    const uploadedIds: number[] = [];
    const errors: string[] = [];

    for (const file of Array.from(fileList)) {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", `${item.criterion.code} - ${file.name}`);
      try {
        const res = await fetch("/api/evidences/upload", {
          method: "POST",
          body: fd,
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          errors.push(`${file.name}: ${d.error || "Tải lên thất bại"}`);
        } else if (d.evidence?.id) {
          uploadedIds.push(d.evidence.id);
        }
      } catch {
        errors.push(`${file.name}: Lỗi kết nối`);
      }
    }

    if (uploadedIds.length > 0) {
      const existingIds = getStoredEvidences(item).map((e) => e.id);
      const mergedIds = Array.from(new Set([...existingIds, ...uploadedIds]));

      const effIsNa =
        inlineNa[item.id] !== undefined ? inlineNa[item.id] : getStoredIsNa(item);
      const effScore = effIsNa
        ? null
        : inlineScores[item.id] !== undefined
        ? inlineScores[item.id]
        : getStoredScore(item);
      const effComment =
        inlineComments[item.id] !== undefined
          ? inlineComments[item.id]
          : item.mySelfEntry?.comment ?? undefined;

      const saveRes = await fetch("/api/assessments/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_DRAFT",
          items: [
            {
              assessmentId: item.id,
              score: effScore,
              isNa: effIsNa,
              comment: effComment,
              evidenceIds: mergedIds,
            },
          ],
        }),
      });
      if (saveRes.ok) {
        setQueueBanner(
          `Đã tải lên và đính kèm ${uploadedIds.length} tệp bằng chứng cho ${item.criterion.code}.`
        );
        await load();
      } else {
        const errData = await saveRes.json().catch(() => ({}));
        setQueueBanner(errData.error || "Không thể gắn tệp bằng chứng vào tiêu chí.");
      }
    } else if (errors.length > 0) {
      setQueueBanner(errors.join("; "));
    }

    setUploadingRowId(null);
  };

  const handleBatchSavePillar = async (action: "SAVE_DRAFT" | "SUBMIT") => {
    if (!activeGroup) return;
    const targetList =
      action === "SAVE_DRAFT"
        ? dirtyItemsInPillar
        : activeGroup.items.filter((item) => {
            const effIsNa =
              inlineNa[item.id] !== undefined ? inlineNa[item.id] : getStoredIsNa(item);
            const effScore = effIsNa
              ? null
              : inlineScores[item.id] !== undefined
              ? inlineScores[item.id]
              : getStoredScore(item);
            return effScore !== null || effIsNa;
          });

    if (targetList.length === 0) {
      setQueueBanner(
        action === "SAVE_DRAFT"
          ? "Chưa có thay đổi nào cần lưu nháp trong trụ cột này."
          : "Vui lòng chọn điểm (0–5) hoặc N/A cho ít nhất 1 tiêu chí trước khi hoàn tất trụ cột."
      );
      return;
    }

    setBatchSaving(true);
    setQueueBanner(null);
    try {
      const payloadItems = targetList.map((item) => {
        const effIsNa =
          inlineNa[item.id] !== undefined ? inlineNa[item.id] : getStoredIsNa(item);
        const effScore = effIsNa
          ? null
          : inlineScores[item.id] !== undefined
          ? inlineScores[item.id]
          : getStoredScore(item);
        return {
          assessmentId: item.id,
          score: effScore,
          isNa: effIsNa,
          comment:
            inlineComments[item.id] !== undefined
              ? inlineComments[item.id]
              : item.mySelfEntry?.comment ?? undefined,
        };
      });

      const res = await fetch("/api/assessments/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, items: payloadItems }),
      });
      const d = await res.json().catch(() => ({}));
      setBatchSaving(false);
      if (!res.ok) {
        setQueueBanner(d.error || "Lưu đánh giá theo trụ cột thất bại.");
        return;
      }

      const savedIds = new Set(targetList.map((t) => t.id));
      setInlineScores((prev) => {
        const next = { ...prev };
        savedIds.forEach((id) => delete next[id]);
        return next;
      });
      setInlineNa((prev) => {
        const next = { ...prev };
        savedIds.forEach((id) => delete next[id]);
        return next;
      });
      setInlineComments((prev) => {
        const next = { ...prev };
        savedIds.forEach((id) => delete next[id]);
        return next;
      });

      setQueueBanner(
        action === "SUBMIT"
          ? `Đã hoàn tất & lưu ${d.updatedCount} tiêu chí thuộc trụ cột ${activeGroup.code}.`
          : `Đã lưu nháp ${d.updatedCount} tiêu chí thuộc trụ cột ${activeGroup.code}.`
      );
      invalidateTaskCounts();
      window.dispatchEvent(new Event("dbi:refresh-counts"));
      await load();
    } catch {
      setBatchSaving(false);
      setQueueBanner("Không thể kết nối tới máy chủ khi lưu đánh giá.");
    }
  };

  const steps = [
    { n: 1, label: "1. Tự đánh giá" },
    { n: 2, label: "2. Kiểm tra chéo" },
    { n: 3, label: "3. Rà soát" },
    { n: 4, label: "4. Phê duyệt" },
  ];

  return (
    <AppShell>
      <div className="space-y-5">
        {/* Stepper 4 bước (ẩn ở chế độ tự đánh giá nội bộ) */}
        {stage !== "SELF" && (
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2">
            {steps.map((s, idx) => (
              <React.Fragment key={s.n}>
                <div
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    s.n === meta.step
                      ? "bg-blue-600 text-white"
                      : s.n < meta.step
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {s.label}
                </div>
                {idx < steps.length - 1 && <ArrowRight className="w-4 h-4 text-slate-300" />}
              </React.Fragment>
            ))}
          </div>
        )}

        <div>
          <h1 className="text-2xl font-bold text-slate-900">{meta.title}</h1>
        </div>

        {queueBanner && (
          <Alert className="flex items-center justify-between gap-2 border-blue-200 bg-blue-50 text-blue-900">
            <span className="text-xs font-medium">{queueBanner}</span>
            <button
              type="button"
              onClick={() => setQueueBanner(null)}
              className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer shrink-0"
            >
              Đóng
            </button>
          </Alert>
        )}

        {stage === "SELF" ? (
          loading ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground text-sm">
                Đang tải danh sách đánh giá theo trụ cột...
              </CardContent>
            </Card>
          ) : pillarGroups.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground text-sm">
                Hiện không có tiêu chí nào được phân công cho tài khoản của bạn.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {/* Thanh chọn Trụ cột dạng pill ngang phân biệt rõ trạng thái */}
              <div className="bg-card border border-border rounded-xl px-4 py-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {pillarGroups.map((g) => {
                    const isActive = g.code === effectivePillarCode;
                    const total = g.items.length;
                    const isDone = total > 0 && g.submittedCount === total;
                    const isDraftOrPartial = !isDone && (g.draftCount > 0 || g.submittedCount > 0);

                    const pillTheme = isDone
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100/70"
                      : isDraftOrPartial
                      ? "bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100/70"
                      : "bg-background text-slate-600 border-border hover:bg-accent hover:text-foreground";

                    const badgeTheme = isDone
                      ? "bg-emerald-600 text-white"
                      : isDraftOrPartial
                      ? "bg-amber-500 text-white"
                      : "bg-muted text-slate-600";

                    const badgeText = `${g.submittedCount + g.draftCount}/${total}`;

                    return (
                      <button
                        key={g.code}
                        type="button"
                        onClick={() => setActivePillarCode(g.code)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition-all cursor-pointer ${pillTheme} ${
                          isActive ? "ring-2 ring-blue-500 border-blue-600 font-semibold shadow-xs" : "font-medium"
                        }`}
                      >
                        {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        {isDraftOrPartial && <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                        <span>{g.code} - {g.name}</span>
                        <span className={`text-[10.5px] px-2 py-0.5 rounded-full font-bold ${badgeTheme}`}>
                          {badgeText}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground pt-1 border-t border-border/60">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Đã hoàn tất 100%
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Đang đánh giá / Lưu nháp (chưa Hoàn tất &amp; Lưu)
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-300 inline-block" /> Chưa đánh giá
                  </span>
                </div>
              </div>

              {/* Thanh lọc & Lưu hàng loạt theo trụ cột */}
              {activeGroup && (
                <Card>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                        <div className="relative flex-1 max-w-xs">
                          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                          <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={`Tìm trong trụ cột ${activeGroup.code}...`}
                            className="pl-8 h-8 text-xs"
                          />
                        </div>
                        <div className="inline-flex flex-wrap rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
                          {(
                            [
                              { k: "ALL", label: `Tất cả (${activeGroup.items.length})` },
                              { k: "UNSCORED", label: `Chưa chấm (${activeGroup.unscoredCount})` },
                              { k: "DRAFT", label: `Lưu nháp (${activeGroup.draftCount})` },
                              { k: "SUBMITTED", label: `Đã hoàn tất (${activeGroup.submittedCount})` },
                            ] as const
                          ).map((f) => (
                            <button
                              key={f.k}
                              type="button"
                              onClick={() => setScoreFilter(f.k)}
                              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                                scoreFilter === f.k
                                  ? "bg-background text-foreground shadow-xs"
                                  : "text-muted-foreground hover:text-foreground"
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={batchSaving || dirtyItemsInPillar.length === 0}
                          onClick={() => void handleBatchSavePillar("SAVE_DRAFT")}
                          className="text-xs"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Lưu nháp ({dirtyItemsInPillar.length})
                        </Button>
                        <Button
                          size="sm"
                          disabled={batchSaving}
                          onClick={() => void handleBatchSavePillar("SUBMIT")}
                          className="text-xs bg-blue-600 hover:bg-blue-700 text-white"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {batchSaving ? "Đang lưu..." : "Hoàn tất & Lưu"}
                        </Button>
                      </div>
                    </div>

                    {/* Bảng chấm nhanh từng tiêu chí trong Trụ cột */}
                    <div className="border border-border rounded-lg overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-muted/60 text-xs uppercase text-muted-foreground border-b border-border">
                          <tr>
                            <th className="py-2.5 px-3 w-24">Mã</th>
                            <th className="py-2.5 px-3">Nhóm &amp; Tiêu chí</th>
                            <th className="py-2.5 px-3 text-center w-72">Chấm điểm nhanh (0–5 / N/A)</th>
                            <th className="py-2.5 px-3 w-48">Ghi chú nhanh</th>
                            <th className="py-2.5 px-3 text-right w-44">Bằng chứng (Up file)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {filteredPillarItems.map((item) => {
                            const effIsNa =
                              inlineNa[item.id] !== undefined
                                ? inlineNa[item.id]
                                : getStoredIsNa(item);
                            const effScore = effIsNa
                              ? null
                              : inlineScores[item.id] !== undefined
                              ? inlineScores[item.id]
                              : getStoredScore(item);
                            const effComment =
                              inlineComments[item.id] !== undefined
                                ? inlineComments[item.id]
                                : item.mySelfEntry?.comment ?? "";
                            const isDirty =
                              inlineScores[item.id] !== undefined ||
                              inlineNa[item.id] !== undefined ||
                              inlineComments[item.id] !== undefined;
                            const rowEvidences = getStoredEvidences(item);
                            const rowState = getItemState(item);

                            return (
                              <tr
                                key={item.id}
                                className={`hover:bg-muted/30 ${
                                  isDirty
                                    ? "bg-blue-50/40"
                                    : rowState === "DRAFT"
                                    ? "bg-amber-50/30"
                                    : ""
                                }`}
                              >
                                <td className="py-2.5 px-3 align-top font-bold text-blue-700 text-xs whitespace-nowrap space-y-1">
                                  <div>{item.criterion.code}</div>
                                  {isDirty ? (
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold">
                                      Chưa lưu
                                    </span>
                                  ) : rowState === "SUBMITTED" ? (
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                      Đã xong
                                    </span>
                                  ) : rowState === "DRAFT" ? (
                                    <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                      Lưu nháp
                                    </span>
                                  ) : null}
                                </td>
                                <td className="py-2.5 px-3 align-top">
                                  <div className="text-[11px] text-muted-foreground">
                                    {item.criterion.groupName}
                                  </div>
                                  <div className="font-medium text-foreground text-xs leading-snug">
                                    {item.criterion.name}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 align-top">
                                  <div className="flex items-center justify-center gap-1">
                                    {[0, 1, 2, 3, 4, 5].map((lv) => {
                                      const picked = !effIsNa && effScore === lv;
                                      return (
                                        <button
                                          key={lv}
                                          type="button"
                                          title={`${lv} — ${STANDARD_LEVEL_RUBRIC[lv].name}`}
                                          onClick={() => {
                                            setInlineNa((prev) => ({ ...prev, [item.id]: false }));
                                            setInlineScores((prev) => ({ ...prev, [item.id]: lv }));
                                          }}
                                          className={`w-8 h-8 rounded-md text-xs font-bold border transition-all cursor-pointer ${
                                            picked
                                              ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                              : "bg-background text-foreground border-input hover:bg-accent"
                                          }`}
                                        >
                                          {lv}
                                        </button>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      title="Không áp dụng (N/A)"
                                      onClick={() => {
                                        setInlineNa((prev) => ({ ...prev, [item.id]: true }));
                                        setInlineScores((prev) => ({ ...prev, [item.id]: null }));
                                      }}
                                      className={`h-8 px-2 rounded-md text-[11px] font-bold border transition-all cursor-pointer ${
                                        effIsNa
                                          ? "bg-amber-500 text-white border-amber-500 shadow-xs"
                                          : "bg-background text-amber-700 border-amber-300 hover:bg-amber-50"
                                      }`}
                                    >
                                      N/A
                                    </button>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 align-top">
                                  <Input
                                    value={effComment}
                                    onChange={(e) =>
                                      setInlineComments((prev) => ({
                                        ...prev,
                                        [item.id]: e.target.value,
                                      }))
                                    }
                                    placeholder={effIsNa ? "Lý do N/A..." : "Ghi chú..."}
                                    className="h-8 text-xs"
                                  />
                                </td>
                                <td className="py-2.5 px-3 align-top text-right">
                                  <div className="flex flex-col items-end gap-1">
                                    <label className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-input bg-background hover:bg-accent text-xs font-medium text-foreground cursor-pointer whitespace-nowrap">
                                      <Upload className="w-3 h-3" />
                                      <span>
                                        {uploadingRowId === item.id ? "Đang tải..." : "Tải file lên"}
                                      </span>
                                      <input
                                        type="file"
                                        multiple
                                        disabled={uploadingRowId === item.id}
                                        onChange={(e) => {
                                          void handleRowFileUpload(item, e.target.files);
                                          e.target.value = "";
                                        }}
                                        className="hidden"
                                      />
                                    </label>
                                    {rowEvidences.length > 0 && (
                                      <div className="flex flex-wrap justify-end gap-1 max-w-[170px]">
                                        {rowEvidences.map((ev) =>
                                          ev.referenceUrl ? (
                                            <a
                                              key={ev.id}
                                              href={ev.referenceUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                              title={ev.title}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-medium max-w-[160px] truncate hover:underline"
                                            >
                                              <FileText className="w-2.5 h-2.5 shrink-0" />
                                              <span className="truncate">{ev.title}</span>
                                            </a>
                                          ) : (
                                            <span
                                              key={ev.id}
                                              title={ev.title}
                                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-foreground text-[10px] max-w-[160px] truncate"
                                            >
                                              <FileText className="w-2.5 h-2.5 shrink-0" />
                                              <span className="truncate">{ev.title}</span>
                                            </span>
                                          )
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Bộ thang điểm chung 0-5 cố định ở dưới khi cuộn */}
              <Card className="sticky bottom-3 z-30 bg-card/95 backdrop-blur-xs shadow-lg border-blue-200">
                <CardContent className="p-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                    Thang điểm chuẩn áp dụng chung (0–5)
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                    {STANDARD_LEVEL_RUBRIC.map((r) => (
                      <div
                        key={r.level}
                        className="rounded-lg border border-border bg-muted/40 p-2 space-y-0.5"
                      >
                        <div className="font-bold text-blue-700">
                          {r.level} — {r.name}
                        </div>
                        <div className="text-[11px] text-muted-foreground leading-snug">
                          {r.desc}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )
        ) : (
          <>
            {/* Bộ lọc hàng đợi */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm mã tiêu chí hoặc nội dung..."
                  className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <select
                value={pillar}
                onChange={(e) => setPillar(e.target.value)}
                className="border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm"
              >
                <option value="ALL">Tất cả trụ cột ({pillars.length})</option>
                {pillars.map((p) => (
                  <option key={p.id} value={p.code}>
                    {p.code} - {p.name}
                  </option>
                ))}
              </select>
              <span className="text-xs font-semibold text-slate-600">
                Hàng đợi cần xử lý: {items.length} tiêu chí
              </span>
            </div>

            {/* Bảng hàng đợi bước hiện tại */}
            <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
              {loading ? (
                <div className="p-8 text-center text-slate-500">Đang tải hàng đợi xử lý...</div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center text-slate-500">
                  Hiện không có tiêu chí nào trong hàng đợi bước này cho tài khoản của bạn.
                </div>
              ) : (
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Mã</th>
                      <th className="py-3 px-3">Trụ cột / Tiêu chí</th>
                      <th className="py-3 px-2 text-center">Tự chấm</th>
                      <th className="py-3 px-2 text-center">Kiểm tra chéo</th>
                      <th className="py-3 px-2 text-center">Đề xuất chốt</th>
                      <th className="py-3 px-2 text-center">Bằng chứng</th>
                      <th className="py-3 px-3">Trạng thái</th>
                      <th className="py-3 px-4 text-right">Xử lý</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-bold text-blue-700">{item.criterion.code}</td>
                        <td className="py-3 px-3 max-w-md">
                          <div className="text-xs text-slate-500">
                            {item.criterion.pillar.name} • {item.criterion.groupName}
                          </div>
                          <div className="font-medium text-slate-900 line-clamp-2">
                            {item.criterion.name}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-center font-semibold">
                          <div>{item.selfScoreWeighted ?? item.selfScore ?? "—"}</div>
                          {item.selfProgress && item.selfProgress.total > 1 && (
                            <div className="text-[10px] font-medium text-blue-600">
                              {item.selfProgress.submitted}/{item.selfProgress.total} người
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 text-center font-semibold text-indigo-700">
                          {item.crossCheckScore ?? "—"}
                        </td>
                        <td className="py-3 px-2 text-center font-bold text-emerald-700">
                          {item.finalScore ?? "—"}
                        </td>
                        <td className="py-3 px-2 text-center text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3.5 h-3.5" />
                            {item.evidences.length}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${meta.badge}`}>
                            {item.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => openItem(item)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer"
                          >
                            Thực hiện bước {meta.step}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>

      {/* Modal chuyên biệt đúng bước */}
      {selected && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-xs font-bold">
                  {selected.criterion.code}
                </span>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{selected.criterion.name}</h2>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="text-slate-400 hover:text-slate-700 text-sm font-semibold cursor-pointer"
              >
                Đóng ✕
              </button>
            </div>

            {msg && (
              <div
                className={`p-3 rounded-lg text-sm ${
                  msg.type === "err"
                    ? "bg-red-50 text-red-700 border border-red-200"
                    : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                }`}
              >
                {msg.text}
              </div>
            )}

            {/* Tham chiếu thang điểm */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
              {STANDARD_LEVEL_RUBRIC.map((m) => (
                <div key={m.level} className="bg-white p-2.5 rounded border border-slate-200">
                  <strong className="text-blue-700">
                    Mức {m.level} — {m.name}:
                  </strong>{" "}
                  {m.desc}
                </div>
              ))}
            </div>

            {/* Thông tin nhóm tự đánh giá độc lập ở Bước 1 */}
            {stage === "SELF" && selected.selfProgress && selected.selfProgress.total > 1 && (
              <div className="px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    Nhóm đánh giá:{" "}
                    <strong>
                      {selected.selfProgress.submitted}/{selected.selfProgress.total} đã nộp
                    </strong>
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-white border border-blue-200 font-semibold text-blue-700">
                  Trọng số:{" "}
                  {selected.mySelfEntry?.weight ? `W = ${selected.mySelfEntry.weight}` : "Trung bình đều"}
                </span>
              </div>
            )}

            {/* Bảng đối chiếu điểm của nhiều người tự đánh giá ở Bước 2, 3, 4 */}
            {stage !== "SELF" &&
              selected.selfAssessments &&
              selected.selfAssessments.length > 0 && (
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-blue-600" />
                      Chi tiết Tự đánh giá ({selected.selfAssessments.length} nhân sự)
                    </div>
                    {selected.selfSummary && selected.selfSummary.exactScore !== null && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold">
                          Tổng hợp: {selected.selfSummary.exactScore} / 5 (
                          {selected.selfSummary.method === "WEIGHTED"
                            ? "Theo trọng số"
                            : "Trung bình đều"}
                          )
                        </span>
                        {selected.selfSummary.hasDiscrepancy && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Lệch {selected.selfSummary.spread} điểm
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
                    {selected.selfAssessments.map((entry) => (
                      <div key={entry.id} className="p-2.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-semibold text-slate-900">
                            {entry.assessor.fullName}{" "}
                            {entry.assessor.department?.name && (
                              <span className="font-normal text-slate-500">
                                ({entry.assessor.department.name})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                              {entry.weight ? `Trọng số: ${entry.weight}` : "Bình quân"}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 font-bold">
                              {entry.status === "PROPOSED_NA"
                                ? "Đề xuất N/A"
                                : entry.score !== null
                                ? `Điểm: ${entry.score}`
                                : "Chưa chấm"}
                            </span>
                          </div>
                        </div>
                        {(entry.comment || entry.naReason) && (
                          <div className="text-slate-600">
                            {entry.comment || `Lý do N/A: ${entry.naReason}`}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Ô nhập điểm chuyên biệt cho từng bước */}
            <div className="max-w-sm">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {stage === "SELF"
                  ? "Điểm đánh giá của bạn (0-5) *"
                  : stage === "CROSS_CHECK"
                  ? `Điểm kiểm tra chéo (Tự chấm tổng hợp: ${
                      selected.selfScoreWeighted ?? selected.selfScore ?? "—"
                    })`
                  : `Điểm chốt chính thức (Kiểm tra chéo: ${selected.crossCheckScore ?? "—"})`}
              </label>
              <input
                type="number"
                min={0}
                max={5}
                value={formScore}
                onChange={(e) => setFormScore(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
              />
            </div>

            {/* Bằng chứng: Bước 1 & 2 tải tệp/tài liệu trực tiếp; Bước 3-4 xem & mở tệp đối chiếu */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase text-slate-600">
                  {stage === "CROSS_CHECK"
                    ? `Bằng chứng tự đánh giá & kiểm tra chéo (${attachedEvidences.length})`
                    : `Bằng chứng kiểm chứng (${stage === "SELF" ? attachedEvidences.length : selected.evidences.length})`}
                </div>
                {(stage === "SELF" || stage === "CROSS_CHECK") && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLinkForm((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      {showLinkForm ? "Ẩn nhập link" : "Thêm link tài liệu"}
                    </button>
                    {evidences.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowRepoPicker((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        {showRepoPicker ? "Ẩn kho có sẵn" : "Chọn từ kho có sẵn"}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {selected.criterion.evidenceHint && (
                <div className="text-xs text-slate-600 bg-blue-50/70 border border-blue-100 rounded-lg px-3 py-2">
                  <strong className="text-blue-800">Gợi ý tài liệu cần nộp:</strong>{" "}
                  {selected.criterion.evidenceHint}
                </div>
              )}

              {stage === "SELF" || stage === "CROSS_CHECK" ? (
                <div className="space-y-2.5">
                  {/* Danh sách tệp / tài liệu đã đính kèm cho tiêu chí này */}
                  {attachedEvidences.length > 0 && (
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 bg-white">
                      {attachedEvidences.map((ev) => {
                        const isProtectedInCrossCheck =
                          stage === "CROSS_CHECK" && initialEvidenceIds.includes(ev.id);
                        const isCrossCheckDoc = ev.uploadedBy?.role === "CROSS_CHECKER";
                        return (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                              <span className="font-bold text-blue-700 shrink-0">{ev.code}</span>
                              <span className="text-slate-800 truncate">{ev.title}</span>
                              {isCrossCheckDoc && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold shrink-0">
                                  Kiểm tra chéo
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {ev.referenceUrl && (
                                <a
                                  href={ev.referenceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium"
                                >
                                  Mở <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {!isProtectedInCrossCheck && (
                                <button
                                  type="button"
                                  onClick={() => removeAttachedEvidence(ev.id)}
                                  title="Gỡ bằng chứng này"
                                  className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Vùng tải file trực tiếp */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      void handleUploadFiles(e.dataTransfer.files);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-3.5 text-center transition-colors cursor-pointer ${
                      isDragging
                        ? "border-blue-500 bg-blue-50"
                        : "border-slate-300 hover:border-blue-400 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                      onChange={(e) => void handleUploadFiles(e.target.files)}
                      className="hidden"
                    />
                    <Upload className="w-4 h-4 text-blue-600 mx-auto mb-1" />
                    <div className="text-xs font-semibold text-slate-700">
                      {uploading
                        ? "Đang tải tệp lên..."
                        : stage === "CROSS_CHECK"
                        ? "Tải tài liệu kiểm tra chéo"
                        : "Tải tệp / tài liệu bằng chứng"}
                    </div>
                  </div>

                  {/* Form thêm nhanh link tài liệu (tùy chọn) */}
                  {showLinkForm && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={linkTitle}
                          onChange={(e) => setLinkTitle(e.target.value)}
                          placeholder="Tên tài liệu / biên bản *"
                          className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="Đường dẫn DMS / Drive / SharePoint (https://...)"
                          className="w-full border border-slate-300 bg-white rounded-lg px-2.5 py-1.5 text-xs"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => void handleAddLinkEvidence()}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          Đính kèm tài liệu này
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tùy chọn mở rộng: chọn lại bằng chứng đã có trong kho */}
                  {showRepoPicker && (
                    <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50 space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-600">
                        Chọn thêm từ kho bằng chứng đã tải trước đó:
                      </div>
                      <div className="max-h-32 overflow-y-auto space-y-1">
                        {evidences.map((ev) => {
                          const locked =
                            stage === "CROSS_CHECK" && initialEvidenceIds.includes(ev.id);
                          return (
                            <label
                              key={ev.id}
                              className="flex items-center gap-2 text-xs p-1 hover:bg-white rounded cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                disabled={locked}
                                checked={attachedEvidences.some((x) => x.id === ev.id)}
                                onChange={() => toggleRepoEvidence(ev)}
                              />
                              <span className="font-bold text-blue-700">{ev.code}</span>
                              <span className="truncate">{ev.title}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1.5 bg-slate-50 text-xs">
                  {selected.evidences.length === 0 ? (
                    <span className="text-rose-600">Chưa có bằng chứng đính kèm</span>
                  ) : (
                    selected.evidences.map((e) => (
                      <div key={e.evidence.id} className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <strong className="text-blue-700 shrink-0">{e.evidence.code}:</strong>
                          <span className="truncate">{e.evidence.title}</span>
                          {e.evidence.uploadedBy?.role === "CROSS_CHECKER" && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-semibold shrink-0">
                              Kiểm tra chéo
                            </span>
                          )}
                        </div>
                        {e.evidence.referenceUrl && (
                          <a
                            href={e.evidence.referenceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-blue-600 hover:underline font-medium shrink-0"
                          >
                            Mở tệp <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Nhận xét / Lý do */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Nhận xét / Lý do xử lý
                </label>
                <textarea
                  rows={2}
                  value={formComment}
                  onChange={(e) => setFormComment(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  placeholder="Nhập giải trình hoặc ý kiến kiểm tra/duyệt..."
                />
              </div>
              {(stage === "SELF" || selected.status === "NA_PENDING") && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Lý do N/A
                  </label>
                  <textarea
                    rows={2}
                    value={formNaReason}
                    onChange={(e) => setFormNaReason(e.target.value)}
                    readOnly={stage !== "SELF"}
                    className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              )}
            </div>

            {/* Nút hành động đúng bước */}
            <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-200">
              {stage === "SELF" && (
                <>
                  <button
                    disabled={uploading}
                    onClick={() => runAction("SAVE_DRAFT")}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Lưu nháp
                  </button>
                  <button
                    disabled={uploading}
                    onClick={() => runAction("SUBMIT")}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" /> Hoàn tất & Lưu đánh giá
                  </button>
                  <button
                    disabled={uploading}
                    onClick={() => runAction("PROPOSE_NA")}
                    className="px-3 py-2 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" /> Đề xuất N/A
                  </button>
                </>
              )}

              {stage === "CROSS_CHECK" && (
                <>
                  <button
                    disabled={uploading}
                    onClick={() => runAction("CROSS_CHECK_PASS")}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle className="w-3.5 h-3.5" /> Xác nhận đạt → Chuyển Rà soát
                  </button>
                  <button
                    disabled={uploading}
                    onClick={() => runAction("CROSS_CHECK_RETURN")}
                    className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Trả về đơn vị bổ sung
                  </button>
                </>
              )}

              {stage === "REVIEW" && (
                <>
                  {selected.status === "NA_PENDING" ? (
                    <>
                      <button
                        onClick={() => runAction("APPROVE_NA")}
                        className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium cursor-pointer"
                      >
                        Đồng ý N/A
                      </button>
                      <button
                        onClick={() => runAction("REJECT_NA")}
                        className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Từ chối N/A
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => runAction("REVIEW_PASS")}
                        className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Thẩm định đạt → Trình duyệt
                      </button>
                      <button
                        onClick={() => runAction("REVIEW_RETURN")}
                        className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Trả về đơn vị
                      </button>
                    </>
                  )}
                </>
              )}

              {stage === "APPROVE" && (
                <>
                  {selected.status === "NA_PENDING" ? (
                    <>
                      <button
                        onClick={() => runAction("APPROVE_NA")}
                        className="px-4 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium cursor-pointer"
                      >
                        Phê duyệt N/A
                      </button>
                      <button
                        onClick={() => runAction("REJECT_NA")}
                        className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Từ chối N/A
                      </button>
                    </>
                  ) : approvalLevels === 2 && selected.status === "REVIEWED" ? (
                    <>
                      <button
                        onClick={() => runAction("APPROVE_L1")}
                        className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Duyệt Cấp 1 → Chuyển Cấp 2
                      </button>
                      <button
                        onClick={() => runAction("APPROVE_RETURN")}
                        className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Trả về Rà soát lại
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => runAction("APPROVE_FINAL")}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle className="w-3.5 h-3.5" /> Phê duyệt Chốt điểm chính thức
                      </button>
                      <button
                        onClick={() => runAction("APPROVE_RETURN")}
                        className="px-3 py-2 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-medium cursor-pointer"
                      >
                        Trả về Rà soát lại
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
