/**
 * Shared funding-plan builder for admin preview and execution.
 * Single source of truth for REF-A/B/C amounts + host recovery + Ilé slice.
 */
import crypto from "crypto"
import {
  buildSnapshotFromBooking,
  calculateRefundAmount,
  type RefundMethod,
  type RefundMoneySnapshot,
  type RefundCalculationResult,
} from "./refund-calculator.service"
import { computeIleFundedSlice } from "./host-recovery.service"

export interface RefundFundingPlanInput {
  method: RefundMethod
  percent?: number
  booking: {
    hostNetAmount?: number | null
    hostCommissionAmount?: number | null
    accommodationSubtotal?: number | null
    paystackFeeAmount?: number | null
    totalAmount?: number | null
    serviceFee?: number | null
    cancellationPolicySnapshot?: string | null
    checkInDate?: string | null
    guestCheckInConfirmedAt?: Date | string | null
    referenceCode?: string | null
  }
  grossPaid: number
  gatewayFees: number
  priorConsumedAmount: number
  /** Estimated recoverable from unpaid HELD/READY payouts (preview) or actual (execute). */
  hostRecoverableEstimate: number
  hostEntitlementStatus: string
  cancelledAt?: Date
  /** When true, caller may override calculated amount (manual adjustment). */
  manualAdjustment?: boolean
  overrideAmountNaira?: number | null
}

export interface RefundFundingPlan {
  method: RefundMethod
  percent: number
  calculation: RefundCalculationResult
  snapshot: RefundMoneySnapshot
  refundAmount: number
  isManualAdjustment: boolean
  accommodationPortion: number
  hostRecoveryAmount: number
  ileFundedAmount: number
  expectedProviderRefundAmount: number
  recognitionOccurred: boolean
  hostEntitlementStatus: string
  refundableToGuest: number
  recoverableFromHost: number
  fundedByIle: number
  awaitingProviderConfirmation: number
  formulaLabel: string
  /** Opaque token binding preview → execute; detect drift. */
  calculationSnapshotToken: string
  calculationSnapshot: Record<string, unknown>
}

const roundNaira = (n: number): number => Math.max(0, Math.round(n))

export const buildRefundFundingPlan = (input: RefundFundingPlanInput): RefundFundingPlan => {
  const snapshot = buildSnapshotFromBooking({
    ...input.booking,
    paystackFeeAmount: input.gatewayFees || input.booking.paystackFeeAmount,
    totalAmount: input.grossPaid || input.booking.totalAmount,
  })
  const calculation = calculateRefundAmount({
    method: input.method,
    percent: input.percent,
    snapshot,
    priorRefundedAmount: input.priorConsumedAmount,
    policyName: input.booking.cancellationPolicySnapshot,
    cancelledAt: input.cancelledAt || new Date(),
    checkInDate: input.booking.checkInDate,
  })

  const calculatedAmount = calculation.refundAmount
  const isManualAdjustment =
    !!input.manualAdjustment &&
    input.overrideAmountNaira != null &&
    Number.isFinite(Number(input.overrideAmountNaira)) &&
    Math.floor(Number(input.overrideAmountNaira)) !== calculatedAmount

  let refundAmount = calculatedAmount
  if (isManualAdjustment) {
    refundAmount = Math.floor(Number(input.overrideAmountNaira))
  } else if (
    input.overrideAmountNaira != null &&
    Number.isFinite(Number(input.overrideAmountNaira)) &&
    !input.manualAdjustment
  ) {
    // Non-manual override must match calculated — caller detects drift
    refundAmount = Math.floor(Number(input.overrideAmountNaira))
  }

  const maxRemaining = Math.max(0, roundNaira(input.grossPaid) - roundNaira(input.priorConsumedAmount))
  refundAmount = Math.min(Math.max(0, refundAmount), maxRemaining)

  const recognitionOccurred = !!input.booking.guestCheckInConfirmedAt
  const accommodationPortion = Math.min(
    refundAmount,
    Math.max(
      0,
      snapshot.accommodation -
        Math.round(
          (input.priorConsumedAmount * snapshot.accommodation) / Math.max(1, snapshot.grossPaid)
        )
    )
  )
  const hostRecoveryAmount = Math.min(
    accommodationPortion,
    Math.max(0, roundNaira(input.hostRecoverableEstimate))
  )
  const ileFundedAmount = computeIleFundedSlice({
    refundAmount,
    method: input.method,
    merchandise: snapshot.merchandise,
    ileFees: snapshot.ileFees,
    paystackFee: snapshot.paystackFee,
    hostRecovered: hostRecoveryAmount,
  })
  const expectedProviderRefundAmount = refundAmount

  const calculatedAt = new Date().toISOString()
  const calculationSnapshot = {
    version: 1,
    calculatedAt,
    method: input.method,
    percent: calculation.percent,
    refundAmount,
    calculationBase: calculation.calculationBase,
    formulaLabel: calculation.formulaLabel,
    policyName: calculation.policyName || input.booking.cancellationPolicySnapshot || null,
    merchandise: snapshot.merchandise,
    accommodation: snapshot.accommodation,
    ileFees: snapshot.ileFees,
    paystackFee: snapshot.paystackFee,
    grossPaid: snapshot.grossPaid,
    priorConsumed: input.priorConsumedAmount,
    hostRecoveryAmount,
    ileFundedAmount,
    expectedProviderRefundAmount,
    providerFeeTreatment:
      input.method === "B" ? "ILE_ABSORBS_NON_RECOVERABLE" : "EXCLUDED_FROM_REFUND_BASE",
    fundingAllocation: {
      recoverableFromHost: hostRecoveryAmount,
      fundedByIle: ileFundedAmount,
      refundableToGuest: refundAmount,
      fundingAccount1040Role: "ILE_SLICE_ONLY",
    },
    bookingReference: input.booking.referenceCode || null,
    bookingState: {
      checkInDate: input.booking.checkInDate || null,
      recognitionOccurred,
      hostEntitlementStatus: input.hostEntitlementStatus,
    },
    recognitionOccurred,
    isManualAdjustment,
    manualOverrideAmount: isManualAdjustment ? refundAmount : null,
  }
  const calculationSnapshotToken = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        ...calculationSnapshot,
        calculatedAt: undefined,
      })
    )
    .digest("hex")
    .slice(0, 32)

  return {
    method: input.method,
    percent: calculation.percent,
    calculation,
    snapshot,
    refundAmount,
    isManualAdjustment,
    accommodationPortion,
    hostRecoveryAmount,
    ileFundedAmount,
    expectedProviderRefundAmount,
    recognitionOccurred,
    hostEntitlementStatus: input.hostEntitlementStatus,
    refundableToGuest: refundAmount,
    recoverableFromHost: hostRecoveryAmount,
    fundedByIle: ileFundedAmount,
    awaitingProviderConfirmation: expectedProviderRefundAmount,
    formulaLabel: calculation.formulaLabel,
    calculationSnapshotToken,
    calculationSnapshot,
  }
}

export const assertFundingPlanMatchesToken = (params: {
  plan: RefundFundingPlan
  token: string | null | undefined
}): void => {
  if (!params.token) return
  if (params.token !== params.plan.calculationSnapshotToken) {
    const err = new Error(
      "Refund calculation changed since preview. Re-run preview and confirm the new amount before executing."
    ) as Error & { code?: string; statusCode?: number }
    err.code = "CALCULATION_DRIFT"
    err.statusCode = 409
    throw err
  }
}
