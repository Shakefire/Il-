/**
 * Authoritative server-side refund calculator (REF-A / REF-B / REF-C).
 * All admin/guest refund entry points must use this module — no duplicated formulas.
 */

export type RefundMethod = "A" | "B" | "C"

export type CancellationPolicyCode =
  | "FLEXIBLE_48H"
  | "MODERATE_5D"
  | "STRICT"
  | string

export interface RefundMoneySnapshot {
  /** Accommodation (host share) A */
  accommodation: number
  /** Ilé fees / commission I */
  ileFees: number
  /** Merchandise M = A + I */
  merchandise: number
  /** Confirmed Paystack fee F */
  paystackFee: number
  /** Gross paid G = M + F (or verified total) */
  grossPaid: number
}

export interface RefundCalculationInput {
  method: RefundMethod
  /** Percentage in [0, 100] for A/C. Ignored for B. */
  percent?: number
  snapshot: RefundMoneySnapshot
  /** Prior consumed refund amounts (SUCCESSFUL/PROCESSED/PENDING/RECONCILIATION_REQUIRED) */
  priorRefundedAmount?: number
  policyName?: CancellationPolicyCode | null
  cancelledAt?: Date
  checkInDate?: string | Date | null
}

export interface RefundCalculationResult {
  method: RefundMethod
  percent: number
  calculationBase: number
  refundAmount: number
  nonRefundableProcessingFee: number
  remainingRefundable: number
  policyName: string | null
  windowLabel: string | null
  formulaLabel: string
}

const HOURS_MS = 3600 * 1000
const DAYS_MS = 24 * HOURS_MS

const toDate = (value: string | Date | null | undefined): Date | null => {
  if (!value) return null
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value
  const d = new Date(String(value).includes("T") ? String(value) : `${String(value)}T00:00:00`)
  return isNaN(d.getTime()) ? null : d
}

const roundNaira = (n: number): number => Math.max(0, Math.round(n))

/**
 * REF-C policy windows (task-authorized):
 * FLEXIBLE: >48h before check-in → 100%; within 48h → 50%
 * MODERATE: >5d → 100%; 2–5d → 50%; <2d → 0%
 * STRICT: >7d → 100%; ≤7d → 0%
 *
 * Boundaries use milliseconds before check-in start (local date as midnight).
 * Exactly 48h / 5d / 2d / 7d uses the stricter (lower) bucket: "within" / "≤".
 */
export const resolveCancellationPercent = (params: {
  policyName: CancellationPolicyCode | null | undefined
  cancelledAt: Date
  checkInDate: string | Date | null | undefined
}): { percent: number; windowLabel: string; policyName: string } => {
  const policy = String(params.policyName || "FLEXIBLE_48H").toUpperCase()
  const checkIn = toDate(params.checkInDate)
  if (!checkIn) {
    return { percent: 0, windowLabel: "missing_check_in", policyName: policy }
  }
  const msBefore = checkIn.getTime() - params.cancelledAt.getTime()
  if (policy.includes("STRICT")) {
    if (msBefore > 7 * DAYS_MS) {
      return { percent: 100, windowLabel: "strict_>7d", policyName: "STRICT" }
    }
    return { percent: 0, windowLabel: "strict_<=7d", policyName: "STRICT" }
  }
  if (policy.includes("MODERATE")) {
    if (msBefore > 5 * DAYS_MS) {
      return { percent: 100, windowLabel: "moderate_>5d", policyName: "MODERATE_5D" }
    }
    if (msBefore >= 2 * DAYS_MS) {
      return { percent: 50, windowLabel: "moderate_2_to_5d", policyName: "MODERATE_5D" }
    }
    return { percent: 0, windowLabel: "moderate_<2d", policyName: "MODERATE_5D" }
  }
  // FLEXIBLE_48H default
  if (msBefore > 48 * HOURS_MS) {
    return { percent: 100, windowLabel: "flexible_>48h", policyName: "FLEXIBLE_48H" }
  }
  return { percent: 50, windowLabel: "flexible_within_48h", policyName: "FLEXIBLE_48H" }
}

export const buildSnapshotFromBooking = (booking: {
  hostNetAmount?: number | null
  hostCommissionAmount?: number | null
  accommodationSubtotal?: number | null
  paystackFeeAmount?: number | null
  totalAmount?: number | null
  serviceFee?: number | null
}): RefundMoneySnapshot => {
  const A = roundNaira(Number(booking.hostNetAmount || 0))
  const I = roundNaira(Number(booking.hostCommissionAmount || 0))
  const M =
    roundNaira(Number(booking.accommodationSubtotal || 0)) ||
    (A + I > 0 ? A + I : roundNaira(Number(booking.totalAmount || 0) - Number(booking.paystackFeeAmount || booking.serviceFee || 0)))
  const F = roundNaira(Number(booking.paystackFeeAmount || booking.serviceFee || 0))
  const G = roundNaira(Number(booking.totalAmount || M + F))
  return {
    accommodation: A || Math.max(0, M - I),
    ileFees: I,
    merchandise: M,
    paystackFee: F,
    grossPaid: G,
  }
}

export const calculateRefundAmount = (input: RefundCalculationInput): RefundCalculationResult => {
  const snap = input.snapshot
  const prior = roundNaira(Number(input.priorRefundedAmount || 0))
  let percent = Math.min(100, Math.max(0, Number(input.percent ?? 100)))
  let windowLabel: string | null = null
  let policyName: string | null = input.policyName ? String(input.policyName) : null

  if (input.method === "C") {
    const resolved = resolveCancellationPercent({
      policyName: input.policyName,
      cancelledAt: input.cancelledAt || new Date(),
      checkInDate: input.checkInDate,
    })
    percent = input.percent != null ? percent : resolved.percent
    windowLabel = resolved.windowLabel
    policyName = resolved.policyName
  }

  let calculationBase = 0
  let refundAmount = 0
  let formulaLabel = ""
  let nonRefundableProcessingFee = snap.paystackFee

  if (input.method === "A") {
    calculationBase = snap.merchandise
    refundAmount = roundNaira((percent / 100) * calculationBase)
    formulaLabel = `REF-A: ${percent}% × merchandise (A+I), excludes Paystack`
    nonRefundableProcessingFee = snap.paystackFee
  } else if (input.method === "B") {
    calculationBase = snap.grossPaid
    refundAmount = snap.grossPaid
    percent = 100
    formulaLabel = "REF-B: full gross paid including Paystack (Ilé absorbs non-recoverable fee)"
    nonRefundableProcessingFee = 0
  } else {
    calculationBase = snap.accommodation
    refundAmount = roundNaira((percent / 100) * calculationBase)
    formulaLabel = `REF-C: ${percent}% × accommodation only (excludes Ilé + Paystack)`
    nonRefundableProcessingFee = snap.paystackFee + snap.ileFees
  }

  const maxRemaining = Math.max(0, snap.grossPaid - prior)
  const capped = Math.min(refundAmount, maxRemaining)

  return {
    method: input.method,
    percent,
    calculationBase,
    refundAmount: capped,
    nonRefundableProcessingFee,
    remainingRefundable: Math.max(0, maxRemaining - capped),
    policyName,
    windowLabel,
    formulaLabel,
  }
}

/** Guest cancel / policy path → REF-C with policy %. Late payment → REF-B. */
export const proposeRefundForGuestCancel = (params: {
  booking: Parameters<typeof buildSnapshotFromBooking>[0] & {
    cancellationPolicySnapshot?: string | null
    checkInDate?: string | null
  }
  cancelledAt?: Date
  priorRefundedAmount?: number
}): RefundCalculationResult => {
  const snapshot = buildSnapshotFromBooking(params.booking)
  return calculateRefundAmount({
    method: "C",
    snapshot,
    priorRefundedAmount: params.priorRefundedAmount,
    policyName: params.booking.cancellationPolicySnapshot || "FLEXIBLE_48H",
    cancelledAt: params.cancelledAt || new Date(),
    checkInDate: params.booking.checkInDate,
  })
}

export const proposeRefundForLatePayment = (params: {
  booking: Parameters<typeof buildSnapshotFromBooking>[0]
  paidAmountNaira: number
  priorRefundedAmount?: number
}): RefundCalculationResult => {
  const snapshot = buildSnapshotFromBooking(params.booking)
  snapshot.grossPaid = roundNaira(params.paidAmountNaira)
  if (snapshot.paystackFee <= 0 && snapshot.grossPaid > snapshot.merchandise) {
    snapshot.paystackFee = snapshot.grossPaid - snapshot.merchandise
  }
  return calculateRefundAmount({
    method: "B",
    snapshot,
    priorRefundedAmount: params.priorRefundedAmount,
  })
}
