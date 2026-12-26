import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { promotionsService } from "@/../backend/src/modules/promotions/promotions.service"

export const dynamic = "force-dynamic"

/**
 * POST /api/host/properties/:id/promotions/:promoId/resume
 */
export async function POST(
  req: NextRequest,
  {
    params,
  }: {
    params: { id: string; promoId: string } | Promise<{ id: string; promoId: string }>
  }
) {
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
      "ACTIVE"
    )
    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to resume discount" },
      { status: err.statusCode || 400 }
    )
  }
}
