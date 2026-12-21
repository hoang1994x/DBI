import { NextResponse } from "next/server";
import { mcpCorsHeaders } from "@/lib/mcp-oauth";

export async function POST() {
  return NextResponse.json({}, { status: 200, headers: mcpCorsHeaders() });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: mcpCorsHeaders() });
}
