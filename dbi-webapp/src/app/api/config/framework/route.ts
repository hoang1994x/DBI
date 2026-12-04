import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";

export async function GET() {
  const auth = await requirePermission("config:view");
  if (auth.error) return auth.error;

  const versions = await prisma.frameworkVersion.findMany({
    include: {
      pillars: {
        orderBy: { sortOrder: "asc" },
        include: {
          _count: { select: { criteria: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const activeCycle = await prisma.assessmentCycle.findFirst({
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ versions, activeCycle });
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission("config:manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const { pillars, cycleId, targetPhases, approvalLevels } = body as {
    pillars?: Array<{ id: number; weight: number; isActive: boolean }>;
    cycleId?: number;
    targetPhases?: Record<string, number>;
    approvalLevels?: number;
  };

  if (pillars && Array.isArray(pillars)) {
    const activeSum = pillars
      .filter((p) => p.isActive)
      .reduce((acc, p) => acc + Number(p.weight), 0);

    if (Math.abs(activeSum - 100) > 0.01) {
      return NextResponse.json(
        { error: `Tổng trọng số các trụ cột đang bật phải bằng 100% (hiện tại: ${activeSum}%).` },
        { status: 400 }
      );
    }

    await prisma.$transaction(
      pillars.map((p) =>
        prisma.pillar.update({
          where: { id: p.id },
          data: { weight: Number(p.weight), isActive: Boolean(p.isActive) },
        })
      )
    );
  }

  if (cycleId && (targetPhases || approvalLevels !== undefined)) {
    await prisma.assessmentCycle.update({
      where: { id: Number(cycleId) },
      data: {
        ...(targetPhases ? { targetPhases } : {}),
        ...(approvalLevels !== undefined
          ? { approvalLevels: approvalLevels === 1 ? 1 : 2 }
          : {}),
      },
    });
  }

  return NextResponse.json({ ok: true });
}
