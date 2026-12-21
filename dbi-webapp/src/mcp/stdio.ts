import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createDbiMcpServer } from "./dbi-server";
import { loadEnvIfNeeded } from "./env";
import { prisma } from "@/lib/prisma";

async function main() {
  loadEnvIfNeeded();
  const server = createDbiMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[dkpharma-dbi-mcp] MCP stdio server is running.");

  const shutdown = async () => {
    await server.close().catch(() => {});
    await prisma.$disconnect().catch(() => {});
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch(async (err) => {
  console.error("[dkpharma-dbi-mcp] Fatal error:", err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
