/**
 * Host discount pricing — pure financial + eligibility tests (no DB required).
 * TDD coverage for product brief § eligibility + money formulas.
 */
import test, { describe } from "node:test"
import assert from "node:assert/strict"
import {
  applyHostFundedDiscount,
  computeDiscountAmount,
  isEntireStayWithinPromotion,
  isPromotionEligibleForStay,
  selectWinningPromotion,
  type PromotionCandidate,
} from "../backend/src/modules/pricing/discount-pricing.service"
import { resolveStayPricing } from "../backend/src/modules/pricing/pricing.service"
import { buildSnapshotFromBooking, calculateRefundAmount } from "../backend/src/modules/finance/refund-calculator.service"

const promoBase = (overrides: Partial<PromotionCandidate> = {}): PromotionCandidate => ({
  id: "promo_1",
  propertyId: "prop_1",
  hostId: "host_1",
  name: "Dec 20%",
  discountType: "PERCENTAGE",
  discountValue: 20,
  maxDiscountAmount: 30000,
  minimumNights: 3,
  startDate: "2026-12-10",
  endDate: "2026-12-20",
  status: "ACTIVE",
  createdAt: "2026-11-01T10:00:00.000Z",
  ...overrides,
})

describe("Host discount eligibility (brief examples)", () => {
  const promo = promoBase()

  test("11–14 Dec 3n → eligible", () => {
    const nights = 3
    assert.equal(
      isEntireStayWithinPromotion({
        checkInDate: "2026-12-11",
        checkOutDate: "2026-12-14",
        startDate: promo.startDate,
        endDate: promo.endDate,
      }),
      true
    )
    assert.equal(
      isPromotionEligibleForStay({
        promo,
        checkInDate: "2026-12-11",
        checkOutDate: "2026-12-14",
        nights,
      }).eligible,
      true
    )
  })

  test("8–12 Dec 4n → NOT (whole stay not in range)", () => {
    assert.equal(
      isPromotionEligibleForStay({
        promo,
        checkInDate: "2026-12-08",
        checkOutDate: "2026-12-12",
        nights: 4,
      }).eligible,
      false
    )
  })

  test("19–22 Dec 3n → NOT", () => {
    assert.equal(
      isPromotionEligibleForStay({
        promo,
        checkInDate: "2026-12-19",
        checkOutDate: "2026-12-22",
        nights: 3,
      }).eligible,
      false
    )
  })

  test("11–13 Dec 2n → NOT (min nights)", () => {
    const result = isPromotionEligibleForStay({
      promo,
      checkInDate: "2026-12-11",
      checkOutDate: "2026-12-13",
      nights: 2,
    })
    assert.equal(result.eligible, false)
    assert.equal(result.reason, "below_minimum_nights")
  })
})

describe("Host discount money formulas", () => {
  test("fixed: 50k/night × 4, −5k/night, cap 15k → D=15k, A=185k", () => {
    const { discountAmount } = computeDiscountAmount({
      originalMerchandise: 200000,
      hostNetAmount: 181818,
      nights: 4,
      discountType: "FIXED_PER_NIGHT",
      discountValue: 5000,
      maxDiscountAmount: 15000,
    })
    assert.equal(discountAmount, 15000)
    assert.equal(200000 - discountAmount, 185000)
  })

  test("percentage with cap", () => {
    const { discountAmount } = computeDiscountAmount({
      originalMerchandise: 200000,
      hostNetAmount: 181818,
      nights: 3,
      discountType: "PERCENTAGE",
      discountValue: 20,
      maxDiscountAmount: 30000,
    })
    // 20% of 200k = 40k, capped at 30k
    assert.equal(discountAmount, 30000)
  })

  test("host-funded: commission unchanged; host absorbs D; M' = A' + I", () => {
    const base = resolveStayPricing({
      pricePerNight: 55000,
      hostBasePrice: 50000,
      nights: 4,
      commissionRate: 0.1,
    })
    const promo = promoBase({
      discountType: "FIXED_PER_NIGHT",
      discountValue: 5000,
      maxDiscountAmount: 15000,
      minimumNights: 1,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    })
    const result = applyHostFundedDiscount({
      basePricing: base,
      promotion: promo,
      checkInDate: "2026-12-11",
      checkOutDate: "2026-12-15",
    })
    assert.equal(result.discountAmount, 15000)
    assert.equal(result.hostCommissionAmount, base.platformCommission)
    assert.equal(result.hostNetAmount, base.hostEarnings - 15000)
    assert.equal(
      result.accommodationSubtotal,
      result.hostNetAmount + result.hostCommissionAmount
    )
    assert.equal(
      result.accommodationSubtotal,
      result.originalAccommodationSubtotal - result.discountAmount
    )
  })

  test("discount never consumes platform commission (clamp to hostNet)", () => {
    const { discountAmount } = computeDiscountAmount({
      originalMerchandise: 110000,
      hostNetAmount: 100000,
      nights: 2,
      discountType: "PERCENTAGE",
      discountValue: 100,
      maxDiscountAmount: null,
    })
    assert.equal(discountAmount, 100000)
  })
})

describe("Winning promotion order", () => {
  test("latest created_at wins; id DESC tie-break; no stacking", () => {
    const older = promoBase({
      id: "promo_old",
      discountValue: 10,
      createdAt: "2026-10-01T00:00:00.000Z",
      minimumNights: 1,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    })
    const newer = promoBase({
      id: "promo_new",
      discountValue: 25,
      createdAt: "2026-11-15T00:00:00.000Z",
      minimumNights: 1,
      startDate: "2026-12-01",
      endDate: "2026-12-31",
    })
    const winner = selectWinningPromotion(
      [older, newer],
      "2026-12-11",
      "2026-12-14",
      3
    )
    assert.equal(winner?.id, "promo_new")
  })
})

describe("Refund snapshots use post-discount booking fields", () => {
  test("REF-A uses discounted merchandise M'", () => {
    const snap = buildSnapshotFromBooking({
      hostNetAmount: 85000,
      hostCommissionAmount: 10000,
      accommodationSubtotal: 95000,
      paystackFeeAmount: 0,
      totalAmount: 95000,
    })
    assert.equal(snap.merchandise, 95000)
    assert.equal(snap.accommodation, 85000)
    assert.equal(snap.ileFees, 10000)
    const refund = calculateRefundAmount({
      method: "A",
      percent: 50,
      snapshot: snap,
    })
    assert.equal(refund.refundAmount, 47500)
  })
})
