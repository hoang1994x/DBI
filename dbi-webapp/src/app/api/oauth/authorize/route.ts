import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getEffectivePermissionsForRole } from "@/lib/rbac-server";
import type { RoleName } from "@/lib/rbac";
import {
  isAllowedRedirectUri,
  MCP_DEFAULT_SCOPE,
  resolveOAuthClient,
  signAuthorizationCode,
} from "@/lib/mcp-oauth";

async function validateAuthorizeParams(params: {
  clientId: string;
  redirectUri: string;
  responseType: string;
  codeChallenge: string;
  codeChallengeMethod: string;
}) {
  if (params.responseType !== "code") {
    return { error: 'response_type phải là "code".' };
  }
  if (!params.clientId || !params.redirectUri) {
    return { error: "Thiếu tham số client_id hoặc redirect_uri." };
  }
  if (!isAllowedRedirectUri(params.redirectUri)) {
    return { error: "redirect_uri không hợp lệ (chỉ hỗ trợ https:// hoặc localhost)." };
  }
  if (!params.codeChallenge || params.codeChallengeMethod !== "S256") {
    return { error: "Yêu cầu bắt buộc PKCE với code_challenge_method=S256." };
  }

  const client = await resolveOAuthClient(params.clientId, params.redirectUri);
  if (!client || !client.redirectUris.includes(params.redirectUri)) {
    return { error: "MCP Client chưa được đăng ký hoặc redirect_uri không khớp." };
  }

  return { client };
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const clientId = sp.get("client_id") || "";
  const redirectUri = sp.get("redirect_uri") || "";
  const responseType = sp.get("response_type") || "";
  const codeChallenge = sp.get("code_challenge") || "";
  const codeChallengeMethod = sp.get("code_challenge_method") || "";
  const scope = sp.get("scope") || MCP_DEFAULT_SCOPE;

  const check = await validateAuthorizeParams({
    clientId,
    redirectUri,
    responseType,
    codeChallenge,
    codeChallengeMethod,
  });

  if ("error" in check) {
    return NextResponse.json({ valid: false, error: check.error }, { status: 400 });
  }

  const user = await getCurrentUser({ skipSsoFallback: true });
  let hasMcpPermission = false;
  if (user) {
    const perms = await getEffectivePermissionsForRole(user.role as RoleName);
    hasMcpPermission = perms.includes("dashboard:view");
  }

  return NextResponse.json({
    valid: true,
    clientName: check.client.clientName,
    redirectUri,
    scope,
    user: user
      ? {
          id: user.id,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          department: user.department,
        }
      : null,
    hasMcpPermission,
  });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    approve?: boolean;
    clientId?: string;
    redirectUri?: string;
    responseType?: string;
    codeChallenge?: string;
    codeChallengeMethod?: string;
    state?: string;
    scope?: string;
    resource?: string;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const check = await validateAuthorizeParams({
    clientId: body.clientId || "",
    redirectUri: body.redirectUri || "",
    responseType: body.responseType || "",
    codeChallenge: body.codeChallenge || "",
    codeChallengeMethod: body.codeChallengeMethod || "",
  });

  if ("error" in check) {
    return NextResponse.json({ error: check.error }, { status: 400 });
  }

  const callbackUrl = new URL(body.redirectUri!);

  if (!body.approve) {
    callbackUrl.searchParams.set("error", "access_denied");
    callbackUrl.searchParams.set("error_description", "Người dùng đã từ chối cấp quyền.");
    if (body.state) callbackUrl.searchParams.set("state", body.state);
    return NextResponse.json({ redirectTo: callbackUrl.toString() });
  }

  const user = await getCurrentUser({ skipSsoFallback: true });
  if (!user) {
    return NextResponse.json(
      { error: "Phiên đăng nhập chưa hợp lệ. Vui lòng đăng nhập lại." },
      { status: 401 }
    );
  }

  const perms = await getEffectivePermissionsForRole(user.role as RoleName);
  if (!perms.includes("dashboard:view")) {
    return NextResponse.json(
      { error: "Tài khoản không có quyền RBAC xem dữ liệu DBI (dashboard:view)." },
      { status: 403 }
    );
  }

  const code = await signAuthorizationCode({
    userId: user.id,
    username: user.username,
    clientId: check.client.clientId,
    redirectUri: body.redirectUri!,
    codeChallenge: body.codeChallenge!,
    scope: body.scope || MCP_DEFAULT_SCOPE,
    resource: body.resource || undefined,
  });

  callbackUrl.searchParams.set("code", code);
  if (body.state) callbackUrl.searchParams.set("state", body.state);

  return NextResponse.json({ redirectTo: callbackUrl.toString() });
}
