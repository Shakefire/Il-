import { NextRequest, NextResponse } from "next/server";
import { locationsService } from "@/../backend/src/modules/locations/locations.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim();

  if (q.length < 2) {
    return NextResponse.json({ success: true, data: [] });
  }

  try {
    const results = await locationsService.search(q);
    return NextResponse.json({ success: true, data: results });
  } catch (err: any) {
    return NextResponse.json({
      success: false,
      data: [],
      error: err.message || "We couldn't find that location right now. Please try again.",
    });
  }
}
