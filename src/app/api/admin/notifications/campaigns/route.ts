import { NextRequest, NextResponse } from "next/server"
import { requireAdminSession } from "@/lib/serverAuth"
import { campaignsService } from "@/../backend/src/modules/notifications/campaigns.service"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const session = requireAdminSession(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized or not an admin" }, { status: 401 })
  }
  const campaigns = await campaignsService.list(50)
  return NextResponse.json({ success: true, campaigns })
}

export async function POST(req: NextRequest) {
  const session = requireAdminSession(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized or not an admin" }, { status: 401 })
  }
  try {
    const body = await req.json()
    const campaign = await campaignsService.create({
      createdBy: session.userId,
      title: String(body.title || ""),
      body: String(body.body || ""),
      category: body.category,
      deepLink: body.deepLink,
      audience: body.audience,
      scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      testMode: !!body.testMode,
    })
    return NextResponse.json({ success: true, campaign }, { status: 201 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Create failed" }, { status: 400 })
  }
}
