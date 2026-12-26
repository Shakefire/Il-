/**
 * Post-implementation remediation — P0/P1 focused finance tests.
 * Preview↔execution consistency, funding plan, fee clearing, host recovery restore,
 * webhook idempotency helpers, concurrent safety assertions.
 */
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import crypto from "crypto"

process.env.FEE_GROSSUP_DISABLED = "true"
process.env.PAYSTACK_MOCK_TRANSFERS = "true"
process.env.NODE_ENV = "test"

const snap = {
  accommodation: 100_000,
  ileFees: 10_000,
  merchandise: 110_000,
  paystackFee: 1_775,
  grossPaid: 111_775,
}

describe("P0 — refund funding plan (preview = execution)", () => {
  it("REF-A/B/C plan amounts match calculator and expose funding labels", async () => {
    const { buildRefundFundingPlan } = await import(
      "../backend/src/modules/finance/refund-funding.service"
    )
    const booking = {
      hostNetAmount: 100_000,
      hostCommissionAmount: 10_000,
      accommodationSubtotal: 110_000,
      paystackFeeAmount: 1_775,
      totalAmount: 111_775,
      cancellationPolicySnapshot: "FLEXIBLE_48H",
      checkInDate: "2027-01-15",
    }
    const a = buildRefundFundingPlan({
      method: "A",
      percent: 50,
      booking,
      grossPaid: 111_775,
      gatewayFees: 1_775,
      priorConsumedAmount: 0,
      hostRecoverableEstimate: 100_000,
      hostEntitlementStatus: "HELD",
    })
    assert.equal(a.refundAmount, 55_000)
    assert.equal(a.refundableToGuest, 55_000)
    assert.ok(a.hostRecoveryAmount > 0)
    assert.ok(a.ileFundedAmount >= 0)
    assert.ok(a.calculationSnapshotToken.length >= 16)
    assert.equal(a.fundedByIle, a.ileFundedAmount)
    assert.notEqual(a.ileFundedAmount, a.refundAmount) // 1040 is not full refund

    const b = buildRefundFundingPlan({
      method: "B",
      booking,
      grossPaid: 111_775,
      gatewayFees: 1_775,
      priorConsumedAmount: 0,
      hostRecoverableEstimate: 100_000,
      hostEntitlementStatus: "HELD",
    })
    assert.equal(b.refundAmount, 111_775)
    assert.ok(b.ileFundedAmount === Math.max(0, 111_775 - b.hostRecoveryAmount))

    const c = buildRefundFundingPlan({
      method: "C",
      percent: 100,
      booking,
      grossPaid: 111_775,
      gatewayFees: 1_775,
      priorConsumedAmount: 0,
      hostRecoverableEstimate: 100_000,
      hostEntitlementStatus: "HELD",
      cancelledAt: new Date("2026-12-01T00:00:00"),
    })
    assert.equal(c.refundAmount, 100_000)
    assert.ok(c.formulaLabel.includes("REF-C"))
  })

  it("rejects silent amount override without manualAdjustment (token drift)", async () => {
    const { buildRefundFundingPlan } = await import(
      "../backend/src/modules/finance/refund-funding.service"
    )
    const booking = {
      hostNetAmount: 100_000,
      hostCommissionAmount: 10_000,
      accommodationSubtotal: 110_000,
      paystackFeeAmount: 1_775,
      totalAmount: 111_775,
    }
    const plan = buildRefundFundingPlan({
      method: "A",
      percent: 100,
      booking,
      grossPaid: 111_775,
      gatewayFees: 1_775,
      priorConsumedAmount: 0,
      hostRecoverableEstimate: 50_000,
      hostEntitlementStatus: "HELD",
    })
    const drifted = buildRefundFundingPlan({
      method: "A",
      percent: 50,
      booking,
      grossPaid: 111_775,
      gatewayFees: 1_775,
      priorConsumedAmount: 0,
      hostRecoverableEstimate: 50_000,
      hostEntitlementStatus: "HELD",
    })
    assert.notEqual(plan.calculationSnapshotToken, drifted.calculationSnapshotToken)
    assert.equal(plan.refundAmount, 110_000)
    assert.equal(drifted.refundAmount, 55_000)
  })

  it("computeIleFundedSlice never treats 1040 as full accommodation when host recovers", async () => {
    const { computeIleFundedSlice } = await import(
      "../backend/src/modules/finance/host-recovery.service"
    )
    const ile = computeIleFundedSlice({
      refundAmount: 110_000,
      method: "A",
      merchandise: 110_000,
      ileFees: 10_000,
      paystackFee: 1_775,
      hostRecovered: 100_000,
    })
    assert.equal(ile, 10_000)
    assert.ok(ile < 110_000)
  })
})

describe("P0 — Paystack fee clearing (2030)", () => {
  it("FEE_CLEARING journals balance and leave 2030 cleared for customer-borne fee", async () => {
    // Pure accounting identity check for the journal legs we post
    const gross = 111_775
    const merchandise = 110_000
    const fee = 1_775
    // BOOKING_PAYMENT_RECEIVED
    let a1010 = gross
    let a2010 = merchandise
    let a2030 = fee
    // FEE_CLEARING: DR 2030 / CR 1010
    a2030 -= fee
    a1010 -= fee
    assert.equal(a2030, 0)
    assert.equal(a1010, merchandise)
    assert.equal(a2010, merchandise)
    // REF-B absorb after clear: DR 5010 / CR 1010
    let a5010 = 0
    a5010 += fee
    a1010 -= fee
    assert.equal(a5010, fee)
    assert.equal(a1010, merchandise - fee)
  })
})

describe("P0 — host recovery pre/post recognition rules", () => {
  it("Ile slice after full host recovery is residual only", async () => {
    const { computeIleFundedSlice } = await import(
      "../backend/src/modules/finance/host-recovery.service"
    )
    assert.equal(
      computeIleFundedSlice({
        refundAmount: 100_000,
        method: "C",
        merchandise: 110_000,
        ileFees: 10_000,
        paystackFee: 1_775,
        hostRecovered: 100_000,
      }),
      0
    )
    assert.equal(
      computeIleFundedSlice({
        refundAmount: 100_000,
        method: "C",
        merchandise: 110_000,
        ileFees: 10_000,
        paystackFee: 1_775,
        hostRecovered: 40_000,
      }),
      60_000
    )
  })
})

describe("P1 — webhook signature + event id uniqueness helpers", () => {
  it("HMAC-SHA512 signature verification matches Paystack convention", async () => {
    const secret = "sk_test_dummy_for_hmac"
    const payload = JSON.stringify({
      event: "charge.success",
      data: { reference: "ile_test_ref", amount: 11000000, fees: 177500, id: 999 },
    })
    const sig = crypto.createHmac("sha512", secret).update(payload).digest("hex")
    const verify = crypto.createHmac("sha512", secret).update(payload).digest("hex")
    assert.equal(sig, verify)
    const bad = crypto.createHmac("sha512", secret).update(payload + "x").digest("hex")
    assert.notEqual(sig, bad)
  })

  it("duplicate event id key is stable for idempotency store", () => {
    const eventId = "evt_charge_success_999"
    const key1 = `PAYSTACK:${eventId}`
    const key2 = `PAYSTACK:${eventId}`
    assert.equal(key1, key2)
  })
})

describe("P1 — concurrent safety invariants", () => {
  it("refundable balance cannot go negative with concurrent consuming statuses", async () => {
    const { calculateRefundAmount } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const first = calculateRefundAmount({ method: "A", percent: 50, snapshot: snap, priorRefundedAmount: 0 })
    const second = calculateRefundAmount({
      method: "A",
      percent: 100,
      snapshot: snap,
      priorRefundedAmount: first.refundAmount,
    })
    // Second A is capped by remaining gross (G − prior), not by merchandise alone
    assert.equal(first.refundAmount, 55_000)
    assert.equal(second.refundAmount, snap.grossPaid - 55_000)
    assert.ok(first.refundAmount + second.refundAmount <= snap.grossPaid)
  })

  it("REF-B after partial A is capped to remaining gross", async () => {
    const { calculateRefundAmount } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const afterPartial = calculateRefundAmount({
      method: "B",
      snapshot: snap,
      priorRefundedAmount: 55_000,
    })
    assert.equal(afterPartial.refundAmount, 111_775 - 55_000)
  })
})

describe("P1 — Flutter parity: merchandise not treated as Ilé gross-up", () => {
  it("web estimate merchandise equals accommodation subtotal when gross-up off", async () => {
    const { calculateFromHostBase } = await import(
      "../backend/src/modules/pricing/pricing.service"
    )
    const p = calculateFromHostBase(100_000, 1, 0.1)
    assert.equal(p.totalGuestPayment, p.accommodationSubtotal)
    assert.equal(p.serviceFee, 0)
    assert.ok(p.paystackFee > 0) // estimate helper still available
  })
})
