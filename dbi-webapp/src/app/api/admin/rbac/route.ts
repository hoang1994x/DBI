import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import {
  ALL_PERMISSIONS,
  ALL_ROLES,
  type RoleName,
} from "@/lib/rbac";
import {
  getFullRbacMatrix,
  invalidateRbacCache,
  sanitizeRolePermissions,
} from "@/lib/rbac-server";
import { UserRole } from "@prisma/client";

export async function GET() {
  const auth = await requirePermission("admin:rbac_manage");
  if (auth.error) return auth.error;

  const [matrix, users, departments] = await Promise.all([
    getFullRbacMatrix(),
    prisma.user.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        departmentId: true,
        department: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ role: "asc" }, { id: "asc" }],
    }),
    prisma.department.findMany({
      orderBy: { id: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  return NextResponse.json({
    matrix,
    users,
    departments,
    currentUserId: auth.user.id,
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requirePermission("admin:rbac_manage");
  if (auth.error) return auth.error;

  const body = await req.json();

  if (body?.resetToDefault === true) {
    await prisma.rolePermission.deleteMany();
    invalidateRbacCache();
    const matrix = await getFullRbacMatrix();
    return NextResponse.json({ matrix, reset: true });
  }

  const incomingMatrix = body?.matrix as Record<string, unknown> | undefined;
  if (!incomingMatrix || typeof incomingMatrix !== "object") {
    return NextResponse.json(
      { error: "Dữ liệu ma trận phân quyền không hợp lệ." },
      { status: 400 }
    );
  }

  const ops: Array<{
    role: UserRole;
    permission: string;
    granted: boolean;
  }> = [];

  for (const role of ALL_ROLES) {
    if (!(role in incomingMatrix)) continue;
    const sanitized = new Set(sanitizeRolePermissions(role as RoleName, incomingMatrix[role]));
    for (const perm of ALL_PERMISSIONS) {
      ops.push({
        role: role as UserRole,
        permission: perm,
        granted: sanitized.has(perm),
      });
    }
  }

  await prisma.$transaction(
    ops.map((item) =>
      prisma.rolePermission.upsert({
        where: {
          role_permission: {
            role: item.role,
            permission: item.permission,
          },
        },
        update: { granted: item.granted },
        create: {
          role: item.role,
          permission: item.permission,
          granted: item.granted,
        },
      })
    )
  );

  invalidateRbacCache();
  const matrix = await getFullRbacMatrix();
  return NextResponse.json({ matrix });
}
