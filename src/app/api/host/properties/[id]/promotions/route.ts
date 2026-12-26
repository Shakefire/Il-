import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { promotionsService } from "@/../backend/src/modules/promotions/promotions.service"

export const dynamic = "force-dynamic"

/**
 * GET /api/host/properties/:id/promotions
 * POST /api/host/properties/:id/promotions
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const { id } = await Promise.resolve(params)
  try {
    const result = await promotionsService.listForProperty(session.userId, id)
    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Not found" },
      { status: err.statusCode || 404 }
    )
  }
}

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
    const body = await req.json()
    const result = await promotionsService.create(session.userId, id, body)
    return NextResponse.json(result, { status: 201 })
  } catch (err: any) {
    if (err.issues) {
      return NextResponse.json(
        { error: err.issues[0]?.message || "Validation failed" },
        { status: 400 }
      )
    }
    return NextResponse.json(
      { error: err.message || "Failed to create discount" },
      { status: err.statusCode || 400 }
    )
  }
}
