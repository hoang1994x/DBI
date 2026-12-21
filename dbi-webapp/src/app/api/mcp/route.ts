import { NextRequest, NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { createDbiMcpServer } from "@/mcp/dbi-server";
import { getCurrentUser } from "@/lib/auth";
import { getEffectivePermissionsForRole } from "@/lib/rbac-server";
import type { RoleName } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import {
  getPublicOrigin,
  MCP_DEFAULT_SCOPE,
  mcpCorsHeaders,
  verifyMcpToken,
} from "@/lib/mcp-oauth";

async function authenticateMcpRequest(req: NextRequest): Promise<AuthInfo | null> {
  const authHeader = req.headers.get("authorization") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);

  if (bearerMatch) {
    const token = bearerMatch[1].trim();
    const claims = await verifyMcpToken(token, "mcp_access");
    if (!claims) return null;

    const user = await prisma.user.findUnique({
      where: { id: claims.userId },
      select: { id: true, username: true, role: true, isActive: true },
    });
    if (!user || !user.isActive) return null;

    const permissions = await getEffectivePermissionsForRole(user.role as RoleName);
    if (!permissions.includes("dashboard:view")) return null;

    return {
      token,
      clientId: claims.clientId,
      scopes: claims.scope ? claims.scope.split(/\s+/).filter(Boolean) : [MCP_DEFAULT_SCOPE],
      expiresAt: claims.exp,
      extra: {
        userId: user.id,
        username: user.username,
        role: user.role,
      },
    };
  }

  // Fallback: phiên đăng nhập trình duyệt hiện có quyền dashboard:view
  const sessionUser = await getCurrentUser({ skipSsoFallback: true });
  if (!sessionUser) return null;

  const permissions = await getEffectivePermissionsForRole(sessionUser.role as RoleName);
  if (!permissions.includes("dashboard:view")) return null;

  return {
    token: "session",
    clientId: "dbi-browser-session",
    scopes: [MCP_DEFAULT_SCOPE],
    extra: {
      userId: sessionUser.id,
      username: sessionUser.username,
      role: sessionUser.role,
    },
  };
}

async function handleMcpRequest(req: NextRequest): Promise<Response> {
  const authInfo = await authenticateMcpRequest(req);
  if (!authInfo) {
    const origin = getPublicOrigin(req);
    const resourceMetadataUrl = `${origin}/.well-known/oauth-protected-resource/api/mcp`;
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message:
            "Unauthorized: Yêu cầu đăng nhập OAuth 2.1 để cấp quyền truy cập MCP.",
        },
        id: null,
      },
      {
        status: 401,
        headers: mcpCorsHeaders({
          "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl}", scope="${MCP_DEFAULT_SCOPE}"`,
        }),
      }
    );
  }

  const server = createDbiMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(req, { authInfo });
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(mcpCorsHeaders())) {
      if (!headers.has(k)) headers.set(k, v);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

export async function POST(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function GET(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function DELETE(req: NextRequest) {
  return handleMcpRequest(req);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}
