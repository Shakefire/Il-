import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { promotionsService } from "@/../backend/src/modules/promotions/promotions.service"

export const dynamic = "force-dynamic"

type RouteParams = {
  params: { id: string; promoId: string } | Promise<{ id: string; promoId: string }>
}

/**
 * PUT /api/host/properties/:id/promotions/:promoId
 * DELETE /api/host/properties/:id/promotions/:promoId
 */
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const { id, promoId } = await Promise.resolve(params)
  try {
    const body = await req.json()
    const result = await promotionsService.update(session.userId, id, promoId, body)
    return NextResponse.json(result)
  } catch (err: any) {
    if (err.issues) {
      return NextResponse.json(
        { error: err.issues[0]?.message || "Validation failed" },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { error: err.message || "Failed to update discount" },
      { status: err.statusCode || 400 }
    )
  }
}

export async function DELETE(req: NextRequest, { params }: RouteParams) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const { id, promoId } = await Promise.resolve(params)
  try {
    const result = await promotionsService.setStatus(
      session.userId,
      id,
      promoId,
      "DELETED"
    )
    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to delete discount" },
      { status: err.statusCode || 400 }
    )
  }
}
