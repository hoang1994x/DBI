import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import path from "path";
import fs from "fs/promises";

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const rawTitle = (formData.get("title") as string | null)?.trim();
    const title = rawTitle || file?.name || "Hồ sơ bằng chứng";
    const rawCode = (formData.get("code") as string | null)?.trim();
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const code = rawCode || `BC-${Date.now().toString().slice(-6)}-${rand}`;
    const periodScope = (formData.get("periodScope") as string | null)?.trim() || "Q4/2026";
    const notes = (formData.get("notes") as string | null)?.trim() || null;

    if (!file) {
      return NextResponse.json({ error: "Vui lòng chọn tệp tin để tải lên." }, { status: 400 });
    }

    const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads/evidences");
    await fs.mkdir(uploadDir, { recursive: true });

    const safeName = `${Date.now()}_${rand}_${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const fullPath = path.join(uploadDir, safeName);
    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(fullPath, buffer);

    const evidence = await prisma.evidence.create({
      data: {
        code: code.trim(),
        title: title.trim(),
        periodScope: periodScope.trim(),
        filePath: safeName,
        referenceUrl: `/api/evidences/file/${safeName}`,
        notes,
        departmentId: user.departmentId,
        dataDate: new Date(),
        uploadedById: user.id,
      },
      include: {
        uploadedBy: { select: { id: true, fullName: true, role: true } },
      },
    });

    return NextResponse.json({ evidence }, { status: 201 });
  } catch (err) {
    console.error("Upload error:", err);
    return NextResponse.json({ error: "Lỗi tải tệp bằng chứng." }, { status: 500 });
  }
}
