import { NextRequest, NextResponse } from "next/server";
import {
  attachSessionCookies,
  signSessionToken,
  trySharedCookieSso,
} from "@/lib/auth";
import { getEffectivePermissionsForRole } from "@/lib/rbac-server";
import type { RoleName } from "@/lib/rbac";

export async function POST(req: NextRequest) {
  let body: { accessToken?: string; refreshToken?: string; force?: boolean } = {};
  try {
    body = await req.json();
  } catch {
    // Cho phép gọi POST không có body để đọc cookie domain chung
  }

  const hasExplicitToken = Boolean(body.accessToken || body.refreshToken);
  const sso = await trySharedCookieSso({
    accessTokenOverride: body.accessToken || null,
    refreshTokenOverride: body.refreshToken || null,
    ignoreLogoutFlag: hasExplicitToken || body.force === true,
  });

  if (!sso) {
    return NextResponse.json(
      { authenticated: false, error: "Không tìm thấy phiên đăng nhập chung HRM hợp lệ." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const sessionToken = await signSessionToken({
    userId: sso.user.id,
    username: sso.user.username,
    fullName: sso.user.fullName,
    role: sso.user.role,
    departmentId: sso.user.departmentId,
  });
  const permissions = await getEffectivePermissionsForRole(sso.user.role as RoleName);

  const res = NextResponse.json(
    {
      authenticated: true,
      user: {
        id: sso.user.id,
        hrmId: sso.user.hrmId,
        username: sso.user.username,
        email: sso.user.email,
        fullName: sso.user.fullName,
        role: sso.user.role,
        department: sso.user.department,
        position: sso.user.position,
        avatar: sso.user.avatar,
        dataSource: sso.user.dataSource,
        permissions,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );

  attachSessionCookies(res, sessionToken, sso.hrmAccessToken);
  return res;
}
