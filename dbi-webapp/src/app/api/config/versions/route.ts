import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Nhân bản một phiên bản bộ tiêu chí sang giai đoạn mới
export async function POST(req: NextRequest) {
  const auth = await requirePermission("config:version_manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const { sourceVersionId, newCode, newName, description } = body;

  if (!sourceVersionId || !newCode?.trim() || !newName?.trim()) {
    return NextResponse.json({ error: "Thiếu thông tin phiên bản mới." }, { status: 400 });
  }

  const source = await prisma.frameworkVersion.findUnique({
    where: { id: Number(sourceVersionId) },
    include: {
      pillars: {
        include: { criteria: true },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

  if (!source) {
    return NextResponse.json({ error: "Không tìm thấy phiên bản nguồn." }, { status: 404 });
  }

  const created = await prisma.$transaction(async (tx) => {
    const newVer = await tx.frameworkVersion.create({
      data: {
        code: newCode.trim(),
        name: newName.trim(),
        description: description?.trim() || `Nhân bản từ ${source.code}`,
        isActive: true,
      },
    });

    for (const p of source.pillars) {
      const newPillar = await tx.pillar.create({
        data: {
          versionId: newVer.id,
          code: p.code,
          name: p.name,
          weight: p.weight,
          description: p.description,
          sortOrder: p.sortOrder,
          isActive: p.isActive,
        },
      });

      if (p.criteria.length > 0) {
        await tx.criterion.createMany({
          data: p.criteria.map((c) => ({
            pillarId: newPillar.id,
            code: c.code,
            groupName: c.groupName,
            name: c.name,
            purpose: c.purpose,
            evidenceHint: c.evidenceHint,
            level0Desc: c.level0Desc,
            level1Desc: c.level1Desc,
            level2Desc: c.level2Desc,
            level3Desc: c.level3Desc,
            level4Desc: c.level4Desc,
            level5Desc: c.level5Desc,
            weight: c.weight,
            isActive: c.isActive,
            sortOrder: c.sortOrder,
          })),
        });
      }
    }

    return newVer;
  });

  return NextResponse.json({ version: created }, { status: 201 });
}
