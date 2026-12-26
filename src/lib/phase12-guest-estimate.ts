import { calculatePaystackFee } from "./utils"

/**
 * Display-only estimate before a reservation exists.
 * The payable amount is the server totalAmount returned on create / get booking.
 * Platform commission is not shown to guests.
 */
export const REVIEW_NO_PAYMENT_COPY =
  "No payment is required yet. The host must confirm availability. Stay total is Acc+Ilé merchandise; any card processing fee is estimated and applied by Paystack at checkout — the server sets the final payable."

export type GuestStayEstimate = {
  nightlyRate: number
  nights: number
  accommodationSubtotal: number
  processingFee: number
  /** Merchandise only (charge authority to Paystack). */
  merchandiseTotal: number
  /** Estimate of what the guest card may be charged (merchandise + estimated Paystack fee). */
  estimatedTotal: number
  isFinalPayable: false
  processingFeeIsEstimate: true
}

export function estimateGuestStay(nightlyRate: number, nights: number): GuestStayEstimate {
  const safeNightly = Math.max(0, Math.round(nightlyRate))
  const safeNights = Math.max(0, Math.round(nights))
  const accommodationSubtotal = safeNightly * safeNights
  const processingFee = calculatePaystackFee(accommodationSubtotal)
  return {
    nightlyRate: safeNightly,
    nights: safeNights,
    accommodationSubtotal,
    processingFee,
    merchandiseTotal: accommodationSubtotal,
    estimatedTotal: accommodationSubtotal + processingFee,
    isFinalPayable: false,
    processingFeeIsEstimate: true,
  }
}
