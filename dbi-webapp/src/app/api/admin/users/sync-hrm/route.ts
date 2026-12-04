import { NextRequest, NextResponse } from "next/server";
import { getSharedHrmTokensFromCookies, requirePermission } from "@/lib/auth";
import { hrmExchangeRefreshToken, HrmError, syncUsersFromHrm } from "@/lib/hrm";

export async function POST(req: NextRequest) {
  const auth = await requirePermission("admin:users_manage");
  if (auth.error) return auth.error;

  let body: { accessToken?: string } = {};
  try {
    body = await req.json();
  } catch {
    // Cho phép gọi POST rỗng dùng token HRM từ cookie hiện có
  }

  const cookieTokens = await getSharedHrmTokensFromCookies();
  let token = body.accessToken?.trim() || cookieTokens.accessToken;

  if (!token && cookieTokens.refreshToken) {
    try {
      const pair = await hrmExchangeRefreshToken(cookieTokens.refreshToken);
      token = pair.accessToken;
    } catch {
      // Sẽ báo lỗi rõ ở bước dưới
    }
  }

  if (!token) {
    return NextResponse.json(
      {
        error:
          "Chưa có phiên HRM Access Token. Vui lòng đăng nhập bằng tài khoản HRM (hoặc đi từ cổng app.dkpharma.io.vn) để đồng bộ danh sách nhân sự từ HRM.",
      },
      { status: 400 }
    );
  }

  try {
    const result = await syncUsersFromHrm(token);
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    if (err instanceof HrmError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("HRM sync error:", err);
    return NextResponse.json(
      { error: "Lỗi không xác định khi đồng bộ nhân sự từ HRM." },
      { status: 500 }
    );
  }
}
