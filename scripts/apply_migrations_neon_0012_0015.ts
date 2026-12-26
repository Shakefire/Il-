/**
 * Apply pending additive migrations 0012–0015 to Neon PostgreSQL.
 * Explicitly authorized for production by FULL_RELEASE completion prompt.
 *
 * - Reads DATABASE_URL from .env
 * - Applies only unrecorded migrations by SHA-256 content hash
 * - Verifies 0013/0014/0015 objects after apply
 * - Does NOT drop/reset/overwrite production data
 */

import fs from "fs"
import path from "path"
import crypto from "crypto"
import dotenv from "dotenv"
import { Pool, PoolClient } from "pg"

dotenv.config({ path: path.resolve(process.cwd(), ".env") })

const MIGRATION_FILES = [
  "0012_f1_f2_finance.sql",
  "0013_f5_refund_calculation_snapshot.sql",
  "0014_host_promotions.sql",
  "0015_notification_system_complete.sql",
] as const

async function verifySchema(client: PoolClient): Promise<void> {
  console.log("\n[Neon Migrate] Verifying 0012–0015 schema objects...")

  const refundCols = await client.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_name = 'refunds'
       AND column_name IN (
         'calculation_snapshot',
         'calculation_snapshot_token',
         'calculation_snapshot_at'
       )
     ORDER BY 1`
  )
  const refundNames = refundCols.rows.map(
    (r: { column_name: string }) => r.column_name
  )
  console.log(`[Verify] refund calculation_* cols (${refundNames.length}/3):`, refundNames.join(", "))
  if (refundNames.length < 3) {
    throw new Error("0013 refund calculation snapshot columns missing")
  }

  const promo = await client.query(
    `SELECT to_regclass('public.property_promotions') AS property_promotions`
  )
  console.log("[Verify] property_promotions:", promo.rows[0].property_promotions)
  if (!promo.rows[0].property_promotions) {
    throw new Error("0014 property_promotions table missing")
  }

  const bookingDiscountCols = await client.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_name = 'bookings'
       AND column_name IN (
         'discount_amount',
         'promotion_id',
         'discount_snapshot_json'
       )
     ORDER BY 1`
  )
  console.log(
    `[Verify] booking discount cols (${bookingDiscountCols.rows.length}/3):`,
    bookingDiscountCols.rows
      .map((r: { column_name: string }) => r.column_name)
      .join(", ")
  )

  const inboxCategory = await client.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_name = 'notification_inbox'
       AND column_name = 'category'`
  )
  if (inboxCategory.rows.length === 0) {
    throw new Error("0015 notification_inbox.category missing")
  }

  const objects = await client.query(
    `SELECT
       to_regclass('public.notification_user_settings') AS settings,
       to_regclass('public.notification_reminders') AS reminders,
       to_regclass('public.notification_campaigns') AS campaigns,
       to_regclass('public.notification_campaign_recipients') AS recipients`
  )
  const row = objects.rows[0] as Record<string, string | null>
  console.log("[Verify] 0015 notification objects:", row)
  for (const key of ["settings", "reminders", "campaigns", "recipients"]) {
    if (!row[key]) {
      throw new Error(`0015 object missing: ${key}`)
    }
  }

  const indexes = await client.query(
    `SELECT indexname
     FROM pg_indexes
     WHERE schemaname = 'public'
       AND indexname IN (
         'notification_inbox_user_category_idx',
         'notification_inbox_user_unread_idx',
         'notification_user_settings_user_uidx',
         'notification_reminders_unique_key_uidx',
         'notification_reminders_due_idx',
         'notification_campaigns_status_idx',
         'notification_campaign_recipients_uidx'
       )
     ORDER BY 1`
  )
  console.log(
    `[Verify] 0015 indexes found (${indexes.rows.length}):`,
    indexes.rows.map((r: { indexname: string }) => r.indexname).join(", ")
  )
}

async function main(): Promise<void> {
  const databaseUrl = (process.env.DATABASE_URL || "").trim()
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set in .env")
  }

  const maskedUrl = databaseUrl.replace(/:([^:@]+)@/, ":****@")
  console.log(`[Neon Migrate] Target: ${maskedUrl}`)
  console.log(`[Neon Migrate] Branch hint: ${process.env.NEON_BRANCH || "(unset)"}`)

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  })

  const client = await pool.connect()
  console.log("[Neon Migrate] Connected.")

  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS "drizzle"`)
    await client.query(`
      CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `)

    const existingRes = await client.query(
      `SELECT id, hash, created_at FROM "drizzle"."__drizzle_migrations" ORDER BY id ASC`
    )
    const existingHashes = new Set(
      existingRes.rows.map((r: { hash: string }) => r.hash)
    )
    let maxCreatedAt = existingRes.rows.reduce(
      (max: number, r: { created_at: string | number }) =>
        Math.max(max, Number(r.created_at) || 0),
      0
    )
    console.log(
      `[Neon Migrate] Recorded migrations before apply: ${existingRes.rows.length}`
    )

    const migrationsDir = path.resolve("backend/src/db/migrations")
    let stepOffset = 1
    const applied: string[] = []
    const skipped: string[] = []

    for (const file of MIGRATION_FILES) {
      const filePath = path.join(migrationsDir, file)
      if (!fs.existsSync(filePath)) {
        throw new Error(`Migration file missing: ${file}`)
      }
      const sqlContent = fs.readFileSync(filePath, "utf8")
      const hash = crypto.createHash("sha256").update(sqlContent).digest("hex")

      if (existingHashes.has(hash)) {
        console.log(`[Neon Migrate] Skipping ${file} (already recorded)`)
        skipped.push(file)
        continue
      }

      console.log(`\n[Neon Migrate] Applying: ${file}`)
      console.log(`[Neon Migrate] Hash: ${hash}`)
      const nextCreatedAt = maxCreatedAt + stepOffset * 1000
      stepOffset += 1

      await client.query("BEGIN")
      try {
        await client.query(sqlContent)
        await client.query(
          `INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)`,
          [hash, nextCreatedAt]
        )
        await client.query("COMMIT")
        console.log(`[Neon Migrate] Applied ${file} (created_at=${nextCreatedAt})`)
        existingHashes.add(hash)
        maxCreatedAt = nextCreatedAt
        applied.push(file)
      } catch (err: unknown) {
        await client.query("ROLLBACK")
        const message = err instanceof Error ? err.message : String(err)
        console.error(`[Neon Migrate] FAILED on ${file}:`, message)
        throw err
      }
    }

    await verifySchema(client)

    const finalMigrations = await client.query(
      `SELECT id, left(hash, 16) AS hash_prefix, created_at
       FROM "drizzle"."__drizzle_migrations"
       ORDER BY id ASC`
    )
    console.log(
      `\n[Verify] Total migrations recorded: ${finalMigrations.rows.length}`
    )
    for (const m of finalMigrations.rows) {
      console.log(
        `  - #${m.id}: ${m.hash_prefix}... created_at=${m.created_at}`
      )
    }

    console.log("\n[Neon Migrate] SUMMARY")
    console.log("  Applied:", applied.length ? applied.join(", ") : "(none)")
    console.log("  Skipped:", skipped.length ? skipped.join(", ") : "(none)")
    console.log("[Neon Migrate] DONE — schema verified.")
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((err: unknown) => {
  console.error("\n[Neon Migrate] FATAL ERROR:", err)
  process.exit(1)
})
