import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 1. Lấy tất cả các phiếu mà người dùng đang đăng nhập được phân công ở bất kỳ vai trò nào
  const assignedAssessments = await prisma.assessment.findMany({
    where: {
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
    include: {
      cycle: { select: { id: true, code: true, name: true, status: true } },
      criterion: {
        include: { pillar: { select: { code: true, name: true } } },
      },
      assignment: true,
    },
    orderBy: { updatedAt: "desc" },
  });

  // 2. Lấy toàn bộ lịch sử thao tác (Audit Log) do chính người đăng nhập thực hiện
  const logs = await prisma.assessmentLog.findMany({
    where: { actorId: user.id },
    include: {
      assessment: {
        include: {
          cycle: { select: { code: true, name: true } },
          criterion: { select: { code: true, name: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  // 3. Thống kê kết quả đánh giá cá nhân
  const selfItems = assignedAssessments.filter(
    (a) => a.assignment.assessorId === user.id && a.selfScore !== null
  );
  const lockedSelfItems = selfItems.filter((a) => a.status === "LOCKED" && a.finalScore !== null);

  const avgMySelfScore =
    selfItems.length > 0
      ? Number(
          (selfItems.reduce((acc, cur) => acc + (cur.selfScore ?? 0), 0) / selfItems.length).toFixed(2)
        )
      : null;

  const avgFinalOnMyItems =
    lockedSelfItems.length > 0
      ? Number(
          (
            lockedSelfItems.reduce((acc, cur) => acc + (cur.finalScore ?? 0), 0) /
            lockedSelfItems.length
          ).toFixed(2)
        )
      : null;

  const adjustedCount = lockedSelfItems.filter((a) => a.selfScore !== a.finalScore).length;

  return NextResponse.json({
    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      department: user.department,
    },
    stats: {
      totalAssigned: assignedAssessments.length,
      totalActionsLogged: logs.length,
      selfScoredCount: selfItems.length,
      lockedCount: lockedSelfItems.length,
      avgMySelfScore,
      avgFinalOnMyItems,
      adjustedCount,
    },
    assignedAssessments,
    logs,
  });
}
