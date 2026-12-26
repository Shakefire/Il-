import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { campaignsService } from "@/../backend/src/modules/notifications/campaigns.service";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = requireAdminSession(req);
  if (!session) {
    return NextResponse.json({ error: "Admin access required." }, { status: 401 });
  }
  const { id } = await Promise.resolve(params);
  const campaign = await campaignsService.pause(id);
  if (!campaign) {
    return NextResponse.json({ error: "Cannot pause campaign" }, { status: 400 });
  }
  return NextResponse.json({ success: true, campaign });
}
