/**
 * Ilé Central Notification Routing Policy Matrix
 *
 * Implements Section 4 of the Ilé Notification Directive.
 * Formally maps every business event to its allowed and intended communication channels,
 * categorizes notifications, and prevents unapproved, noisy, or cross-substituted dispatches.
 */

export type ChannelRoutingRule = {
  inbox: boolean
  email: boolean | "OTP" | "OPTIONAL"
  sms: boolean | "CONDITIONAL" | "OPTIONAL"
  mobilePush: boolean | "OPTIONAL"
  webPush: boolean | "OPTIONAL"
  category:
    | "security"
    | "booking"
    | "payment"
    | "payout"
    | "kyc"
    | "listing"
    | "review"
    | "product"
    | "reminder"
    | "message"
    | "marketing"
    | "recommendation"
    | "announcement"
    | "support"
  urgency: "CRITICAL" | "HIGH" | "NORMAL" | "LOW"
}

export const NOTIFICATION_EVENT = {
  // Authentication & Security
  GUEST_REGISTRATION: "GUEST_REGISTRATION",
  HOST_REGISTRATION: "HOST_REGISTRATION",
  PASSWORD_RESET_REQUESTED: "PASSWORD_RESET_REQUESTED",
  PASSWORD_CHANGED: "PASSWORD_CHANGED",
  PHONE_OTP_REQUESTED: "PHONE_OTP_REQUESTED",

  // Booking Lifecycle
  HOST_REQUEST_RECEIVED: "HOST_REQUEST_RECEIVED",
  GUEST_REQUEST_SUBMITTED: "GUEST_REQUEST_SUBMITTED",
  GUEST_HOST_ACCEPTED: "GUEST_HOST_ACCEPTED",
  GUEST_HOST_DECLINED: "GUEST_HOST_DECLINED",
  BOOKING_DEADLINE_REMINDER: "BOOKING_DEADLINE_REMINDER",
  GUEST_HOST_WINDOW_EXPIRED: "GUEST_HOST_WINDOW_EXPIRED",
  GUEST_PAYMENT_WINDOW_EXPIRED: "GUEST_PAYMENT_WINDOW_EXPIRED",
  GUEST_CANCELLED_BEFORE_PAYMENT: "GUEST_CANCELLED_BEFORE_PAYMENT",
  GUEST_CANCELLED_CONFIRMED: "GUEST_CANCELLED_CONFIRMED",
  HOST_CANCELLED_CONFIRMED: "HOST_CANCELLED_CONFIRMED",
  HOST_REQUEST_EXPIRED: "HOST_REQUEST_EXPIRED",

  // Payment & Arrival
  GUEST_PAYMENT_CONFIRMED: "GUEST_PAYMENT_CONFIRMED",
  GUEST_ARRIVAL_GUIDE: "GUEST_ARRIVAL_GUIDE",
  HOST_BOOKING_CONFIRMED: "HOST_BOOKING_CONFIRMED",
  GUEST_PAYMENT_FAILED: "GUEST_PAYMENT_FAILED",
  GUEST_PAYMENT_PROCESSING: "GUEST_PAYMENT_PROCESSING",
  GUEST_LATE_PAYMENT_RESOLUTION: "GUEST_LATE_PAYMENT_RESOLUTION",
  ADMIN_LATE_PAYMENT_RECON: "ADMIN_LATE_PAYMENT_RECON",

  // Host Onboarding, KYC & Moderation
  HOST_KYC_SUBMITTED: "HOST_KYC_SUBMITTED",
  HOST_KYC_APPROVED: "HOST_KYC_APPROVED",
  HOST_KYC_REJECTED: "HOST_KYC_REJECTED",
  LISTING_PUBLISHED: "LISTING_PUBLISHED",
  LISTING_APPROVED: "LISTING_APPROVED",
  LISTING_SUSPENDED: "LISTING_SUSPENDED",
  LISTING_NEEDS_ATTENTION: "LISTING_NEEDS_ATTENTION",

  // Social & Reviews
  HOST_NEW_REVIEW: "HOST_NEW_REVIEW",

  // Finance & Payouts
  BOOKING_REFUND_PROCESSING: "BOOKING_REFUND_PROCESSING",
  BOOKING_REFUND_PROCESSED: "BOOKING_REFUND_PROCESSED",
  BOOKING_REFUND_FAILED: "BOOKING_REFUND_FAILED",
  ADMIN_REFUND_FAILED: "ADMIN_REFUND_FAILED",
  HOST_PAYOUT_DISBURSED: "HOST_PAYOUT_DISBURSED",
  HOST_PAYOUT_DELAYED: "HOST_PAYOUT_DELAYED",
  ACCOUNT_DETAILS_UPDATED: "ACCOUNT_DETAILS_UPDATED",
  SUPPORT_CASE_OPENED: "SUPPORT_CASE_OPENED",
  SUPPORT_CASE_ADMIN_ALERT: "SUPPORT_CASE_ADMIN_ALERT",
  SUPPORT_CASE_REPLY: "SUPPORT_CASE_REPLY",
  SUPPORT_CASE_RESOLVED: "SUPPORT_CASE_RESOLVED",

  // Reminders
  CHECK_IN_REMINDER: "CHECK_IN_REMINDER",
  CHECK_OUT_REMINDER: "CHECK_OUT_REMINDER",
  HOST_PENDING_REQUEST_REMINDER: "HOST_PENDING_REQUEST_REMINDER",
  PAYMENT_DEADLINE_REMINDER: "PAYMENT_DEADLINE_REMINDER",
  KYC_INCOMPLETE_REMINDER: "KYC_INCOMPLETE_REMINDER",
  LISTING_INCOMPLETE_REMINDER: "LISTING_INCOMPLETE_REMINDER",
  HOST_ARRIVAL_REMINDER: "HOST_ARRIVAL_REMINDER",

  // Messaging / Support
  SUPPORT_MESSAGE_RECEIVED: "SUPPORT_MESSAGE_RECEIVED",
  SUPPORT_CASE_UPDATED: "SUPPORT_CASE_UPDATED",

  // Promotions / Platform
  PLATFORM_ANNOUNCEMENT: "PLATFORM_ANNOUNCEMENT",
  MARKETING_CAMPAIGN: "MARKETING_CAMPAIGN",
  PROPERTY_RECOMMENDATION: "PROPERTY_RECOMMENDATION",
} as const

export type NotificationEventType =
  (typeof NOTIFICATION_EVENT)[keyof typeof NOTIFICATION_EVENT]

/**
 * Standard Central Routing Matrix defined in Platform Specification
 */
export const ROUTING_MATRIX: Record<string, ChannelRoutingRule> = {
  [NOTIFICATION_EVENT.GUEST_REGISTRATION]: {
    inbox: true,
    email: "OTP",
    sms: "CONDITIONAL", // Only if phone verification required
    mobilePush: false,
    webPush: false,
    category: "security",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.HOST_REGISTRATION]: {
    inbox: true,
    email: "OTP",
    sms: "CONDITIONAL",
    mobilePush: false,
    webPush: false,
    category: "security",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.PHONE_OTP_REQUESTED]: {
    inbox: false,
    email: false,
    sms: true,
    mobilePush: false,
    webPush: false,
    category: "security",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.PASSWORD_RESET_REQUESTED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: "OPTIONAL",
    webPush: "OPTIONAL",
    category: "security",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.PASSWORD_CHANGED]: {
    inbox: true,
    email: true,
    sms: "CONDITIONAL",
    mobilePush: "OPTIONAL",
    webPush: "OPTIONAL",
    category: "security",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.HOST_REQUEST_RECEIVED]: {
    inbox: true,
    email: true,
    sms: true, // Urgent: 2-minute decision window
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.GUEST_REQUEST_SUBMITTED]: {
    inbox: true,
    email: true,
    sms: false, // Guest just submitted in-app; avoid unnecessary SMS
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_HOST_ACCEPTED]: {
    inbox: true,
    email: true,
    sms: true, // Urgent: 10-minute payment hold
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.GUEST_HOST_DECLINED]: {
    inbox: true,
    email: true,
    sms: false, // Email + push + inbox sufficient; no SMS noise
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.BOOKING_DEADLINE_REMINDER]: {
    inbox: true,
    email: "OPTIONAL",
    sms: true,
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.GUEST_HOST_WINDOW_EXPIRED]: {
    inbox: true,
    email: true,
    sms: false, // Email + push + inbox sufficient
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED]: {
    inbox: true,
    email: true,
    sms: true, // Essential: prevent accidental double-payment after expiry
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_PAYMENT_CONFIRMED]: {
    inbox: true,
    email: true,
    sms: true,
    mobilePush: true,
    webPush: true,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_ARRIVAL_GUIDE]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false, // Arrival details live in-app; no SMS needed
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_BOOKING_CONFIRMED]: {
    inbox: true,
    email: true,
    sms: true,
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_PAYMENT_FAILED]: {
    inbox: true,
    email: true,
    sms: true, // Essential: prevent accidental duplicate charge
    mobilePush: true,
    webPush: true,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_CANCELLED_BEFORE_PAYMENT]: {
    inbox: true,
    email: true,
    sms: false, // Guest initiated cancel in-app; no SMS needed
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.GUEST_CANCELLED_CONFIRMED]: {
    inbox: true,
    email: true,
    sms: "CONDITIONAL",
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_CANCELLED_CONFIRMED]: {
    inbox: true,
    email: true,
    sms: "CONDITIONAL",
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_REQUEST_EXPIRED]: {
    inbox: true,
    email: true,
    sms: false, // Informational; avoid SMS noise
    mobilePush: true,
    webPush: true,
    category: "booking",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.GUEST_PAYMENT_PROCESSING]: {
    inbox: true,
    email: false,
    sms: false,
    mobilePush: false, // In-app status only; avoid push interruption for transient state
    webPush: false,
    category: "payment",
    urgency: "LOW",
  },
  [NOTIFICATION_EVENT.HOST_KYC_SUBMITTED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: false, // Host just submitted; inbox + email receipt is enough
    webPush: false,
    category: "kyc",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.HOST_KYC_APPROVED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "kyc",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_KYC_REJECTED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "kyc",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.LISTING_PUBLISHED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "listing",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.LISTING_APPROVED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "listing",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.LISTING_SUSPENDED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "listing",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.LISTING_NEEDS_ATTENTION]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "listing",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_NEW_REVIEW]: {
    inbox: true,
    email: true,
    sms: false, // Low-urgency, avoid SMS costs
    mobilePush: true,
    webPush: true,
    category: "review",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.BOOKING_REFUND_PROCESSING]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.BOOKING_REFUND_PROCESSED]: {
    inbox: true,
    email: true,
    sms: false, // Email + push + inbox sufficient
    mobilePush: true,
    webPush: true,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.BOOKING_REFUND_FAILED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.ADMIN_REFUND_FAILED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: false,
    webPush: false,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_PAYOUT_DISBURSED]: {
    inbox: true,
    email: true,
    sms: "OPTIONAL", // Email + push + inbox primary; SMS optional if phone supplied
    mobilePush: true,
    webPush: true,
    category: "payout",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.HOST_PAYOUT_DELAYED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "payout",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.ACCOUNT_DETAILS_UPDATED]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: false, // Inbox + email audit record without push noise
    webPush: false,
    category: "security",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.SUPPORT_CASE_OPENED]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "support",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.SUPPORT_CASE_ADMIN_ALERT]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "support",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.SUPPORT_CASE_REPLY]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "support",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.SUPPORT_CASE_RESOLVED]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "support",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.ADMIN_LATE_PAYMENT_RECON]: {
    inbox: true,
    email: true,
    sms: false,
    mobilePush: false,
    webPush: false,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.GUEST_LATE_PAYMENT_RESOLUTION]: {
    inbox: true,
    email: true,
    sms: "CONDITIONAL",
    mobilePush: true,
    webPush: true,
    category: "payment",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.CHECK_IN_REMINDER]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false, // Push + inbox sufficient
    mobilePush: true,
    webPush: true,
    category: "reminder",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.CHECK_OUT_REMINDER]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "reminder",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.HOST_PENDING_REQUEST_REMINDER]: {
    inbox: true,
    email: false, // Host already received email + SMS on HOST_REQUEST_RECEIVED
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "reminder",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.PAYMENT_DEADLINE_REMINDER]: {
    inbox: true,
    email: false, // Guest already received email + SMS on GUEST_HOST_ACCEPTED
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "reminder",
    urgency: "CRITICAL",
  },
  [NOTIFICATION_EVENT.KYC_INCOMPLETE_REMINDER]: {
    inbox: true,
    email: false, // Quiet weekly nudge via inbox + push only
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "kyc",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.LISTING_INCOMPLETE_REMINDER]: {
    inbox: true,
    email: false, // Quiet weekly nudge via inbox + push only
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "listing",
    urgency: "LOW",
  },
  [NOTIFICATION_EVENT.HOST_ARRIVAL_REMINDER]: {
    inbox: true,
    email: true,
    sms: false, // Email + push + inbox sufficient
    mobilePush: true,
    webPush: true,
    category: "reminder",
    urgency: "HIGH",
  },
  [NOTIFICATION_EVENT.SUPPORT_MESSAGE_RECEIVED]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "message",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.SUPPORT_CASE_UPDATED]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: true,
    webPush: true,
    category: "support",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.PLATFORM_ANNOUNCEMENT]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: "OPTIONAL",
    webPush: "OPTIONAL",
    category: "announcement",
    urgency: "NORMAL",
  },
  [NOTIFICATION_EVENT.MARKETING_CAMPAIGN]: {
    inbox: true,
    email: "OPTIONAL",
    sms: false,
    mobilePush: "OPTIONAL",
    webPush: "OPTIONAL",
    category: "marketing",
    urgency: "LOW",
  },
  [NOTIFICATION_EVENT.PROPERTY_RECOMMENDATION]: {
    inbox: true,
    email: false,
    sms: false,
    mobilePush: "OPTIONAL",
    webPush: "OPTIONAL",
    category: "recommendation",
    urgency: "LOW",
  },
}

/**
 * Fallback routing rule for unlisted/custom notifications.
 */
const DEFAULT_ROUTING_RULE: ChannelRoutingRule = {
  inbox: true,
  email: true,
  sms: false,
  mobilePush: "OPTIONAL",
  webPush: "OPTIONAL",
  category: "product",
  urgency: "NORMAL",
}

/**
 * Resolve routing rule for a given event name.
 */
export function getRoutingRule(eventName: string): ChannelRoutingRule {
  const normalized = eventName.toUpperCase().trim()
  return ROUTING_MATRIX[normalized] || DEFAULT_ROUTING_RULE
}

/**
 * Determine whether a channel is eligible according to the central matrix policy.
 */
export function isChannelEligibleForEvent(
  eventName: string,
  channel: "inbox" | "email" | "sms" | "mobilePush" | "webPush"
): boolean {
  const rule = getRoutingRule(eventName)
  const val = rule[channel]
  if (val === true || val === "OTP" || val === "OPTIONAL" || val === "CONDITIONAL") {
    return true
  }
  return false
}
