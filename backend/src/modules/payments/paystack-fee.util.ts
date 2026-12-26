/**
 * Paystack fee helpers from F0.5 sandbox evidence.
 * Amount semantics A: data.amount/100 ≈ merchandise + fee (gross charged).
 * `fees` is in the same unit as `amount` (kobo).
 */

export const isFeeGrossupDisabled = (): boolean => {
  const raw = process.env.FEE_GROSSUP_DISABLED
  if (raw === undefined || raw === null || raw === "") return true
  return raw === "true" || raw === "1"
}

export const koboToNairaRounded = (kobo: number): number => Math.round(Number(kobo || 0) / 100)

/**
 * Floor conversion for refundable / persisted paid amounts.
 * Rounding up (e.g. 11177665 kobo → ₦111,777) can exceed Paystack's
 * transaction amount and fail REF-B full refunds (F5 staging evidence).
 */
export const koboToNairaFloor = (kobo: number): number => Math.floor(Number(kobo || 0) / 100)

export const extractPaystackFeesNaira = (tx: {
  amount?: number
  fees?: number | null
  fees_split?: unknown
}): { paidAmountNaira: number; gatewayFeesNaira: number; feesSplitJson: string | null } => {
  const paidAmountNaira = koboToNairaFloor(Number(tx.amount || 0))
  const feesRaw = Number(tx.fees ?? 0)
  const gatewayFeesNaira = Number.isFinite(feesRaw) ? koboToNairaFloor(feesRaw) : 0
  let feesSplitJson: string | null = null
  if (tx.fees_split != null) {
    try {
      feesSplitJson = JSON.stringify(tx.fees_split)
    } catch {
      feesSplitJson = null
    }
  }
  return { paidAmountNaira, gatewayFeesNaira, feesSplitJson }
}

/**
 * Association rule (F0.5 semantics A):
 * Accept when paid ≈ merchandise + gatewayFees (±₦1)
 * OR paid ≈ booking.totalAmount (±₦1) for legacy grossed-up snapshots.
 */
export const amountsAssociate = (params: {
  paidAmountNaira: number
  merchandiseNaira: number
  gatewayFeesNaira: number
  bookingTotalAmount: number
}): { ok: boolean; reason?: string } => {
  const paid = Math.round(params.paidAmountNaira)
  const m = Math.round(params.merchandiseNaira)
  const f = Math.round(params.gatewayFeesNaira)
  const total = Math.round(params.bookingTotalAmount)
  if (Math.abs(paid - (m + f)) <= 1) return { ok: true }
  if (Math.abs(paid - total) <= 1) return { ok: true }
  // Legacy: total already included estimated fee; paid may equal total + dashboard fee
  if (total > m && Math.abs(paid - (total + f)) <= 1) {
    return { ok: false, reason: `double_fee_suspected paid=${paid} total=${total} fees=${f}` }
  }
  return {
    ok: false,
    reason: `amount ${paid} != merchandise+fees ${m + f} and != booking total ${total}`,
  }
}
