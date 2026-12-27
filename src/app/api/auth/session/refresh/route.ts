import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  verifySessionTokenForRefresh,
  type SessionPayload,
} from "@/../backend/src/lib/security";
import { authService } from "@/../backend/src/modules/auth/auth.service";
import { setSessionCookie } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

function extractRefreshableSession(req: NextRequest): SessionPayload | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const payload = verifySessionTokenForRefresh(token);
    if (payload) return payload;
  }

  const cookieToken = req.cookies.get("session_token")?.value;
  if (cookieToken) {
    const payload = verifySessionTokenForRefresh(cookieToken);
    if (payload) return payload;
  }

  return null;
}

export async function POST(req: NextRequest) {
  const session = extractRefreshableSession(req);
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  // Verify account still exists and is not suspended/banned before rotating token
  const currentUser = await authService.getCurrentUser(session.userId);
  if (!currentUser) {
    return NextResponse.json({ error: "Account not found" }, { status: 401 });
  }
  const accountStatus = String((currentUser as any).status || "active").toLowerCase();
  if (accountStatus === "suspended" || accountStatus === "banned") {
    return NextResponse.json({ error: "Account is no longer active" }, { status: 403 });
  }

  const token = createSessionToken(
    currentUser.id,
    currentUser.email,
    currentUser.role,
    (currentUser as any).emailVerified !== false
  );

  const res = NextResponse.json({ success: true, token, user: currentUser });
  setSessionCookie(req, res, token);
  return res;
}
