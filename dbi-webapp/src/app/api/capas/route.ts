import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { CapaActionType, CapaPriority, CapaStatus } from "@prisma/client";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cycleIdParam = req.nextUrl.searchParams.get("cycleId");
  const cycle = cycleIdParam
    ? await prisma.assessmentCycle.findUnique({ where: { id: Number(cycleIdParam) } })
    : await prisma.assessmentCycle.findFirst({ orderBy: { createdAt: "desc" } });

  if (!cycle) return NextResponse.json({ capas: [] });

  const capas = await prisma.capaAction.findMany({
    where: { cycleId: cycle.id },
    include: {
      criterion: { include: { pillar: { select: { code: true, name: true } } } },
      owner: { select: { id: true, fullName: true, username: true } },
      createdBy: { select: { id: true, fullName: true } },
    },
    orderBy: [{ priority: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json({ capas, cycle });
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const {
    cycleId,
    criterionId,
    title,
    description,
    actionType,
    priority,
    targetDate,
    kpi,
    budget,
  } = body;

  if (!cycleId || !criterionId || !title?.trim()) {
    return NextResponse.json({ error: "Thiếu thông tin bắt buộc cho hành động khắc phục." }, { status: 400 });
  }

  const code = `CAPA-${new Date().getFullYear()}-${Date.now().toString().slice(-4)}`;

  const capa = await prisma.capaAction.create({
    data: {
      code,
      cycleId: Number(cycleId),
      criterionId: Number(criterionId),
      title: title.trim(),
      description: description?.trim() || null,
      actionType: (actionType as CapaActionType) || CapaActionType.DATA_FIX,
      priority: (priority as CapaPriority) || CapaPriority.HIGH,
      ownerId: user.id,
      targetDate: targetDate ? new Date(targetDate) : null,
      kpi: kpi?.trim() || null,
      budget: budget?.trim() || null,
      status: CapaStatus.PLANNED,
      createdById: user.id,
    },
  });

  return NextResponse.json({ capa }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const { id, status } = body;
  if (!id || !status) {
    return NextResponse.json({ error: "Thiếu id hoặc trạng thái." }, { status: 400 });
  }

  const updated = await prisma.capaAction.update({
    where: { id: Number(id) },
    data: { status: status as CapaStatus },
  });

  return NextResponse.json({ capa: updated });
}
