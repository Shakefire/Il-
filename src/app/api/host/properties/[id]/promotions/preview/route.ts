import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { promotionsService } from "@/../backend/src/modules/promotions/promotions.service"

export const dynamic = "force-dynamic"

/**
 * POST /api/host/properties/:id/promotions/preview
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const { id } = await Promise.resolve(params)
  try {
    const body = (await req.json().catch(() => ({}))) as {
      checkInDate?: string
      checkOutDate?: string
      promotionId?: string
      draft?: unknown
    }
    if (!body.checkInDate || !body.checkOutDate) {
      return NextResponse.json(
        { error: "checkInDate and checkOutDate are required." },
        { status: 400 }
      )
    }
    const result = await promotionsService.preview(session.userId, id, {
      checkInDate: body.checkInDate,
      checkOutDate: body.checkOutDate,
      promotionId: body.promotionId,
      draft: body.draft as any,
    })
    return NextResponse.json(result)
  } catch (err: any) {
    if (err.issues) {
      return NextResponse.json(
        { error: err.issues[0]?.message || "Validation failed" },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { error: err.message || "Preview failed" },
      { status: err.statusCode || 400 }
    )
  }
}
