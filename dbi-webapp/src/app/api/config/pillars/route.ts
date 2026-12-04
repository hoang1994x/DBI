import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const auth = await requirePermission("config:manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const { versionId, code, name, weight, description } = body;

  if (!versionId || !code?.trim() || !name?.trim()) {
    return NextResponse.json({ error: "Thiếu phiên bản, mã hoặc tên trụ cột." }, { status: 400 });
  }

  const count = await prisma.pillar.count({ where: { versionId: Number(versionId) } });

  const pillar = await prisma.pillar.create({
    data: {
      versionId: Number(versionId),
      code: code.trim().toUpperCase(),
      name: name.trim(),
      weight: Number(weight || 0),
      description: description?.trim() || null,
      sortOrder: count + 1,
      isActive: true,
    },
  });

  return NextResponse.json({ pillar }, { status: 201 });
}
