/**
 * Authoritative host-funded date-based discount pricing.
 * Commission basis: original host-set price; host absorbs 100% of D (see
 * docs/features/HOST_DISCOUNT_SYSTEM_REPORT.md §2.2).
 */
import {
  calculatePaystackFee,
  resolveChargeableTotal,
  resolveStayPricing,
  type PricingBreakdown,
} from "./pricing.service"

export const DISCOUNT_CALC_VERSION = "host-discount-v1"

export type PromotionDiscountType = "PERCENTAGE" | "FIXED_PER_NIGHT"
export type PromotionStatus = "ACTIVE" | "PAUSED" | "DELETED"

export interface PromotionCandidate {
  id: string
  propertyId: string
  hostId: string
  name: string
  discountType: PromotionDiscountType | string
  discountValue: number
  maxDiscountAmount?: number | null
  minimumNights?: number | null
  startDate: string
  endDate: string
  status: PromotionStatus | string
  createdAt: Date | string
}

export interface DiscountMoneyResult {
  /** Pre-discount guest merchandise M */
  originalAccommodationSubtotal: number
  /** Applied discount D (integer Naira) */
  discountAmount: number
  /** Post-discount merchandise M' */
  accommodationSubtotal: number
  /** Pre-discount host entitlement */
  originalHostNetAmount: number
  /** Post-discount host entitlement A' = A − D */
  hostNetAmount: number
  /** Platform commission I (unchanged vs pre-discount) */
  hostCommissionAmount: number
  hostCommissionPct: number
  nights: number
  guestNightlyAccommodationPrice: number
  /** Effective average guest nightly after discount (display) */
  discountedGuestNightly: number
  paystackFee: number
  totalGuestPayment: number
  priceSource: string
  promotion: PromotionCandidate | null
  eligible: boolean
  ineligibilityReason: string | null
  calcVersion: string
  calculatedAt: string
  snapshot: DiscountSnapshotPayload
}

export interface DiscountSnapshotPayload {
  calcVersion: string
  calculatedAt: string
  originalAccommodationSubtotal: number
  discountAmount: number
  accommodationSubtotal: number
  originalHostNetAmount: number
  hostNetAmount: number
  hostCommissionAmount: number
  nights: number
  promotionId: string | null
  promotionName: string | null
  discountType: string | null
  discountValue: number | null
  maxDiscountAmount: number | null
  minimumNights: number | null
  minimumNightsRuleApplied: boolean
  entireStayInRange: boolean
  occupiedNightStart: string
  occupiedNightEnd: string
  formula: string
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const roundNaira = (n: number): number => Math.max(0, Math.round(Number(n) || 0))

export const isValidIsoDate = (value: string): boolean =>
  ISO_DATE.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime())

/** Occupied nights are [checkIn, checkOut) — checkout night is not occupied. */
export const countOccupiedNights = (checkInDate: string, checkOutDate: string): number => {
  const inMs = new Date(`${checkInDate}T00:00:00Z`).getTime()
  const outMs = new Date(`${checkOutDate}T00:00:00Z`).getTime()
  return Math.round((outMs - inMs) / 86400000)
}

/** Last occupied calendar date (checkout − 1 day), ISO YYYY-MM-DD. */
export const lastOccupiedNight = (checkOutDate: string): string => {
  const d = new Date(`${checkOutDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/**
 * Entire stay must fall within promo inclusive dates:
 * checkIn >= start AND lastOccupiedNight <= end.
 */
export const isEntireStayWithinPromotion = (params: {
  checkInDate: string
  checkOutDate: string
  startDate: string
  endDate: string
}): boolean => {
  const lastNight = lastOccupiedNight(params.checkOutDate)
  return params.checkInDate >= params.startDate && lastNight <= params.endDate
}

export const derivePromotionLifecycle = (
  promo: Pick<PromotionCandidate, "status" | "startDate" | "endDate">,
  todayIso: string
): "ACTIVE" | "SCHEDULED" | "EXPIRED" | "PAUSED" | "DELETED" => {
  if (promo.status === "DELETED") return "DELETED"
  if (promo.status === "PAUSED") return "PAUSED"
  if (todayIso < promo.startDate) return "SCHEDULED"
  if (todayIso > promo.endDate) return "EXPIRED"
  return "ACTIVE"
}

export const isPromotionEligibleForStay = (params: {
  promo: PromotionCandidate
  checkInDate: string
  checkOutDate: string
  nights: number
  todayIso?: string
}): { eligible: boolean; reason: string | null } => {
  const { promo, checkInDate, checkOutDate, nights } = params
  if (promo.status !== "ACTIVE") {
    return { eligible: false, reason: "not_active" }
  }
  if (!isEntireStayWithinPromotion({
    checkInDate,
    checkOutDate,
    startDate: promo.startDate,
    endDate: promo.endDate,
  })) {
    return { eligible: false, reason: "stay_not_fully_in_range" }
  }
  const minNights = promo.minimumNights != null ? Number(promo.minimumNights) : null
  if (minNights != null && minNights > 0 && nights < minNights) {
    return { eligible: false, reason: "below_minimum_nights" }
  }
  return { eligible: true, reason: null }
}

/**
 * Latest created_at wins; deterministic secondary by id DESC for ties.
 * Does not use updated_at — edits must not change creation order.
 */
export const selectWinningPromotion = (
  candidates: PromotionCandidate[],
  checkInDate: string,
  checkOutDate: string,
  nights: number
): PromotionCandidate | null => {
  const eligible = candidates.filter((promo) => {
    const result = isPromotionEligibleForStay({ promo, checkInDate, checkOutDate, nights })
    return result.eligible
  })
  if (eligible.length === 0) return null
  eligible.sort((a, b) => {
    const aTime = new Date(a.createdAt).getTime()
    const bTime = new Date(b.createdAt).getTime()
    if (bTime !== aTime) return bTime - aTime
    return String(b.id).localeCompare(String(a.id))
  })
  return eligible[0] || null
}

/**
 * Percentage: D = min(round(B * r/100), C) if C else round(B * r/100)
 * Fixed: D = min(n * f, B, C) if C else min(n * f, B)
 * Then clamp D ≤ hostNet (host-funded; never consume platform commission).
 */
export const computeDiscountAmount = (params: {
  originalMerchandise: number
  hostNetAmount: number
  nights: number
  discountType: PromotionDiscountType | string
  discountValue: number
  maxDiscountAmount?: number | null
}): { discountAmount: number; formula: string } => {
  const B = roundNaira(params.originalMerchandise)
  const hostCap = roundNaira(params.hostNetAmount)
  const nights = Math.max(0, Math.round(params.nights))
  const value = Math.max(0, Math.round(params.discountValue))
  const optionalCap =
    params.maxDiscountAmount != null && params.maxDiscountAmount > 0
      ? roundNaira(params.maxDiscountAmount)
      : null

  let raw = 0
  let formula = ""

  if (params.discountType === "PERCENTAGE") {
    raw = roundNaira((B * value) / 100)
    formula = optionalCap
      ? `min(round(B*${value}/100), cap=${optionalCap}, hostNet=${hostCap})`
      : `min(round(B*${value}/100), hostNet=${hostCap})`
  } else {
    raw = nights * value
    formula = optionalCap
      ? `min(n*f, B, cap=${optionalCap}, hostNet=${hostCap})`
      : `min(n*f, B, hostNet=${hostCap})`
  }

  let D = Math.min(raw, B, hostCap)
  if (optionalCap != null) {
    D = Math.min(D, optionalCap)
  }
  return { discountAmount: roundNaira(D), formula }
}

export const applyHostFundedDiscount = (params: {
  basePricing: PricingBreakdown & { priceSource?: string }
  promotion: PromotionCandidate | null
  checkInDate: string
  checkOutDate: string
}): DiscountMoneyResult => {
  const nights = params.basePricing.numberOfNights
  const originalM = roundNaira(params.basePricing.accommodationSubtotal)
  const originalHost = roundNaira(params.basePricing.hostEarnings)
  const commission = roundNaira(params.basePricing.platformCommission)
  const commissionPct = Math.round((params.basePricing.commissionRate || 0) * 100)
  const calculatedAt = new Date().toISOString()
  const occupiedEnd = lastOccupiedNight(params.checkOutDate)

  if (!params.promotion) {
    const paystackFee = calculatePaystackFee(originalM)
    return {
      originalAccommodationSubtotal: originalM,
      discountAmount: 0,
      accommodationSubtotal: originalM,
      originalHostNetAmount: originalHost,
      hostNetAmount: originalHost,
      hostCommissionAmount: commission,
      hostCommissionPct: commissionPct,
      nights,
      guestNightlyAccommodationPrice: params.basePricing.guestNightlyAccommodationPrice,
      discountedGuestNightly: params.basePricing.guestNightlyAccommodationPrice,
      paystackFee,
      totalGuestPayment: resolveChargeableTotal(originalM, paystackFee),
      priceSource: params.basePricing.priceSource || "HOST_BASE",
      promotion: null,
      eligible: false,
      ineligibilityReason: "no_eligible_promotion",
      calcVersion: DISCOUNT_CALC_VERSION,
      calculatedAt,
      snapshot: {
        calcVersion: DISCOUNT_CALC_VERSION,
        calculatedAt,
        originalAccommodationSubtotal: originalM,
        discountAmount: 0,
        accommodationSubtotal: originalM,
        originalHostNetAmount: originalHost,
        hostNetAmount: originalHost,
        hostCommissionAmount: commission,
        nights,
        promotionId: null,
        promotionName: null,
        discountType: null,
        discountValue: null,
        maxDiscountAmount: null,
        minimumNights: null,
        minimumNightsRuleApplied: false,
        entireStayInRange: false,
        occupiedNightStart: params.checkInDate,
        occupiedNightEnd: occupiedEnd,
        formula: "none",
      },
    }
  }

  const { discountAmount, formula } = computeDiscountAmount({
    originalMerchandise: originalM,
    hostNetAmount: originalHost,
    nights,
    discountType: params.promotion.discountType,
    discountValue: params.promotion.discountValue,
    maxDiscountAmount: params.promotion.maxDiscountAmount,
  })

  const discountedM = roundNaira(originalM - discountAmount)
  const hostNet = roundNaira(originalHost - discountAmount)
  const paystackFee = calculatePaystackFee(discountedM)
  const discountedNightly =
    nights > 0 ? Math.round(discountedM / nights) : params.basePricing.guestNightlyAccommodationPrice
  const minNights = params.promotion.minimumNights != null ? Number(params.promotion.minimumNights) : null

  return {
    originalAccommodationSubtotal: originalM,
    discountAmount,
    accommodationSubtotal: discountedM,
    originalHostNetAmount: originalHost,
    hostNetAmount: hostNet,
    hostCommissionAmount: commission,
    hostCommissionPct: commissionPct,
    nights,
    guestNightlyAccommodationPrice: params.basePricing.guestNightlyAccommodationPrice,
    discountedGuestNightly: discountedNightly,
    paystackFee,
    totalGuestPayment: resolveChargeableTotal(discountedM, paystackFee),
    priceSource: params.basePricing.priceSource || "HOST_BASE",
    promotion: params.promotion,
    eligible: true,
    ineligibilityReason: null,
    calcVersion: DISCOUNT_CALC_VERSION,
    calculatedAt,
    snapshot: {
      calcVersion: DISCOUNT_CALC_VERSION,
      calculatedAt,
      originalAccommodationSubtotal: originalM,
      discountAmount,
      accommodationSubtotal: discountedM,
      originalHostNetAmount: originalHost,
      hostNetAmount: hostNet,
      hostCommissionAmount: commission,
      nights,
      promotionId: params.promotion.id,
      promotionName: params.promotion.name,
      discountType: String(params.promotion.discountType),
      discountValue: Number(params.promotion.discountValue),
      maxDiscountAmount:
        params.promotion.maxDiscountAmount != null
          ? Number(params.promotion.maxDiscountAmount)
          : null,
      minimumNights: minNights,
      minimumNightsRuleApplied: minNights != null && minNights > 0,
      entireStayInRange: true,
      occupiedNightStart: params.checkInDate,
      occupiedNightEnd: occupiedEnd,
      formula,
    },
  }
}

export const resolveStayPricingWithDiscount = (input: {
  pricePerNight: number
  hostBasePrice?: number | null
  nights: number
  commissionRate: number
  checkInDate: string
  checkOutDate: string
  promotions: PromotionCandidate[]
}): DiscountMoneyResult => {
  const base = resolveStayPricing({
    pricePerNight: input.pricePerNight,
    hostBasePrice: input.hostBasePrice,
    nights: input.nights,
    commissionRate: input.commissionRate,
  })
  const winner = selectWinningPromotion(
    input.promotions,
    input.checkInDate,
    input.checkOutDate,
    input.nights
  )
  return applyHostFundedDiscount({
    basePricing: base,
    promotion: winner,
    checkInDate: input.checkInDate,
    checkOutDate: input.checkOutDate,
  })
}
