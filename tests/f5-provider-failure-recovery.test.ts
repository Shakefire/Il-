/**
 * F5 Workstream C — provider failure / ambiguous / recovery outcomes (mocked provider).
 * Proves status mapping, restoreHostEntitlement, RECONCILIATION_REQUIRED freeze retention.
 */
import assert from "node:assert/strict"
import { describe, it, before } from "node:test"
import crypto from "crypto"
import { eq } from "drizzle-orm"

process.env.FEE_GROSSUP_DISABLED = "true"
process.env.PAYSTACK_MOCK_TRANSFERS = "true"
process.env.NODE_ENV = "test"
process.env.DATABASE_URL = ""
process.env.ILE_PGLITE_DIR = process.env.ILE_PGLITE_DIR || ".data/f5-provider-test"
process.env.EMAIL_PROVIDER = "console"
process.env.PAYSTACK_REFUND_MOCK_RESULT = "success"

const ts = Date.now()
const testEnv = process.env as Record<string, string | undefined>

describe("F5 C — provider failure and recovery", () => {
  let db: any
  let schema: any
  let executeAdminRefund: any
  let ensurePhase2Accounts: any
  let LedgerService: any
  let ACCOUNT_CODES: any
  let executePaystackRefund: any

  before(async () => {
    const { initAndSeedDb } = await import("../backend/src/db/seed")
    await initAndSeedDb()
    const client = await import("../backend/src/db/client")
    schema = client.schema
    db = client.getDb()
    ;({ executeAdminRefund } = await import("../backend/src/modules/finance/admin-refund.service"))
    ;({ ensurePhase2Accounts, LedgerService, ACCOUNT_CODES } = await import(
      "../backend/src/modules/finance/ledger.service"
    ))
    ;({ executePaystackRefund } = await import("../backend/src/modules/finance/paystack-refund.service"))
    await db.transaction(async (tx: any) => {
      await ensurePhase2Accounts(tx)
    })
  })

  const seedAdmin = async () => {
    const adminId = `usr_f5c_admin_${ts}`
    try {
      await db.insert(schema.users).values({
        id: adminId,
        email: `${adminId}@test.ile.ng`,
        passwordHash: "hash",
        firstName: "F5",
        lastName: "Admin",
        role: "admin",
        emailVerified: true,
        status: "ACTIVE",
      })
    } catch {
      /* exists */
    }
    return adminId
  }

  const fund1040 = async (amount: number, ref: string) => {
    await db.transaction(async (tx: any) => {
      await ensurePhase2Accounts(tx)
      await LedgerService.postJournalEntry(tx, {
        reference: ref,
        eventType: "TEST_COMMISSION_FUND",
        narration: "F5C fund",
        entries: [
          { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS, entryType: "DEBIT", amount },
          { accountCode: ACCOUNT_CODES.COMMISSION_REVENUE, entryType: "CREDIT", amount },
        ],
      })
    })
  }

  const setupBooking = async (suffix: string) => {
    const hostNet = 90_000
    const merchandise = 100_000
    const fee = 1_500
    const gross = merchandise + fee
    const hostId = `host_f5c_${suffix}_${ts}`
    const guestId = `guest_f5c_${suffix}_${ts}`
    const propertyId = `prop_f5c_${suffix}_${ts}`
    const bookingId = `bkg_f5c_${suffix}_${ts}`
    const paymentId = `pay_f5c_${suffix}_${ts}`
    const payoutId = `payout_f5c_${suffix}_${ts}`

    for (const [id, role] of [
      [hostId, "host"],
      [guestId, "guest"],
    ] as const) {
      try {
        await db.insert(schema.users).values({
          id,
          email: `${id}@test.ile.ng`,
          passwordHash: "hash",
          firstName: "F5",
          lastName: role,
          role,
          emailVerified: true,
          status: "ACTIVE",
        })
      } catch {
        /* exists */
      }
    }
    try {
      await db.insert(schema.properties).values({
        id: propertyId,
        hostId,
        slug: `f5c-${suffix}-${ts}`,
        title: `F5C ${suffix}`,
        description: "provider test",
        propertyType: "Apartment",
        pricePerNight: merchandise,
        hostBasePrice: hostNet,
        city: "Abuja",
        neighborhood: "Wuse",
        state: "FCT",
        latitude: 9.08,
        longitude: 7.49,
        powerType: "Grid",
        coverImage: "/images/prop.jpg",
        status: "PUBLISHED",
      })
    } catch {
      /* exists */
    }

    await db.insert(schema.bookings).values({
      id: bookingId,
      propertyId,
      guestId,
      referenceCode: `F5C${suffix}${String(ts).slice(-5)}`.slice(0, 20),
      accessToken: crypto.randomBytes(16).toString("hex"),
      status: "CONFIRMED",
      guestFirstName: "G",
      guestLastName: "F5",
      guestEmail: `${guestId}@test.ile.ng`,
      guestPhone: "+2348011111111",
      guestCount: 1,
      checkInDate: "2026-12-01",
      checkOutDate: "2026-12-02",
      numberOfNights: 1,
      nightlyPrice: merchandise,
      cleaningFee: 0,
      serviceFee: 0,
      totalAmount: gross,
      currency: "NGN",
      accommodationSubtotal: merchandise,
      hostCommissionPct: 10,
      hostCommissionAmount: merchandise - hostNet,
      hostNetAmount: hostNet,
      paystackFeeAmount: fee,
      cancellationPolicySnapshot: "MODERATE_5D",
    })

    await db.insert(schema.payments).values({
      id: paymentId,
      bookingId,
      reference: `ile_f5c_${suffix}_${ts}`,
      amount: gross,
      currency: "NGN",
      method: "card",
      status: "SUCCESS",
      gatewayProvider: "paystack",
      paidAt: new Date(),
      gatewayFees: fee,
    })

    await db.transaction(async (tx: any) => {
      await LedgerService.postJournalEntry(tx, {
        reference: paymentId,
        eventType: "BOOKING_PAYMENT_RECEIVED",
        narration: "F5C payment",
        entries: [
          { accountCode: ACCOUNT_CODES.PAYSTACK_CLEARING, entryType: "DEBIT", amount: gross },
          { accountCode: ACCOUNT_CODES.ADVANCE_DEPOSITS, entryType: "CREDIT", amount: merchandise },
          { accountCode: ACCOUNT_CODES.PAYSTACK_FEE_ESCROW, entryType: "CREDIT", amount: fee },
        ],
      })
    })

    await db.insert(schema.payouts).values({
      id: payoutId,
      bookingId,
      hostId,
      amount: hostNet,
      currency: "NGN",
      status: "HELD",
      payoutMode: "MANUAL",
    })

    return { bookingId, payoutId, hostNet, gross }
  }

  it("refund outcomes 1–5: success / failed / timeout / pending mapping", async () => {
    const adminId = await seedAdmin()
    await fund1040(1_000_000, `fund_f5c_map_${ts}`)

    const cases: Array<{ mock: string; expectStatus: string; expectSuccess: boolean }> = [
      { mock: "success", expectStatus: "SUCCESSFUL", expectSuccess: true },
      { mock: "failed", expectStatus: "FAILED", expectSuccess: false },
      { mock: "unknown", expectStatus: "RECONCILIATION_REQUIRED", expectSuccess: false },
      { mock: "timeout", expectStatus: "RECONCILIATION_REQUIRED", expectSuccess: false },
      { mock: "pending", expectStatus: "RECONCILIATION_REQUIRED", expectSuccess: false },
    ]

    for (const c of cases) {
      testEnv.PAYSTACK_REFUND_MOCK_RESULT = c.mock
      const ctx = await setupBooking(`m_${c.mock}`)
      const result = await executeAdminRefund({
        adminId,
        bookingId: ctx.bookingId,
        reason: `F5 provider mock ${c.mock}`,
        idempotencyKey: `f5c_${c.mock}_${ts}`,
        refundMethod: "A",
        refundPercent: 50,
      })
      assert.equal(result.success, c.expectSuccess, `mock=${c.mock}`)
      assert.equal(result.status, c.expectStatus, `mock=${c.mock}`)

      const [payout] = await db.select().from(schema.payouts).where(eq(schema.payouts.id, ctx.payoutId)).limit(1)
      if (c.mock === "success") {
        assert.ok(payout.status === "CANCELLED" || Number(payout.amount) < ctx.hostNet)
      } else if (c.mock === "failed" || c.mock === "reversed") {
        assert.equal(payout.status, "HELD")
        assert.equal(Number(payout.amount), ctx.hostNet)
        assert.equal(payout.frozenReason, null)
      } else {
        // Ambiguous: freeze/reservation retained
        assert.ok(
          payout.frozenReason != null || payout.status === "CANCELLED" || Number(payout.amount) < ctx.hostNet,
          `ambiguous ${c.mock} should retain freeze or reservation`
        )
      }
    }
    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "success"
  })

  it("failed refund restores host entitlement; reversed restores", async () => {
    const adminId = await seedAdmin()
    await fund1040(500_000, `fund_f5c_restore_${ts}`)
    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "failed"
    const ctx = await setupBooking("restore")
    const result = await executeAdminRefund({
      adminId,
      bookingId: ctx.bookingId,
      reason: "F5 restore after failed provider",
      idempotencyKey: `f5c_restore_${ts}`,
      refundMethod: "A",
      refundPercent: 100,
    })
    assert.equal(result.success, false)
    assert.equal(result.status, "FAILED")
    const [payout] = await db.select().from(schema.payouts).where(eq(schema.payouts.id, ctx.payoutId)).limit(1)
    assert.equal(payout.status, "HELD")
    assert.equal(Number(payout.amount), ctx.hostNet)
    assert.equal(payout.frozenReason, null)

    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "reversed"
    const ctx2 = await setupBooking("rev")
    const rev = await executeAdminRefund({
      adminId,
      bookingId: ctx2.bookingId,
      reason: "F5 restore after reversed provider",
      idempotencyKey: `f5c_rev_${ts}`,
      refundMethod: "A",
      refundPercent: 100,
    })
    assert.equal(rev.success, false)
    assert.ok(["REVERSED", "FAILED"].includes(String(rev.status)))
    const [p2] = await db.select().from(schema.payouts).where(eq(schema.payouts.id, ctx2.payoutId)).limit(1)
    assert.equal(p2.status, "HELD")
    assert.equal(Number(p2.amount), ctx2.hostNet)
    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "success"
  })

  it("idempotent mock provider reference reused; ambiguous never success", async () => {
    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "success"
    const a = await executePaystackRefund({
      transactionReference: "txn_a",
      amountNaira: 1000,
      currency: "NGN",
      idempotencyKey: "same_key_f5",
      customerNote: "n",
      merchantNote: "m",
    })
    const b = await executePaystackRefund({
      transactionReference: "txn_a",
      amountNaira: 1000,
      currency: "NGN",
      idempotencyKey: "same_key_f5",
      customerNote: "n",
      merchantNote: "m",
    })
    assert.equal(a.providerReference, b.providerReference)
    assert.equal(a.status, "success")

    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "unknown"
    const unk = await executePaystackRefund({
      transactionReference: "txn_u",
      amountNaira: 1000,
      currency: "NGN",
      idempotencyKey: "unk_f5",
      customerNote: "n",
      merchantNote: "m",
    })
    assert.equal(unk.verified, false)
    assert.equal(unk.status, "unknown")
    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "success"
  })

  it("persists structured calculation_snapshot on refund (not admin_notes alone)", async () => {
    const adminId = await seedAdmin()
    await fund1040(500_000, `fund_f5c_snap_${ts}`)
    testEnv.PAYSTACK_REFUND_MOCK_RESULT = "success"
    const ctx = await setupBooking("snap")
    const result = await executeAdminRefund({
      adminId,
      bookingId: ctx.bookingId,
      reason: "F5 immutable snapshot persistence",
      idempotencyKey: `f5c_snap_${ts}`,
      refundMethod: "C",
      refundPercent: 100,
    })
    assert.equal(result.success, true)
    const [row] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, result.refundId)).limit(1)
    assert.ok(row.calculationSnapshot, "calculation_snapshot column required")
    const snap = typeof row.calculationSnapshot === "string"
      ? JSON.parse(row.calculationSnapshot)
      : row.calculationSnapshot
    assert.equal(snap.method, "C")
    assert.ok(snap.grossPaid > 0)
    assert.ok(snap.accommodation > 0)
    assert.ok(snap.previewToken || row.calculationSnapshotToken)
    assert.ok(row.calculationSnapshotToken)
    assert.ok(row.calculationSnapshotAt)
    // Token must not change if we re-read — immutability of stored snapshot
    const token1 = row.calculationSnapshotToken
    await db
      .update(schema.bookings)
      .set({ hostCommissionAmount: 1, updatedAt: new Date() })
      .where(eq(schema.bookings.id, ctx.bookingId))
    const [row2] = await db.select().from(schema.refunds).where(eq(schema.refunds.id, result.refundId)).limit(1)
    assert.equal(row2.calculationSnapshotToken, token1)
    assert.deepEqual(
      typeof row2.calculationSnapshot === "string"
        ? JSON.parse(row2.calculationSnapshot)
        : row2.calculationSnapshot,
      snap
    )
  })
})
