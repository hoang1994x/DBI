import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getEffectivePermissionsForRole } from "@/lib/rbac-server";
import type { RoleName } from "@/lib/rbac";
import {
  consumeAuthCodeOnce,
  issueMcpTokenPair,
  mcpCorsHeaders,
  oauthJsonError,
  verifyAuthorizationCode,
  verifyMcpToken,
  verifyPkceS256,
} from "@/lib/mcp-oauth";

async function parseTokenBody(req: NextRequest): Promise<Record<string, string>> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  }
  const text = await req.text();
  const params = new URLSearchParams(text);
  const out: Record<string, string> = {};
  params.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

function extractBasicClientId(req: NextRequest): string | undefined {
  const authHeader = req.headers.get("authorization");
  if (!authHeader?.startsWith("Basic ")) return undefined;
  try {
    const decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString("utf8");
    const sepIndex = decoded.indexOf(":");
    const rawId = sepIndex >= 0 ? decoded.slice(0, sepIndex) : decoded;
    return rawId ? decodeURIComponent(rawId) : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(req: NextRequest) {
  const body = await parseTokenBody(req);
  const grantType = body.grant_type;
  const clientIdFromAuth = extractBasicClientId(req);

  if (grantType === "authorization_code") {
    const { code, code_verifier: codeVerifier, redirect_uri: redirectUri } = body;
    const clientId = body.client_id || clientIdFromAuth;
    if (!code || !codeVerifier || !redirectUri || !clientId) {
      return oauthJsonError(
        "invalid_request",
        "Thiếu code, code_verifier, redirect_uri hoặc client_id."
      );
    }

    const claims = await verifyAuthorizationCode(code);
    if (!claims) {
      return oauthJsonError("invalid_grant", "Authorization code không hợp lệ hoặc đã hết hạn.");
    }
    if (!consumeAuthCodeOnce(claims.jti, claims.exp || Math.floor(Date.now() / 1000) + 300)) {
      return oauthJsonError("invalid_grant", "Authorization code đã được sử dụng.");
    }
    if (claims.clientId !== clientId || claims.redirectUri !== redirectUri) {
      return oauthJsonError("invalid_grant", "client_id hoặc redirect_uri không khớp.");
    }
    if (!verifyPkceS256(codeVerifier, claims.codeChallenge)) {
      return oauthJsonError("invalid_grant", "Xác thực PKCE (code_verifier) thất bại.");
    }

    const user = await prisma.user.findUnique({
      where: { id: claims.userId },
      select: { id: true, username: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
      return oauthJsonError("invalid_grant", "Tài khoản không tồn tại hoặc đã bị khóa.");
    }

    const permissions = await getEffectivePermissionsForRole(user.role as RoleName);
    if (!permissions.includes("dashboard:view")) {
      return oauthJsonError("access_denied", "Tài khoản không còn quyền truy cập DBI.");
    }

    const pair = await issueMcpTokenPair({
      userId: user.id,
      username: user.username,
      clientId: claims.clientId,
      scope: claims.scope,
      resource: claims.resource,
    });

    return NextResponse.json(
      {
        access_token: pair.accessToken,
        token_type: "Bearer",
        expires_in: pair.expiresIn,
        refresh_token: pair.refreshToken,
        scope: claims.scope,
      },
      { headers: mcpCorsHeaders() }
    );
  }

  if (grantType === "refresh_token") {
    const refreshToken = body.refresh_token;
    if (!refreshToken) {
      return oauthJsonError("invalid_request", "Thiếu refresh_token.");
    }

    const claims = await verifyMcpToken(refreshToken, "mcp_refresh");
    if (!claims) {
      return oauthJsonError("invalid_grant", "Refresh token không hợp lệ hoặc đã hết hạn.");
    }
    if (body.client_id && body.client_id !== claims.clientId) {
      return oauthJsonError("invalid_grant", "client_id không khớp với refresh token.");
    }

    const user = await prisma.user.findUnique({
      where: { id: claims.userId },
      select: { id: true, username: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) {
      return oauthJsonError("invalid_grant", "Tài khoản không tồn tại hoặc đã bị khóa.");
    }

    const permissions = await getEffectivePermissionsForRole(user.role as RoleName);
    if (!permissions.includes("dashboard:view")) {
      return oauthJsonError("access_denied", "Tài khoản không còn quyền truy cập DBI.");
    }

    const pair = await issueMcpTokenPair({
      userId: user.id,
      username: user.username,
      clientId: claims.clientId,
      scope: claims.scope,
      resource: claims.resource,
    });

    return NextResponse.json(
      {
        access_token: pair.accessToken,
        token_type: "Bearer",
        expires_in: pair.expiresIn,
        refresh_token: pair.refreshToken,
        scope: claims.scope,
      },
      { headers: mcpCorsHeaders() }
    );
  }

  return oauthJsonError("unsupported_grant_type", `grant_type "${grantType || ""}" không được hỗ trợ.`);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}
