import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const response = NextResponse.json({ success: true, message: "Logged out successfully." });
  clearSessionCookie(req, response);
  return response;
}
