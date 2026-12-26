import {
  pgTable,
  varchar,
  timestamp,
  integer,
  text,
  boolean,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core"
import { users } from "./users"

/**
 * Durable email delivery ledger for Phase 6 idempotent Resend sends.
 * Failures are logged; booking mutations never roll back on email failure.
 */
export const emailDeliveries = pgTable(
  "email_deliveries",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull().default("booking"),
    entityId: varchar("entity_id", { length: 100 }),
    recipient: varchar("recipient", { length: 255 }).notNull(),
    subject: varchar("subject", { length: 500 }),
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    providerMessageId: varchar("provider_message_id", { length: 191 }),
    lastError: text("last_error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idempotencyIdx: uniqueIndex("email_deliveries_idempotency_uidx").on(table.idempotencyKey),
  })
)

/** Push / web-push device tokens registered by authenticated clients. */
export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    platform: varchar("platform", { length: 30 }).notNull(), // ios | android | web
    provider: varchar("provider", { length: 30 }).notNull().default("fcm"), // fcm | web_push
    appVersion: varchar("app_version", { length: 40 }),
    userAgent: text("user_agent"),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    tokenUidx: uniqueIndex("device_tokens_token_uidx").on(table.token),
    userIdx: index("device_tokens_user_idx").on(table.userId),
  })
)

/** In-app notification inbox (guest + host). */
export const notificationInbox = pgTable(
  "notification_inbox",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    category: varchar("category", { length: 60 }).notNull().default("product"),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body").notNull(),
    entityType: varchar("entity_type", { length: 50 }).default("booking"),
    entityId: varchar("entity_id", { length: 100 }),
    deepLink: varchar("deep_link", { length: 500 }),
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idempotencyUidx: uniqueIndex("notification_inbox_idempotency_uidx").on(table.idempotencyKey),
    userCreatedIdx: index("notification_inbox_user_created_idx").on(table.userId, table.createdAt),
    userCategoryIdx: index("notification_inbox_user_category_idx").on(
      table.userId,
      table.category,
      table.createdAt
    ),
  })
)

/** Per-user quiet hours / device UX / marketing consent. */
export const notificationUserSettings = pgTable(
  "notification_user_settings",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    timezone: varchar("timezone", { length: 80 }).notNull().default("Africa/Lagos"),
    quietHoursEnabled: boolean("quiet_hours_enabled").notNull().default(false),
    quietHoursStart: varchar("quiet_hours_start", { length: 5 }),
    quietHoursEnd: varchar("quiet_hours_end", { length: 5 }),
    soundEnabled: boolean("sound_enabled").notNull().default(true),
    vibrationEnabled: boolean("vibration_enabled").notNull().default(true),
    messagePreviewEnabled: boolean("message_preview_enabled").notNull().default(true),
    marketingOptIn: boolean("marketing_opt_in").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userUidx: uniqueIndex("notification_user_settings_user_uidx").on(table.userId),
  })
)

/** Durable scheduled reminders (check-in/out, payment deadline, KYC, etc.). */
export const notificationReminders = pgTable(
  "notification_reminders",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    uniqueKey: varchar("unique_key", { length: 191 }).notNull(),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    category: varchar("category", { length: 60 }).notNull().default("reminder"),
    entityType: varchar("entity_type", { length: 50 }).notNull().default("booking"),
    entityId: varchar("entity_id", { length: 100 }),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body").notNull(),
    deepLink: varchar("deep_link", { length: 500 }),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    uniqueKeyUidx: uniqueIndex("notification_reminders_unique_key_uidx").on(table.uniqueKey),
    dueIdx: index("notification_reminders_due_idx").on(table.status, table.scheduledFor),
    entityIdx: index("notification_reminders_entity_idx").on(table.entityType, table.entityId),
  })
)

/** Admin notification campaigns (metadata; recipients in separate table). */
export const notificationCampaigns = pgTable(
  "notification_campaigns",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    createdBy: varchar("created_by", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body").notNull(),
    category: varchar("category", { length: 60 }).notNull().default("marketing"),
    deepLink: varchar("deep_link", { length: 500 }),
    audience: varchar("audience", { length: 60 }).notNull().default("all_users"),
    audienceFilter: text("audience_filter"),
    status: varchar("status", { length: 30 }).notNull().default("DRAFT"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    totalTargeted: integer("total_targeted").notNull().default(0),
    totalQueued: integer("total_queued").notNull().default(0),
    totalSent: integer("total_sent").notNull().default(0),
    totalFailed: integer("total_failed").notNull().default(0),
    totalSkipped: integer("total_skipped").notNull().default(0),
    testMode: boolean("test_mode").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    statusIdx: index("notification_campaigns_status_idx").on(table.status, table.scheduledFor),
    createdByIdx: index("notification_campaigns_created_by_idx").on(table.createdBy),
  })
)

/** Campaign recipient rows — never store unbounded arrays on the campaign. */
export const notificationCampaignRecipients = pgTable(
  "notification_campaign_recipients",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    campaignId: varchar("campaign_id", { length: 100 })
      .notNull()
      .references(() => notificationCampaigns.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    skipReason: varchar("skip_reason", { length: 255 }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    campaignUserUidx: uniqueIndex("notification_campaign_recipients_uidx").on(
      table.campaignId,
      table.userId
    ),
    pendingIdx: index("notification_campaign_recipients_pending_idx").on(
      table.campaignId,
      table.status
    ),
  })
)

/**
 * Multi-channel delivery outbox / ledger (sms, push, web_push).
 * Email continues to use email_deliveries; this covers other channels.
 */
export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    idempotencyKey: varchar("idempotency_key", { length: 191 }).notNull(),
    channel: varchar("channel", { length: 30 }).notNull(), // sms | push | web_push | inbox
    eventType: varchar("event_type", { length: 80 }).notNull(),
    entityType: varchar("entity_type", { length: 50 }).notNull().default("booking"),
    entityId: varchar("entity_id", { length: 100 }),
    userId: varchar("user_id", { length: 100 }),
    recipient: varchar("recipient", { length: 500 }).notNull(),
    payloadSummary: text("payload_summary"),
    status: varchar("status", { length: 30 }).notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    providerMessageId: varchar("provider_message_id", { length: 191 }),
    lastError: text("last_error"),
    mockMode: boolean("mock_mode").default(false).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    idempotencyUidx: uniqueIndex("notification_deliveries_idempotency_uidx").on(
      table.idempotencyKey
    ),
  })
)

/**
 * Per-user channel preferences.
 * Critical security categories cannot be disabled (enforced in service layer).
 */
export const notificationPreferences = pgTable(
  "notification_preferences",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: varchar("category", { length: 60 }).notNull(),
    emailEnabled: boolean("email_enabled").notNull().default(true),
    smsEnabled: boolean("sms_enabled").notNull().default(true),
    pushEnabled: boolean("push_enabled").notNull().default(true),
    inboxEnabled: boolean("inbox_enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    userCategoryUidx: uniqueIndex("notification_preferences_user_category_uidx").on(
      table.userId,
      table.category
    ),
  })
)
