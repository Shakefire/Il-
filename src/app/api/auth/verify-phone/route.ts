import { NextRequest, NextResponse } from "next/server";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { authService } from "@/../backend/src/modules/auth/auth.service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    if (!body?.code || typeof body.code !== "string") {
      return NextResponse.json({ error: "Verification code is required." }, { status: 400 });
    }
    const result = await authService.verifyPhoneOtp(session.userId, body.code);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to verify phone number" },
      { status: err.statusCode || 400 }
    );
  }
}
