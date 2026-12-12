import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import { UserRole } from "@prisma/client";
import {
  PERMISSION_LABELS,
  type Permission,
  type RoleName,
} from "./rbac";
import { getEffectivePermissionsForRole } from "./rbac-server";
import {
  hrmExchangeRefreshToken,
  hrmValidateSession,
  resolveOrCreateHrmUser,
} from "./hrm";

const secretKey =
  process.env.JWT_SECRET || "dbi-enterprise-internal-super-secret-key";
const key = new TextEncoder().encode(secretKey);

export const SESSION_COOKIE = "dbi_session";
export const HRM_TOKEN_COOKIE = "dbi_hrm_access";
export const LOGOUT_FLAG_COOKIE = "dbi_logged_out";

const SHARED_ACCESS_COOKIE_NAMES = [
  "accessToken",
  "access_token",
  "token",
  "jwt",
  "auth_token",
];
const SHARED_REFRESH_COOKIE_NAMES = ["refreshToken", "refresh_token"];

export interface SessionPayload {
  userId: number;
  username: string;
  fullName: string;
  role: UserRole;
  departmentId: number | null;
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(key);
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
    });
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export function attachSessionCookies(
  res: NextResponse,
  sessionToken: string,
  _hrmAccessToken?: string | null
) {
  const secure = process.env.NODE_ENV === "production";
  // Host-Only cookie (không đặt domain .dkpharma.io.vn để tránh ghi đè cookie chung của các app nội bộ khác)
  res.cookies.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });

  // Dọn cookie thừa cũ (nếu trình duyệt còn lưu từ phiên bản trước)
  res.cookies.set(HRM_TOKEN_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  res.cookies.set(LOGOUT_FLAG_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function getSharedHrmTokensFromCookies(): Promise<{
  accessToken: string | null;
  refreshToken: string | null;
  loggedOutLocally: boolean;
}> {
  const cookieStore = await cookies();

  let accessToken: string | null = null;
  for (const name of SHARED_ACCESS_COOKIE_NAMES) {
    const val = cookieStore.get(name)?.value?.trim();
    if (val) {
      accessToken = val;
      break;
    }
  }

  let refreshToken: string | null = null;
  for (const name of SHARED_REFRESH_COOKIE_NAMES) {
    const val = cookieStore.get(name)?.value?.trim();
    if (val) {
      refreshToken = val;
      break;
    }
  }

  const loggedOutLocally = cookieStore.get(LOGOUT_FLAG_COOKIE)?.value === "1";

  return { accessToken, refreshToken, loggedOutLocally };
}

export async function trySharedCookieSso(options?: {
  accessTokenOverride?: string | null;
  refreshTokenOverride?: string | null;
  ignoreLogoutFlag?: boolean;
}) {
  const fromCookies = await getSharedHrmTokensFromCookies();
  if (!options?.ignoreLogoutFlag && fromCookies.loggedOutLocally) {
    return null;
  }

  let accessToken = options?.accessTokenOverride || fromCookies.accessToken;
  const refreshToken = options?.refreshTokenOverride || fromCookies.refreshToken;

  if (!accessToken && !refreshToken) {
    return null;
  }

  if (accessToken) {
    try {
      const profile = await hrmValidateSession(accessToken);
      const user = await resolveOrCreateHrmUser(profile);
      return { user, hrmAccessToken: accessToken };
    } catch {
      // Nếu accessToken hết hạn và có refreshToken thì thử gia hạn qua HRM
      if (!refreshToken) return null;
    }
  }

  if (refreshToken) {
    try {
      const pair = await hrmExchangeRefreshToken(refreshToken);
      accessToken = pair.accessToken;
      const profile = await hrmValidateSession(accessToken);
      const user = await resolveOrCreateHrmUser(profile);
      return { user, hrmAccessToken: accessToken };
    } catch {
      return null;
    }
  }

  return null;
}

export async function getCurrentUser(options?: { skipSsoFallback?: boolean }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;

  if (token) {
    const payload = await verifySessionToken(token);
    if (payload) {
      const user = await prisma.user.findUnique({
        where: { id: payload.userId },
        select: {
          id: true,
          hrmId: true,
          username: true,
          email: true,
          fullName: true,
          role: true,
          departmentId: true,
          position: true,
          avatar: true,
          dataSource: true,
          isActive: true,
          department: {
            select: { id: true, code: true, name: true },
          },
        },
      });

      if (user && user.isActive) return user;
    }
  }

  // Fallback đọc cookie chung .dkpharma.io.vn nếu chưa kịp tạo dbi_session
  if (!options?.skipSsoFallback) {
    const sso = await trySharedCookieSso();
    if (sso?.user && sso.user.isActive) {
      return {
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
      };
    }
  }

  return null;
}

export type AuthenticatedUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function requirePermission(
  permission: Permission
): Promise<{ user: AuthenticatedUser; error?: never } | { user?: never; error: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 }) };
  }
  const effective = await getEffectivePermissionsForRole(user.role as RoleName);
  if (!effective.includes(permission)) {
    return {
      error: NextResponse.json(
        {
          error: `Không có quyền truy cập (RBAC): Yêu cầu quyền "${PERMISSION_LABELS[permission]}".`,
          requiredPermission: permission,
        },
        { status: 403 }
      ),
    };
  }
  return { user };
}

export async function requireAnyPermission(
  permissions: readonly Permission[]
): Promise<{ user: AuthenticatedUser; error?: never } | { user?: never; error: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 }) };
  }
  const effective = await getEffectivePermissionsForRole(user.role as RoleName);
  if (!permissions.some((p) => effective.includes(p))) {
    return {
      error: NextResponse.json(
        {
          error: "Không có quyền truy cập chức năng này theo phân quyền RBAC.",
          requiredPermissions: permissions,
        },
        { status: 403 }
      ),
    };
  }
  return { user };
}
