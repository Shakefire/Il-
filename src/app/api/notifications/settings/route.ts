import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { preferencesService } from "@/../backend/src/modules/notifications/preferences.service"

export const dynamic = "force-dynamic"

export async function PATCH(req: NextRequest) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 })
  }

  try {
    const body = await req.json()
    const settings = await preferencesService.upsertUserSettings(session.userId, body)
    return NextResponse.json({ success: true, settings })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Invalid settings" },
      { status: 400 }
    )
  }
}
