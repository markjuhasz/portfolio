import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const CASE_STUDIES_COOKIE = "case-studies-auth";

export async function middleware(request: NextRequest) {
  if (process.env.ENABLE_CASE_STUDIES_AUTH !== "true") {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (!pathname.startsWith("/case-studies")) {
    return NextResponse.next();
  }

  if (pathname === "/case-studies/login") {
    return NextResponse.next();
  }

  const token = request.cookies.get(CASE_STUDIES_COOKIE)?.value;
  const secret = process.env.CASE_STUDIES_SECRET;

  if (!token || !secret) {
    return NextResponse.redirect(new URL("/case-studies/login", request.url));
  }

  try {
    await jwtVerify(token, new TextEncoder().encode(secret));
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL("/case-studies/login", request.url));
  }
}

export const config = {
  matcher: ["/case-studies/:path*"],
};
