import { NextRequest, NextResponse } from "next/server"
import { requireAdminSession } from "@/lib/serverAuth"
import { campaignsService } from "@/../backend/src/modules/notifications/campaigns.service"

export const dynamic = "force-dynamic"

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  const session = requireAdminSession(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized or not an admin" }, { status: 401 })
  }
  try {
    const { id } = await ctx.params
    const body = await req.json().catch(() => ({}))
    const queued = await campaignsService.queueRecipients(id, !!body.confirmLargeSend)
    const processed = await campaignsService.processPendingRecipients(40)
    return NextResponse.json({ success: true, queued, processed })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Send failed" }, { status: 400 })
  }
}
