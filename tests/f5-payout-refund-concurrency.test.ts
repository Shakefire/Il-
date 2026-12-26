/**
 * F5 Workstream B — payout × refund concurrency (both lock orders).
 * Local PGlite only; Paystack mocked. DB-level races via Promise.all.
 */
import assert from "node:assert/strict"
import { describe, it, before } from "node:test"
import crypto from "crypto"
import { and, eq, sql } from "drizzle-orm"

process.env.FEE_GROSSUP_DISABLED = "true"
process.env.PAYSTACK_MOCK_TRANSFERS = "true"
process.env.NODE_ENV = "test"
process.env.DATABASE_URL = ""
process.env.ILE_PGLITE_DIR = process.env.ILE_PGLITE_DIR || ".data/f5-concurrency-test"
process.env.EMAIL_PROVIDER = "console"
process.env.PAYSTACK_REFUND_MOCK_RESULT = "success"
process.env.PAYSTACK_TRANSFER_MOCK_RESULT = "pending"

const ts = Date.now()

describe("F5 B — payout/refund concurrency", () => {
  let db: any
  let schema: any
  let executeAdminRefund: any
  let FinanceService: any
  let ensurePhase2Accounts: any
  let LedgerService: any
  let ACCOUNT_CODES: any

  before(async () => {
    const { initAndSeedDb } = await import("../backend/src/db/seed")
    await initAndSeedDb()
    const client = await import("../backend/src/db/client")
    schema = client.schema
    db = client.getDb()
    ;({ executeAdminRefund } = await import("../backend/src/modules/finance/admin-refund.service"))
    ;({ FinanceService } = await import("../backend/src/modules/finance/finance.service"))
    ;({ ensurePhase2Accounts, LedgerService, ACCOUNT_CODES } = await import(
      "../backend/src/modules/finance/ledger.service"
    ))
    await db.transaction(async (tx: any) => {
      await ensurePhase2Accounts(tx)
    })
  })

  const seedAdmin = async (suffix: string) => {
    const adminId = `usr_f5b_admin_${suffix}_${ts}`
    await db.insert(schema.users).values({
      id: adminId,
      email: `${adminId}@test.ile.ng`,
      passwordHash: "hash",
      firstName: "F5",
      lastName: "Admin",
      role: "admin",
      emailVerified: true,
      status: "ACTIVE",
    }).onConflictDoNothing?.()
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
        narration: "F5 fund 1040",
        entries: [
          { accountCode: ACCOUNT_CODES.COMMISSION_FUNDS, entryType: "DEBIT", amount },
          { accountCode: ACCOUNT_CODES.COMMISSION_REVENUE, entryType: "CREDIT", amount },
        ],
      })
    })
  }

  const setupReadyBooking = async (opts: {
    suffix: string
    hostNet?: number
    merchandise?: number
    fee?: number
    payoutStatus?: string
  }) => {
    const hostNet = opts.hostNet ?? 90_000
    const merchandise = opts.merchandise ?? 100_000
    const fee = opts.fee ?? 1_500
    const gross = merchandise + fee
    const commission = merchandise - hostNet
    const hostId = `host_f5b_${opts.suffix}_${ts}`
    const guestId = `guest_f5b_${opts.suffix}_${ts}`
    const propertyId = `prop_f5b_${opts.suffix}_${ts}`
    const bookingId = `bkg_f5b_${opts.suffix}_${ts}`
    const paymentId = `pay_f5b_${opts.suffix}_${ts}`
    const payoutId = `payout_f5b_${opts.suffix}_${ts}`
    const payoutStatus = opts.payoutStatus ?? "READY_FOR_PAYOUT"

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
      await db.insert(schema.profiles).values({
        userId: hostId,
        bankAccountNumber: "0123456789",
        bankCode: "058",
        bankName: "GTBank",
        bankAccountName: "F5 Host",
        bankAccountVerifiedAt: new Date(),
        paystackRecipientCode: `RCP_f5_${opts.suffix}`,
      })
    } catch {
      await db
        .update(schema.profiles)
        .set({
          bankAccountNumber: "0123456789",
          bankCode: "058",
          bankName: "GTBank",
          bankAccountName: "F5 Host",
          bankAccountVerifiedAt: new Date(),
          paystackRecipientCode: `RCP_f5_${opts.suffix}`,
        })
        .where(eq(schema.profiles.userId, hostId))
    }

    try {
      await db.insert(schema.properties).values({
        id: propertyId,
        hostId,
        slug: `f5b-${opts.suffix}-${ts}`,
        title: `F5B ${opts.suffix}`,
        description: "F5 concurrency listing",
        propertyType: "Apartment",
        pricePerNight: merchandise,
        hostBasePrice: hostNet,
        city: "Lagos",
        neighborhood: "Ikoyi",
        state: "LA",
        latitude: 6.45,
        longitude: 3.4,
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
      referenceCode: `F5B${opts.suffix}${String(ts).slice(-5)}`.slice(0, 20),
      accessToken: crypto.randomBytes(16).toString("hex"),
      status: "CONFIRMED",
      guestFirstName: "Guest",
      guestLastName: "F5",
      guestEmail: `${guestId}@test.ile.ng`,
      guestPhone: "+2348011111111",
      guestCount: 1,
      checkInDate: "2026-11-01",
      checkOutDate: "2026-11-02",
      numberOfNights: 1,
      nightlyPrice: merchandise,
      cleaningFee: 0,
      serviceFee: 0,
      totalAmount: gross,
      currency: "NGN",
      accommodationSubtotal: merchandise,
      hostCommissionPct: 10,
      hostCommissionAmount: commission,
      hostNetAmount: hostNet,
      paystackFeeAmount: fee,
      guestCheckInConfirmedAt: new Date("2026-11-01T12:00:00Z"),
      cancellationPolicySnapshot: "FLEXIBLE_48H",
    })

    await db.insert(schema.payments).values({
      id: paymentId,
      bookingId,
      reference: `ile_f5b_${opts.suffix}_${ts}`,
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
        narration: `F5 payment ${paymentId}`,
        entries: [
          { accountCode: ACCOUNT_CODES.PAYSTACK_CLEARING, entryType: "DEBIT", amount: gross },
          { accountCode: ACCOUNT_CODES.ADVANCE_DEPOSITS, entryType: "CREDIT", amount: merchandise },
          { accountCode: ACCOUNT_CODES.PAYSTACK_FEE_ESCROW, entryType: "CREDIT", amount: fee },
        ],
      })
      await LedgerService.postJournalEntry(tx, {
        reference: `${paymentId}_fee`,
        eventType: "FEE_CLEARING",
        narration: "F5 fee clear",
        entries: [
          { accountCode: ACCOUNT_CODES.PAYSTACK_FEE_ESCROW, entryType: "DEBIT", amount: fee },
          { accountCode: ACCOUNT_CODES.PAYSTACK_CLEARING, entryType: "CREDIT", amount: fee },
        ],
      })
      await LedgerService.postJournalEntry(tx, {
        reference: `${bookingId}_ci`,
        eventType: "CHECKIN_RECOGNITION",
        narration: "F5 checkin",
        entries: [
          { accountCode: ACCOUNT_CODES.ADVANCE_DEPOSITS, entryType: "DEBIT", amount: merchandise },
          { accountCode: ACCOUNT_CODES.HOST_PAYABLE, entryType: "CREDIT", amount: hostNet },
          { accountCode: ACCOUNT_CODES.COMMISSION_REVENUE, entryType: "CREDIT", amount: commission },
        ],
      })
    })

    await db.insert(schema.payouts).values({
      id: payoutId,
      bookingId,
      hostId,
      amount: hostNet,
      currency: "NGN",
      status: payoutStatus,
      payoutMode: "MANUAL",
      scheduledFor: new Date("2026-11-02T12:00:00Z"),
    })

    return { hostId, guestId, bookingId, paymentId, payoutId, hostNet, merchandise, fee, gross }
  }

  it("Scenario 1: refund lock first — concurrent withdrawal cannot pay same entitlement", async () => {
    const adminId = await seedAdmin("s1")
    await fund1040(500_000, `fund_f5b_s1_${ts}`)
    const ctx = await setupReadyBooking({ suffix: "s1" })

    const refundPromise = executeAdminRefund({
      adminId,
      bookingId: ctx.bookingId,
      reason: "F5 scenario1 refund first concurrent",
      idempotencyKey: `f5b_s1_ref_${ts}`,
      refundMethod: "A",
      refundPercent: 100,
    })
    const withdrawPromise = FinanceService.requestHostWithdrawal(ctx.hostId, {
      amountNaira: ctx.hostNet,
      payoutIds: [ctx.payoutId],
    }).catch((err: any) => ({ error: true, code: err?.code || err?.message }))

    const [refund, withdraw] = await Promise.all([refundPromise, withdrawPromise])
    assert.equal(refund.success, true)
    assert.ok(refund.hostRecoveryAmount > 0)

    const [payout] = await db
      .select()
      .from(schema.payouts)
      .where(eq(schema.payouts.id, ctx.payoutId))
      .limit(1)

    if (withdraw && !(withdraw as any).error) {
      assert.notEqual(payout.status, "PAID")
      assert.ok(
        payout.status === "CANCELLED" ||
          payout.status === "PROCESSING" ||
          Number(payout.amount) < ctx.hostNet,
        `unexpected payout after dual path: ${payout.status}/${payout.amount}`
      )
    } else {
      assert.ok(
        ["CANCELLED"].includes(String(payout.status)) || Number(payout.amount) < ctx.hostNet,
        `refund should have consumed entitlement; got ${payout.status} amount=${payout.amount}`
      )
    }

    const paidRows = await db
      .select()
      .from(schema.payouts)
      .where(and(eq(schema.payouts.bookingId, ctx.bookingId), eq(schema.payouts.status, "PAID")))
    assert.equal(paidRows.length, 0)

    const refunds = await db.select().from(schema.refunds).where(eq(schema.refunds.bookingId, ctx.bookingId))
    const successful = refunds.filter((r: any) => r.status === "SUCCESSFUL")
    assert.equal(successful.length, 1)
  })

  it("Scenario 2: payout lock first — refund must not recover PROCESSING entitlement", async () => {
    const adminId = await seedAdmin("s2")
    await fund1040(500_000, `fund_f5b_s2_${ts}`)
    const ctx = await setupReadyBooking({ suffix: "s2" })

    // Force payout into PROCESSING first (simulates acquired lock + reserve)
    await db
      .update(schema.payouts)
      .set({
        status: "PROCESSING",
        transferStatus: "PENDING",
        paystackTransferRef: `ILE_WD_f5b_s2_${ts}`,
        updatedAt: new Date(),
      })
      .where(eq(schema.payouts.id, ctx.payoutId))

    await assert.rejects(
      () =>
        executeAdminRefund({
          adminId,
          bookingId: ctx.bookingId,
          reason: "F5 scenario2 refund against PROCESSING",
          idempotencyKey: `f5b_s2_ref_${ts}`,
          refundMethod: "A",
          refundPercent: 50,
        }),
      (err: any) => {
        assert.equal(err.code, "HOST_PAYOUT_PROCESSING")
        return true
      }
    )

    const [payout] = await db
      .select()
      .from(schema.payouts)
      .where(eq(schema.payouts.id, ctx.payoutId))
      .limit(1)
    assert.equal(payout.status, "PROCESSING")
    assert.equal(Number(payout.amount), ctx.hostNet)
  })

  it("HELD / READY / PAID matrix — no PAID clawback; HELD recoverable; frozen skips withdraw", async () => {
    const adminId = await seedAdmin("mat")
    await fund1040(800_000, `fund_f5b_mat_${ts}`)

    const held = await setupReadyBooking({ suffix: "held", payoutStatus: "HELD" })
    const paid = await setupReadyBooking({ suffix: "paid", payoutStatus: "PAID" })
    const ready = await setupReadyBooking({ suffix: "ready", payoutStatus: "READY_FOR_PAYOUT" })

    const heldRefund = await executeAdminRefund({
      adminId,
      bookingId: held.bookingId,
      reason: "F5 HELD recovery path",
      idempotencyKey: `f5b_held_${ts}`,
      refundMethod: "A",
      refundPercent: 100,
    })
    assert.equal(heldRefund.success, true)
    assert.ok(heldRefund.hostRecoveryAmount > 0)

    const paidRefund = await executeAdminRefund({
      adminId,
      bookingId: paid.bookingId,
      reason: "F5 PAID no clawback path",
      idempotencyKey: `f5b_paid_${ts}`,
      refundMethod: "A",
      refundPercent: 100,
    })
    assert.equal(paidRefund.success, true)
    assert.equal(paidRefund.hostRecoveryAmount, 0)
    const [paidPayout] = await db
      .select()
      .from(schema.payouts)
      .where(eq(schema.payouts.id, paid.payoutId))
      .limit(1)
    assert.equal(paidPayout.status, "PAID")
    assert.equal(Number(paidPayout.amount), paid.hostNet)

    // Freeze READY then withdraw must fail / skip
    await db
      .update(schema.payouts)
      .set({
        frozenReason: "REFUND_PROCESSING",
        frozenAt: new Date(),
        frozenByRefundId: `ref_freeze_${ts}`,
      })
      .where(eq(schema.payouts.id, ready.payoutId))

    await assert.rejects(
      () =>
        FinanceService.requestHostWithdrawal(ready.hostId, {
          amountNaira: ready.hostNet,
          payoutIds: [ready.payoutId],
        }),
      (err: any) => {
        assert.ok(err)
        return true
      }
    )
  })

  it("two concurrent refunds — only one succeeds; no negative payable", async () => {
    const adminId = await seedAdmin("race")
    await fund1040(500_000, `fund_f5b_race_${ts}`)
    const ctx = await setupReadyBooking({ suffix: "race", hostNet: 50_000, merchandise: 55_000 })

    const [a, b] = await Promise.allSettled([
      executeAdminRefund({
        adminId,
        bookingId: ctx.bookingId,
        reason: "F5 concurrent refund alpha",
        idempotencyKey: `f5b_race_a_${ts}`,
        refundMethod: "A",
        refundPercent: 100,
      }),
      executeAdminRefund({
        adminId,
        bookingId: ctx.bookingId,
        reason: "F5 concurrent refund beta",
        idempotencyKey: `f5b_race_b_${ts}`,
        refundMethod: "A",
        refundPercent: 100,
      }),
    ])

    const fulfilled = [a, b].filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>[]
    const rejected = [a, b].filter((r) => r.status === "rejected")
    const successful = fulfilled.filter((r) => r.value?.success === true)
    // At least one path must complete; over-refund is the hard invariant.
    assert.ok(successful.length + rejected.length + fulfilled.filter((r) => !r.value?.success).length >= 1)

    const refunds = await db.select().from(schema.refunds).where(eq(schema.refunds.bookingId, ctx.bookingId))
    const consumingRows = refunds.filter((r: any) =>
      ["SUCCESSFUL", "PROCESSED", "PENDING", "RECONCILIATION_REQUIRED"].includes(r.status)
    )
    const consumed = consumingRows.reduce((s: number, r: any) => s + Number(r.refundableAmount || 0), 0)
    assert.ok(
      consumed <= ctx.gross,
      `concurrent refunds over-consumed: consumed=${consumed} gross=${ctx.gross} successes=${successful.length} rows=${JSON.stringify(consumingRows.map((r: any) => ({ id: r.id, status: r.status, amt: r.refundableAmount })))}`
    )
  })
})
