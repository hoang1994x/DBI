import { NextResponse } from "next/server";
import {
  attachSessionCookies,
  getCurrentUser,
  signSessionToken,
  trySharedCookieSso,
} from "@/lib/auth";
import { getEffectivePermissionsForRole } from "@/lib/rbac-server";
import type { RoleName } from "@/lib/rbac";

export async function GET() {
  const user = await getCurrentUser({ skipSsoFallback: true });
  if (user) {
    const permissions = await getEffectivePermissionsForRole(user.role as RoleName);
    return NextResponse.json(
      {
        user: {
          ...user,
          permissions,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // Tự động nhận diện phiên đăng nhập chung qua cookie domain gốc (.dkpharma.io.vn)
  const sso = await trySharedCookieSso();
  if (sso) {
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
        sso: true,
        user: {
          id: sso.user.id,
          hrmId: sso.user.hrmId,
          username: sso.user.username,
          email: sso.user.email,
          fullName: sso.user.fullName,
          role: sso.user.role,
          departmentId: sso.user.departmentId,
          position: sso.user.position,
          avatar: sso.user.avatar,
          dataSource: sso.user.dataSource,
          isActive: sso.user.isActive,
          department: sso.user.department,
          permissions,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    attachSessionCookies(res, sessionToken, sso.hrmAccessToken);
    return res;
  }

  return NextResponse.json(
    { user: null },
    { status: 401, headers: { "Cache-Control": "no-store" } }
  );
}
