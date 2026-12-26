import { NextRequest, NextResponse } from "next/server";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { getSupportCase } from "@/../backend/src/modules/support/support.service";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const { id } = await Promise.resolve(params);
  try {
    const result = await getSupportCase(id, session.userId, session.role);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Support case not found" },
      { status: err.statusCode || 404 }
    );
  }
}
