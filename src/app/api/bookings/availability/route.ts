import { NextRequest, NextResponse } from "next/server";
import { bookingsService } from "@/../backend/src/modules/bookings/bookings.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const propertyId = searchParams.get("propertyId");
  const checkIn = searchParams.get("checkIn");
  const checkOut = searchParams.get("checkOut");

  if (!propertyId || !checkIn || !checkOut) {
    return NextResponse.json(
      { error: "Missing required query parameters: propertyId, checkIn, checkOut." },
      { status: 400 }
    );
  }

  try {
    const result = await bookingsService.checkAvailability(propertyId, checkIn, checkOut);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to check availability" },
      { status: 400 }
    );
  }
}
