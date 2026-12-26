import { NextRequest, NextResponse } from "next/server";
import { locationsService } from "@/../backend/src/modules/locations/locations.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const targetLat = parseFloat(
    searchParams.get("lat") ?? searchParams.get("latitude") ?? ""
  );
  const targetLon = parseFloat(
    searchParams.get("lon") ?? searchParams.get("longitude") ?? ""
  );

  if (Number.isNaN(targetLat) || Number.isNaN(targetLon)) {
    return NextResponse.json(
      { success: false, error: "Valid latitude and longitude numbers are required." },
      { status: 400 }
    );
  }

  try {
    const data = await locationsService.reverse(targetLat, targetLon);
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Failed to reverse geocode location." },
      { status: 500 }
    );
  }
}
