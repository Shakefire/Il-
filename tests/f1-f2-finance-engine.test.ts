/**
 * Focused F1/F2 financial tests — pricing gross-up off, refund A/B/C, policy windows.
 */
import assert from "node:assert/strict"
import { describe, it, before } from "node:test"

process.env.FEE_GROSSUP_DISABLED = "true"
process.env.PAYSTACK_MOCK_TRANSFERS = "true"
process.env.NODE_ENV = "test"

describe("F1 fee path — gross-up disabled", () => {
  it("totalGuestPayment equals merchandise when FEE_GROSSUP_DISABLED", async () => {
    const { calculateFromHostBase, calculatePaystackFee, resolveStayPricing } = await import(
      "../backend/src/modules/pricing/pricing.service"
    )
    const p = calculateFromHostBase(100_000, 1, 0.1)
    assert.equal(p.accommodationSubtotal, 110_000)
    assert.equal(p.hostEarnings, 100_000)
    assert.equal(p.platformCommission, 10_000)
    assert.equal(p.totalGuestPayment, 110_000)
    assert.ok(p.paystackFee > 0)
    assert.equal(p.paystackFee, calculatePaystackFee(110_000))
    assert.equal(p.serviceFee, 0)

    const resolved = resolveStayPricing({
      pricePerNight: 110_000,
      hostBasePrice: 100_000,
      nights: 1,
      commissionRate: 0.1,
    })
    assert.equal(resolved.totalGuestPayment, 110_000)
  })

  it("amountsAssociate accepts merchandise + fees (F0.5 semantics A)", async () => {
    const { amountsAssociate, koboToNairaRounded, koboToNairaFloor, extractPaystackFeesNaira } =
      await import("../backend/src/modules/payments/paystack-fee.util")
    assert.equal(koboToNairaRounded(11_177_665), 111_777)
    // Persist/refundable paid must floor so REF-B kobo ≤ provider transaction amount
    assert.equal(koboToNairaFloor(11_177_665), 111_776)
    const extracted = extractPaystackFeesNaira({ amount: 11_177_665, fees: 177_665 })
    assert.equal(extracted.paidAmountNaira, 111_776)
    assert.equal(extracted.gatewayFeesNaira, 1_776)
    assert.ok(extracted.paidAmountNaira * 100 <= 11_177_665)
    const ok = amountsAssociate({
      paidAmountNaira: extracted.paidAmountNaira,
      merchandiseNaira: 110_000,
      gatewayFeesNaira: extracted.gatewayFeesNaira,
      bookingTotalAmount: 110_000,
    })
    assert.equal(ok.ok, true)
  })
})

describe("F2 refund calculator REF-A/B/C", () => {
  const snap = {
    accommodation: 100_000,
    ileFees: 10_000,
    merchandise: 110_000,
    paystackFee: 1_775,
    grossPaid: 111_775,
  }

  it("REF-A 50% = 55000 excludes Paystack", async () => {
    const { calculateRefundAmount } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const r = calculateRefundAmount({ method: "A", percent: 50, snapshot: snap })
    assert.equal(r.refundAmount, 55_000)
    assert.equal(r.nonRefundableProcessingFee, 1_775)
  })

  it("REF-A 100% = 110000", async () => {
    const { calculateRefundAmount } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const r = calculateRefundAmount({ method: "A", percent: 100, snapshot: snap })
    assert.equal(r.refundAmount, 110_000)
  })

  it("REF-B = full gross 111775", async () => {
    const { calculateRefundAmount } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const r = calculateRefundAmount({ method: "B", snapshot: snap })
    assert.equal(r.refundAmount, 111_775)
    assert.equal(r.nonRefundableProcessingFee, 0)
  })

  it("REF-C 50% = 50000 accommodation only", async () => {
    const { calculateRefundAmount } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const r = calculateRefundAmount({ method: "C", percent: 50, snapshot: snap })
    assert.equal(r.refundAmount, 50_000)
  })

  it("FLEXIBLE policy windows", async () => {
    const { resolveCancellationPercent } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const checkIn = new Date("2026-12-10T00:00:00")
    const far = resolveCancellationPercent({
      policyName: "FLEXIBLE_48H",
      cancelledAt: new Date(checkIn.getTime() - 49 * 3600 * 1000),
      checkInDate: checkIn,
    })
    assert.equal(far.percent, 100)
    const near = resolveCancellationPercent({
      policyName: "FLEXIBLE_48H",
      cancelledAt: new Date(checkIn.getTime() - 47 * 3600 * 1000),
      checkInDate: checkIn,
    })
    assert.equal(near.percent, 50)
    const exact = resolveCancellationPercent({
      policyName: "FLEXIBLE_48H",
      cancelledAt: new Date(checkIn.getTime() - 48 * 3600 * 1000),
      checkInDate: checkIn,
    })
    assert.equal(exact.percent, 50)
  })

  it("MODERATE and STRICT boundaries", async () => {
    const { resolveCancellationPercent } = await import(
      "../backend/src/modules/finance/refund-calculator.service"
    )
    const checkIn = new Date("2026-12-20T00:00:00")
    assert.equal(
      resolveCancellationPercent({
        policyName: "MODERATE_5D",
        cancelledAt: new Date(checkIn.getTime() - 6 * 24 * 3600 * 1000),
        checkInDate: checkIn,
      }).percent,
      100
    )
    assert.equal(
      resolveCancellationPercent({
        policyName: "MODERATE_5D",
        cancelledAt: new Date(checkIn.getTime() - 3 * 24 * 3600 * 1000),
        checkInDate: checkIn,
      }).percent,
      50
    )
    assert.equal(
      resolveCancellationPercent({
        policyName: "MODERATE_5D",
        cancelledAt: new Date(checkIn.getTime() - 1 * 24 * 3600 * 1000),
        checkInDate: checkIn,
      }).percent,
      0
    )
    assert.equal(
      resolveCancellationPercent({
        policyName: "STRICT",
        cancelledAt: new Date(checkIn.getTime() - 8 * 24 * 3600 * 1000),
        checkInDate: checkIn,
      }).percent,
      100
    )
    assert.equal(
      resolveCancellationPercent({
        policyName: "STRICT",
        cancelledAt: new Date(checkIn.getTime() - 7 * 24 * 3600 * 1000),
        checkInDate: checkIn,
      }).percent,
      0
    )
  })
})

describe("F2 ile-funded slice helper", () => {
  it("limits 1040 to unrecovered after host recovery", async () => {
    const { computeIleFundedSlice } = await import(
      "../backend/src/modules/finance/host-recovery.service"
    )
    const slice = computeIleFundedSlice({
      refundAmount: 55_000,
      method: "A",
      merchandise: 110_000,
      ileFees: 10_000,
      paystackFee: 1_775,
      hostRecovered: 50_000,
    })
    assert.ok(slice <= 5_000)
  })
})
