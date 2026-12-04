import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const auth = await requirePermission("config:view");
  if (auth.error) return auth.error;

  const versionId = req.nextUrl.searchParams.get("versionId");
  const pillarCode = req.nextUrl.searchParams.get("pillar");
  const q = req.nextUrl.searchParams.get("q")?.trim();

  const whereClause: Record<string, unknown> = {};
  if (versionId) {
    whereClause.pillar = { versionId: Number(versionId) };
  }
  if (pillarCode && pillarCode !== "ALL") {
    whereClause.pillar = { ...(whereClause.pillar as object), code: pillarCode };
  }
  if (q) {
    whereClause.OR = [{ code: { contains: q } }, { name: { contains: q } }];
  }

  const criteria = await prisma.criterion.findMany({
    where: whereClause,
    include: { pillar: { select: { id: true, code: true, name: true } } },
    orderBy: { sortOrder: "asc" },
    take: 250,
  });

  return NextResponse.json({ criteria });
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission("config:manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const { id, name, evidenceHint, weight, isActive, level0Desc, level3Desc, level5Desc } = body;

  if (!id) return NextResponse.json({ error: "Thiếu id tiêu chí." }, { status: 400 });

  const updated = await prisma.criterion.update({
    where: { id: Number(id) },
    data: {
      ...(name !== undefined ? { name: String(name).trim() } : {}),
      ...(evidenceHint !== undefined ? { evidenceHint: String(evidenceHint).trim() } : {}),
      ...(weight !== undefined ? { weight: Number(weight) } : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
      ...(level0Desc !== undefined ? { level0Desc: String(level0Desc) } : {}),
      ...(level3Desc !== undefined ? { level3Desc: String(level3Desc) } : {}),
      ...(level5Desc !== undefined ? { level5Desc: String(level5Desc) } : {}),
    },
  });

  return NextResponse.json({ criterion: updated });
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission("config:manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const {
    pillarId,
    code,
    groupName,
    name,
    evidenceHint,
    weight,
    level0Desc,
    level1Desc,
    level2Desc,
    level3Desc,
    level4Desc,
    level5Desc,
  } = body;

  if (!pillarId || !code?.trim() || !name?.trim()) {
    return NextResponse.json({ error: "Thiếu trụ cột, mã hoặc tên tiêu chí." }, { status: 400 });
  }

  const pId = Number(pillarId);
  const count = await prisma.criterion.count({ where: { pillarId: pId } });

  const created = await prisma.$transaction(async (tx) => {
    const criterion = await tx.criterion.create({
      data: {
        pillarId: pId,
        code: code.trim().toUpperCase(),
        groupName: groupName?.trim() || "Chung",
        name: name.trim(),
        evidenceHint: evidenceHint?.trim() || null,
        weight: Number(weight || 1),
        level0Desc: level0Desc?.trim() || null,
        level1Desc: level1Desc?.trim() || null,
        level2Desc: level2Desc?.trim() || null,
        level3Desc: level3Desc?.trim() || null,
        level4Desc: level4Desc?.trim() || null,
        level5Desc: level5Desc?.trim() || null,
        sortOrder: count + 1,
        isActive: true,
      },
    });

    // Tự động thêm vào các đợt đánh giá đang OPEN thuộc cùng phiên bản
    const pillar = await tx.pillar.findUnique({ where: { id: pId } });
    if (pillar) {
      const openCycles = await tx.assessmentCycle.findMany({
        where: { versionId: pillar.versionId, status: "OPEN" },
      });
      for (const cy of openCycles) {
        const assign = await tx.criterionAssignment.create({
          data: {
            cycleId: cy.id,
            criterionId: criterion.id,
          },
        });
        await tx.assessment.create({
          data: {
            assignmentId: assign.id,
            cycleId: cy.id,
            criterionId: criterion.id,
            applicableScope: cy.scope,
            target2027: 3,
            target2030: 4,
          },
        });
      }
    }

    return criterion;
  });

  return NextResponse.json({ criterion: created }, { status: 201 });
}
