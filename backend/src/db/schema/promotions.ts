import {
  pgTable,
  varchar,
  timestamp,
  integer,
  text,
  index,
} from "drizzle-orm/pg-core"
import { users } from "./users"
import { properties } from "./properties"

/**
 * Host-managed date-based promotions (one discount type per row).
 * Scheduled/expired are derived from start_date/end_date — not stored statuses.
 */
export const propertyPromotions = pgTable(
  "property_promotions",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    propertyId: varchar("property_id", { length: 100 })
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    hostId: varchar("host_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    /** PERCENTAGE | FIXED_PER_NIGHT — exactly one type per promotion */
    discountType: varchar("discount_type", { length: 30 }).notNull(),
    /**
     * PERCENTAGE: integer percent (20 = 20%).
     * FIXED_PER_NIGHT: integer Naira per occupied night.
     */
    discountValue: integer("discount_value").notNull(),
    /** Optional max total discount (NGN) for the stay */
    maxDiscountAmount: integer("max_discount_amount"),
    /** Optional minimum occupied nights */
    minimumNights: integer("minimum_nights"),
    /** Inclusive property-local calendar start (YYYY-MM-DD) */
    startDate: varchar("start_date", { length: 10 }).notNull(),
    /** Inclusive property-local calendar end (YYYY-MM-DD) */
    endDate: varchar("end_date", { length: 10 }).notNull(),
    /** ACTIVE | PAUSED | DELETED */
    status: varchar("status", { length: 20 }).notNull().default("ACTIVE"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => ({
    propertyStatusIdx: index("property_promotions_property_status_idx").on(
      table.propertyId,
      table.status
    ),
    propertyDatesIdx: index("property_promotions_property_dates_idx").on(
      table.propertyId,
      table.startDate,
      table.endDate
    ),
    hostIdx: index("property_promotions_host_idx").on(table.hostId),
    createdAtIdx: index("property_promotions_created_at_idx").on(table.createdAt),
  })
)

export type PropertyPromotion = typeof propertyPromotions.$inferSelect
export type NewPropertyPromotion = typeof propertyPromotions.$inferInsert
