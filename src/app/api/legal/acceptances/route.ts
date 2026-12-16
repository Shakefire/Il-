import { NextRequest, NextResponse } from "next/server";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { legalService } from "@/../backend/src/modules/legal/legal.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const status = await legalService.getUserAcceptances(session.userId);
    return NextResponse.json(status);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to load policy acceptances." },
      { status: 500 }
    );
  }
}
