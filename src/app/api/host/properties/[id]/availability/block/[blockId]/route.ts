import { NextRequest, NextResponse } from "next/server";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { hostsService } from "@/../backend/src/modules/hosts/hosts.service";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  {
    params,
  }: {
    params:
      | { id: string; blockId: string }
      | Promise<{ id: string; blockId: string }>;
  }
) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  const { id, blockId } = await Promise.resolve(params);
  try {
    const result = await hostsService.unblockPropertyDates(session.userId, id, blockId);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to unblock dates" },
      { status: err.statusCode || 400 }
    );
  }
}
