import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { UserRole } from "@prisma/client";

// Cập nhật phân công 4 tuyến cho 1 tiêu chí cụ thể
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== UserRole.ADMIN) {
    return NextResponse.json({ error: "Chỉ Admin mới được điều chỉnh phân công." }, { status: 403 });
  }

  const { id } = await context.params;
  const assignmentId = Number(id);
  const body = await req.json();
  const { assessorId, crossCheckerId, reviewerId, approverL1Id, approverL2Id } = body;

  if (
    assessorId &&
    (assessorId === crossCheckerId || assessorId === approverL1Id || assessorId === approverL2Id)
  ) {
    return NextResponse.json(
      { error: "Vi phạm SoD: Người tự chấm không được trùng người kiểm tra chéo hoặc người duyệt." },
      { status: 400 }
    );
  }

  const updated = await prisma.criterionAssignment.update({
    where: { id: assignmentId },
    data: {
      assessorId: assessorId ? Number(assessorId) : null,
      crossCheckerId: crossCheckerId ? Number(crossCheckerId) : null,
      reviewerId: reviewerId ? Number(reviewerId) : null,
      approverL1Id: approverL1Id ? Number(approverL1Id) : null,
      approverL2Id: approverL2Id ? Number(approverL2Id) : null,
    },
  });

  return NextResponse.json({ assignment: updated });
}
