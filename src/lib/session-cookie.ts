import type { NextRequest, NextResponse } from "next/server";

const SESSION_COOKIE_MAX_AGE = 30 * 24 * 60 * 60;

/**
 * Compute cookie domain so sessions persist seamlessly across
 * `ilestays.ng` and `www.ilestays.ng` (including notification deep links).
 * Leaves domain unset on localhost and preview domains (e.g. *.vercel.app).
 */
export function resolveSessionCookieDomain(req: NextRequest): string | undefined {
  const hostHeader = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "")
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, "");

  if (hostHeader === "ilestays.ng" || hostHeader.endsWith(".ilestays.ng")) {
    return ".ilestays.ng";
  }
  return undefined;
}

export function setSessionCookie(
  req: NextRequest,
  response: NextResponse,
  token: string
): void {
  const domain = resolveSessionCookieDomain(req);
  response.cookies.set("session_token", token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_COOKIE_MAX_AGE,
    ...(domain ? { domain } : {}),
  });
}

export function clearSessionCookie(req: NextRequest, response: NextResponse): void {
  const domain = resolveSessionCookieDomain(req);
  response.cookies.set("session_token", "", {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 0,
    ...(domain ? { domain } : {}),
  });
  // Also clear any legacy host-only cookie if domain cookie was set
  if (domain) {
    response.cookies.delete("session_token");
  }
}
