import { NextRequest, NextResponse } from "next/server";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { bookingsService } from "@/../backend/src/modules/bookings/bookings.service";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const { id } = await Promise.resolve(params);
  if (!id) {
    return NextResponse.json({ error: "Booking identifier is required" }, { status: 400 });
  }

  const session = authenticateNextRequest(req);
  const { searchParams } = new URL(req.url);
  const tokenOrUserId =
    searchParams.get("accessToken") ||
    searchParams.get("token") ||
    req.headers.get("x-access-token") ||
    session?.userId;

  if (!tokenOrUserId) {
    return NextResponse.json(
      { error: "Authentication or booking access token required." },
      { status: 401 }
    );
  }

  try {
    const estimate = await bookingsService.getGuestRefundEstimate(id, tokenOrUserId);
    return NextResponse.json({ success: true, estimate });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to estimate refund", code: err.code || undefined },
      { status: err.statusCode || 400 }
    );
  }
}
