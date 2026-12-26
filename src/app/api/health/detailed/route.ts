import { NextResponse } from "next/server";
import { checkSystemHealth } from "@/../backend/src/modules/health/health.service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const health = await checkSystemHealth();
    return NextResponse.json(health);
  } catch (err: any) {
    return NextResponse.json(
      { status: "error", error: err.message || "Failed to inspect system health" },
      { status: 500 }
    );
  }
}
