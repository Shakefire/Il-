/**
 * Apply additive migration 0016_listing_media_host_ux.sql to Neon.
 * Authorized for production by FULL_RELEASE completion prompt.
 */
import fs from "fs"
import path from "path"
import crypto from "crypto"
import dotenv from "dotenv"
import { Pool } from "pg"

dotenv.config({ path: path.resolve(process.cwd(), ".env") })

const FILE = "0016_listing_media_host_ux.sql"

async function verify(client: import("pg").PoolClient): Promise<void> {
  const propCols = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name='properties'
       AND column_name IN ('check_in_time','check_out_time')
     ORDER BY 1`
  )
  console.log(
    "[Verify] properties time cols:",
    propCols.rows.map((r: { column_name: string }) => r.column_name).join(", ")
  )
  if (propCols.rows.length < 2) {
    throw new Error("0016 properties check_in/out_time missing")
  }

  const bookCols = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name='bookings'
       AND column_name IN (
         'check_in_time_snapshot','check_out_time_snapshot','property_type_snapshot'
       )
     ORDER BY 1`
  )
  console.log(
    "[Verify] booking snapshot cols:",
    bookCols.rows.map((r: { column_name: string }) => r.column_name).join(", ")
  )
  if (bookCols.rows.length < 3) {
    throw new Error("0016 booking snapshot cols missing")
  }

  const imgCols = await client.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name='property_images'
       AND column_name IN (
         'media_type','upload_status','thumb_url','poster_url','width_px','height_px','byte_size'
       )
     ORDER BY 1`
  )
  console.log(
    "[Verify] property_images media cols:",
    imgCols.rows.map((r: { column_name: string }) => r.column_name).join(", ")
  )
  if (imgCols.rows.length < 7) {
    throw new Error("0016 property_images media cols missing")
  }
}

async function main(): Promise<void> {
  const databaseUrl = (process.env.DATABASE_URL || "").trim()
  if (!databaseUrl) throw new Error("DATABASE_URL is not set")

  console.log(
    "[Neon 0016] Target:",
    databaseUrl.replace(/:([^:@]+)@/, ":****@")
  )

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  })
  const client = await pool.connect()

  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS "drizzle"`)
    await client.query(`
      CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `)

    const migrationsDir = path.resolve("backend/src/db/migrations")
    const filePath = path.join(migrationsDir, FILE)
    const sqlContent = fs.readFileSync(filePath, "utf8")
    const hash = crypto.createHash("sha256").update(sqlContent).digest("hex")

    const existing = await client.query(
      `SELECT id, hash, created_at FROM "drizzle"."__drizzle_migrations" ORDER BY id`
    )
    const hashes = new Set(existing.rows.map((r: { hash: string }) => r.hash))
    let maxCreatedAt = existing.rows.reduce(
      (max: number, r: { created_at: string | number }) =>
        Math.max(max, Number(r.created_at) || 0),
      0
    )

    console.log("[Neon 0016] Recorded before:", existing.rows.length)

    if (hashes.has(hash)) {
      console.log("[Neon 0016] Already recorded — verifying schema only")
    } else {
      console.log("[Neon 0016] Applying", FILE)
      const nextCreatedAt = maxCreatedAt + 1000
      await client.query("BEGIN")
      try {
        await client.query(sqlContent)
        await client.query(
          `INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)`,
          [hash, nextCreatedAt]
        )
        await client.query("COMMIT")
        console.log("[Neon 0016] Applied OK")
      } catch (err) {
        await client.query("ROLLBACK")
        throw err
      }
    }

    await verify(client)
    const finalCount = await client.query(
      `SELECT count(*)::int AS n FROM "drizzle"."__drizzle_migrations"`
    )
    console.log("[Neon 0016] Total migrations:", finalCount.rows[0].n)
    console.log("[Neon 0016] DONE")
  } finally {
    client.release()
    await pool.end()
  }
}

main().catch((err) => {
  console.error("[Neon 0016] FATAL", err)
  process.exit(1)
})
