import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { attachSessionCookies, signSessionToken } from "@/lib/auth";
import { hrmLogin, HrmError } from "@/lib/hrm";

export async function POST(req: NextRequest) {
  try {
    const { username, password } = await req.json();
    const cleanUser = String(username || "").trim();
    const cleanPass = String(password || "");

    if (!cleanUser || !cleanPass) {
      return NextResponse.json(
        { error: "Vui lòng nhập tên đăng nhập và mật khẩu." },
        { status: 400 }
      );
    }

    const allowLocal = process.env.ALLOW_LOCAL_LOGIN !== "false";

    // 1. Nếu là tài khoản LOCAL nội bộ (VD: tài khoản mẫu/dev) và bật ALLOW_LOCAL_LOGIN -> xác thực trực tiếp bằng bcrypt
    if (allowLocal) {
      const localUser = await prisma.user.findUnique({
        where: { username: cleanUser },
        include: { department: { select: { id: true, code: true, name: true } } },
      });

      if (localUser && localUser.dataSource === "LOCAL") {
        if (!localUser.isActive) {
          return NextResponse.json(
            { error: "Tài khoản đang bị tạm khóa." },
            { status: 403 }
          );
        }
        const valid = await bcrypt.compare(cleanPass, localUser.passwordHash);
        if (valid) {
          const token = await signSessionToken({
            userId: localUser.id,
            username: localUser.username,
            fullName: localUser.fullName,
            role: localUser.role,
            departmentId: localUser.departmentId,
          });
          const res = NextResponse.json({
            provider: "LOCAL",
            user: {
              id: localUser.id,
              username: localUser.username,
              fullName: localUser.fullName,
              role: localUser.role,
              department: localUser.department,
              position: localUser.position,
              avatar: localUser.avatar,
            },
          });
          attachSessionCookies(res, token);
          return res;
        }
      }
    }

    // 2. Xác thực qua hệ thống HRM DK Pharma (hrmserver.dkpharma.io.vn)
    try {
      const hrmResult = await hrmLogin(cleanUser, cleanPass);
      const user = hrmResult.user;

      const token = await signSessionToken({
        userId: user.id,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
        departmentId: user.departmentId,
      });

      const res = NextResponse.json({
        provider: "HRM",
        user: {
          id: user.id,
          hrmId: user.hrmId,
          username: user.username,
          fullName: user.fullName,
          role: user.role,
          department: user.department,
          position: user.position,
          avatar: user.avatar,
        },
      });
      attachSessionCookies(res, token, hrmResult.accessToken);
      return res;
    } catch (err) {
      if (err instanceof HrmError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      throw err;
    }
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Lỗi kết nối máy chủ hoặc cơ sở dữ liệu." },
      { status: 500 }
    );
  }
}
