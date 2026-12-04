import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAnyPermission, requirePermission } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

export async function GET() {
  const auth = await requireAnyPermission(["admin:users_manage", "results:view_all"]);
  if (auth.error) return auth.error;

  const [users, departments] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        hrmId: true,
        username: true,
        email: true,
        fullName: true,
        role: true,
        position: true,
        dataSource: true,
        lastHrmSyncedAt: true,
        isActive: true,
        department: { select: { id: true, code: true, name: true } },
      },
      orderBy: { id: "asc" },
    }),
    prisma.department.findMany({ orderBy: { id: "asc" } }),
  ]);

  return NextResponse.json({ users, departments });
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission("admin:users_manage");
  if (auth.error) return auth.error;

  const body = await req.json();
  const { username, fullName, email, role, departmentId, password } = body;

  if (!username?.trim() || !fullName?.trim() || !role) {
    return NextResponse.json({ error: "Thiếu thông tin bắt buộc." }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(password || "Dbi@2026", 10);

  const created = await prisma.user.create({
    data: {
      username: username.trim(),
      fullName: fullName.trim(),
      email: email?.trim() || null,
      role: role as UserRole,
      departmentId: departmentId ? Number(departmentId) : null,
      passwordHash,
    },
  });

  return NextResponse.json({ user: { id: created.id, username: created.username } }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAnyPermission(["admin:users_manage", "admin:rbac_manage"]);
  if (auth.error) return auth.error;

  const body = await req.json();
  const { id, role, departmentId, isActive } = body as {
    id?: number;
    role?: UserRole;
    departmentId?: number | null;
    isActive?: boolean;
  };

  if (!id) {
    return NextResponse.json({ error: "Thiếu id nhân sự." }, { status: 400 });
  }

  const targetId = Number(id);
  if (targetId === auth.user.id) {
    if (role !== undefined && role !== UserRole.ADMIN) {
      return NextResponse.json(
        { error: "Không thể tự hạ vai trò Admin của chính tài khoản đang đăng nhập." },
        { status: 400 }
      );
    }
    if (isActive === false) {
      return NextResponse.json(
        { error: "Không thể tự khóa tài khoản đang đăng nhập." },
        { status: 400 }
      );
    }
  }

  const updated = await prisma.user.update({
    where: { id: targetId },
    data: {
      ...(role !== undefined ? { role } : {}),
      ...(departmentId !== undefined
        ? { departmentId: departmentId ? Number(departmentId) : null }
        : {}),
      ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      role: true,
      isActive: true,
      departmentId: true,
      department: { select: { id: true, code: true, name: true } },
    },
  });

  return NextResponse.json({ user: updated });
}
