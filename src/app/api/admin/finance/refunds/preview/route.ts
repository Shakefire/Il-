import { NextRequest, NextResponse } from "next/server"
import { requireAdminSession } from "@/lib/serverAuth"
import {
  financeControlHttp,
  getAdminRefundPreview,
} from "@/../backend/src/modules/finance/admin-refund.service"
import type { RefundMethod } from "@/../backend/src/modules/finance/refund-calculator.service"

export const dynamic = "force-dynamic"

/** GET /api/admin/finance/refunds/preview?bookingId=&method=&percent= — read-only REF plan. */
export async function GET(req: NextRequest) {
  const session = requireAdminSession(req)
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized or not an admin", code: "ADMIN_REQUIRED" },
      { status: 401 }
    )
  }

  const url = new URL(req.url)
  const bookingId = url.searchParams.get("bookingId") || ""
  if (!bookingId) {
    return NextResponse.json({ error: "bookingId is required" }, { status: 400 })
  }

  const methodParam = (url.searchParams.get("method") || "A").toUpperCase()
  const method = (["A", "B", "C"].includes(methodParam) ? methodParam : "A") as RefundMethod
  const percentRaw = url.searchParams.get("percent")
  const percent = percentRaw != null ? Math.floor(Number(percentRaw)) : 100
  const amountRaw = url.searchParams.get("amountNaira")
  const amountNaira = amountRaw != null && amountRaw !== "" ? Math.floor(Number(amountRaw)) : undefined
  const manualAdjustment = url.searchParams.get("manualAdjustment") === "1"

  try {
    const preview = await getAdminRefundPreview(bookingId, {
      method,
      percent: Number.isFinite(percent) ? percent : 100,
      amountNaira,
      manualAdjustment,
    })
    return NextResponse.json({ success: true, preview })
  } catch (err: unknown) {
    const mapped = financeControlHttp(err)
    return NextResponse.json(mapped.body, { status: mapped.status })
  }
}
