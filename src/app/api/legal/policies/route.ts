import { NextRequest, NextResponse } from "next/server";
import { legalService } from "@/../backend/src/modules/legal/legal.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const includeContent =
    req.nextUrl.searchParams.get("includeContent") === "true" ||
    req.nextUrl.searchParams.get("includeContent") === "1";

  return NextResponse.json(legalService.listPolicies({ includeContent }));
}
