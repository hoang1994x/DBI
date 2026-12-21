import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";

const secretStr =
  process.env.JWT_SECRET || "dbi-enterprise-internal-super-secret-key";
const secretKey = new TextEncoder().encode(secretStr);

export const MCP_DEFAULT_SCOPE = "dbi:read";
export const MCP_SUPPORTED_SCOPES = [MCP_DEFAULT_SCOPE];

const usedAuthCodes = new Map<string, number>();

function cleanupUsedCodes() {
  const now = Date.now();
  for (const [jti, expMs] of usedAuthCodes.entries()) {
    if (expMs <= now) usedAuthCodes.delete(jti);
  }
}

export function consumeAuthCodeOnce(jti: string, expSeconds: number): boolean {
  cleanupUsedCodes();
  if (usedAuthCodes.has(jti)) return false;
  usedAuthCodes.set(jti, expSeconds * 1000);
  return true;
}

export function getPublicOrigin(req: NextRequest): string {
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "http";
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  return `${proto}://${host}`;
}

export function mcpCorsHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version",
    "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
    "Cache-Control": "no-store",
    ...(extra || {}),
  };
}

export function isAllowedRedirectUri(uri: string): boolean {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "[::1]")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function hmacSign(payloadB64: string): string {
  return crypto
    .createHmac("sha256", secretStr)
    .update(`mcp-client:${payloadB64}`)
    .digest("base64url");
}

export interface RegisteredMcpClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
}

export function createStatelessClientId(
  clientName: string,
  redirectUris: string[]
): string {
  const payload = Buffer.from(
    JSON.stringify({ n: clientName, r: redirectUris, t: Date.now() }),
    "utf8"
  ).toString("base64url");
  const sig = hmacSign(payload);
  return `mcpc_${payload}.${sig}`;
}

export function verifyStatelessClientId(clientId: string): RegisteredMcpClient | null {
  if (!clientId.startsWith("mcpc_")) return null;
  const body = clientId.slice(5);
  const dot = body.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = body.slice(0, dot);
  const sig = body.slice(dot + 1);
  const expected = hmacSign(payloadB64);

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      n?: string;
      r?: unknown;
    };
    if (!Array.isArray(decoded.r) || decoded.r.length === 0) return null;
    const redirectUris = decoded.r.filter((u): u is string => typeof u === "string" && isAllowedRedirectUri(u));
    if (redirectUris.length === 0) return null;
    return {
      clientId,
      clientName: decoded.n || "MCP Client",
      redirectUris,
    };
  } catch {
    return null;
  }
}

export async function resolveOAuthClient(
  clientId: string,
  redirectUri?: string | null
): Promise<RegisteredMcpClient | null> {
  const stateless = verifyStatelessClientId(clientId);
  if (stateless) return stateless;

  // Support loopback/localhost redirect for pre-known public client IDs or Client ID Metadata Document URLs
  if (clientId.startsWith("https://")) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(clientId, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const meta = (await res.json()) as {
          client_id?: string;
          client_name?: string;
          redirect_uris?: unknown;
        };
        if (meta.client_id === clientId && Array.isArray(meta.redirect_uris)) {
          const validUris = meta.redirect_uris.filter(
            (u): u is string => typeof u === "string" && isAllowedRedirectUri(u)
          );
          if (validUris.length > 0) {
            return {
              clientId,
              clientName: meta.client_name || new URL(clientId).hostname,
              redirectUris: validUris,
            };
          }
        }
      }
    } catch {
      // ignore metadata fetch failure
    }
  }

  // Fallback for MCP clients that pass a localhost or known ChatGPT OAuth callback without DCR
  if (redirectUri) {
    try {
      const u = new URL(redirectUri);
      const isLocalhost =
        u.protocol === "http:" &&
        (u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]");
      const isChatGptCallback =
        u.protocol === "https:" &&
        u.hostname === "chatgpt.com" &&
        (u.pathname === "/connector_platform_oauth_redirect" ||
          u.pathname.startsWith("/connector/oauth/"));

      if (isLocalhost || isChatGptCallback) {
        return {
          clientId,
          clientName: isChatGptCallback ? "ChatGPT MCP Connector" : clientId,
          redirectUris: [redirectUri],
        };
      }
    } catch {
      return null;
    }
  }

  return null;
}

export interface AuthCodeClaims {
  typ: "mcp_code";
  jti: string;
  userId: number;
  username: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource?: string;
  exp?: number;
}

export async function signAuthorizationCode(
  claims: Omit<AuthCodeClaims, "typ" | "jti" | "exp">
): Promise<string> {
  const jti = crypto.randomUUID();
  return new SignJWT({ ...claims, typ: "mcp_code", jti })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(secretKey);
}

export async function verifyAuthorizationCode(token: string): Promise<AuthCodeClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
    if (payload.typ !== "mcp_code") return null;
    return payload as unknown as AuthCodeClaims;
  } catch {
    return null;
  }
}

export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (!codeVerifier || codeVerifier.length < 43 || codeVerifier.length > 128) {
    return false;
  }
  const digest = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const a = Buffer.from(digest, "utf8");
  const b = Buffer.from(codeChallenge, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface McpTokenClaims {
  typ: "mcp_access" | "mcp_refresh";
  sub: string;
  userId: number;
  username: string;
  clientId: string;
  scope: string;
  resource?: string;
  exp?: number;
}

export async function issueMcpTokenPair(params: {
  userId: number;
  username: string;
  clientId: string;
  scope: string;
  resource?: string;
}) {
  const accessToken = await new SignJWT({
    typ: "mcp_access",
    userId: params.userId,
    username: params.username,
    clientId: params.clientId,
    scope: params.scope,
    ...(params.resource ? { resource: params.resource } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(params.userId))
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(secretKey);

  const refreshToken = await new SignJWT({
    typ: "mcp_refresh",
    userId: params.userId,
    username: params.username,
    clientId: params.clientId,
    scope: params.scope,
    ...(params.resource ? { resource: params.resource } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(params.userId))
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey);

  return { accessToken, refreshToken, expiresIn: 3600 };
}

export async function verifyMcpToken(
  token: string,
  expectedType: "mcp_access" | "mcp_refresh"
): Promise<McpTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
    if (payload.typ !== expectedType) return null;
    return payload as unknown as McpTokenClaims;
  } catch {
    return null;
  }
}

export function oauthJsonError(
  error: string,
  description: string,
  status = 400
): NextResponse {
  return NextResponse.json(
    { error, error_description: description },
    { status, headers: mcpCorsHeaders() }
  );
}
