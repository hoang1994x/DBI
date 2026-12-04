import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import path from "path";
import fs from "fs/promises";

const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".zip": "application/zip",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ filename: string }> }
) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { filename } = await context.params;
  const cleanName = path.basename(filename);
  const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./uploads/evidences");
  const fullPath = path.join(uploadDir, cleanName);

  try {
    const fileBuf = await fs.readFile(fullPath);
    const ext = path.extname(cleanName).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    return new NextResponse(fileBuf, {
      headers: {
        "Content-Disposition": `inline; filename="${cleanName}"`,
        "Content-Type": contentType,
      },
    });
  } catch {
    return NextResponse.json({ error: "Không tìm thấy tệp." }, { status: 404 });
  }
}
