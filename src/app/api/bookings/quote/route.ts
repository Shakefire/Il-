import { NextRequest, NextResponse } from "next/server";
import { bookingsService } from "@/../backend/src/modules/bookings/bookings.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const propertyId = searchParams.get("propertyId");
  const checkIn = searchParams.get("checkIn");
  const checkOut = searchParams.get("checkOut");
  const guestCount = searchParams.get("guestCount");

  if (!propertyId || !checkIn || !checkOut) {
    return NextResponse.json(
      { error: "Missing required query parameters: propertyId, checkIn, checkOut." },
      { status: 400 }
    );
  }

  try {
    const result = await bookingsService.quoteStay({
      propertyId,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      guestCount: guestCount ? Number(guestCount) : undefined,
    });
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to calculate quote", code: err.code || undefined },
      { status: err.statusCode || 400 }
    );
  }
}
