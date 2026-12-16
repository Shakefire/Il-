import {
  pgTable,
  varchar,
  text,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * Versioned legal policy acceptance ledger.
 * Historical acceptances for prior policy versions are preserved append-only.
 */
export const policyAcceptances = pgTable(
  "policy_acceptances",
  {
    id: varchar("id", { length: 100 }).primaryKey(),
    userId: varchar("user_id", { length: 100 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    policyId: varchar("policy_id", { length: 60 }).notNull(),
    policyVersion: varchar("policy_version", { length: 40 }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    source: varchar("source", { length: 80 }).notNull().default("web"),
    channel: varchar("channel", { length: 30 }).notNull().default("web"),
    ipAddress: varchar("ip_address", { length: 45 }),
    userAgent: text("user_agent"),
  },
  (table) => ({
    userPolicyVersionUnique: uniqueIndex(
      "policy_acceptances_user_policy_version_uidx"
    ).on(table.userId, table.policyId, table.policyVersion),
    userIdx: index("policy_acceptances_user_idx").on(table.userId),
  })
);
