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
    const result = await campaignsService.testSend(id, session.userId)
    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Test failed" }, { status: 400 })
  }
}
