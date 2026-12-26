import crypto from "crypto"
import { and, eq, or, sql } from "drizzle-orm"
import { getDb, schema } from "../../db/client"
import { ACCOUNT_CODES, ensurePhase2Accounts, LedgerService } from "./ledger.service"
import { executePaystackRefund } from "./paystack-refund.service"
import type { RefundMethod } from "./refund-calculator.service"
import {
  computeIleFundedSlice,
  estimateHostRecoverable,
  recoverHostEntitlement,
  restoreHostEntitlement,
  type HostRecoveryAction,
} from "./host-recovery.service"
import { buildRefundFundingPlan } from "./refund-funding.service"

const OPEN_REFUND_STATUSES = ["PENDING", "RECONCILIATION_REQUIRED"] as const
const CONSUMING_REFUND_STATUSES = ["SUCCESSFUL", "PROCESSED", "PENDING", "RECONCILIATION_REQUIRED"] as const
const REFUND_CONSUMING = ["SUCCESSFUL", "PROCESSED", "PENDING", "RECONCILIATION_REQUIRED"] as const

export class FinanceControlError extends Error {
  statusCode: number
  code: string
  shortfall?: number
  commissionAvailable?: number
  refundable?: number

  constructor(
    message: string,
    code: string,
    statusCode = 400,
    extra: { shortfall?: number; commissionAvailable?: number; refundable?: number } = {}
  ) {
    super(message)
    this.code = code
    this.statusCode = statusCode
    this.shortfall = extra.shortfall
    this.commissionAvailable = extra.commissionAvailable
    this.refundable = extra.refundable
  }
}

export interface ExecuteAdminRefundInput {
  adminId: string
  bookingId: string
  amountNaira?: number
  reason?: string | null
  existingRefundId?: string | null
  idempotencyKey: string
  refundMethod?: RefundMethod
  refundPercent?: number
  /** Token from getAdminRefundPreview — required when amount differs from calculated. */
  calculationSnapshotToken?: string | null
  /** Elevated manual override of calculated amount. Requires reason ≥ 5 chars (already). */
  manualAdjustment?: boolean
}

async function assertAdmin(tx: any, adminId: string): Promise<void> {
  const [user] = await tx
    .select({ id: schema.users.id, role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, adminId))
    .limit(1)
  if (!user || String(user.role || "").toLowerCase() !== "admin") {
    throw new FinanceControlError(
      "Only an authorized admin can initiate, approve, or execute a refund.",
      "ADMIN_REQUIRED",
      403
    )
  }
}

async function commissionAvailable(tx: any): Promise<number> {
  const [account] = await tx
    .select({ id: schema.ledgerAccounts.id })
    .from(schema.ledgerAccounts)
    .where(eq(schema.ledgerAccounts.code, ACCOUNT_CODES.COMMISSION_FUNDS))
    .limit(1)
    .for("update")
  if (!account) return 0
  const [sums] = await tx
    .select({
      debit: sql<number>`COALESCE(SUM(CASE WHEN ${schema.ledgerEntries.entryType} = 'DEBIT' THEN ${schema.ledgerEntries.amount} ELSE 0 END), 0)::int`,
      credit: sql<number>`COALESCE(SUM(CASE WHEN ${schema.ledgerEntries.entryType} = 'CREDIT' THEN ${schema.ledgerEntries.amount} ELSE 0 END), 0)::int`,
    })
    .from(schema.ledgerEntries)
    .where(eq(schema.ledgerEntries.accountId, account.id))
  return Number(sums?.debit || 0) - Number(sums?.credit || 0)
}

async function accountNet(tx: any, code: string): Promise<number> {
  const [account] = await tx
    .select({ id: schema.ledgerAccounts.id, type: schema.ledgerAccounts.type })
    .from(schema.ledgerAccounts)
    .where(eq(schema.ledgerAccounts.code, code))
    .limit(1)
  if (!account) return 0
  const [sums] = await tx
    .select({
      debit: sql<number>`COALESCE(SUM(CASE WHEN ${schema.ledgerEntries.entryType} = 'DEBIT' THEN ${schema.ledgerEntries.amount} ELSE 0 END), 0)::int`,
      credit: sql<number>`COALESCE(SUM(CASE WHEN ${schema.ledgerEntries.entryType} = 'CREDIT' THEN ${schema.ledgerEntries.amount} ELSE 0 END), 0)::int`,
    })
    .from(schema.ledgerEntries)
    .where(eq(schema.ledgerEntries.accountId, account.id))
  const debit = Number(sums?.debit || 0)
  const credit = Number(sums?.credit || 0)
  if (account.type === "ASSET" || account.type === "EXPENSE") return debit - credit
  return credit - debit
}

/**
 * Admin-only refund. Uses the same funding plan as preview.
 * 1040 funds Ilé slice only. Host recovery from unpaid entitlements first.
 */
export async function executeAdminRefund(input: ExecuteAdminRefundInput) {
  const db = getDb()
  const reason = (input.reason || "").trim()
  if (reason.length < 5) {
    throw new FinanceControlError("A refund reason of at least 5 characters is required.", "REASON_REQUIRED")
  }

  return await db.transaction(async (tx) => {
    await assertAdmin(tx, input.adminId)
    await ensurePhase2Accounts(tx)

    if (!input.existingRefundId) {
      const marker = `idempotency:${input.idempotencyKey}`
      const providerKey = `mock_refund_${input.idempotencyKey}`.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 80)
      const [byKey] = await tx
        .select()
        .from(schema.refunds)
        .where(
          or(
            sql`position(${marker} in coalesce(${schema.refunds.adminNotes}, '')) > 0`,
            eq(schema.refunds.paystackRefundId, providerKey)
          )
        )
        .limit(1)
      if (byKey) {
        return {
          success: byKey.status === "SUCCESSFUL" || byKey.status === "PROCESSED",
          idempotent: true,
          refundId: byKey.id,
          status: byKey.status,
          refundedAmount: byKey.refundableAmount,
          paystackRefundId: byKey.paystackRefundId,
          bookingStatus: null,
          fundingAccount: "1040",
          fundingAccountRole: "ILE_SLICE_ONLY",
          ileFundedAmount: byKey.ileAbsorbedAmount || 0,
          hostRecoveryAmount: byKey.hostRecoveryAmount || 0,
        }
      }
    }

    // Serialize concurrent refund executes on the same booking (works even when no prior refund rows exist).
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${input.bookingId}))`
    )

    const [booking] = await tx
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, input.bookingId))
      .for("update")
      .limit(1)
    if (!booking) {
      throw new FinanceControlError(`Booking ${input.bookingId} not found.`, "BOOKING_NOT_FOUND", 404)
    }

    let refund = null as typeof schema.refunds.$inferSelect | null
    if (input.existingRefundId) {
      const [locked] = await tx
        .select()
        .from(schema.refunds)
        .where(eq(schema.refunds.id, input.existingRefundId))
        .for("update")
        .limit(1)
      if (!locked || locked.bookingId !== booking.id) {
        throw new FinanceControlError("Refund request was not found for this booking.", "REFUND_NOT_FOUND", 404)
      }
      if (locked.status === "SUCCESSFUL" || locked.status === "PROCESSED") {
        return {
          success: true,
          idempotent: true,
          refundId: locked.id,
          status: locked.status,
          refundedAmount: locked.refundableAmount,
          paystackRefundId: locked.paystackRefundId,
          bookingStatus: booking.status,
          fundingAccount: "1040",
          fundingAccountRole: "ILE_SLICE_ONLY",
          ileFundedAmount: locked.ileAbsorbedAmount || 0,
          hostRecoveryAmount: locked.hostRecoveryAmount || 0,
        }
      }
      if (locked.status === "REJECTED" || locked.status === "FAILED" || locked.status === "REVERSED") {
        throw new FinanceControlError(
          `Refund ${locked.id} is ${locked.status} and cannot be executed.`,
          "REFUND_NOT_EXECUTABLE",
          409
        )
      }
      if ((OPEN_REFUND_STATUSES as readonly string[]).includes(locked.status)) {
        throw new FinanceControlError(
          "This refund is already reserved or needs reconciliation. It was not sent to Paystack again.",
          "RECONCILIATION_REQUIRED",
          409
        )
      }
      if (locked.status !== "APPROVED" && locked.status !== "REQUESTED") {
        throw new FinanceControlError(
          `Refund ${locked.id} must be approved by an admin before execution (current: ${locked.status}).`,
          "REFUND_NOT_EXECUTABLE",
          409
        )
      }
      refund = locked
    }

    const payments = await tx
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.bookingId, booking.id), eq(schema.payments.status, "SUCCESS")))
    const verified = payments.filter((payment) => payment.currency === "NGN" && payment.amount > 0)
    if (verified.length === 0) {
      throw new FinanceControlError(
        "A verified successful Paystack payment is required before a refund can be executed.",
        "NO_VERIFIED_PAYMENT",
        409
      )
    }
    const grossPaid = verified.reduce((sum, payment) => sum + payment.amount, 0)
    const paymentReference = verified[0].gatewayReference || verified[0].reference
    const gatewayFees = verified.reduce((sum, payment) => sum + Number((payment as any).gatewayFees || 0), 0)

    // Lock existing refund rows for this booking so concurrent executes serialize on remaining balance.
    const prior = await tx
      .select({
        id: schema.refunds.id,
        status: schema.refunds.status,
        amount: schema.refunds.refundableAmount,
      })
      .from(schema.refunds)
      .where(eq(schema.refunds.bookingId, booking.id))
      .for("update")
    const consumed = prior
      .filter((row) => row.id !== refund?.id && (CONSUMING_REFUND_STATUSES as readonly string[]).includes(row.status))
      .reduce((sum, row) => sum + (row.amount || 0), 0)
    const refundable = Math.max(0, grossPaid - consumed)

    const method = (input.refundMethod ||
      (refund?.refundMethod as RefundMethod) ||
      "A") as RefundMethod

    const hostEst = await estimateHostRecoverable(tx, booking.id)
    if (hostEst.hasProcessing) {
      throw new FinanceControlError(
        "Host payout is PROCESSING. Wait for transfer to finish before recovering host funds.",
        "HOST_PAYOUT_PROCESSING",
        409
      )
    }

    const explicitAmount =
      input.amountNaira != null && Number.isFinite(Number(input.amountNaira))
        ? Math.floor(Number(input.amountNaira))
        : null

    // Preview without override first — detect drift / manual adjustment
    const baseline = buildRefundFundingPlan({
      method,
      percent: input.refundPercent ?? refund?.refundPercent ?? 100,
      booking,
      grossPaid,
      gatewayFees: gatewayFees || Number(booking.paystackFeeAmount || 0),
      priorConsumedAmount: consumed,
      hostRecoverableEstimate: hostEst.recoverable,
      hostEntitlementStatus: hostEst.statusLabel,
      cancelledAt: refund?.cancelledAt || new Date(),
    })

    const isManual =
      !!input.manualAdjustment ||
      (explicitAmount != null && explicitAmount !== baseline.calculation.refundAmount)

    if (
      input.calculationSnapshotToken &&
      !isManual &&
      input.calculationSnapshotToken !== baseline.calculationSnapshotToken
    ) {
      throw new FinanceControlError(
        "Refund calculation changed since preview. Re-run preview and confirm the new amount before executing.",
        "CALCULATION_DRIFT",
        409,
        { refundable }
      )
    }

    const plan = buildRefundFundingPlan({
      method,
      percent: input.refundPercent ?? refund?.refundPercent ?? 100,
      booking,
      grossPaid,
      gatewayFees: gatewayFees || Number(booking.paystackFeeAmount || 0),
      priorConsumedAmount: consumed,
      hostRecoverableEstimate: hostEst.recoverable,
      hostEntitlementStatus: hostEst.statusLabel,
      cancelledAt: refund?.cancelledAt || new Date(),
      manualAdjustment: isManual,
      overrideAmountNaira: explicitAmount,
    })

    const requested = plan.refundAmount
    if (refundable <= 0 || (explicitAmount != null && explicitAmount > refundable) || requested > refundable) {
      throw new FinanceControlError(
        `Refund of ₦${(explicitAmount ?? requested).toLocaleString()} exceeds refundable ₦${refundable.toLocaleString()} after verified payments and prior refunds.`,
        "EXCEEDS_REFUNDABLE",
        409,
        { refundable }
      )
    }
    if (!Number.isInteger(requested) || requested <= 0) {
      throw new FinanceControlError("Refund amount must be a positive whole naira amount.", "INVALID_AMOUNT")
    }

    const refundId = refund?.id || `ref_${crypto.randomUUID()}`
    const now = new Date()
    const snapshot = plan.snapshot

    await tx
      .update(schema.payouts)
      .set({
        frozenReason: "REFUND_PROCESSING",
        frozenAt: now,
        frozenByRefundId: refundId,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.payouts.bookingId, booking.id),
          sql`${schema.payouts.status} IN ('HELD', 'READY_FOR_PAYOUT')`
        )
      )

    const recovery = await recoverHostEntitlement(tx, {
      bookingId: booking.id,
      refundId,
      amountNeeded: plan.accommodationPortion,
      adminId: input.adminId,
      recognitionOccurred: plan.recognitionOccurred,
    })
    if (recovery.blockedProcessing) {
      throw new FinanceControlError(
        "Host payout is PROCESSING. Wait for transfer to finish before recovering host funds.",
        "HOST_PAYOUT_PROCESSING",
        409
      )
    }

    const actualIleSlice = computeIleFundedSlice({
      refundAmount: requested,
      method,
      merchandise: snapshot.merchandise,
      ileFees: snapshot.ileFees,
      paystackFee: snapshot.paystackFee,
      hostRecovered: recovery.recovered,
    })

    const available = await commissionAvailable(tx)
    if (actualIleSlice > 0 && available < actualIleSlice) {
      const shortfall = actualIleSlice - available
      throw new FinanceControlError(
        `Ilé-funded slice ₦${actualIleSlice.toLocaleString()} needs account 1040 funds; available ₦${available.toLocaleString()} (shortfall ₦${shortfall.toLocaleString()}). Host recovery applied ₦${recovery.recovered.toLocaleString()}.`,
        "INSUFFICIENT_COMMISSION",
        409,
        { shortfall, commissionAvailable: available, refundable }
      )
    }

    const hostPayableBefore = await accountNet(tx, ACCOUNT_CODES.HOST_PAYABLE)
    const recoveryActionsJson = JSON.stringify(recovery.actions)

    if (!refund) {
      await tx.insert(schema.refunds).values({
        id: refundId,
        bookingId: booking.id,
        guestId: booking.guestId,
        grossPaid,
        nonRefundableProcessingFee: plan.calculation.nonRefundableProcessingFee,
        refundableAmount: requested,
        currency: "NGN",
        status: "PENDING",
        refundMethod: method,
        refundPercent: plan.percent,
        calculationBase: plan.calculation.calculationBase,
        policyName: plan.calculation.policyName,
        hostRecoveryAmount: recovery.recovered,
        ileAbsorbedAmount: actualIleSlice,
        providerRefundAmount: requested,
        approvedBy: input.adminId,
        approvedAt: now,
        reason,
        adminNotes: `payment:${paymentReference}; method:${method}; hostRecovery:${recovery.recovered}; ileSlice:${actualIleSlice}; snapshot:${plan.calculationSnapshotToken}; recoveryActions:${recoveryActionsJson}; idempotency:${input.idempotencyKey}`,
        calculationSnapshot: {
          ...plan.calculationSnapshot,
          paymentReference,
          approvedBy: input.adminId,
          approvedAt: now.toISOString(),
          hostRecoveryActual: recovery.recovered,
          ileSliceActual: actualIleSlice,
          recoveryActions: recovery.actions,
          previewToken: plan.calculationSnapshotToken,
          manualAdjustmentReason: isManual ? reason : null,
        },
        calculationSnapshotToken: plan.calculationSnapshotToken,
        calculationSnapshotAt: now,
      })
    } else {
      await tx
        .update(schema.refunds)
        .set({
          status: "PENDING",
          grossPaid,
          refundableAmount: requested,
          refundMethod: method,
          refundPercent: plan.percent,
          calculationBase: plan.calculation.calculationBase,
          hostRecoveryAmount: recovery.recovered,
          ileAbsorbedAmount: actualIleSlice,
          providerRefundAmount: requested,
          approvedBy: input.adminId,
          approvedAt: refund.approvedAt || now,
          reason,
          adminNotes: `payment:${paymentReference}; method:${method}; hostRecovery:${recovery.recovered}; ileSlice:${actualIleSlice}; snapshot:${plan.calculationSnapshotToken}; recoveryActions:${recoveryActionsJson}; idempotency:${input.idempotencyKey}`,
          calculationSnapshot: {
            ...plan.calculationSnapshot,
            paymentReference,
            approvedBy: input.adminId,
            approvedAt: (refund.approvedAt || now).toISOString(),
            hostRecoveryActual: recovery.recovered,
            ileSliceActual: actualIleSlice,
            recoveryActions: recovery.actions,
            previewToken: plan.calculationSnapshotToken,
            manualAdjustmentReason: isManual ? reason : null,
          },
          calculationSnapshotToken: plan.calculationSnapshotToken,
          calculationSnapshotAt: now,
          updatedAt: now,
        })
        .where(eq(schema.refunds.id, refundId))
    }

    if (actualIleSlice > 0) {
      await LedgerService.postJournalEntry(tx, {
        reference: refundId,
        eventType: "ADMIN_REFUND_RESERVED",
        narration: `Reserved Ilé slice ₦${actualIleSlice.toLocaleString()} from 1040 for refund ${refundId} (not full accommodation).`,
        createdById: input.adminId,
        entries: [
          { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS_RESERVED, entryType: "DEBIT", amount: actualIleSlice },
          { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS, entryType: "CREDIT", amount: actualIleSlice },
        ],
      })
    }

    let outcome
    try {
      outcome = await executePaystackRefund({
        transactionReference: paymentReference,
        amountNaira: requested,
        currency: "NGN",
        idempotencyKey: input.idempotencyKey,
        customerNote: reason,
        merchantNote: `Ilé booking ${booking.referenceCode} admin refund ${refundId}`,
      })
    } catch {
      outcome = { verified: false as const, status: "unknown" as const, providerReference: undefined }
    }

    const hostPayableAfterReserve = await accountNet(tx, ACCOUNT_CODES.HOST_PAYABLE)
    if (hostPayableAfterReserve > hostPayableBefore) {
      throw new FinanceControlError(
        "Refund reservation unexpectedly increased host payable. The transaction was aborted.",
        "HOST_PAYABLE_TOUCHED",
        500
      )
    }

    const restoreIfNeeded = async () => {
      if (recovery.recovered <= 0) return
      await restoreHostEntitlement(tx, {
        bookingId: booking.id,
        refundId,
        actions: recovery.actions as HostRecoveryAction[],
        recognitionOccurred: plan.recognitionOccurred,
        recovered: recovery.recovered,
        adminId: input.adminId,
      })
    }

    if (outcome.verified && outcome.status === "success") {
      if (actualIleSlice > 0) {
        await LedgerService.postJournalEntry(tx, {
          reference: refundId,
          eventType: "ADMIN_REFUND_SETTLED",
          narration: `Settled Ilé slice ₦${actualIleSlice.toLocaleString()} for refund ${refundId} after verified Paystack result.`,
          createdById: input.adminId,
          entries: [
            { accountCode: ACCOUNT_CODES.REFUND_FROM_COMMISSION, entryType: "DEBIT", amount: actualIleSlice },
            { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS_RESERVED, entryType: "CREDIT", amount: actualIleSlice },
          ],
        })
      }
      const providerPortion = Math.max(0, requested - actualIleSlice)
      if (providerPortion > 0) {
        await LedgerService.postJournalEntry(tx, {
          reference: `${refundId}_prov`,
          eventType: "BOOKING_REFUND_PROVIDER",
          narration: `Provider refund portion ₦${providerPortion.toLocaleString()} for ${refundId}`,
          createdById: input.adminId,
          entries: [
            { accountCode: ACCOUNT_CODES.ADVANCE_DEPOSITS, entryType: "DEBIT", amount: providerPortion },
            { accountCode: ACCOUNT_CODES.PAYSTACK_CLEARING, entryType: "CREDIT", amount: providerPortion },
          ],
        })
      }
      if (method === "B" && snapshot.paystackFee > 0) {
        // Prefer clearing remaining 2030; if already cleared (customer-borne path), expense vs 1010
        const feeEscrow = await accountNet(tx, ACCOUNT_CODES.PAYSTACK_FEE_ESCROW)
        const absorbFromEscrow = Math.min(snapshot.paystackFee, Math.max(0, feeEscrow))
        if (absorbFromEscrow > 0) {
          await LedgerService.postJournalEntry(tx, {
            reference: `${refundId}_fee`,
            eventType: "PAYSTACK_FEE_ABSORBED",
            narration: `Ilé absorbed Paystack fee ₦${absorbFromEscrow.toLocaleString()} on REF-B refund ${refundId}`,
            createdById: input.adminId,
            entries: [
              { accountCode: ACCOUNT_CODES.PROCESSING_EXPENSE, entryType: "DEBIT", amount: absorbFromEscrow },
              { accountCode: ACCOUNT_CODES.PAYSTACK_FEE_ESCROW, entryType: "CREDIT", amount: absorbFromEscrow },
            ],
          })
        }
        const remainder = snapshot.paystackFee - absorbFromEscrow
        if (remainder > 0) {
          await LedgerService.postJournalEntry(tx, {
            reference: `${refundId}_fee2`,
            eventType: "PAYSTACK_FEE_ABSORBED",
            narration: `Ilé absorbed cleared Paystack fee ₦${remainder.toLocaleString()} on REF-B refund ${refundId}`,
            createdById: input.adminId,
            entries: [
              { accountCode: ACCOUNT_CODES.PROCESSING_EXPENSE, entryType: "DEBIT", amount: remainder },
              { accountCode: ACCOUNT_CODES.PAYSTACK_CLEARING, entryType: "CREDIT", amount: remainder },
            ],
          })
        }
      }
      const isFullCancel = requested >= grossPaid - 1
      if (isFullCancel && (booking.status === "CONFIRMED" || booking.status === "COMPLETED")) {
        await tx
          .update(schema.bookings)
          .set({
            status: "CANCELLED",
            cancellationReason: reason || "ADMIN_FULL_REFUND",
            cancelledAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(schema.bookings.id, booking.id))
      }
      await tx
        .update(schema.refunds)
        .set({
          status: "SUCCESSFUL",
          processedAt: new Date(),
          paystackRefundId: outcome.providerReference || null,
          adminNotes: `payment:${paymentReference}; method:${method}; hostRecovery:${recovery.recovered}; ileSlice:${actualIleSlice}; provider:success; snapshot:${plan.calculationSnapshotToken}; idempotency:${input.idempotencyKey}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.refunds.id, refundId))
    } else if (outcome.verified && (outcome.status === "failed" || outcome.status === "reversed")) {
      if (actualIleSlice > 0) {
        await LedgerService.postJournalEntry(tx, {
          reference: refundId,
          eventType: "ADMIN_REFUND_RESERVATION_RELEASED",
          narration: `Released Ilé reservation for refund ${refundId} after provider ${outcome.status}.`,
          createdById: input.adminId,
          entries: [
            { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS, entryType: "DEBIT", amount: actualIleSlice },
            { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS_RESERVED, entryType: "CREDIT", amount: actualIleSlice },
          ],
        })
      }
      await restoreIfNeeded()
      await tx
        .update(schema.payouts)
        .set({ frozenReason: null, frozenAt: null, frozenByRefundId: null, updatedAt: new Date() })
        .where(and(eq(schema.payouts.bookingId, booking.id), eq(schema.payouts.frozenByRefundId, refundId)))
      await tx
        .update(schema.refunds)
        .set({
          status: outcome.status === "reversed" ? "REVERSED" : "FAILED",
          paystackRefundId: outcome.providerReference || null,
          hostRecoveryAmount: 0,
          ileAbsorbedAmount: 0,
          adminNotes: `payment:${paymentReference}; method:${method}; provider:${outcome.status}; recoveryRestored; idempotency:${input.idempotencyKey}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.refunds.id, refundId))
    } else {
      await tx
        .update(schema.refunds)
        .set({
          status: "RECONCILIATION_REQUIRED",
          paystackRefundId: outcome.providerReference || null,
          adminNotes: `payment:${paymentReference}; method:${method}; provider:${outcome.status}; reservation held; recoveryActions:${recoveryActionsJson}; idempotency:${input.idempotencyKey}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.refunds.id, refundId))
    }

    await tx.insert(schema.auditLogs).values({
      id: `audit_${crypto.randomUUID()}`,
      userId: input.adminId,
      action: "ADMIN_REFUND_EXECUTED",
      entityType: "refund",
      entityId: refundId,
      details: JSON.stringify({
        bookingId: booking.id,
        bookingRef: booking.referenceCode,
        paymentReference,
        amount: requested,
        method,
        ileSlice: actualIleSlice,
        hostRecovery: recovery.recovered,
        currency: "NGN",
        providerStatus: outcome.status,
        verified: outcome.verified,
        paystackRefundId: outcome.providerReference || null,
        fundingAccount: "1040",
        fundingAccountRole: "ILE_SLICE_ONLY",
        calculationSnapshotToken: plan.calculationSnapshotToken,
        recognitionOccurred: plan.recognitionOccurred,
        hostPayableBefore,
        hostPayableAfter: hostPayableAfterReserve,
      }),
      createdAt: new Date(),
    })

    const [saved] = await tx.select().from(schema.refunds).where(eq(schema.refunds.id, refundId)).limit(1)
    const [latestBooking] = await tx
      .select({
        id: schema.bookings.id,
        status: schema.bookings.status,
        guestId: schema.bookings.guestId,
        guestFirstName: schema.bookings.guestFirstName,
        propertyId: schema.bookings.propertyId,
        cancellationReason: schema.bookings.cancellationReason,
      })
      .from(schema.bookings)
      .where(eq(schema.bookings.id, booking.id))
      .limit(1)
    return {
      success: saved?.status === "SUCCESSFUL",
      idempotent: false,
      refundId,
      status: saved?.status,
      refundedAmount: requested,
      paystackRefundId: saved?.paystackRefundId || null,
      bookingStatus: latestBooking?.status || booking.status,
      commissionAvailableBefore: available,
      fundingAccount: "1040",
      fundingAccountRole: "ILE_SLICE_ONLY",
      ileFundedAmount: actualIleSlice,
      hostRecoveryAmount: recovery.recovered,
      hostPayableUnchanged: hostPayableBefore === hostPayableAfterReserve,
      calculationSnapshotToken: plan.calculationSnapshotToken,
      formulaLabel: plan.formulaLabel,
      _notify: {
        refundStatus: saved?.status || null,
        refundAmount: requested,
        bookingId: booking.id,
        bookingStatus: latestBooking?.status || booking.status,
        guestId: latestBooking?.guestId || booking.guestId,
        guestFirstName: latestBooking?.guestFirstName || booking.guestFirstName,
        propertyId: latestBooking?.propertyId || booking.propertyId,
        cancellationReason: latestBooking?.cancellationReason || reason || null,
        refundReason: reason || null,
      },
    }
  }).then(async (result) => {
    // Side-effect notifications after durable finance commit (never alter ledger outcome).
    const meta = (result as any)._notify
    if (!meta) return result
    delete (result as any)._notify
    try {
      const { notifyUserEvent } = await import("../notifications/orchestrator")
      const { renderCatalogue } = await import("../notifications/catalogue")
      const db = getDb()
      const [property] = await db
        .select({ title: schema.properties.title, hostId: schema.properties.hostId })
        .from(schema.properties)
        .where(eq(schema.properties.id, meta.propertyId))
        .limit(1)
      const propertyTitle = property?.title || "your stay"
      if (meta.refundStatus === "SUCCESSFUL" && meta.guestId) {
        const processed = renderCatalogue("BOOKING_REFUND_PROCESSED", {
          amount: `NGN ${Number(meta.refundAmount || 0).toLocaleString()}`,
          property: propertyTitle,
        })
        notifyUserEvent({
          userId: meta.guestId,
          event: "BOOKING_REFUND_PROCESSED",
          entityType: "refund",
          entityId: result.refundId,
          category: processed.category,
          channels: {
            category: processed.category,
            inbox: {
              userId: meta.guestId,
              title: processed.title,
              body: processed.body,
              deepLink: `/trips?bookingId=${encodeURIComponent(meta.bookingId)}`,
            },
            push: true,
          },
        })
      }
      if (
        meta.refundStatus === "SUCCESSFUL" &&
        meta.bookingStatus === "CANCELLED" &&
        meta.guestId
      ) {
        const reasonText = String(meta.cancellationReason || meta.refundReason || "")
        const guestInitiated = /GUEST|guest/i.test(reasonText)
        if (!guestInitiated) {
          // Host/admin-driven full cancel → notify guest (not the cancelling host).
          const hostCancel = renderCatalogue("HOST_CANCELLED_CONFIRMED", {
            property: propertyTitle,
          })
          notifyUserEvent({
            userId: meta.guestId,
            event: "HOST_CANCELLED_CONFIRMED",
            entityType: "booking",
            entityId: meta.bookingId,
            category: hostCancel.category,
            channels: {
              category: hostCancel.category,
              inbox: {
                userId: meta.guestId,
                title: hostCancel.title,
                body: hostCancel.body,
                deepLink: `/trips?bookingId=${encodeURIComponent(meta.bookingId)}`,
              },
              push: true,
            },
          })
        }
      }
      if (
        meta.refundStatus === "FAILED" ||
        meta.refundStatus === "REVERSED" ||
        meta.refundStatus === "RECONCILIATION_REQUIRED"
      ) {
        if (meta.guestId) {
          const fail = renderCatalogue("BOOKING_REFUND_FAILED", { property: propertyTitle })
          notifyUserEvent({
            userId: meta.guestId,
            event: "BOOKING_REFUND_FAILED",
            entityType: "refund",
            entityId: result.refundId,
            category: fail.category,
            channels: {
              category: fail.category,
              inbox: {
                userId: meta.guestId,
                title: fail.title,
                body: fail.body,
                deepLink: `/trips?bookingId=${encodeURIComponent(meta.bookingId)}`,
              },
              push: true,
            },
          })
        }
      }
    } catch (err) {
      console.warn("[AdminRefund] notification dispatch failed:", err)
    }
    return result
  })
}

export async function assertFinanceAdmin(userId: string): Promise<void> {
  const db = getDb()
  const [user] = await db
    .select({ id: schema.users.id, role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1)
  if (!user || String(user.role || "").toLowerCase() !== "admin") {
    throw new FinanceControlError(
      "Only an authorized admin can initiate, approve, or execute a refund.",
      "ADMIN_REQUIRED",
      403
    )
  }
}

/**
 * Read-only refund context for the admin screen.
 * Uses the same calculator + funding plan as executeAdminRefund.
 */
export async function getAdminRefundPreview(
  bookingId: string,
  opts: { method?: RefundMethod; percent?: number; amountNaira?: number; manualAdjustment?: boolean } = {}
) {
  const db = getDb()
  return await db.transaction(async (tx) => {
    await ensurePhase2Accounts(tx)
    const [booking] = await tx
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, bookingId))
      .limit(1)
    if (!booking) {
      throw new FinanceControlError(`Booking ${bookingId} not found.`, "BOOKING_NOT_FOUND", 404)
    }
    const payments = await tx
      .select()
      .from(schema.payments)
      .where(and(eq(schema.payments.bookingId, booking.id), eq(schema.payments.status, "SUCCESS")))
    const verified = payments.filter((payment) => payment.currency === "NGN" && payment.amount > 0)
    const originalPayment = verified.reduce((sum, payment) => sum + payment.amount, 0)
    const gatewayFees = verified.reduce((sum, payment) => sum + Number((payment as any).gatewayFees || 0), 0)
    const prior = await tx.select().from(schema.refunds).where(eq(schema.refunds.bookingId, booking.id))
    const completedRefunds = prior.filter((row) =>
      ["SUCCESSFUL", "PROCESSED"].includes(row.status)
    )
    const pendingRefunds = prior.filter((row) =>
      ["REQUESTED", "APPROVED", "PENDING", "RECONCILIATION_REQUIRED"].includes(row.status)
    )
    const consumed = prior
      .filter((row) => (REFUND_CONSUMING as readonly string[]).includes(row.status))
      .reduce((sum, row) => sum + (row.refundableAmount || 0), 0)
    const refundable = Math.max(0, originalPayment - consumed)
    const available = await commissionAvailable(tx)
    const hostEst = await estimateHostRecoverable(tx, booking.id)
    const method = (opts.method || "A") as RefundMethod
    const plan = buildRefundFundingPlan({
      method,
      percent: opts.percent ?? 100,
      booking,
      grossPaid: originalPayment || Number(booking.totalAmount || 0),
      gatewayFees: gatewayFees || Number(booking.paystackFeeAmount || 0),
      priorConsumedAmount: consumed,
      hostRecoverableEstimate: hostEst.recoverable,
      hostEntitlementStatus: hostEst.statusLabel,
      cancelledAt: new Date(),
      manualAdjustment: !!opts.manualAdjustment,
      overrideAmountNaira: opts.amountNaira,
    })

    let blockReason: string | null = null
    if (verified.length === 0) {
      blockReason = "A verified successful Paystack payment is required."
    } else if (refundable <= 0) {
      blockReason = "Nothing remains refundable on this payment."
    } else if (hostEst.hasProcessing) {
      blockReason = "Host payout is PROCESSING. Wait for transfer terminal state before refund."
    } else if (plan.ileFundedAmount > 0 && available < plan.ileFundedAmount) {
      blockReason = `Ilé slice ₦${plan.ileFundedAmount.toLocaleString()} exceeds commission 1040 available ₦${available.toLocaleString()}. Host recovery estimate ₦${plan.hostRecoveryAmount.toLocaleString()}.`
    } else if (plan.refundAmount <= 0) {
      blockReason = "Calculated refund amount is zero for this method/percent."
    }

    const isLatePaymentRecon = prior.some(
      (row) =>
        String(row.reason || "").includes("LATE_PAYMENT") ||
        String(row.reason || "").includes("PAYMENT_ASSOCIATION")
    )

    return {
      bookingId: booking.id,
      bookingReference: booking.referenceCode,
      bookingStatus: booking.status,
      paymentReferences: verified.map((payment) => payment.gatewayReference || payment.reference),
      originalPayment,
      originalAccommodation: plan.snapshot.accommodation,
      originalIleFees: plan.snapshot.ileFees,
      actualPaystackFee: plan.snapshot.paystackFee,
      originalAmountPaidByGuest: plan.snapshot.grossPaid,
      previouslyCompletedRefunds: completedRefunds.map((row) => ({
        id: row.id,
        status: row.status,
        amount: row.refundableAmount,
        reason: row.reason,
      })),
      pendingOrProcessingRefunds: pendingRefunds.map((row) => ({
        id: row.id,
        status: row.status,
        amount: row.refundableAmount,
        reason: row.reason,
      })),
      priorRefunds: prior.map((row) => ({
        id: row.id,
        status: row.status,
        amount: row.refundableAmount,
        reason: row.reason,
      })),
      consumed,
      remainingRefundableBalance: refundable,
      refundable,
      selectedRefundMethod: plan.method,
      applicablePercentage: plan.percent,
      calculationBase: plan.calculation.calculationBase,
      calculatedRefundAmount: plan.calculation.refundAmount,
      refundAmount: plan.refundAmount,
      hostEntitlementStatus: plan.hostEntitlementStatus,
      hostRecoveryAmount: plan.hostRecoveryAmount,
      ileFundedAmount: plan.ileFundedAmount,
      expectedPaystackRefundAmount: plan.expectedProviderRefundAmount,
      fundingRestriction: blockReason,
      cancellationPolicySnapshot: booking.cancellationPolicySnapshot || plan.calculation.policyName,
      policyWindowLabel: plan.calculation.windowLabel,
      formulaLabel: plan.formulaLabel,
      recognitionOccurred: plan.recognitionOccurred,
      /** Explicit funding labels — 1040 is NOT the full refund source */
      refundableToGuest: plan.refundableToGuest,
      recoverableFromHost: plan.recoverableFromHost,
      fundedByIle: plan.fundedByIle,
      awaitingProviderConfirmation: plan.awaitingProviderConfirmation,
      commissionAvailable: available,
      /** Account code 1040 — role is Ilé-funded slice only (not full refund). */
      fundingAccount: "1040" as const,
      fundingAccountRole: "ILE_SLICE_ONLY" as const,
      fundingNote:
        "Account 1040 funds the Ilé-funded slice only. Host unpaid entitlements are recovered first. Provider confirms the guest refund.",
      latePaymentReconciliation: isLatePaymentRecon,
      bookingNeverRevived: true,
      executable: blockReason === null && plan.refundAmount > 0,
      blockReason,
      isPreview: true,
      isCompletedRefund: false,
      calculationSnapshotToken: plan.calculationSnapshotToken,
      calculationSnapshot: plan.calculationSnapshot,
      isManualAdjustment: plan.isManualAdjustment,
    }
  })
}

export async function hostPayableBalance(): Promise<number> {
  const db = getDb()
  return await db.transaction(async (tx) => accountNet(tx, ACCOUNT_CODES.HOST_PAYABLE))
}

export async function commissionFundsBalance(): Promise<number> {
  const db = getDb()
  return await db.transaction(async (tx) => {
    await ensurePhase2Accounts(tx)
    return commissionAvailable(tx)
  })
}

export function financeControlHttp(err: unknown): {
  status: number
  body: {
    error: string
    code?: string
    shortfall?: number
    commissionAvailable?: number
    refundable?: number
  }
} {
  if (err instanceof FinanceControlError) {
    return {
      status: err.statusCode,
      body: {
        error: err.message,
        code: err.code,
        shortfall: err.shortfall,
        commissionAvailable: err.commissionAvailable,
        refundable: err.refundable,
      },
    }
  }
  const fallback = err as { message?: string; statusCode?: number; code?: string }
  return {
    status: fallback.statusCode || 400,
    body: {
      error: fallback.message || "Refund failed",
      code: fallback.code,
    },
  }
}
