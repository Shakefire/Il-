/**
 * Production-schema integration checks for notification tables after 0015.
 */
import path from "path"
import dotenv from "dotenv"
import { Pool } from "pg"

dotenv.config({ path: path.resolve(process.cwd(), ".env") })

async function main(): Promise<void> {
  const databaseUrl = (process.env.DATABASE_URL || "").trim()
  if (!databaseUrl) throw new Error("DATABASE_URL missing")
  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  })
  const client = await pool.connect()
  try {
    // Insert/delete round-trip against settings table (safe synthetic ids)
    const userRes = await client.query(
      `SELECT id FROM users ORDER BY created_at DESC NULLS LAST LIMIT 1`
    )
    if (userRes.rows.length === 0) {
      console.log("SKIP: no users available for FK round-trip")
    } else {
      const userId = userRes.rows[0].id as string
      const settingsId = `nset_verify_${Date.now()}`
      await client.query("BEGIN")
      try {
        await client.query(
          `INSERT INTO notification_user_settings (
             id, user_id, timezone, quiet_hours_enabled, marketing_opt_in
           ) VALUES ($1, $2, 'Africa/Lagos', false, true)
           ON CONFLICT (user_id) DO UPDATE
           SET updated_at = NOW()
           RETURNING id, user_id, timezone`,
          [settingsId, userId]
        )
        const read = await client.query(
          `SELECT category FROM notification_inbox LIMIT 0`
        )
        void read
        const due = await client.query(
          `SELECT COUNT(*)::int AS c
           FROM notification_reminders
           WHERE status = 'PENDING'`
        )
        console.log("settings upsert OK for user", userId.slice(0, 8) + "…")
        console.log("pending reminders:", due.rows[0].c)
        await client.query("ROLLBACK")
        console.log("rolled back verification writes (no lasting mutation)")
      } catch (err) {
        await client.query("ROLLBACK")
        throw err
      }
    }

    const counts = await client.query(
      `SELECT
         (SELECT COUNT(*)::int FROM notification_inbox) AS inbox,
         (SELECT COUNT(*)::int FROM notification_deliveries) AS deliveries,
         (SELECT COUNT(*)::int FROM notification_preferences) AS prefs,
         (SELECT COUNT(*)::int FROM notification_user_settings) AS settings,
         (SELECT COUNT(*)::int FROM notification_reminders) AS reminders,
         (SELECT COUNT(*)::int FROM notification_campaigns) AS campaigns`
    )
    console.log("table counts:", counts.rows[0])

    const categoryDefault = await client.query(
      `SELECT column_default
       FROM information_schema.columns
       WHERE table_name = 'notification_inbox' AND column_name = 'category'`
    )
    console.log("inbox.category default:", categoryDefault.rows[0]?.column_default)

    console.log("NEON_NOTIFICATION_SCHEMA_OK")
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
