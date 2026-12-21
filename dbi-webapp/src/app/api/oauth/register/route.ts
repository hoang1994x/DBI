import { NextRequest, NextResponse } from "next/server";
import {
  createStatelessClientId,
  isAllowedRedirectUri,
  MCP_DEFAULT_SCOPE,
  mcpCorsHeaders,
  oauthJsonError,
} from "@/lib/mcp-oauth";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as {
    client_name?: string;
    redirect_uris?: unknown;
    grant_types?: string[];
    response_types?: string[];
    token_endpoint_auth_method?: string;
    scope?: string;
  } | null;

  if (!body || !Array.isArray(body.redirect_uris) || body.redirect_uris.length === 0) {
    return oauthJsonError(
      "invalid_client_metadata",
      "redirect_uris là bắt buộc và phải là mảng không rỗng."
    );
  }

  const redirectUris: string[] = [];
  for (const raw of body.redirect_uris) {
    if (typeof raw !== "string" || !isAllowedRedirectUri(raw)) {
      return oauthJsonError(
        "invalid_redirect_uri",
        `redirect_uri không hợp lệ (chỉ chấp nhận https:// hoặc http://localhost): ${String(raw)}`
      );
    }
    redirectUris.push(raw);
  }

  const clientName =
    typeof body.client_name === "string" && body.client_name.trim()
      ? body.client_name.trim().slice(0, 80)
      : "MCP Client";

  const clientId = createStatelessClientId(clientName, redirectUris);

  return NextResponse.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName,
      redirect_uris: redirectUris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: body.scope || MCP_DEFAULT_SCOPE,
    },
    { status: 201, headers: mcpCorsHeaders() }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}
