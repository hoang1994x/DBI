import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDbiSummaryData } from "@/lib/dbi-summary";

export { getMaturityLevel } from "@/lib/dbi-summary";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cycleIdParam = req.nextUrl.searchParams.get("cycleId");
  const data = await getDbiSummaryData({
    cycleId: cycleIdParam ? Number(cycleIdParam) : undefined,
  });

  return NextResponse.json(data);
}
