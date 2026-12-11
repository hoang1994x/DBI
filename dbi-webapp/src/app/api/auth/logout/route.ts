import { NextResponse } from "next/server";
import {
  HRM_TOKEN_COOKIE,
  LOGOUT_FLAG_COOKIE,
  SESSION_COOKIE,
} from "@/lib/auth";

export async function POST() {
  const secure = process.env.NODE_ENV === "production";
  const res = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } }
  );

  // Chỉ xóa cookie Host-Only của DBI, KHÔNG chạm vào cookie domain gốc .dkpharma.io.vn của Portal/HRM
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(HRM_TOKEN_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(LOGOUT_FLAG_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return res;
}
