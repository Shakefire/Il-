import type { ComponentProps } from "react"
import StatusChip from "@/components/ui/StatusChip"

type Tone = ComponentProps<typeof StatusChip>["tone"]

/** Map booking lifecycle enums to StatusChip tones (presentation only). */
export const bookingStatusTone = (status: string): Tone => {
  const value = (status || "").toUpperCase()
  switch (value) {
    case "CONFIRMED":
    case "COMPLETED":
    case "PAID":
    case "DISBURSED":
      return "success"
    case "PENDING_HOST":
    case "PENDING":
    case "PAYMENT_PENDING":
    case "HELD":
    case "READY_FOR_PAYOUT":
    case "PROCESSING":
      return "warning"
    case "CANCELLED":
    case "FAILED":
    case "REJECTED":
    case "EXPIRED":
      return "critical"
    default:
      return "neutral"
  }
}
