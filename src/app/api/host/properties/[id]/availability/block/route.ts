import { NextRequest, NextResponse } from "next/server";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { hostsService } from "@/../backend/src/modules/hosts/hosts.service";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { id } = await Promise.resolve(params);
  const body = (await req.json().catch(() => ({}))) as {
    startDate?: string;
    endDate?: string;
    notes?: string;
  };
  if (!body.startDate || !body.endDate) {
    return NextResponse.json(
      { error: "Missing required fields: startDate and endDate." },
      { status: 400 }
    );
  }
  try {
    const result = await hostsService.blockPropertyDates(
      session.userId,
      id,
      body.startDate,
      body.endDate,
      body.notes
    );
    return NextResponse.json(result, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to block dates", code: err.code || undefined },
      { status: err.statusCode || 400 }
    );
  }
}
