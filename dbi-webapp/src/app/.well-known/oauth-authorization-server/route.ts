import { NextRequest, NextResponse } from "next/server";
import { getPublicOrigin, MCP_SUPPORTED_SCOPES, mcpCorsHeaders } from "@/lib/mcp-oauth";

export async function GET(req: NextRequest) {
  const origin = getPublicOrigin(req);
  return NextResponse.json(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/api/oauth/token`,
      registration_endpoint: `${origin}/api/oauth/register`,
      revocation_endpoint: `${origin}/api/oauth/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: MCP_SUPPORTED_SCOPES,
      client_id_metadata_document_supported: true,
    },
    { headers: mcpCorsHeaders() }
  );
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}
