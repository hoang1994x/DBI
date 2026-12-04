import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import * as XLSX from "xlsx";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cycleIdParam = req.nextUrl.searchParams.get("cycleId");
  const cycle = cycleIdParam
    ? await prisma.assessmentCycle.findUnique({
        where: { id: Number(cycleIdParam) },
        include: { version: { include: { pillars: { orderBy: { sortOrder: "asc" } } } } },
      })
    : await prisma.assessmentCycle.findFirst({
        orderBy: { createdAt: "desc" },
        include: { version: { include: { pillars: { orderBy: { sortOrder: "asc" } } } } },
      });

  if (!cycle) {
    return NextResponse.json({ error: "Không có dữ liệu đợt đánh giá." }, { status: 404 });
  }

  const [assessments, evidences, capas] = await Promise.all([
    prisma.assessment.findMany({
      where: { cycleId: cycle.id },
      include: {
        criterion: { include: { pillar: true } },
        assignment: {
          include: {
            assessor: { select: { fullName: true } },
            crossChecker: { select: { fullName: true } },
            reviewer: { select: { fullName: true } },
            approverL1: { select: { fullName: true } },
          },
        },
        evidences: { include: { evidence: true } },
      },
      orderBy: { criterion: { sortOrder: "asc" } },
    }),
    prisma.evidence.findMany({
      include: { department: true, uploadedBy: true },
      orderBy: { id: "asc" },
    }),
    prisma.capaAction.findMany({
      where: { cycleId: cycle.id },
      include: { criterion: true, owner: true },
      orderBy: { id: "asc" },
    }),
  ]);

  const wb = XLSX.utils.book_new();

  // Sheet 1: Tổng hợp trụ cột
  const summaryRows = cycle.version.pillars.map((p) => {
    const items = assessments.filter((a) => a.criterion.pillarId === p.id);
    const locked = items.filter((a) => a.status === "LOCKED" && a.finalScore !== null);
    const na = items.filter((a) => a.status === "NA_APPROVED");
    const avgFinal =
      locked.length > 0
        ? Number((locked.reduce((s, x) => s + (x.finalScore ?? 0), 0) / locked.length).toFixed(2))
        : "";
    return {
      "Mã trụ cột": p.code,
      "Tên trụ cột": p.name,
      "Trọng số (%)": p.weight,
      "Tổng tiêu chí": items.length,
      "Đã chốt": locked.length,
      "N/A hợp lệ": na.length,
      "Điểm bình quân chốt": avgFinal,
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), "Tổng hợp");

  // Sheet 2: Phiếu đánh giá chi tiết
  const phieuRows = assessments.map((a) => ({
    "Mã": a.criterion.code,
    "Trụ cột": a.criterion.pillar.name,
    "Tiêu chí": a.criterion.name,
    "Phạm vi áp dụng": a.applicableScope || "",
    "Điểm tự chấm": a.selfScore ?? "",
    "Điểm kiểm tra chéo": a.crossCheckScore ?? "",
    "Điểm chốt": a.finalScore ?? "",
    "Trạng thái": a.status,
    "Mã bằng chứng": a.evidences.map((e) => e.evidence.code).join(", "),
    "Người tự chấm": a.assignment.assessor?.fullName || "",
    "Kiểm tra chéo": a.assignment.crossChecker?.fullName || "",
    "Rà soát": a.assignment.reviewer?.fullName || "",
    "Mục tiêu 2027": a.target2027 ?? "",
    "Mục tiêu 2030": a.target2030 ?? "",
    "Gap 2027": a.gap2027 ?? "",
    "Gap 2030": a.gap2030 ?? "",
    "Ghi chú / Lý do N/A": a.naReason || a.notes || "",
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(phieuRows), "Phiếu");

  // Sheet 3: Kho bằng chứng
  const evRows = evidences.map((e) => ({
    "Mã bằng chứng": e.code,
    "Tên hồ sơ / dữ liệu": e.title,
    "Kỳ dữ liệu": e.periodScope || "",
    "Tham chiếu / URL": e.referenceUrl || "",
    "Đơn vị sở hữu": e.department?.name || "",
    "Người tải lên": e.uploadedBy.fullName,
    "Ghi chú": e.notes || "",
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(evRows), "Kho bằng chứng");

  // Sheet 4: Lộ trình CAPA
  const capaRows = capas.map((c) => ({
    "Mã dự án / CAPA": c.code,
    "Tiêu chí liên quan": c.criterion.code,
    "Hành động khắc phục": c.title,
    "Loại": c.actionType,
    "Ưu tiên": c.priority,
    "Chủ trì": c.owner?.fullName || "",
    "KPI / Nghiệm thu": c.kpi || "",
    "Ngân sách": c.budget || "",
    "Trạng thái": c.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(capaRows), "Lộ trình CAPA");

  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buffer, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="DBI_Report_${cycle.code}.xlsx"`,
    },
  });
}
