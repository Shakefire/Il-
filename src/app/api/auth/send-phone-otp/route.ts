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
    if (!body?.phone || typeof body.phone !== "string") {
      return NextResponse.json({ error: "Phone number is required." }, { status: 400 });
    }
    const result = await authService.sendPhoneOtp(session.userId, body.phone);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to send phone verification code" },
      { status: err.statusCode || 400 }
    );
  }
}
