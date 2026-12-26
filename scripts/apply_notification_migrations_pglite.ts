/**
 * Apply 0003–0005 notification migrations onto local phase4-test-db only.
 * Never targets Neon / DATABASE_URL.
 */
import fs from "fs"
import path from "path"
import { PGlite } from "@electric-sql/pglite"

async function main() {
  delete process.env.DATABASE_URL
  process.env.DATABASE_URL = ""
  const dbPath = path.resolve(".data/phase4-test-db/ile_dev.db")
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Missing PGlite db at ${dbPath}`)
  }
  console.log(`Applying notification migrations to ${dbPath}`)
  console.log(`DATABASE_URL empty: ${!process.env.DATABASE_URL}`)
  const client = new PGlite(dbPath)
  await client.waitReady
  const migrationsDir = path.resolve("backend/src/db/migrations")
  const files = [
    "0003_phase6_reliability.sql",
    "0004_core_notifications.sql",
    "0005_notification_prefs_phone_otp.sql",
    "0015_notification_system_complete.sql",
  ]
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8")
    process.stdout.write(`→ ${file} `)
    try {
      await client.exec(sql)
      console.log("OK")
    } catch (err: any) {
      const msg = err?.message || String(err)
      if (/already exists|duplicate/i.test(msg)) {
        console.log(`SKIP (exists): ${msg.slice(0, 100)}`)
      } else {
        console.log(`FAIL: ${msg}`)
        process.exitCode = 1
      }
    }
  }
  const check = await client.query(
    `SELECT table_name FROM information_schema.tables WHERE table_name IN ('notification_inbox','device_tokens','notification_deliveries','notification_preferences','email_deliveries') ORDER BY 1`
  )
  console.log(
    "Tables:",
    check.rows.map((r: any) => r.table_name).join(", ")
  )
  await client.close()
  console.log("Done. Neon was not touched.")
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
