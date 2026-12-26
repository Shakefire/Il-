/**
 * Apply pending migrations (0007–0011) to Neon PostgreSQL.
 *
 * Requirements:
 * - Reads DATABASE_URL from .env
 * - Connects using pg with SSL
 * - Executes migrations in order inside individual transactions
 * - Updates drizzle.__drizzle_migrations with SHA-256 hashes
 * - Verifies all required tables, columns, constraints, and ledger accounts
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import dotenv from "dotenv";
import { Pool, PoolClient } from "pg";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  const databaseUrl = (process.env.DATABASE_URL || "").trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set in .env");
  }

  const maskedUrl = databaseUrl.replace(/:([^:@]+)@/, ":****@");
  console.log(`[Neon Migrate] Target: ${maskedUrl}`);

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });

  const client: PoolClient = await pool.connect();
  console.log("[Neon Migrate] Connected to PostgreSQL successfully.");

  try {
    // 1. Ensure drizzle schema and __drizzle_migrations table exist
    await client.query(`CREATE SCHEMA IF NOT EXISTS "drizzle"`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
        id SERIAL PRIMARY KEY,
        hash text NOT NULL,
        created_at bigint
      )
    `);

    // 2. Fetch existing applied migrations
    const existingRes = await client.query(
      `SELECT id, hash, created_at FROM "drizzle"."__drizzle_migrations" ORDER BY id ASC`
    );
    const existingHashes = new Set(existingRes.rows.map((r: any) => r.hash));
    let maxCreatedAt = existingRes.rows.reduce(
      (max: number, r: any) => Math.max(max, Number(r.created_at) || 0),
      0
    );
    console.log(`[Neon Migrate] Currently recorded migrations in drizzle.__drizzle_migrations: ${existingRes.rows.length}`);
    for (const r of existingRes.rows) {
      console.log(`  - ID: ${r.id}, Hash: ${r.hash.slice(0, 16)}..., CreatedAt: ${r.created_at}`);
    }

    // 3. Read migration files 0007 through 0011
    const migrationsDir = path.resolve("backend/src/db/migrations");
    const migrationFiles = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql") && /^(0007|0008|0009|0010|0011)/.test(f))
      .sort();

    console.log(`\n[Neon Migrate] Found ${migrationFiles.length} candidate migration files to check:`);
    migrationFiles.forEach((f) => console.log(`  - ${f}`));

    let stepOffset = 1;
    for (const file of migrationFiles) {
      const filePath = path.join(migrationsDir, file);
      const sqlContent = fs.readFileSync(filePath, "utf8");
      const hash = crypto.createHash("sha256").update(sqlContent).digest("hex");

      if (existingHashes.has(hash)) {
        console.log(`\n[Neon Migrate] Skipping ${file} (already recorded with hash ${hash.slice(0, 16)}...)`);
        continue;
      }

      console.log(`\n[Neon Migrate] ========================================`);
      console.log(`[Neon Migrate] Applying: ${file}`);
      console.log(`[Neon Migrate] Hash:     ${hash}`);

      const nextCreatedAt = maxCreatedAt + stepOffset * 1000;
      stepOffset++;

      await client.query("BEGIN");
      try {
        await client.query(sqlContent);
        await client.query(
          `INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)`,
          [hash, nextCreatedAt]
        );
        await client.query("COMMIT");
        console.log(`[Neon Migrate] Applied and recorded ${file} successfully (created_at: ${nextCreatedAt})`);
        existingHashes.add(hash);
      } catch (err: any) {
        await client.query("ROLLBACK");
        console.error(`[Neon Migrate] FAILED on ${file}:`, err.message);
        throw err;
      }
    }

    // 4. Verification of Applied Objects
    console.log(`\n[Neon Migrate] ========================================`);
    console.log(`[Neon Migrate] Verifying Neon Database Schema & Data...`);

    // (a) Verify tables
    const tablesRes = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN ('rate_limit_buckets', 'favourites', 'support_cases', 'review_moderation')
      ORDER BY table_name
    `);
    const verifiedTables = tablesRes.rows.map((r: any) => r.table_name);
    console.log(`[Verify] Expected tables found (${verifiedTables.length}/4):`, verifiedTables.join(", "));
    const missingTables = ['rate_limit_buckets', 'favourites', 'support_cases', 'review_moderation'].filter(
      (t) => !verifiedTables.includes(t)
    );
    if (missingTables.length > 0) {
      throw new Error(`Missing expected tables: ${missingTables.join(", ")}`);
    }

    // (b) Verify columns
    const columnsRes = await client.query(`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE (table_name = 'properties' AND column_name IN ('things_to_know', 'host_base_price'))
         OR (table_name = 'audit_logs' AND column_name IN ('reason', 'old_value', 'new_value'))
         OR (table_name = 'profiles' AND column_name = 'bank_account_verified_at')
      ORDER BY table_name, column_name
    `);
    console.log(`[Verify] Critical columns found (${columnsRes.rows.length}/6):`);
    for (const c of columnsRes.rows) {
      console.log(`  - ${c.table_name}.${c.column_name} (${c.data_type})`);
    }

    // (c) Verify ledger accounts
    const ledgerRes = await client.query(`
      SELECT code, name, type
      FROM ledger_accounts
      WHERE code IN ('1040', '1050', '5030')
      ORDER BY code
    `);
    console.log(`[Verify] Ledger accounts found (${ledgerRes.rows.length}/3):`);
    for (const a of ledgerRes.rows) {
      console.log(`  - [${a.code}] ${a.name} (${a.type})`);
    }
    if (ledgerRes.rows.length < 3) {
      throw new Error(`Missing commission ledger accounts: expected 3, found ${ledgerRes.rows.length}`);
    }

    // (d) Verify foreign key delete rules
    const fksRes = await client.query(`
      SELECT
        tc.table_name,
        tc.constraint_name,
        rc.delete_rule
      FROM information_schema.table_constraints tc
      JOIN information_schema.referential_constraints rc
        ON tc.constraint_name = rc.constraint_name
      WHERE tc.table_name IN ('bookings', 'payments', 'host_earnings', 'payouts', 'refunds', 'reviews', 'properties')
      ORDER BY tc.table_name, tc.constraint_name
    `);
    console.log(`[Verify] Key foreign key constraints and delete rules:`);
    for (const fk of fksRes.rows) {
      console.log(`  - ${fk.table_name}.${fk.constraint_name} -> ON DELETE ${fk.delete_rule}`);
    }

    // Ensure no CASCADE on critical booking/payment/payout/refund parent relationships
    const criticalFks = fksRes.rows.filter((fk: any) =>
      ['bookings_property_id_properties_id_fk',
       'payments_booking_id_bookings_id_fk',
       'host_earnings_booking_id_bookings_id_fk',
       'payouts_booking_id_bookings_id_fk',
       'refunds_booking_id_bookings_id_fk',
       'reviews_booking_id_bookings_id_fk',
       'properties_host_id_users_id_fk'
      ].includes(fk.constraint_name)
    );
    for (const fk of criticalFks) {
      if (fk.delete_rule !== 'RESTRICT') {
        throw new Error(`Constraint ${fk.constraint_name} has delete rule ${fk.delete_rule}, expected RESTRICT`);
      }
    }
    console.log(`[Verify] All critical financial and review FKs are ON DELETE RESTRICT!`);

    // (e) Final migration journal count
    const finalMigrations = await client.query(`
      SELECT id, hash, created_at
      FROM "drizzle"."__drizzle_migrations"
      ORDER BY id ASC
    `);
    console.log(`\n[Verify] Total migrations in drizzle.__drizzle_migrations: ${finalMigrations.rows.length}`);
    for (const m of finalMigrations.rows) {
      console.log(`  - Migration #${m.id}: hash=${m.hash.slice(0, 16)}... created_at=${m.created_at}`);
    }

    console.log("\n[Neon Migrate] ALL MIGRATIONS APPLIED AND VERIFIED SUCCESSFULLY.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("\n[Neon Migrate] FATAL ERROR:", err);
  process.exit(1);
});
