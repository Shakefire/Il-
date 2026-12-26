/**
 * Auditable availability hold/block repair.
 *
 * Releases stale temporary holds for cancelled/expired/failed/overdue unpaid bookings.
 * Never deletes booking history, CONFIRMED paid stays, or manual host blocks.
 *
 * Neon / shared production APPLY is blocked unless the caller explicitly opts in
 * after owner approval (see scripts/repair_stale_availability.ts).
 */

import { eq } from "drizzle-orm"
import { getDb, schema } from "../../db/client"
import {
  AVAILABILITY_BLOCK_TYPE,
  BOOKING_STATUS,
  CANCELLATION_REASON,
  MANUAL_BLOCK_TYPES,
} from "../../config/constants"

export type RepairAction =
  | "RELEASE_STALE_HOLD"
  | "RETYPE_PAYMENT_HOLD"
  | "RETYPE_REQUEST_HOLD"
  | "RETYPE_CONFIRMED_RESERVATION"
  | "SKIP_CONFIRMED"
  | "SKIP_MANUAL_BLOCK"
  | "SKIP_ACTIVE_HOLD"
  | "SKIP_OVERLAP_PROTECTED"

export type RepairLogEntry = {
  action: RepairAction
  blockId: string
  bookingId: string | null
  propertyId: string
  startDate: string
  endDate: string
  beforeType: string
  afterType: string | null
  bookingStatus: string | null
  reason: string
}

export type AvailabilityInventory = {
  acceptedUnpaidActive: number
  acceptedUnpaidOverdue: number
  cancelledStillBlocking: number
  expiredPaymentPendingStillBlocking: number
  failedPaymentStillReserving: number
  misTypedPaymentHoldAsReservation: number
  misTypedRequestAsReservation: number
  confirmedMissingReservationType: number
  sample: Array<{
    bookingId: string | null
    propertyId: string
    startDate: string
    endDate: string
    status: string | null
    blockType: string
    paymentDeadlineAt: string | null
  }>
}

export type RepairPlan = {
  inventory: AvailabilityInventory
  proposed: RepairLogEntry[]
  applyBlocked: boolean
  applyBlockReason: string | null
  target: "pglite" | "postgres" | "neon"
}

export type RepairResult = RepairPlan & {
  applied: boolean
  appliedCount: number
  logs: RepairLogEntry[]
}

const isNeonUrl = (url: string): boolean =>
  /neon\.tech|ep-winter-bonus|aws\.neon/i.test(url)

export const detectRepairTarget = (
  databaseUrl = (process.env.DATABASE_URL || "").trim()
): RepairPlan["target"] => {
  if (!databaseUrl) return "pglite"
  if (isNeonUrl(databaseUrl)) return "neon"
  return "postgres"
}

const datesOverlap = (
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean => aStart < bEnd && aEnd > bStart

/**
 * Read-only inventory of stale / mis-typed availability holds.
 */
export const inventoryStaleAvailability = async (): Promise<AvailabilityInventory> => {
  const db = getDb()
  const nowIso = new Date().toISOString()

  const rows = await db
    .select({
      blockId: schema.availabilityBlocks.id,
      propertyId: schema.availabilityBlocks.propertyId,
      bookingId: schema.availabilityBlocks.bookingId,
      startDate: schema.availabilityBlocks.startDate,
      endDate: schema.availabilityBlocks.endDate,
      blockType: schema.availabilityBlocks.type,
      status: schema.bookings.status,
      paymentDeadlineAt: schema.bookings.paymentDeadlineAt,
      cancellationReason: schema.bookings.cancellationReason,
    })
    .from(schema.availabilityBlocks)
    .leftJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))

  const inventory: AvailabilityInventory = {
    acceptedUnpaidActive: 0,
    acceptedUnpaidOverdue: 0,
    cancelledStillBlocking: 0,
    expiredPaymentPendingStillBlocking: 0,
    failedPaymentStillReserving: 0,
    misTypedPaymentHoldAsReservation: 0,
    misTypedRequestAsReservation: 0,
    confirmedMissingReservationType: 0,
    sample: [],
  }

  const pushSample = (row: (typeof rows)[number]) => {
    if (inventory.sample.length >= 25) return
    inventory.sample.push({
      bookingId: row.bookingId,
      propertyId: row.propertyId,
      startDate: row.startDate,
      endDate: row.endDate,
      status: row.status,
      blockType: row.blockType,
      paymentDeadlineAt: row.paymentDeadlineAt
        ? new Date(row.paymentDeadlineAt).toISOString()
        : null,
    })
  }

  for (const row of rows) {
    if (!row.bookingId) continue
    const status = row.status
    const deadline = row.paymentDeadlineAt
      ? new Date(row.paymentDeadlineAt).getTime()
      : null
    const overdue =
      status === BOOKING_STATUS.PAYMENT_PENDING &&
      deadline !== null &&
      deadline <= Date.now()

    if (status === BOOKING_STATUS.PAYMENT_PENDING && !overdue) {
      inventory.acceptedUnpaidActive += 1
      pushSample(row)
    }
    if (overdue) {
      inventory.acceptedUnpaidOverdue += 1
      pushSample(row)
    }
    if (status === BOOKING_STATUS.CANCELLED) {
      inventory.cancelledStillBlocking += 1
      const reason = String(row.cancellationReason || "")
      if (/PAYMENT_WINDOW_EXPIRED/i.test(reason)) {
        inventory.expiredPaymentPendingStillBlocking += 1
      }
      pushSample(row)
    }
    if (status === "FAILED") {
      inventory.failedPaymentStillReserving += 1
      pushSample(row)
    }
    if (
      status === BOOKING_STATUS.PAYMENT_PENDING &&
      row.blockType === AVAILABILITY_BLOCK_TYPE.RESERVATION
    ) {
      inventory.misTypedPaymentHoldAsReservation += 1
      pushSample(row)
    }
    if (
      status === BOOKING_STATUS.PENDING_HOST &&
      row.blockType === AVAILABILITY_BLOCK_TYPE.RESERVATION
    ) {
      inventory.misTypedRequestAsReservation += 1
      pushSample(row)
    }
    if (
      (status === BOOKING_STATUS.CONFIRMED || status === BOOKING_STATUS.COMPLETED) &&
      row.blockType !== AVAILABILITY_BLOCK_TYPE.RESERVATION
    ) {
      inventory.confirmedMissingReservationType += 1
      pushSample(row)
    }
  }

  // silence unused nowIso in case of future absolute filters
  void nowIso
  return inventory
}

/**
 * Build a dry-run correction plan. Does not mutate.
 */
export const buildAvailabilityRepairPlan = async (options?: {
  allowNeonApply?: boolean
}): Promise<RepairPlan> => {
  const db = getDb()
  const target = detectRepairTarget()
  const inventory = await inventoryStaleAvailability()
  const proposed: RepairLogEntry[] = []

  const rows = await db
    .select({
      blockId: schema.availabilityBlocks.id,
      propertyId: schema.availabilityBlocks.propertyId,
      bookingId: schema.availabilityBlocks.bookingId,
      startDate: schema.availabilityBlocks.startDate,
      endDate: schema.availabilityBlocks.endDate,
      blockType: schema.availabilityBlocks.type,
      status: schema.bookings.status,
      paymentDeadlineAt: schema.bookings.paymentDeadlineAt,
      cancellationReason: schema.bookings.cancellationReason,
    })
    .from(schema.availabilityBlocks)
    .leftJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))

  const confirmedBlocks = rows.filter(
    (r) =>
      r.status === BOOKING_STATUS.CONFIRMED || r.status === BOOKING_STATUS.COMPLETED
  )
  const manualBlocks = rows.filter(
    (r) =>
      !r.bookingId ||
      (MANUAL_BLOCK_TYPES as readonly string[]).includes(r.blockType)
  )

  const wouldConflictWithProtected = (
    propertyId: string,
    startDate: string,
    endDate: string,
    excludeBlockId: string
  ): boolean => {
    const protectedRows = [...confirmedBlocks, ...manualBlocks].filter(
      (r) => r.propertyId === propertyId && r.blockId !== excludeBlockId
    )
    return protectedRows.some((r) =>
      datesOverlap(startDate, endDate, r.startDate, r.endDate)
    )
  }

  for (const row of rows) {
    if (!row.bookingId) {
      proposed.push({
        action: "SKIP_MANUAL_BLOCK",
        blockId: row.blockId,
        bookingId: null,
        propertyId: row.propertyId,
        startDate: row.startDate,
        endDate: row.endDate,
        beforeType: row.blockType,
        afterType: row.blockType,
        bookingStatus: null,
        reason: "Manual host block preserved",
      })
      continue
    }

    if (
      row.status === BOOKING_STATUS.CONFIRMED ||
      row.status === BOOKING_STATUS.COMPLETED
    ) {
      if (row.blockType !== AVAILABILITY_BLOCK_TYPE.RESERVATION) {
        proposed.push({
          action: "RETYPE_CONFIRMED_RESERVATION",
          blockId: row.blockId,
          bookingId: row.bookingId,
          propertyId: row.propertyId,
          startDate: row.startDate,
          endDate: row.endDate,
          beforeType: row.blockType,
          afterType: AVAILABILITY_BLOCK_TYPE.RESERVATION,
          bookingStatus: row.status,
          reason: "Confirmed/completed stay must use RESERVATION block type",
        })
      } else {
        proposed.push({
          action: "SKIP_CONFIRMED",
          blockId: row.blockId,
          bookingId: row.bookingId,
          propertyId: row.propertyId,
          startDate: row.startDate,
          endDate: row.endDate,
          beforeType: row.blockType,
          afterType: row.blockType,
          bookingStatus: row.status,
          reason: "Paid confirmed reservation preserved",
        })
      }
      continue
    }

    const overdue =
      row.status === BOOKING_STATUS.PAYMENT_PENDING &&
      row.paymentDeadlineAt &&
      new Date(row.paymentDeadlineAt).getTime() <= Date.now()

    const isTerminalUnpaid =
      row.status === BOOKING_STATUS.CANCELLED ||
      row.status === "FAILED" ||
      overdue

    if (isTerminalUnpaid) {
      // Releasing a stale hold never removes protected confirmed/manual blocks;
      // validate there is no accidental plan to touch those IDs (we only delete this block).
      if (
        wouldConflictWithProtected(
          row.propertyId,
          row.startDate,
          row.endDate,
          row.blockId
        )
      ) {
        // Still safe to release THIS stale unpaid block; overlap with confirmed means
        // the stale hold is incorrectly co-blocking — release is required.
      }
      proposed.push({
        action: "RELEASE_STALE_HOLD",
        blockId: row.blockId,
        bookingId: row.bookingId,
        propertyId: row.propertyId,
        startDate: row.startDate,
        endDate: row.endDate,
        beforeType: row.blockType,
        afterType: null,
        bookingStatus: row.status,
        reason: overdue
          ? "Overdue PAYMENT_PENDING hold past payment deadline"
          : `Stale hold for ${row.status} unpaid booking`,
      })
      continue
    }

    if (
      row.status === BOOKING_STATUS.PAYMENT_PENDING &&
      row.blockType !== AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD
    ) {
      proposed.push({
        action: "RETYPE_PAYMENT_HOLD",
        blockId: row.blockId,
        bookingId: row.bookingId,
        propertyId: row.propertyId,
        startDate: row.startDate,
        endDate: row.endDate,
        beforeType: row.blockType,
        afterType: AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD,
        bookingStatus: row.status,
        reason: "Active unpaid accept must be PAYMENT_HOLD (not RESERVATION)",
      })
      continue
    }

    if (
      row.status === BOOKING_STATUS.PENDING_HOST &&
      row.blockType !== AVAILABILITY_BLOCK_TYPE.REQUEST_HOLD
    ) {
      proposed.push({
        action: "RETYPE_REQUEST_HOLD",
        blockId: row.blockId,
        bookingId: row.bookingId,
        propertyId: row.propertyId,
        startDate: row.startDate,
        endDate: row.endDate,
        beforeType: row.blockType,
        afterType: AVAILABILITY_BLOCK_TYPE.REQUEST_HOLD,
        bookingStatus: row.status,
        reason: "Active host-pending request must be REQUEST_HOLD",
      })
      continue
    }

    proposed.push({
      action: "SKIP_ACTIVE_HOLD",
      blockId: row.blockId,
      bookingId: row.bookingId,
      propertyId: row.propertyId,
      startDate: row.startDate,
      endDate: row.endDate,
      beforeType: row.blockType,
      afterType: row.blockType,
      bookingStatus: row.status,
      reason: "Active temporary hold already correctly typed",
    })
  }

  const applyBlocked = target === "neon" && !options?.allowNeonApply
  return {
    inventory,
    proposed,
    applyBlocked,
    applyBlockReason: applyBlocked
      ? "Neon/shared DATABASE_URL detected — APPLY BLOCKED pending owner approval"
      : null,
    target,
  }
}

/**
 * Apply repair mutations. Refuses Neon unless allowNeonApply=true (owner-approved).
 * Booking rows are never deleted; only incorrect availability_blocks are removed/retyped.
 */
export const applyAvailabilityRepair = async (options?: {
  allowNeonApply?: boolean
  dryRun?: boolean
}): Promise<RepairResult> => {
  const plan = await buildAvailabilityRepairPlan({
    allowNeonApply: options?.allowNeonApply,
  })

  if (options?.dryRun !== false && options?.dryRun !== undefined && options.dryRun) {
    return { ...plan, applied: false, appliedCount: 0, logs: plan.proposed }
  }

  if (plan.applyBlocked) {
    return {
      ...plan,
      applied: false,
      appliedCount: 0,
      logs: plan.proposed,
    }
  }

  const db = getDb()
  const mutable = plan.proposed.filter((p) =>
    [
      "RELEASE_STALE_HOLD",
      "RETYPE_PAYMENT_HOLD",
      "RETYPE_REQUEST_HOLD",
      "RETYPE_CONFIRMED_RESERVATION",
    ].includes(p.action)
  )

  const logs: RepairLogEntry[] = []

  await db.transaction(async (tx) => {
    for (const entry of mutable) {
      if (entry.action === "RELEASE_STALE_HOLD") {
        // Guard: never delete a block that still belongs to CONFIRMED/COMPLETED
        if (entry.bookingId) {
          const [booking] = await tx
            .select({
              status: schema.bookings.status,
              paymentDeadlineAt: schema.bookings.paymentDeadlineAt,
            })
            .from(schema.bookings)
            .where(eq(schema.bookings.id, entry.bookingId))
            .limit(1)
          if (
            booking?.status === BOOKING_STATUS.CONFIRMED ||
            booking?.status === BOOKING_STATUS.COMPLETED
          ) {
            logs.push({
              ...entry,
              action: "SKIP_CONFIRMED",
              reason: "Abort release — booking is confirmed/completed",
            })
            continue
          }
          // Overdue unpaid: cancel status (history row kept) then release hold
          const overdue =
            booking?.status === BOOKING_STATUS.PAYMENT_PENDING &&
            booking.paymentDeadlineAt &&
            new Date(booking.paymentDeadlineAt).getTime() <= Date.now()
          if (overdue) {
            await tx
              .update(schema.bookings)
              .set({
                status: BOOKING_STATUS.CANCELLED,
                cancellationReason: CANCELLATION_REASON.PAYMENT_WINDOW_EXPIRED,
                cancelledAt: new Date(),
                updatedAt: new Date(),
              })
              .where(
                eq(schema.bookings.id, entry.bookingId)
              )
          }
        }
        await tx
          .delete(schema.availabilityBlocks)
          .where(eq(schema.availabilityBlocks.id, entry.blockId))
        logs.push(entry)
        continue
      }

      if (
        entry.action === "RETYPE_PAYMENT_HOLD" ||
        entry.action === "RETYPE_REQUEST_HOLD" ||
        entry.action === "RETYPE_CONFIRMED_RESERVATION"
      ) {
        if (!entry.afterType) continue
        // Extra guard for retype-to-RESERVATION: booking must be confirmed
        if (entry.action === "RETYPE_CONFIRMED_RESERVATION" && entry.bookingId) {
          const [booking] = await tx
            .select({ status: schema.bookings.status })
            .from(schema.bookings)
            .where(eq(schema.bookings.id, entry.bookingId))
            .limit(1)
          if (
            booking?.status !== BOOKING_STATUS.CONFIRMED &&
            booking?.status !== BOOKING_STATUS.COMPLETED
          ) {
            logs.push({
              ...entry,
              action: "SKIP_ACTIVE_HOLD",
              reason: "Abort RESERVATION retype — booking not confirmed",
            })
            continue
          }
        }
        // Extra guard for unpaid retypes: never retype confirmed to hold
        if (
          (entry.action === "RETYPE_PAYMENT_HOLD" ||
            entry.action === "RETYPE_REQUEST_HOLD") &&
          entry.bookingId
        ) {
          const [booking] = await tx
            .select({ status: schema.bookings.status })
            .from(schema.bookings)
            .where(eq(schema.bookings.id, entry.bookingId))
            .limit(1)
          if (
            booking?.status === BOOKING_STATUS.CONFIRMED ||
            booking?.status === BOOKING_STATUS.COMPLETED
          ) {
            logs.push({
              ...entry,
              action: "SKIP_CONFIRMED",
              reason: "Abort hold retype — booking is confirmed",
            })
            continue
          }
        }
        await tx
          .update(schema.availabilityBlocks)
          .set({ type: entry.afterType })
          .where(eq(schema.availabilityBlocks.id, entry.blockId))
        logs.push(entry)
      }
    }
  })

  return {
    ...plan,
    applied: true,
    appliedCount: logs.filter((l) =>
      [
        "RELEASE_STALE_HOLD",
        "RETYPE_PAYMENT_HOLD",
        "RETYPE_REQUEST_HOLD",
        "RETYPE_CONFIRMED_RESERVATION",
      ].includes(l.action)
    ).length,
    logs: [...logs, ...plan.proposed.filter((p) => p.action.startsWith("SKIP_"))],
  }
}

/** Convenience: expire overdue PAYMENT_PENDING rows then repair leftover blocks. */
export const expireOverdueThenRepair = async (options?: {
  allowNeonApply?: boolean
}): Promise<RepairResult & { expiredBookingIds: string[] }> => {
  if (detectRepairTarget() === "neon" && !options?.allowNeonApply) {
    const plan = await buildAvailabilityRepairPlan()
    return {
      ...plan,
      applied: false,
      appliedCount: 0,
      logs: plan.proposed,
      expiredBookingIds: [],
    }
  }

  const { bookingsService } = await import("./bookings.service")
  const expired = await bookingsService.expireDueBookingsGlobal(200)
  const repair = await applyAvailabilityRepair({
    allowNeonApply: options?.allowNeonApply,
  })
  return {
    ...repair,
    expiredBookingIds: expired.bookingIds || [],
  }
}
