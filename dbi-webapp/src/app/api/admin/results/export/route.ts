import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { ROLE_LABELS, type RoleName } from "@/lib/rbac";
import {
  averageNumbers,
  extractUserScoreFromLog,
  getActionLabel,
  getLevelDesc,
} from "@/lib/user-evaluation";
import * as XLSX from "xlsx";

export async function GET(req: NextRequest) {
  const auth = await requirePermission("results:export");
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const cycleIdParam = sp.get("cycleId");
  const userIdParam = sp.get("userId");

  const cycle = cycleIdParam
    ? await prisma.assessmentCycle.findUnique({ where: { id: Number(cycleIdParam) } })
    : await prisma.assessmentCycle.findFirst({ orderBy: { createdAt: "desc" } });

  if (!cycle) {
    return NextResponse.json({ error: "Không tìm thấy đợt đánh giá." }, { status: 404 });
  }

  const wb = XLSX.utils.book_new();
  let fileName = `DBI_TongHop_NhanSu_${cycle.code}.xlsx`;

  if (userIdParam) {
    const targetUserId = Number(userIdParam);
    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      include: { department: true },
    });
    if (!targetUser) {
      return NextResponse.json({ error: "Không tìm thấy nhân sự." }, { status: 404 });
    }

    const [pillars, userLogs] = await Promise.all([
      prisma.pillar.findMany({
        where: { versionId: cycle.versionId, isActive: true },
        orderBy: { sortOrder: "asc" },
      }),
      prisma.assessmentLog.findMany({
        where: {
          actorId: targetUserId,
          assessment: {
            cycleId: cycle.id,
            criterion: { pillar: { isActive: true } },
          },
        },
        include: {
          assessment: {
            include: {
              criterion: { include: { pillar: true } },
              evidences: { include: { evidence: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // Chỉ lấy kết quả đánh giá mới nhất của chính nhân sự này trên từng tiêu chí họ đã đánh giá
    const latestMap = new Map<number, (typeof userLogs)[number]>();
    for (const log of userLogs) {
      if (!latestMap.has(log.assessmentId)) {
        latestMap.set(log.assessmentId, log);
      }
    }

    const evaluatedItems = Array.from(latestMap.values())
      .map((log) => {
        const score = extractUserScoreFromLog(log);
        return {
          log,
          assessment: log.assessment,
          criterion: log.assessment.criterion,
          score,
          scoreDesc: getLevelDesc(log.assessment.criterion, score),
        };
      })
      .sort((a, b) => a.criterion.sortOrder - b.criterion.sortOrder);

    // Sheet 1: Tổng hợp theo trụ cột của riêng nhân sự này
    const pillarSummaryRows = pillars
      .map((p) => {
        const items = evaluatedItems.filter((x) => x.criterion.pillarId === p.id);
        const scores = items.filter((x) => x.score !== null).map((x) => x.score as number);
        return {
          "Họ và tên": targetUser.fullName,
          "Username": targetUser.username,
          "Phòng ban": targetUser.department?.name || "",
          "Vai trò": ROLE_LABELS[targetUser.role as RoleName] || targetUser.role,
          "Đợt đánh giá": cycle.code,
          "Mã trụ cột": p.code,
          "Tên trụ cột": p.name,
          "Số tiêu chí đã đánh giá": items.length,
          "Điểm TB nhân sự đánh giá": averageNumbers(scores) ?? "",
        };
      })
      .filter((r) => r["Số tiêu chí đã đánh giá"] > 0);

    const wsSummary = XLSX.utils.json_to_sheet(
      pillarSummaryRows.length > 0
        ? pillarSummaryRows
        : [
            {
              "Họ và tên": targetUser.fullName,
              "Username": targetUser.username,
              "Phòng ban": targetUser.department?.name || "",
              "Vai trò": ROLE_LABELS[targetUser.role as RoleName] || targetUser.role,
              "Đợt đánh giá": cycle.code,
              "Ghi chú": "Nhân sự chưa thực hiện đánh giá tiêu chí nào trong đợt này.",
            },
          ]
    );
    XLSX.utils.book_append_sheet(wb, wsSummary, "TongHop_TruCot");

    // Sheet 2: Chi tiết từng tiêu chí nhân sự này đã đánh giá
    const detailRows = evaluatedItems.map((item, idx) => ({
      "STT": idx + 1,
      "Mã tiêu chí": item.criterion.code,
      "Trụ cột": `${item.criterion.pillar.code} - ${item.criterion.pillar.name}`,
      "Nhóm tiêu chí": item.criterion.groupName,
      "Nội dung tiêu chí": item.criterion.name,
      "Hành động đánh giá": getActionLabel(item.log.action),
      "Điểm nhân sự đánh giá":
        item.score !== null ? item.score : item.log.action === "PROPOSE_NA" ? "N/A" : "",
      "Mô tả mức điểm đã chọn": item.scoreDesc || "",
      "Giải trình / Nhận xét của nhân sự": item.log.comment || "",
      "Bằng chứng đính kèm": item.assessment.evidences
        .map((e) => `${e.evidence.code}: ${e.evidence.title}`)
        .join(" | "),
      "Thời gian đánh giá": new Date(item.log.createdAt).toLocaleString("vi-VN"),
      "Trạng thái hiện tại": item.assessment.status,
    }));

    const wsDetail = XLSX.utils.json_to_sheet(
      detailRows.length > 0
        ? detailRows
        : [{ "Thông báo": "Nhân sự chưa có tiêu chí nào đã đánh giá trong đợt này." }]
    );
    XLSX.utils.book_append_sheet(wb, wsDetail, "ChiTiet_DanhGia");

    fileName = `DBI_KetQua_${targetUser.username}_${cycle.code}.xlsx`;
  } else {
    // Xuất tổng hợp tất cả nhân sự (dựa trên kết quả thực tế từng người đã đánh giá)
    const [users, cycleLogs] = await Promise.all([
      prisma.user.findMany({
        include: { department: true },
        orderBy: [{ role: "asc" }, { id: "asc" }],
      }),
      prisma.assessmentLog.findMany({
        where: {
          assessment: {
            cycleId: cycle.id,
            criterion: { pillar: { isActive: true } },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const rows = users.map((u) => {
      const latestMap = new Map<number, (typeof cycleLogs)[number]>();
      for (const log of cycleLogs) {
        if (log.actorId === u.id && !latestMap.has(log.assessmentId)) {
          latestMap.set(log.assessmentId, log);
        }
      }
      const entries = Array.from(latestMap.values());
      const scores = entries
        .map((l) => extractUserScoreFromLog(l))
        .filter((s): s is number => s !== null);

      return {
        "Họ và tên": u.fullName,
        "Username": u.username,
        "Phòng ban": u.department?.name || "",
        "Vai trò": ROLE_LABELS[u.role as RoleName] || u.role,
        "Số tiêu chí đã đánh giá": entries.length,
        "Điểm TB nhân sự đánh giá": averageNumbers(scores) ?? "",
        "Đánh giá gần nhất": entries[0]
          ? new Date(entries[0].createdAt).toLocaleString("vi-VN")
          : "",
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, "TongHop_NhanSu");
  }

  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return new NextResponse(buf, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fileName}"`,
    },
  });
}
