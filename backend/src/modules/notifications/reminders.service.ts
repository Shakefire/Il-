import crypto from "crypto"
import { and, eq, inArray, lte, sql } from "drizzle-orm"
import { getDb, schema } from "../../db/client"
import { notifyUserEvent } from "./orchestrator"
import { formatCatalogueTime, renderCatalogue } from "./catalogue"
import { NOTIFICATION_EVENT } from "./routing-matrix"

export type ScheduleReminderInput = {
  uniqueKey: string
  userId: string
  eventType: string
  category?: string
  entityType?: string
  entityId?: string | null
  title: string
  body: string
  deepLink?: string | null
  scheduledFor: Date
}

const MAX_ATTEMPTS = 3
const BATCH_SIZE = 50

/**
 * Durable reminder queue — schedule, cancel, and process due jobs.
 * Cron/worker calls processDueReminders; never use in-memory timers.
 */
export const remindersService = {
  async schedule(input: ScheduleReminderInput) {
    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.notificationReminders)
      .where(eq(schema.notificationReminders.uniqueKey, input.uniqueKey))
      .limit(1)

    if (existing) {
      if (existing.status === "SENT") return existing
      if (existing.status === "CANCELLED") {
        const [revived] = await db
          .update(schema.notificationReminders)
          .set({
            status: "PENDING",
            scheduledFor: input.scheduledFor,
            title: input.title,
            body: input.body,
            deepLink: input.deepLink || null,
            cancelledAt: null,
            lastError: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.notificationReminders.id, existing.id))
          .returning()
        return revived
      }
      const [updated] = await db
        .update(schema.notificationReminders)
        .set({
          scheduledFor: input.scheduledFor,
          title: input.title,
          body: input.body,
          deepLink: input.deepLink || null,
          status: "PENDING",
          updatedAt: new Date(),
        })
        .where(eq(schema.notificationReminders.id, existing.id))
        .returning()
      return updated
    }

    const [inserted] = await db
      .insert(schema.notificationReminders)
      .values({
        id: `nrem_${crypto.randomUUID()}`,
        uniqueKey: input.uniqueKey,
        userId: input.userId,
        eventType: input.eventType,
        category: input.category || "reminder",
        entityType: input.entityType || "booking",
        entityId: input.entityId || null,
        title: input.title,
        body: input.body,
        deepLink: input.deepLink || null,
        scheduledFor: input.scheduledFor,
        status: "PENDING",
      })
      .returning()
    return inserted
  },

  async cancelByUniqueKey(uniqueKey: string) {
    const db = getDb()
    await db
      .update(schema.notificationReminders)
      .set({
        status: "CANCELLED",
        cancelledAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.notificationReminders.uniqueKey, uniqueKey),
          inArray(schema.notificationReminders.status, ["PENDING", "PROCESSING"])
        )
      )
  },

  async cancelForEntity(entityType: string, entityId: string) {
    const db = getDb()
    await db
      .update(schema.notificationReminders)
      .set({
        status: "CANCELLED",
        cancelledAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.notificationReminders.entityType, entityType),
          eq(schema.notificationReminders.entityId, entityId),
          inArray(schema.notificationReminders.status, ["PENDING", "PROCESSING"])
        )
      )
  },

  /**
   * Re-verify live database state immediately before dispatching a reminder.
   * Prevents obsolete reminders from firing after a booking is paid/cancelled,
   * KYC is approved/submitted, or a listing is published.
   */
  async isReminderStillRelevant(row: {
    eventType: string
    entityType: string
    entityId: string | null
    userId: string
  }): Promise<{ relevant: boolean; reason?: string }> {
    const db = getDb()
    const event = String(row.eventType || "").toUpperCase()

    try {
      if (row.entityType === "booking" && row.entityId) {
        const [booking] = await db
          .select({ status: schema.bookings.status })
          .from(schema.bookings)
          .where(eq(schema.bookings.id, row.entityId))
          .limit(1)
        if (!booking) return { relevant: false, reason: "booking not found" }
        const st = String(booking.status || "").toUpperCase()

        if (
          event === NOTIFICATION_EVENT.CHECK_IN_REMINDER ||
          event === NOTIFICATION_EVENT.HOST_ARRIVAL_REMINDER ||
          event === NOTIFICATION_EVENT.CHECK_OUT_REMINDER
        ) {
          if (!["CONFIRMED", "CHECKED_IN"].includes(st)) {
            return { relevant: false, reason: `booking status is ${st}` }
          }
        } else if (event === NOTIFICATION_EVENT.HOST_PENDING_REQUEST_REMINDER) {
          if (!["PENDING_HOST", "AWAITING_HOST"].includes(st)) {
            return { relevant: false, reason: `booking status is ${st}` }
          }
        } else if (event === NOTIFICATION_EVENT.PAYMENT_DEADLINE_REMINDER) {
          if (!["PAYMENT_PENDING", "PENDING_PAYMENT", "AWAITING_PAYMENT"].includes(st)) {
            return { relevant: false, reason: `booking status is ${st}` }
          }
        }
      } else if (event === NOTIFICATION_EVENT.KYC_INCOMPLETE_REMINDER) {
        const [profile] = await db
          .select({ status: schema.profiles.verificationStatus })
          .from(schema.profiles)
          .where(eq(schema.profiles.userId, row.userId))
          .limit(1)
        const st = String(profile?.status || "").toUpperCase()
        if (
          !profile ||
          !["PROFILE_COMPLETED", "IDENTITY_PENDING", "EMAIL_VERIFIED", "PHONE_VERIFIED", "ACTION_REQUIRED"].includes(st)
        ) {
          return { relevant: false, reason: `kyc status is ${st || "none"}` }
        }
      } else if (
        event === NOTIFICATION_EVENT.LISTING_INCOMPLETE_REMINDER &&
        row.entityId
      ) {
        const [prop] = await db
          .select({ status: schema.properties.status })
          .from(schema.properties)
          .where(eq(schema.properties.id, row.entityId))
          .limit(1)
        const st = String(prop?.status || "").toUpperCase()
        if (!prop || st !== "DRAFT") {
          return { relevant: false, reason: `listing status is ${st || "deleted"}` }
        }
      }
    } catch {
      // Fail open only on transient DB read errors so valid reminders aren't lost
      return { relevant: true }
    }

    return { relevant: true }
  },

  /**
   * Process due reminders. Idempotent per unique_key via orchestrator keys.
   * Re-checks live entity state before every dispatch to prevent obsolete reminders.
   */
  async processDueReminders(limit = BATCH_SIZE) {
    const db = getDb()
    const now = new Date()
    const due = await db
      .select()
      .from(schema.notificationReminders)
      .where(
        and(
          eq(schema.notificationReminders.status, "PENDING"),
          lte(schema.notificationReminders.scheduledFor, now)
        )
      )
      .limit(Math.min(Math.max(limit, 1), 200))

    let sent = 0
    let suppressed = 0
    let failed = 0

    for (const row of due) {
      await db
        .update(schema.notificationReminders)
        .set({ status: "PROCESSING", updatedAt: new Date() })
        .where(eq(schema.notificationReminders.id, row.id))

      try {
        const check = await this.isReminderStillRelevant(row)
        if (!check.relevant) {
          await db
            .update(schema.notificationReminders)
            .set({
              status: "CANCELLED",
              cancelledAt: new Date(),
              lastError: `Suppressed: ${check.reason || "action already completed"}`,
              updatedAt: new Date(),
            })
            .where(eq(schema.notificationReminders.id, row.id))
          suppressed += 1
          continue
        }

        notifyUserEvent({
          userId: row.userId,
          event: row.eventType,
          entityType: row.entityType,
          entityId: row.entityId || row.id,
          category: row.category,
          channels: {
            category: row.category,
            inbox: {
              userId: row.userId,
              title: row.title,
              body: row.body,
              deepLink: row.deepLink,
            },
            push: true,
          },
        })
        await db
          .update(schema.notificationReminders)
          .set({
            status: "SENT",
            sentAt: new Date(),
            attempts: row.attempts + 1,
            updatedAt: new Date(),
          })
          .where(eq(schema.notificationReminders.id, row.id))
        sent += 1
      } catch (err: any) {
        const attempts = row.attempts + 1
        const exhausted = attempts >= MAX_ATTEMPTS
        await db
          .update(schema.notificationReminders)
          .set({
            status: exhausted ? "EXHAUSTED" : "PENDING",
            attempts,
            lastError: err?.message || "reminder dispatch failed",
            updatedAt: new Date(),
          })
          .where(eq(schema.notificationReminders.id, row.id))
        failed += 1
      }
    }

    return { processed: due.length, sent, suppressed, failed }
  },

  /**
   * Schedule standard booking lifecycle reminders from real booking data.
   * Call after confirm / accept; cancel on cancel/decline/expire.
   */
  async syncBookingReminders(booking: {
    id: string
    guestId: string
    hostId: string
    status: string
    checkIn: Date | string
    checkOut: Date | string
    paymentDeadlineAt?: Date | string | null
    hostDecisionDeadlineAt?: Date | string | null
    propertyTitle?: string | null
    guestName?: string | null
    checkOutTime?: string | null
  }) {
    const title = booking.propertyTitle || "your Ilé stay"
    const guest = booking.guestName || "A guest"
    const checkIn = new Date(booking.checkIn)
    const checkOut = new Date(booking.checkOut)
    const status = String(booking.status || "").toUpperCase()

    if (["CANCELLED", "DECLINED", "EXPIRED", "NO_SHOW"].includes(status)) {
      await this.cancelForEntity("booking", booking.id)
      return
    }

    if (status === "CONFIRMED" || status === "CHECKED_IN") {
      const checkInReminderAt = new Date(checkIn.getTime() - 24 * 60 * 60 * 1000)
      if (checkInReminderAt.getTime() > Date.now()) {
        const guestCheckIn = renderCatalogue("CHECK_IN_REMINDER", { property: title })
        await this.schedule({
          uniqueKey: `booking:${booking.id}:CHECK_IN_REMINDER:guest`,
          userId: booking.guestId,
          eventType: NOTIFICATION_EVENT.CHECK_IN_REMINDER,
          category: "reminder",
          entityType: "booking",
          entityId: booking.id,
          title: guestCheckIn.title,
          body: guestCheckIn.body,
          deepLink: `/trips?bookingId=${encodeURIComponent(booking.id)}`,
          scheduledFor: checkInReminderAt,
        })
        if (booking.hostId) {
          const hostArrival = renderCatalogue("HOST_ARRIVAL_REMINDER", {
            guest,
            property: title,
          })
          await this.schedule({
            uniqueKey: `booking:${booking.id}:HOST_ARRIVAL_REMINDER:host`,
            userId: booking.hostId,
            eventType: NOTIFICATION_EVENT.HOST_ARRIVAL_REMINDER,
            category: "reminder",
            entityType: "booking",
            entityId: booking.id,
            title: hostArrival.title,
            body: hostArrival.body,
            deepLink: `/host/reservations/${booking.id}`,
            scheduledFor: checkInReminderAt,
          })
        }
      }

      const checkOutReminderAt = new Date(checkOut.getTime() - 12 * 60 * 60 * 1000)
      if (checkOutReminderAt.getTime() > Date.now()) {
        const checkout = renderCatalogue("CHECK_OUT_REMINDER", {
          property: title,
          time: formatCatalogueTime(booking.checkOutTime),
        })
        await this.schedule({
          uniqueKey: `booking:${booking.id}:CHECK_OUT_REMINDER:guest`,
          userId: booking.guestId,
          eventType: NOTIFICATION_EVENT.CHECK_OUT_REMINDER,
          category: "reminder",
          entityType: "booking",
          entityId: booking.id,
          title: checkout.title,
          body: checkout.body,
          deepLink: `/trips?bookingId=${encodeURIComponent(booking.id)}`,
          scheduledFor: checkOutReminderAt,
        })
      }
    }

    if (
      (status === "PENDING_HOST" || status === "AWAITING_HOST") &&
      booking.hostDecisionDeadlineAt
    ) {
      const deadline = new Date(booking.hostDecisionDeadlineAt)
      const remindAt = new Date(deadline.getTime() - 60 * 1000)
      if (remindAt.getTime() > Date.now() && booking.hostId) {
        const pending = renderCatalogue("HOST_PENDING_REQUEST_REMINDER", {
          guest,
          property: title,
        })
        await this.schedule({
          uniqueKey: `booking:${booking.id}:HOST_PENDING_REQUEST_REMINDER:host`,
          userId: booking.hostId,
          eventType: NOTIFICATION_EVENT.HOST_PENDING_REQUEST_REMINDER,
          category: "reminder",
          entityType: "booking",
          entityId: booking.id,
          title: pending.title,
          body: pending.body,
          deepLink: `/host/reservations/${booking.id}`,
          scheduledFor: remindAt,
        })
      }
    }

    if (
      (status === "PAYMENT_PENDING" ||
        status === "PENDING_PAYMENT" ||
        status === "AWAITING_PAYMENT") &&
      booking.paymentDeadlineAt
    ) {
      const deadline = new Date(booking.paymentDeadlineAt)
      const remindAt = new Date(deadline.getTime() - 3 * 60 * 1000)
      if (remindAt.getTime() > Date.now()) {
        const payRemind = renderCatalogue("PAYMENT_DEADLINE_REMINDER", {
          property: title,
        })
        await this.schedule({
          uniqueKey: `booking:${booking.id}:PAYMENT_DEADLINE_REMINDER:guest`,
          userId: booking.guestId,
          eventType: NOTIFICATION_EVENT.PAYMENT_DEADLINE_REMINDER,
          category: "reminder",
          entityType: "booking",
          entityId: booking.id,
          title: payRemind.title,
          body: payRemind.body,
          deepLink: `/trips?bookingId=${encodeURIComponent(booking.id)}`,
          scheduledFor: remindAt,
        })
      }
    }
  },

  async countPending(): Promise<number> {
    const db = getDb()
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.notificationReminders)
      .where(eq(schema.notificationReminders.status, "PENDING"))
    return row?.count || 0
  },

  /**
   * Schedule incomplete KYC / listing reminders only for genuine incomplete states.
   * Frequency: at most once per 7 days per entity (unique_key enforces idempotency).
   */
  async scheduleIncompleteStateReminders(limit = 40): Promise<{ kyc: number; listing: number }> {
    const db = getDb()
    const now = Date.now()
    const inOneHour = new Date(now + 60 * 60 * 1000)
    let kyc = 0
    let listing = 0

    const incompleteProfiles = await db
      .select({
        userId: schema.profiles.userId,
        status: schema.profiles.verificationStatus,
      })
      .from(schema.profiles)
      .where(
        inArray(schema.profiles.verificationStatus, [
          "PROFILE_COMPLETED",
          "IDENTITY_PENDING",
          "EMAIL_VERIFIED",
          "PHONE_VERIFIED",
          "ACTION_REQUIRED",
        ])
      )
      .limit(limit)

    for (const row of incompleteProfiles) {
      if (!row.userId) continue
      const weekBucket = Math.floor(now / (7 * 24 * 60 * 60 * 1000))
      const msg = renderCatalogue("KYC_INCOMPLETE_REMINDER", {})
      await this.schedule({
        uniqueKey: `kyc:${row.userId}:INCOMPLETE:${weekBucket}`,
        userId: row.userId,
        eventType: NOTIFICATION_EVENT.KYC_INCOMPLETE_REMINDER,
        category: "kyc",
        entityType: "host",
        entityId: row.userId,
        title: msg.title,
        body: msg.body,
        deepLink: "/host/onboarding",
        scheduledFor: inOneHour,
      })
      kyc += 1
    }

    const draftListings = await db
      .select({
        id: schema.properties.id,
        hostId: schema.properties.hostId,
        title: schema.properties.title,
        status: schema.properties.status,
      })
      .from(schema.properties)
      .where(inArray(schema.properties.status, ["DRAFT"]))
      .limit(limit)

    for (const row of draftListings) {
      if (!row.hostId) continue
      const weekBucket = Math.floor(now / (7 * 24 * 60 * 60 * 1000))
      const msg = renderCatalogue("LISTING_INCOMPLETE_REMINDER", {
        property: row.title || "your property",
      })
      await this.schedule({
        uniqueKey: `listing:${row.id}:INCOMPLETE:${weekBucket}`,
        userId: row.hostId,
        eventType: NOTIFICATION_EVENT.LISTING_INCOMPLETE_REMINDER,
        category: "listing",
        entityType: "property",
        entityId: row.id,
        title: msg.title,
        body: msg.body,
        deepLink: "/host/dashboard",
        scheduledFor: inOneHour,
      })
      listing += 1
    }

    return { kyc, listing }
  },
}
