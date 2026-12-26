import { pgTable, varchar, timestamp, integer, text } from "drizzle-orm/pg-core";
import { users } from "./users";
import { bookings } from "./bookings";

export const payments = pgTable("payments", {
  id: varchar("id", { length: 100 }).primaryKey(),
  bookingId: varchar("booking_id", { length: 100 })
    .notNull()
    .references(() => bookings.id, { onDelete: "restrict" }),
  reference: varchar("reference", { length: 100 }).notNull().unique(),
  amount: integer("amount").notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("NGN"),
  method: varchar("method", { length: 20 }).notNull(),
  status: varchar("status", { length: 30 }).notNull().default("INITIALIZED"),
  gatewayProvider: varchar("gateway_provider", { length: 50 }).notNull().default("MOCK_NIGERIAN_GATEWAY"),
  gatewayReference: varchar("gateway_reference", { length: 100 }),
  /** Actual Paystack fees in Naira (from verify/webhook `fees` kobo ÷ 100). */
  gatewayFees: integer("gateway_fees").default(0),
  providerTransactionId: varchar("provider_transaction_id", { length: 100 }),
  feesSplitJson: text("fees_split_json"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verificationSource: varchar("verification_source", { length: 40 }),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  rawPayload: text("raw_payload"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const hostEarnings = pgTable("host_earnings", {
  id: varchar("id", { length: 100 }).primaryKey(),
  hostId: varchar("host_id", { length: 100 })
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  bookingId: varchar("booking_id", { length: 100 })
    .notNull()
    .unique()
    .references(() => bookings.id, { onDelete: "restrict" }),
  grossAmount: integer("gross_amount").notNull(),
  commissionAmount: integer("commission_amount").notNull(),
  netAmount: integer("net_amount").notNull(),
  status: varchar("status", { length: 30 }).notNull().default("PENDING"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const webhookEvents = pgTable("webhook_events", {
  id: varchar("id", { length: 100 }).primaryKey(),
  eventId: varchar("event_id", { length: 100 }),
  eventType: varchar("event_type", { length: 100 }).notNull(),
  gatewayProvider: varchar("gateway_provider", { length: 50 }).notNull().default("PAYSTACK"),
  payload: text("payload").notNull(),
  signature: varchar("signature", { length: 255 }),
  status: varchar("status", { length: 30 }).notNull().default("PENDING"), // 'PENDING' | 'PROCESSED' | 'FAILED' | 'IGNORED'
  processingError: text("processing_error"),
  attempts: integer("attempts").notNull().default(0),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
