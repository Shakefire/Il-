/**
 * Phase 9 guest/host cancel UI copy helpers (pure).
 */

export type RefundLike = {
  status?: string | null
  refundableAmount?: number | null
  reason?: string | null
}

export function guestCancelCtaLabel(status: string): string | null {
  if (status === "PENDING_HOST") return "Cancel request"
  if (status === "PAYMENT_PENDING" || status === "PENDING") return "Cancel request"
  if (status === "CONFIRMED" || status === "COMPLETED") {
    return "Cancel booking"
  }
  return null
}

export function guestRefundStatusMessage(refund: RefundLike | null | undefined): string | null {
  if (!refund?.status) return null
  switch (refund.status) {
    case "REQUESTED":
      return "Your refund request is pending admin review. Your booking stays confirmed until resolved."
    case "APPROVED":
      return "Your refund has been approved and is being processed."
    case "REJECTED":
      return "Your refund request wasn't approved. Contact support@ilestays.ng if you need help."
    case "PROCESSED":
      return "Your refund has been processed to your original payment method."
    default:
      return "Refund update available in your booking details."
  }
}

/** Host-facing note — no guest fee schedule invented for host cancel. */
export function hostCancelDeferredNotice(): string {
  return "Post-confirmation host cancellation fee schedules are deferred. Contact Ilé support if you need help with a confirmed booking."
}
