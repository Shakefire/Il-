import crypto from "crypto"
import { and, eq } from "drizzle-orm"
import { getDb } from "../../db/client"
import * as schema from "../../db/schema"
import { isValidHhMm } from "./quiet-hours"

/** Categories that must always deliver (security / account integrity). */
export const CRITICAL_NOTIFICATION_CATEGORIES = [
  "security",
  "auth",
  "password_reset",
  "email_otp",
  "phone_otp",
] as const

/** First-class product categories surfaced in prefs + centre. */
export const NOTIFICATION_CATEGORIES = [
  "booking",
  "payment",
  "payout",
  "reminder",
  "message",
  "listing",
  "kyc",
  "marketing",
  "recommendation",
  "announcement",
  "product",
  "review",
  "support",
  "security",
] as const

/** Canonical preference rows shown in client UIs (labels map via catalogue). */
export const PREFERENCE_UI_CATEGORIES = [
  { code: "booking", label: "Bookings" },
  { code: "payment", label: "Payments" },
  { code: "reminder", label: "Stay reminders" },
  { code: "kyc", label: "Host account" },
  { code: "listing", label: "Property management" },
  { code: "review", label: "Reviews" },
  { code: "support", label: "Support" },
  { code: "security", label: "Security" },
  { code: "marketing", label: "Promotions" },
] as const

export type NotificationCategory =
  | (typeof CRITICAL_NOTIFICATION_CATEGORIES)[number]
  | (typeof NOTIFICATION_CATEGORIES)[number]

export type ChannelFlags = {
  emailEnabled: boolean
  smsEnabled: boolean
  pushEnabled: boolean
  inboxEnabled: boolean
}

export type UserNotificationSettings = {
  timezone: string
  quietHoursEnabled: boolean
  quietHoursStart: string | null
  quietHoursEnd: string | null
  soundEnabled: boolean
  vibrationEnabled: boolean
  messagePreviewEnabled: boolean
  marketingOptIn: boolean
}

const DEFAULT_FLAGS: ChannelFlags = {
  emailEnabled: true,
  smsEnabled: true,
  pushEnabled: true,
  inboxEnabled: true,
}

const DEFAULT_USER_SETTINGS: UserNotificationSettings = {
  timezone: "Africa/Lagos",
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "07:00",
  soundEnabled: true,
  vibrationEnabled: true,
  messagePreviewEnabled: true,
  marketingOptIn: true,
}

export const isCriticalCategory = (category: string): boolean =>
  (CRITICAL_NOTIFICATION_CATEGORIES as readonly string[]).includes(category)

export const isMarketingCategory = (category: string): boolean =>
  category === "marketing" || category === "recommendation" || category === "announcement"

export const preferencesService = {
  async listForUser(userId: string) {
    const db = getDb()
    const rows = await db
      .select()
      .from(schema.notificationPreferences)
      .where(eq(schema.notificationPreferences.userId, userId))

    const byCategory: Record<string, ChannelFlags & { category: string; locked: boolean }> = {}
    for (const row of rows) {
      byCategory[row.category] = {
        category: row.category,
        emailEnabled: row.emailEnabled,
        smsEnabled: row.smsEnabled,
        pushEnabled: row.pushEnabled,
        inboxEnabled: row.inboxEnabled,
        locked: isCriticalCategory(row.category),
      }
    }

    for (const category of CRITICAL_NOTIFICATION_CATEGORIES) {
      if (!byCategory[category]) {
        byCategory[category] = {
          category,
          ...DEFAULT_FLAGS,
          locked: true,
        }
      } else {
        byCategory[category] = {
          ...byCategory[category],
          ...DEFAULT_FLAGS,
          locked: true,
        }
      }
    }

    for (const category of NOTIFICATION_CATEGORIES) {
      if (!byCategory[category]) {
        byCategory[category] = {
          category,
          ...DEFAULT_FLAGS,
          locked: false,
        }
      }
    }

    return Object.values(byCategory)
  },

  async upsertPreference(
    userId: string,
    category: string,
    patch: Partial<ChannelFlags>
  ) {
    if (isCriticalCategory(category)) {
      throw new Error("Critical security notifications cannot be disabled.")
    }

    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.notificationPreferences)
      .where(
        and(
          eq(schema.notificationPreferences.userId, userId),
          eq(schema.notificationPreferences.category, category)
        )
      )
      .limit(1)

    const next: ChannelFlags = {
      emailEnabled: patch.emailEnabled ?? existing?.emailEnabled ?? true,
      smsEnabled: patch.smsEnabled ?? existing?.smsEnabled ?? true,
      pushEnabled: patch.pushEnabled ?? existing?.pushEnabled ?? true,
      inboxEnabled: patch.inboxEnabled ?? existing?.inboxEnabled ?? true,
    }

    if (existing) {
      const [updated] = await db
        .update(schema.notificationPreferences)
        .set({ ...next, updatedAt: new Date() })
        .where(eq(schema.notificationPreferences.id, existing.id))
        .returning()
      return { ...updated, locked: false }
    }

    const [inserted] = await db
      .insert(schema.notificationPreferences)
      .values({
        id: `npref_${crypto.randomUUID()}`,
        userId,
        category,
        ...next,
      })
      .returning()
    return { ...inserted, locked: false }
  },

  /**
   * Returns whether a channel is allowed for this user/category.
   * Critical categories always allow all channels.
   * Marketing categories require marketingOptIn.
   */
  async isChannelEnabled(
    userId: string | null | undefined,
    category: string,
    channel: keyof ChannelFlags
  ): Promise<boolean> {
    if (!userId) return true
    if (isCriticalCategory(category)) return true

    if (isMarketingCategory(category)) {
      const settings = await this.getUserSettings(userId)
      if (!settings.marketingOptIn) return false
    }

    const db = getDb()
    const [row] = await db
      .select()
      .from(schema.notificationPreferences)
      .where(
        and(
          eq(schema.notificationPreferences.userId, userId),
          eq(schema.notificationPreferences.category, category)
        )
      )
      .limit(1)

    if (!row) return true
    return Boolean(row[channel])
  },

  async getUserSettings(userId: string): Promise<UserNotificationSettings> {
    const db = getDb()
    const [row] = await db
      .select()
      .from(schema.notificationUserSettings)
      .where(eq(schema.notificationUserSettings.userId, userId))
      .limit(1)

    if (!row) return { ...DEFAULT_USER_SETTINGS }

    return {
      timezone: row.timezone || DEFAULT_USER_SETTINGS.timezone,
      quietHoursEnabled: !!row.quietHoursEnabled,
      quietHoursStart: row.quietHoursStart,
      quietHoursEnd: row.quietHoursEnd,
      soundEnabled: row.soundEnabled !== false,
      vibrationEnabled: row.vibrationEnabled !== false,
      messagePreviewEnabled: row.messagePreviewEnabled !== false,
      marketingOptIn: row.marketingOptIn !== false,
    }
  },

  async upsertUserSettings(
    userId: string,
    patch: Partial<UserNotificationSettings>
  ): Promise<UserNotificationSettings> {
    if (patch.quietHoursStart && !isValidHhMm(patch.quietHoursStart)) {
      throw new Error("quietHoursStart must be HH:MM (24h)")
    }
    if (patch.quietHoursEnd && !isValidHhMm(patch.quietHoursEnd)) {
      throw new Error("quietHoursEnd must be HH:MM (24h)")
    }

    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.notificationUserSettings)
      .where(eq(schema.notificationUserSettings.userId, userId))
      .limit(1)

    const next: UserNotificationSettings = {
      timezone: patch.timezone ?? existing?.timezone ?? DEFAULT_USER_SETTINGS.timezone,
      quietHoursEnabled:
        patch.quietHoursEnabled ?? existing?.quietHoursEnabled ?? false,
      quietHoursStart:
        patch.quietHoursStart !== undefined
          ? patch.quietHoursStart
          : existing?.quietHoursStart ?? DEFAULT_USER_SETTINGS.quietHoursStart,
      quietHoursEnd:
        patch.quietHoursEnd !== undefined
          ? patch.quietHoursEnd
          : existing?.quietHoursEnd ?? DEFAULT_USER_SETTINGS.quietHoursEnd,
      soundEnabled: patch.soundEnabled ?? existing?.soundEnabled ?? true,
      vibrationEnabled:
        patch.vibrationEnabled ?? existing?.vibrationEnabled ?? true,
      messagePreviewEnabled:
        patch.messagePreviewEnabled ?? existing?.messagePreviewEnabled ?? true,
      marketingOptIn: patch.marketingOptIn ?? existing?.marketingOptIn ?? true,
    }

    if (existing) {
      await db
        .update(schema.notificationUserSettings)
        .set({ ...next, updatedAt: new Date() })
        .where(eq(schema.notificationUserSettings.id, existing.id))
      return next
    }

    await db.insert(schema.notificationUserSettings).values({
      id: `nuset_${crypto.randomUUID()}`,
      userId,
      ...next,
    })
    return next
  },
}
