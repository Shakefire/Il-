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
    const preview = await campaignsService.preview(id)
    return NextResponse.json({ success: true, ...preview })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Preview failed" }, { status: 400 })
  }
}
