import crypto from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createDbiMcpServer } from "./dbi-server";
import { loadEnvIfNeeded } from "./env";
import { prisma } from "@/lib/prisma";
import {
  createStatelessClientId,
  issueMcpTokenPair,
  resolveOAuthClient,
  signAuthorizationCode,
  verifyAuthorizationCode,
  verifyMcpToken,
  verifyPkceS256,
} from "@/lib/mcp-oauth";

function extractText(result: unknown): string {
  const obj = result as { content?: unknown };
  const arr = Array.isArray(obj?.content)
    ? (obj.content as Array<{ type?: string; text?: string }>)
    : [];
  return arr[0]?.text ?? "";
}

async function run() {
  loadEnvIfNeeded();
  const server = createDbiMcpServer();
  const client = new Client({ name: "dbi-mcp-smoke-test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const tools = await client.listTools();
  const resources = await client.listResources();
  const prompts = await client.listPrompts();

  console.log("TOOLS:", tools.tools.map((t) => t.name));
  console.log("RESOURCES:", resources.resources.map((r) => r.uri));
  console.log("PROMPTS:", prompts.prompts.map((p) => p.name));

  const cyclesRes = await client.callTool({ name: "list_cycles", arguments: {} });
  console.log("list_cycles:", extractText(cyclesRes).slice(0, 220));

  const progressRes = await client.callTool({ name: "get_pillar_progress", arguments: {} });
  console.log("get_pillar_progress:", extractText(progressRes).slice(0, 300));

  const pendingRes = await client.callTool({
    name: "list_pending_personnel",
    arguments: { state: "ALL" },
  });
  console.log("list_pending_personnel:", extractText(pendingRes).slice(0, 300));

  const rubricRes = await client.readResource({ uri: "dbi://rubric/levels" });
  console.log("rubric_levels:", (rubricRes.contents[0] as { text?: string })?.text?.slice(0, 160));

  // Verify OAuth 2.1 + PKCE S256 token flow
  const clientId = createStatelessClientId("Test MCP Client", ["http://127.0.0.1:8787/callback"]);
  const resolved = await resolveOAuthClient(clientId, "http://127.0.0.1:8787/callback");
  if (!resolved || resolved.clientId !== clientId) {
    throw new Error("OAuth client resolution failed");
  }
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(codeVerifier).digest("base64url");
  const code = await signAuthorizationCode({
    userId: 1,
    username: "0947",
    clientId,
    redirectUri: "http://127.0.0.1:8787/callback",
    codeChallenge,
    scope: "dbi:read",
  });
  const codeClaims = await verifyAuthorizationCode(code);
  if (!codeClaims || !verifyPkceS256(codeVerifier, codeClaims.codeChallenge)) {
    throw new Error("PKCE verification failed");
  }
  const pair = await issueMcpTokenPair({
    userId: codeClaims.userId,
    username: codeClaims.username,
    clientId: codeClaims.clientId,
    scope: codeClaims.scope,
  });
  const verifiedAccess = await verifyMcpToken(pair.accessToken, "mcp_access");
  if (!verifiedAccess || verifiedAccess.username !== "0947") {
    throw new Error("Access token verification failed");
  }
  console.log("OAUTH_PKCE_OK:", {
    clientIdPrefix: clientId.slice(0, 16),
    scope: verifiedAccess.scope,
  });

  await client.close();
  await server.close();
  await prisma.$disconnect();
}

run().catch(async (err) => {
  console.error("MCP SMOKE TEST FAILED:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
