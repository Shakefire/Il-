import { pgTable, varchar, timestamp, integer, text } from "drizzle-orm/pg-core";
import { users } from "./users";
import { properties } from "./properties";

export const bookings = pgTable("bookings", {
  id: varchar("id", { length: 100 }).primaryKey(),
  referenceCode: varchar("reference_code", { length: 30 }).notNull().unique(),
  propertyId: varchar("property_id", { length: 100 })
    .notNull()
    .references(() => properties.id, { onDelete: "restrict" }),

  guestId: varchar("guest_id", { length: 100 }).references(() => users.id, { onDelete: "set null" }),
  guestFirstName: varchar("guest_first_name", { length: 100 }).notNull(),
  guestLastName: varchar("guest_last_name", { length: 100 }).notNull(),
  guestEmail: varchar("guest_email", { length: 255 }).notNull(),
  guestPhone: varchar("guest_phone", { length: 30 }).notNull(),
  guestCount: integer("guest_count").notNull().default(1),

  checkInDate: varchar("check_in_date", { length: 10 }).notNull(),
  checkOutDate: varchar("check_out_date", { length: 10 }).notNull(),
  numberOfNights: integer("number_of_nights").notNull(),
  nightlyPrice: integer("nightly_price").notNull(),
  cleaningFee: integer("cleaning_fee").notNull().default(0),
  serviceFee: integer("service_fee").notNull().default(0),
  totalAmount: integer("total_amount").notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("NGN"),

  // Authoritative financial snapshots (Phase 1)
  accommodationSubtotal: integer("accommodation_subtotal"),
  hostCommissionPct: integer("host_commission_pct").default(10),
  hostCommissionAmount: integer("host_commission_amount").default(0),
  paystackFeeAmount: integer("paystack_fee_amount").default(0),
  hostNetAmount: integer("host_net_amount").default(0),
  /** Snapshot: share of classic host earnings owed to host (1–100). Phase 3 */
  hostPayoutPct: integer("host_payout_pct").default(100),
  /** Snapshot of listing cancellation policy at payment confirmation (REF-C). */
  cancellationPolicySnapshot: varchar("cancellation_policy_snapshot", { length: 40 }),
  cancellationPolicyTerms: text("cancellation_policy_terms"),
  /** Immutable arrival/checkout times copied from listing at booking create/confirm. */
  checkInTimeSnapshot: varchar("check_in_time_snapshot", { length: 20 }),
  checkOutTimeSnapshot: varchar("check_out_time_snapshot", { length: 20 }),
  propertyTypeSnapshot: varchar("property_type_snapshot", { length: 50 }),
  /** True when booking was created with app gross-up disabled (F1+). */
  feeGrossupDisabled: integer("fee_grossup_disabled").default(0),

  // Host-funded discount snapshots (immutable — never reconstruct from live promo)
  /** Pre-discount guest merchandise (accommodation + embedded Ilé fees) */
  originalAccommodationSubtotal: integer("original_accommodation_subtotal"),
  discountAmount: integer("discount_amount").default(0),
  promotionId: varchar("promotion_id", { length: 100 }),
  promotionName: varchar("promotion_name", { length: 120 }),
  promotionDiscountType: varchar("promotion_discount_type", { length: 30 }),
  promotionDiscountValue: integer("promotion_discount_value"),
  promotionMaxDiscountAmount: integer("promotion_max_discount_amount"),
  promotionMinimumNights: integer("promotion_minimum_nights"),
  /** Calc engine version e.g. host-discount-v1 */
  discountCalcVersion: varchar("discount_calc_version", { length: 40 }),
  discountAppliedAt: timestamp("discount_applied_at", { withTimezone: true }),
  /** JSON detail of eligibility + formula inputs for audit */
  discountSnapshotJson: text("discount_snapshot_json"),

  status: varchar("status", { length: 30 }).notNull().default("PENDING"),
  /** Absolute deadline for host accept/decline (create + 120s) */
  hostResponseDeadlineAt: timestamp("host_response_deadline_at", { withTimezone: true }),
  hostRespondedAt: timestamp("host_responded_at", { withTimezone: true }),
  /** ACCEPTED | DECLINED | EXPIRED | null */
  hostResponse: varchar("host_response", { length: 30 }),
  /** Absolute deadline for guest payment (accept + 10m) */
  paymentDeadlineAt: timestamp("payment_deadline_at", { withTimezone: true }),
  hostArrivalReminderSentAt: timestamp("host_arrival_reminder_sent_at", { withTimezone: true }),
  cancellationReason: varchar("cancellation_reason", { length: 255 }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }),

  /** Phase 7: guest-confirmed arrival (required for settlement release) */
  guestCheckInConfirmedAt: timestamp("guest_check_in_confirmed_at", { withTimezone: true }),
  guestCheckInConfirmedBy: varchar("guest_check_in_confirmed_by", { length: 100 }),
  /** Admin exception path — does not rewrite ledger history */
  settlementOverrideReason: text("settlement_override_reason"),
  settlementOverrideBy: varchar("settlement_override_by", { length: 100 }),
  settlementOverrideAt: timestamp("settlement_override_at", { withTimezone: true }),

  accessToken: varchar("access_token", { length: 64 }).notNull().unique(),

  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
