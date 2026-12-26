/**
 * Canonical Ilé notification catalogue (approved product wording).
 * Template-driven — validate vars and apply sensible fallbacks.
 * Probe / test-send titles must not live here.
 */

export type CatalogueVars = Record<string, string | number | null | undefined>

export type CatalogueTemplate = {
  event: string
  recipientRole: string
  category: string
  title: string
  body: string
  deepLink?: string
}

const FALLBACKS: Record<string, string> = {
  property: "your stay",
  guest: "A guest",
  checkIn: "the check-in date",
  checkOut: "the check-out date",
  deadline: "the payment deadline",
  date: "the scheduled date",
  time: "the listed check-out time",
  amount: "the refund amount",
  currency: "NGN",
  subject: "your request",
  category: "Support",
  reason: "See details in the app",
  reference: "the booking",
}

/** Format a stay date for push/inbox bodies (Lagos-friendly short form). */
export const formatCatalogueDate = (
  value: Date | string | null | undefined
): string => {
  if (value == null || value === "") return FALLBACKS.date
  const raw = typeof value === "string" ? value.trim() : value
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split("-").map(Number)
    const date = new Date(Date.UTC(y, m - 1, d))
    return date.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    })
  }
  const date = raw instanceof Date ? raw : new Date(String(raw))
  if (Number.isNaN(date.getTime())) return String(raw)
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
}

/** Format HH:MM or free-text checkout time for reminder bodies. */
export const formatCatalogueTime = (
  value: string | null | undefined
): string => {
  if (!value || !String(value).trim()) return FALLBACKS.time
  return String(value).trim()
}

const interpolate = (template: string, vars: CatalogueVars): string =>
  template.replace(/\{([a-zA-Z0-9_-]+)\}/g, (_match, key: string) => {
    const raw = vars[key]
    if (raw == null || raw === "") {
      return FALLBACKS[key] || ""
    }
    return String(raw)
  })

export const CATALOGUE = {
  GUEST_REQUEST_SUBMITTED: {
    event: "GUEST_REQUEST_SUBMITTED",
    recipientRole: "guest",
    category: "booking",
    title: "Request sent",
    body: "Your request for {property} has been sent to the host. We'll let you know when they respond.",
  },
  HOST_REQUEST_RECEIVED: {
    event: "HOST_REQUEST_RECEIVED",
    recipientRole: "host",
    category: "booking",
    title: "New booking request",
    body: "{guest} wants to book {property} from {checkIn} to {checkOut}. Please respond before the request expires.",
  },
  GUEST_HOST_ACCEPTED: {
    event: "GUEST_HOST_ACCEPTED",
    recipientRole: "guest",
    category: "booking",
    title: "Your booking request was accepted",
    body: "The host has accepted your request for {property}. Complete payment before {deadline} to secure your stay.",
  },
  GUEST_HOST_DECLINED: {
    event: "GUEST_HOST_DECLINED",
    recipientRole: "guest",
    category: "booking",
    title: "Booking request declined",
    body: "The host couldn't accept your request for {property}. You can explore other available stays.",
  },
  GUEST_HOST_WINDOW_EXPIRED: {
    event: "GUEST_HOST_WINDOW_EXPIRED",
    recipientRole: "guest",
    category: "booking",
    title: "Request expired",
    body: "The host didn't respond in time. Your request for {property} has expired.",
  },
  HOST_REQUEST_EXPIRED: {
    event: "HOST_REQUEST_EXPIRED",
    recipientRole: "host",
    category: "booking",
    title: "Request expired",
    body: "The booking request for {property} expired because no response was received.",
  },
  GUEST_PAYMENT_WINDOW_EXPIRED: {
    event: "GUEST_PAYMENT_WINDOW_EXPIRED",
    recipientRole: "guest",
    category: "booking",
    title: "Payment time expired",
    body: "The payment period for {property} has ended. The booking hold has been released.",
  },
  GUEST_CANCELLED_BEFORE_PAYMENT: {
    event: "GUEST_CANCELLED_BEFORE_PAYMENT",
    recipientRole: "guest",
    category: "booking",
    title: "Request cancelled",
    body: "Your unpaid booking request for {property} has been cancelled. You haven't been charged.",
  },
  GUEST_PAYMENT_CONFIRMED: {
    event: "GUEST_PAYMENT_CONFIRMED",
    recipientRole: "guest",
    category: "payment",
    title: "Your stay is confirmed",
    body: "Your booking at {property} is confirmed. Check-in is {date}.",
  },
  HOST_BOOKING_CONFIRMED: {
    event: "HOST_BOOKING_CONFIRMED",
    recipientRole: "host",
    category: "booking",
    title: "New confirmed booking",
    body: "{guest} has paid for {property}. Check-in is {date}.",
  },
  GUEST_CANCELLED_CONFIRMED: {
    event: "GUEST_CANCELLED_CONFIRMED",
    recipientRole: "host",
    category: "booking",
    title: "Booking cancelled",
    body: "{guest} has cancelled their stay at {property}.",
  },
  HOST_CANCELLED_CONFIRMED: {
    event: "HOST_CANCELLED_CONFIRMED",
    recipientRole: "guest",
    category: "booking",
    title: "Your booking was cancelled",
    body: "Your stay at {property} has been cancelled by the host.",
  },
  GUEST_PAYMENT_PROCESSING: {
    event: "GUEST_PAYMENT_PROCESSING",
    recipientRole: "guest",
    category: "payment",
    title: "Payment processing",
    body: "We're confirming your payment for {property}. We'll notify you when your booking is confirmed.",
  },
  GUEST_PAYMENT_FAILED: {
    event: "GUEST_PAYMENT_FAILED",
    recipientRole: "guest",
    category: "payment",
    title: "Payment unsuccessful",
    body: "We couldn't confirm your payment for {property}. Please try again before your payment deadline.",
  },
  HOST_PAYOUT_DISBURSED: {
    event: "HOST_PAYOUT_DISBURSED",
    recipientRole: "host",
    category: "payout",
    title: "Payout sent",
    body: "Your payout of {currency} {amount} has been sent to your bank account.",
  },
  BOOKING_REFUND_PROCESSING: {
    event: "BOOKING_REFUND_PROCESSING",
    recipientRole: "guest",
    category: "payment",
    title: "Refund processing",
    body: "Your refund for {property} is being processed.",
  },
  BOOKING_REFUND_PROCESSED: {
    event: "BOOKING_REFUND_PROCESSED",
    recipientRole: "guest",
    category: "payment",
    title: "Refund processed",
    body: "Your refund of {amount} for {property} has been processed.",
  },
  BOOKING_REFUND_FAILED: {
    event: "BOOKING_REFUND_FAILED",
    recipientRole: "guest",
    category: "payment",
    title: "Refund needs attention",
    body: "We couldn't complete your refund for {property}. Our team is looking into it.",
  },
  ADMIN_REFUND_FAILED: {
    event: "ADMIN_REFUND_FAILED",
    recipientRole: "admin",
    category: "payment",
    title: "Refund needs attention",
    body: "Refund for {property} ({reference}) needs admin attention.",
  },
  HOST_PAYOUT_DELAYED: {
    event: "HOST_PAYOUT_DELAYED",
    recipientRole: "host",
    category: "payout",
    title: "Payout delayed",
    body: "Your payout couldn't be completed. We're checking the issue and will update you.",
  },
  CHECK_IN_REMINDER: {
    event: "CHECK_IN_REMINDER",
    recipientRole: "guest",
    category: "reminder",
    title: "Check-in tomorrow",
    body: "Your stay at {property} begins tomorrow. Check your arrival details before you travel.",
  },
  HOST_ARRIVAL_REMINDER: {
    event: "HOST_ARRIVAL_REMINDER",
    recipientRole: "host",
    category: "reminder",
    title: "Guest arriving tomorrow",
    body: "{guest} is arriving at {property} tomorrow. Please make sure the apartment is ready.",
  },
  CHECK_OUT_REMINDER: {
    event: "CHECK_OUT_REMINDER",
    recipientRole: "guest",
    category: "reminder",
    title: "Checkout reminder",
    body: "Your stay at {property} ends soon. Please check out by {time}.",
  },
  GUEST_ARRIVAL_GUIDE: {
    event: "GUEST_ARRIVAL_GUIDE",
    recipientRole: "guest",
    category: "reminder",
    title: "Arrival details available",
    body: "Your check-in information for {property} is ready in My Trips.",
  },
  HOST_PENDING_REQUEST_REMINDER: {
    event: "HOST_PENDING_REQUEST_REMINDER",
    recipientRole: "host",
    category: "reminder",
    title: "Response needed",
    body: "{guest} is waiting for your response to their booking request for {property}.",
  },
  PAYMENT_DEADLINE_REMINDER: {
    event: "PAYMENT_DEADLINE_REMINDER",
    recipientRole: "guest",
    category: "reminder",
    title: "Complete your payment",
    body: "Your payment time for {property} is almost over. Complete payment to confirm your stay.",
  },
  HOST_KYC_SUBMITTED: {
    event: "HOST_KYC_SUBMITTED",
    recipientRole: "host",
    category: "kyc",
    title: "Verification in progress",
    body: "We've received your verification documents and are reviewing them.",
  },
  HOST_KYC_APPROVED: {
    event: "HOST_KYC_APPROVED",
    recipientRole: "host",
    category: "kyc",
    title: "You're verified",
    body: "Your host account has been verified. You can now publish your properties on Ilé.",
  },
  HOST_KYC_REJECTED: {
    event: "HOST_KYC_REJECTED",
    recipientRole: "host",
    category: "kyc",
    title: "Verification unsuccessful",
    body: "We couldn't verify your documents. Please review the feedback and submit updated copies.",
  },
  KYC_INCOMPLETE_REMINDER: {
    event: "KYC_INCOMPLETE_REMINDER",
    recipientRole: "host",
    category: "kyc",
    title: "Complete your verification",
    body: "Your host verification is incomplete. Submit the remaining documents to continue.",
  },
  LISTING_PUBLISHED: {
    event: "LISTING_PUBLISHED",
    recipientRole: "host",
    category: "listing",
    title: "Property published",
    body: "{property} is now live on Ilé and available for booking.",
  },
  LISTING_APPROVED: {
    event: "LISTING_APPROVED",
    recipientRole: "host",
    category: "listing",
    title: "Property approved",
    body: "Your property, {property}, has been approved and published.",
  },
  LISTING_SUSPENDED: {
    event: "LISTING_SUSPENDED",
    recipientRole: "host",
    category: "listing",
    title: "Property suspended",
    body: "{property} is no longer available for booking. Reason: {reason}.",
  },
  LISTING_NEEDS_ATTENTION: {
    event: "LISTING_NEEDS_ATTENTION",
    recipientRole: "host",
    category: "listing",
    title: "Property needs attention",
    body: "{property} needs a few changes before it can be published.",
  },
  LISTING_INCOMPLETE_REMINDER: {
    event: "LISTING_INCOMPLETE_REMINDER",
    recipientRole: "host",
    category: "listing",
    title: "Finish your property listing",
    body: "Your listing for {property} needs a few more details before it can be published.",
  },
  HOST_NEW_REVIEW: {
    event: "HOST_NEW_REVIEW",
    recipientRole: "host",
    category: "review",
    title: "New review received",
    body: "{guest} has left a review for {property}.",
  },
  PASSWORD_RESET_REQUESTED: {
    event: "PASSWORD_RESET_REQUESTED",
    recipientRole: "user",
    category: "security",
    title: "Password reset requested",
    body: "A password reset was requested for your Ilé account. If this wasn't you, secure your account.",
  },
  PASSWORD_CHANGED: {
    event: "PASSWORD_CHANGED",
    recipientRole: "user",
    category: "security",
    title: "Password changed",
    body: "Your Ilé account password was changed. If you didn't make this change, secure your account immediately.",
  },
  ACCOUNT_DETAILS_UPDATED: {
    event: "ACCOUNT_DETAILS_UPDATED",
    recipientRole: "user",
    category: "security",
    title: "Account details updated",
    body: "Your Ilé account contact details have been changed. If this wasn't you, contact support.",
  },
  SUPPORT_CASE_OPENED: {
    event: "SUPPORT_CASE_OPENED",
    recipientRole: "requester",
    category: "support",
    title: "Support request received",
    body: "We've received your support request: {subject}. We'll keep you updated here.",
  },
  SUPPORT_CASE_ADMIN_ALERT: {
    event: "SUPPORT_CASE_ADMIN_ALERT",
    recipientRole: "admin",
    category: "support",
    title: "New support request",
    body: "{category}: {subject}. A user needs assistance.",
  },
  SUPPORT_CASE_REPLY: {
    event: "SUPPORT_CASE_REPLY",
    recipientRole: "requester",
    category: "support",
    title: "Support team replied",
    body: "There's a new reply to your support request. Open Ilé to read it.",
  },
  SUPPORT_CASE_RESOLVED: {
    event: "SUPPORT_CASE_RESOLVED",
    recipientRole: "requester",
    category: "support",
    title: "Support request resolved",
    body: "Your support request has been resolved.",
  },
} as const satisfies Record<string, CatalogueTemplate>

export type CatalogueKey = keyof typeof CATALOGUE

export type RenderedCatalogueMessage = {
  event: string
  category: string
  title: string
  body: string
  recipientRole: string
}

/**
 * Render an approved catalogue template with validated variables.
 */
export const renderCatalogue = (
  key: CatalogueKey,
  vars: CatalogueVars = {}
): RenderedCatalogueMessage => {
  const template = CATALOGUE[key]
  return {
    event: template.event,
    category: template.category,
    recipientRole: template.recipientRole,
    title: template.title,
    body: interpolate(template.body, vars),
  }
}

/** True when a title/body belongs to operational probes, not product copy. */
export const isProbeNotificationTitle = (title: string): boolean => {
  const t = (title || "").trim().toLowerCase()
  return (
    t === "ilé fcm probe" ||
    t === "ile fcm probe" ||
    t === "ilé test" ||
    t === "ile test" ||
    t === "ilé detail test" ||
    t === "ile detail test" ||
    t.startsWith("[test]")
  )
}

/**
 * Canonical product category labels for inbox / prefs UI.
 * Maps DB category codes → display names (sections 1–9).
 */
export const CANONICAL_CATEGORY_LABELS: Record<string, string> = {
  booking: "Bookings",
  payment: "Payments",
  payout: "Payments",
  reminder: "Stay reminders",
  kyc: "Host account",
  listing: "Property management",
  review: "Reviews",
  support: "Support",
  message: "Support",
  security: "Security",
  auth: "Security",
  password_reset: "Security",
  email_otp: "Security",
  phone_otp: "Security",
  marketing: "Promotions",
  recommendation: "Promotions",
  announcement: "Promotions",
  product: "Updates",
}

export const labelForCategory = (category: string | null | undefined): string => {
  if (!category) return "Updates"
  return CANONICAL_CATEGORY_LABELS[category.toLowerCase()] || "Updates"
}
