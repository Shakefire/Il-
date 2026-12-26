import { and, eq, gte, inArray } from "drizzle-orm"
import { getDb, schema } from "../../db/client"
import { NOTIFICATION_EVENT } from "./routing-matrix"

/**
 * Notification Frequency Control & Cooldown Policy
 *
 * Prevents notification fatigue on non-critical, promotional, and repetitive
 * reminder events while NEVER suppressing Category A essential transactional
 * or security events (bookings, payments, refunds, payouts, OTP, password).
 */

export type CooldownPolicy = {
  /** Minimum milliseconds between deliveries for the same user + event. */
  windowMs: number
  /** Channels subject to this cooldown. */
  channels: Array<"push" | "web_push" | "email" | "sms">
  /** Human-readable label recorded in delivery ledger when suppressed. */
  reason: string
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Essential events that must NEVER be frequency-capped.
 */
export const ESSENTIAL_UNCAPPED_EVENTS: ReadonlySet<string> = new Set([
  NOTIFICATION_EVENT.GUEST_REGISTRATION,
  NOTIFICATION_EVENT.HOST_REGISTRATION,
  NOTIFICATION_EVENT.PHONE_OTP_REQUESTED,
  NOTIFICATION_EVENT.PASSWORD_RESET_REQUESTED,
  NOTIFICATION_EVENT.PASSWORD_CHANGED,
  NOTIFICATION_EVENT.HOST_REQUEST_RECEIVED,
  NOTIFICATION_EVENT.GUEST_REQUEST_SUBMITTED,
  NOTIFICATION_EVENT.GUEST_HOST_ACCEPTED,
  NOTIFICATION_EVENT.GUEST_HOST_DECLINED,
  NOTIFICATION_EVENT.GUEST_HOST_WINDOW_EXPIRED,
  NOTIFICATION_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED,
  NOTIFICATION_EVENT.GUEST_PAYMENT_CONFIRMED,
  NOTIFICATION_EVENT.GUEST_PAYMENT_FAILED,
  NOTIFICATION_EVENT.GUEST_LATE_PAYMENT_RESOLUTION,
  NOTIFICATION_EVENT.ADMIN_LATE_PAYMENT_RECON,
  NOTIFICATION_EVENT.HOST_BOOKING_CONFIRMED,
  NOTIFICATION_EVENT.GUEST_CANCELLED_BEFORE_PAYMENT,
  NOTIFICATION_EVENT.GUEST_CANCELLED_CONFIRMED,
  NOTIFICATION_EVENT.HOST_CANCELLED_CONFIRMED,
  NOTIFICATION_EVENT.BOOKING_REFUND_PROCESSING,
  NOTIFICATION_EVENT.BOOKING_REFUND_PROCESSED,
  NOTIFICATION_EVENT.BOOKING_REFUND_FAILED,
  NOTIFICATION_EVENT.ADMIN_REFUND_FAILED,
  NOTIFICATION_EVENT.HOST_PAYOUT_DISBURSED,
  NOTIFICATION_EVENT.HOST_PAYOUT_DELAYED,
  NOTIFICATION_EVENT.HOST_KYC_APPROVED,
  NOTIFICATION_EVENT.HOST_KYC_REJECTED,
  NOTIFICATION_EVENT.LISTING_SUSPENDED,
])

/**
 * Cooldown policies for non-critical, promotional, and reminder events.
 */
export const FREQUENCY_POLICIES: Record<string, CooldownPolicy> = {
  [NOTIFICATION_EVENT.MARKETING_CAMPAIGN]: {
    windowMs: 24 * HOUR_MS,
    channels: ["push", "web_push", "email"],
    reason: "frequency cap (max 1 promotional alert per 24h)",
  },
  [NOTIFICATION_EVENT.PROPERTY_RECOMMENDATION]: {
    windowMs: 24 * HOUR_MS,
    channels: ["push", "web_push"],
    reason: "frequency cap (max 1 recommendation push per 24h)",
  },
  [NOTIFICATION_EVENT.PLATFORM_ANNOUNCEMENT]: {
    windowMs: 24 * HOUR_MS,
    channels: ["push", "web_push"],
    reason: "frequency cap (max 1 announcement push per 24h)",
  },
  [NOTIFICATION_EVENT.KYC_INCOMPLETE_REMINDER]: {
    windowMs: 7 * DAY_MS,
    channels: ["push", "web_push", "email"],
    reason: "frequency cap (max 1 incomplete KYC reminder per 7d)",
  },
  [NOTIFICATION_EVENT.LISTING_INCOMPLETE_REMINDER]: {
    windowMs: 7 * DAY_MS,
    channels: ["push", "web_push", "email"],
    reason: "frequency cap (max 1 incomplete listing reminder per 7d)",
  },
  [NOTIFICATION_EVENT.LISTING_PUBLISHED]: {
    windowMs: 5 * 60 * 1000,
    channels: ["push", "web_push", "email"],
    reason: "burst deduplication (5m cooldown)",
  },
  [NOTIFICATION_EVENT.LISTING_APPROVED]: {
    windowMs: 5 * 60 * 1000,
    channels: ["push", "web_push", "email"],
    reason: "burst deduplication (5m cooldown)",
  },
}

export function getFrequencyPolicy(eventType: string): CooldownPolicy | null {
  const normalized = (eventType || "").toUpperCase().trim()
  if (ESSENTIAL_UNCAPPED_EVENTS.has(normalized)) return null
  return FREQUENCY_POLICIES[normalized] || null
}

/**
 * Check if a non-critical notification should be suppressed due to a recent
 * delivery of the same event to the same user on the given channel.
 * Fails open (never blocks delivery if the ledger cannot be queried).
 */
export async function checkFrequencyCap(params: {
  userId?: string | null
  eventType: string
  channel: "push" | "web_push" | "email" | "sms"
  now?: Date
}): Promise<{ suppressed: boolean; reason?: string }> {
  const { userId, eventType, channel } = params
  if (!userId) return { suppressed: false }

  const policy = getFrequencyPolicy(eventType)
  if (!policy || !policy.channels.includes(channel)) {
    return { suppressed: false }
  }

  try {
    const db = getDb()
    const cutoff = new Date((params.now || new Date()).getTime() - policy.windowMs)
    const [recent] = await db
      .select({ id: schema.notificationDeliveries.id })
      .from(schema.notificationDeliveries)
      .where(
        and(
          eq(schema.notificationDeliveries.userId, userId),
          eq(schema.notificationDeliveries.eventType, eventType.toUpperCase().trim()),
          eq(schema.notificationDeliveries.channel, channel),
          inArray(schema.notificationDeliveries.status, ["SENT", "ACCEPTED", "DELIVERED"]),
          gte(schema.notificationDeliveries.createdAt, cutoff)
        )
      )
      .limit(1)

    if (recent) {
      return { suppressed: true, reason: `Suppressed: ${policy.reason}` }
    }
    return { suppressed: false }
  } catch {
    // Fail open — never break notification dispatch if ledger query fails
    return { suppressed: false }
  }
}
