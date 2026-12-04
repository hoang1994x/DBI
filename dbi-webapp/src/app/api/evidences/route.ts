import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const evidences = await prisma.evidence.findMany({
    include: {
      department: { select: { id: true, code: true, name: true } },
      uploadedBy: { select: { id: true, fullName: true, username: true } },
      _count: { select: { assessments: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ evidences });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { code, title, periodScope, referenceUrl, notes } = body;

  if (!title?.trim()) {
    return NextResponse.json({ error: "Tên hồ sơ bằng chứng không được trống." }, { status: 400 });
  }

  const finalCode =
    code?.trim() || `BC-${Date.now().toString().slice(-6)}`;

  const evidence = await prisma.evidence.create({
    data: {
      code: finalCode,
      title: title.trim(),
      periodScope: periodScope?.trim() || null,
      referenceUrl: referenceUrl?.trim() || null,
      notes: notes?.trim() || null,
      departmentId: user.departmentId,
      dataDate: new Date(),
      uploadedById: user.id,
    },
    include: {
      uploadedBy: { select: { id: true, fullName: true, role: true } },
    },
  });

  return NextResponse.json({ evidence }, { status: 201 });
}
