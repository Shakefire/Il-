/**
 * CLI: inventory + optional apply of stale availability hold repairs.
 *
 * Safety:
 * - Neon / ep-winter-bonus → READ-ONLY inventory + dry-run plan; APPLY BLOCKED
 * - Local PGlite (DATABASE_URL empty) → inventory + apply allowed with --apply
 * - Never deletes booking/payment/ledger/manual-block history
 *
 * Usage (from repo root):
 *   # Local PGlite inventory + apply
 *   $env:DATABASE_URL=""; $env:ILE_PGLITE_DIR=".data/availability-repair-db"
 *   npx tsx --import ./tests/force-availability-repair-db.mjs scripts/repair_stale_availability.ts --apply
 *
 *   # Neon read-only inventory (uses .env DATABASE_URL)
 *   npx tsx scripts/repair_stale_availability.ts --inventory-only
 */

import fs from "fs"
import path from "path"

const args = new Set(process.argv.slice(2))
const applyRequested = args.has("--apply")
const inventoryOnly = args.has("--inventory-only") || !applyRequested
const allowNeonApply = args.has("--allow-neon-apply-OWNER-APPROVED")

const summarize = (plan: {
  target: string
  applyBlocked: boolean
  applyBlockReason: string | null
  inventory: Record<string, unknown>
  proposed: Array<{ action: string }>
  applied?: boolean
  appliedCount?: number
  logs?: Array<{ action: string }>
}) => {
  const mutable = plan.proposed.filter((p) =>
    [
      "RELEASE_STALE_HOLD",
      "RETYPE_PAYMENT_HOLD",
      "RETYPE_REQUEST_HOLD",
      "RETYPE_CONFIRMED_RESERVATION",
    ].includes(p.action)
  )
  const byAction = mutable.reduce<Record<string, number>>((acc, p) => {
    acc[p.action] = (acc[p.action] || 0) + 1
    return acc
  }, {})
  return {
    target: plan.target,
    applyBlocked: plan.applyBlocked,
    applyBlockReason: plan.applyBlockReason,
    inventory: plan.inventory,
    proposedMutableCount: mutable.length,
    proposedByAction: byAction,
    applied: plan.applied ?? false,
    appliedCount: plan.appliedCount ?? 0,
  }
}

async function main() {
  const {
    buildAvailabilityRepairPlan,
    applyAvailabilityRepair,
    detectRepairTarget,
  } = await import("../backend/src/modules/bookings/availability-repair")

  const target = detectRepairTarget()
  console.log(`[availability-repair] target=${target}`)
  console.log(
    `[availability-repair] DATABASE_URL empty=${!(process.env.DATABASE_URL || "").trim()}`
  )

  if (inventoryOnly || (target === "neon" && !allowNeonApply)) {
    const plan = await buildAvailabilityRepairPlan({ allowNeonApply })
    const summary = summarize(plan)
    console.log(JSON.stringify(summary, null, 2))
    console.log(
      `[availability-repair] sample (${plan.inventory.sample.length}):`,
      JSON.stringify(plan.inventory.sample.slice(0, 10), null, 2)
    )

    const outDir = path.resolve(process.cwd(), ".data")
    try {
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })
      const outPath = path.join(outDir, "availability-repair-dry-run.json")
      fs.writeFileSync(
        outPath,
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            summary,
            proposed: plan.proposed.filter((p) => !p.action.startsWith("SKIP_")),
            sample: plan.inventory.sample,
          },
          null,
          2
        )
      )
      console.log(`[availability-repair] wrote ${outPath}`)
    } catch (err) {
      console.warn("[availability-repair] could not write dry-run artifact:", err)
    }

    if (plan.applyBlocked) {
      console.log(
        "[availability-repair] APPLY = BLOCKED pending owner approval (Neon/shared)."
      )
    }
    process.exit(0)
  }

  const result = await applyAvailabilityRepair({ allowNeonApply })
  const summary = summarize(result)
  console.log(JSON.stringify(summary, null, 2))
  console.log(
    `[availability-repair] applied=${result.applied} count=${result.appliedCount}`
  )
  if (!result.applied && result.applyBlocked) {
    console.log("[availability-repair] APPLY = BLOCKED pending owner approval.")
    process.exit(2)
  }
  process.exit(0)
}

main().catch((err) => {
  console.error("[availability-repair] failed:", err)
  process.exit(1)
})
