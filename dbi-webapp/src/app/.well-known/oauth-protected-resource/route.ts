import { NextRequest, NextResponse } from "next/server";
import { getPublicOrigin, MCP_SUPPORTED_SCOPES, mcpCorsHeaders } from "@/lib/mcp-oauth";

function buildProtectedResourceMetadata(req: NextRequest) {
  const origin = getPublicOrigin(req);
  return {
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: MCP_SUPPORTED_SCOPES,
    resource_name: "DK Pharma DBI MCP Server",
  };
}

export async function GET(req: NextRequest) {
  return NextResponse.json(buildProtectedResourceMetadata(req), {
    headers: mcpCorsHeaders(),
  });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}
