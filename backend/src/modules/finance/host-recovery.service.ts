import { and, eq, inArray } from "drizzle-orm"
import { schema } from "../../db/client"
import { ACCOUNT_CODES, LedgerService } from "./ledger.service"

export type HostRecoveryAction = {
  payoutId: string
  previousAmount: number
  previousStatus: string
  previousNotes: string | null
  take: number
  action: "cancelled" | "reduced"
}

/**
 * HOST-1 recovery from unpaid entitlements on this booking only.
 * Never claws back PAID. PROCESSING blocks recovery (recon).
 *
 * Pre-check-in (2020 not recognized): cancel/reduce HELD payout projection only —
 * no 2020 journal (payable does not exist yet). Guest deposit remains on 2010 until
 * provider refund / Ilé funding journals post.
 *
 * Post-check-in (2020 recognized): DR 2020 / CR 2010 for recovered amount.
 */
export const recoverHostEntitlement = async (
  tx: any,
  params: {
    bookingId: string
    refundId: string
    amountNeeded: number
    adminId?: string | null
    recognitionOccurred?: boolean
  }
): Promise<{
  recovered: number
  blockedProcessing: boolean
  remaining: number
  actions: HostRecoveryAction[]
  journalPosted: boolean
}> => {
  let remaining = Math.max(0, Math.round(params.amountNeeded))
  if (remaining <= 0) {
    return { recovered: 0, blockedProcessing: false, remaining: 0, actions: [], journalPosted: false }
  }

  const processingRows = await tx
    .select({ id: schema.payouts.id })
    .from(schema.payouts)
    .where(
      and(eq(schema.payouts.bookingId, params.bookingId), eq(schema.payouts.status, "PROCESSING"))
    )
    .limit(1)
  if (processingRows.length > 0) {
    return { recovered: 0, blockedProcessing: true, remaining, actions: [], journalPosted: false }
  }

  const candidates = await tx
    .select()
    .from(schema.payouts)
    .where(
      and(
        eq(schema.payouts.bookingId, params.bookingId),
        inArray(schema.payouts.status, ["HELD", "READY_FOR_PAYOUT"])
      )
    )
    .for("update")

  let recovered = 0
  const actions: HostRecoveryAction[] = []
  for (const payout of candidates) {
    if (remaining <= 0) break
    const take = Math.min(Number(payout.amount), remaining)
    if (take <= 0) continue
    if (take >= Number(payout.amount)) {
      await tx
        .update(schema.payouts)
        .set({
          status: "CANCELLED",
          notes: `Recovered for refund ${params.refundId}`,
          frozenReason: null,
          frozenAt: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.payouts.id, payout.id))
      actions.push({
        payoutId: payout.id,
        previousAmount: Number(payout.amount),
        previousStatus: String(payout.status),
        previousNotes: payout.notes || null,
        take,
        action: "cancelled",
      })
    } else {
      await tx
        .update(schema.payouts)
        .set({
          amount: Number(payout.amount) - take,
          notes: `Partial recovery ₦${take} for refund ${params.refundId}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.payouts.id, payout.id))
      actions.push({
        payoutId: payout.id,
        previousAmount: Number(payout.amount),
        previousStatus: String(payout.status),
        previousNotes: payout.notes || null,
        take,
        action: "reduced",
      })
    }
    recovered += take
    remaining -= take
  }

  let journalPosted = false
  if (recovered > 0) {
    if (params.recognitionOccurred) {
      await LedgerService.postJournalEntry(tx, {
        reference: params.refundId,
        eventType: "HOST_RECOVERY_ON_REFUND",
        narration: `Recovered ₦${recovered.toLocaleString()} host entitlement for refund ${params.refundId}`,
        createdById: params.adminId || null,
        entries: [
          { accountCode: ACCOUNT_CODES.HOST_PAYABLE, entryType: "DEBIT", amount: recovered },
          { accountCode: ACCOUNT_CODES.ADVANCE_DEPOSITS, entryType: "CREDIT", amount: recovered },
        ],
      })
      journalPosted = true
    }
    await tx
      .update(schema.hostEarnings)
      .set({ status: "CANCELLED" })
      .where(eq(schema.hostEarnings.bookingId, params.bookingId))
  }

  return { recovered, blockedProcessing: false, remaining, actions, journalPosted }
}

/**
 * Restore host entitlement after a failed provider refund.
 * Reverses recoverHostEntitlement payout mutations and posts reverse journal if needed.
 */
export const restoreHostEntitlement = async (
  tx: any,
  params: {
    bookingId: string
    refundId: string
    actions: HostRecoveryAction[]
    recognitionOccurred?: boolean
    recovered: number
    adminId?: string | null
  }
): Promise<void> => {
  for (const action of params.actions) {
    if (action.action === "cancelled") {
      await tx
        .update(schema.payouts)
        .set({
          status: action.previousStatus,
          amount: action.previousAmount,
          notes: action.previousNotes,
          frozenReason: null,
          frozenAt: null,
          frozenByRefundId: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.payouts.id, action.payoutId))
    } else {
      await tx
        .update(schema.payouts)
        .set({
          amount: action.previousAmount,
          notes: action.previousNotes,
          updatedAt: new Date(),
        })
        .where(eq(schema.payouts.id, action.payoutId))
    }
  }
  if (params.recovered > 0 && params.recognitionOccurred) {
    await LedgerService.postJournalEntry(tx, {
      reference: `${params.refundId}_restore`,
      eventType: "HOST_RECOVERY_REVERSED",
      narration: `Restored ₦${params.recovered.toLocaleString()} host entitlement after failed refund ${params.refundId}`,
      createdById: params.adminId || null,
      entries: [
        { accountCode: ACCOUNT_CODES.ADVANCE_DEPOSITS, entryType: "DEBIT", amount: params.recovered },
        { accountCode: ACCOUNT_CODES.HOST_PAYABLE, entryType: "CREDIT", amount: params.recovered },
      ],
    })
  }
  if (params.recovered > 0) {
    await tx
      .update(schema.hostEarnings)
      .set({ status: "PENDING" })
      .where(eq(schema.hostEarnings.bookingId, params.bookingId))
  }
}

/** Preview-only: sum recoverable from unpaid HELD/READY on this booking. */
export const estimateHostRecoverable = async (
  tx: any,
  bookingId: string
): Promise<{ recoverable: number; statusLabel: string; hasProcessing: boolean }> => {
  const processingRows = await tx
    .select({ id: schema.payouts.id })
    .from(schema.payouts)
    .where(and(eq(schema.payouts.bookingId, bookingId), eq(schema.payouts.status, "PROCESSING")))
    .limit(1)
  if (processingRows.length > 0) {
    return { recoverable: 0, statusLabel: "PROCESSING", hasProcessing: true }
  }
  const rows = await tx
    .select({ amount: schema.payouts.amount, status: schema.payouts.status })
    .from(schema.payouts)
    .where(
      and(
        eq(schema.payouts.bookingId, bookingId),
        inArray(schema.payouts.status, ["HELD", "READY_FOR_PAYOUT"])
      )
    )
  const recoverable = rows.reduce((sum: number, r: { amount: number }) => sum + Number(r.amount || 0), 0)
  const paid = await tx
    .select({ id: schema.payouts.id })
    .from(schema.payouts)
    .where(and(eq(schema.payouts.bookingId, bookingId), eq(schema.payouts.status, "PAID")))
    .limit(1)
  let statusLabel = "NONE"
  if (recoverable > 0) {
    const statuses = new Set(rows.map((r: { status: string }) => r.status))
    statusLabel = statuses.has("READY_FOR_PAYOUT") ? "READY_FOR_PAYOUT" : "HELD"
  } else if (paid.length > 0) {
    statusLabel = "PAID"
  }
  return { recoverable, statusLabel, hasProcessing: false }
}

/** Ilé slice of a refund that may use account 1040 (commission / absorbed fee). */
export const computeIleFundedSlice = (params: {
  refundAmount: number
  method: "A" | "B" | "C" | string
  merchandise: number
  ileFees: number
  paystackFee: number
  hostRecovered: number
}): number => {
  const refund = Math.max(0, Math.round(params.refundAmount))
  const ile = Math.max(0, Math.round(params.ileFees))
  if (params.method === "B") {
    return Math.max(0, refund - params.hostRecovered)
  }
  if (params.method === "C") {
    return Math.max(0, refund - params.hostRecovered)
  }
  const m = Math.max(1, params.merchandise)
  const ileShare = Math.round(refund * (ile / m))
  const unrecovered = Math.max(0, refund - params.hostRecovered)
  return Math.min(unrecovered, ileShare)
}
