import crypto from "crypto"
import { and, desc, eq, ne, sql } from "drizzle-orm"
import { z } from "zod"
import { getDb, schema } from "../../db/client"
import {
  derivePromotionLifecycle,
  isValidIsoDate,
  resolveStayPricingWithDiscount,
  type PromotionCandidate,
} from "../pricing/discount-pricing.service"
import { getPlatformCommissionRate } from "../pricing/pricing.service"

const PromotionCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  discountType: z.enum(["PERCENTAGE", "FIXED_PER_NIGHT"]),
  discountValue: z.number().int().positive(),
  maxDiscountAmount: z.number().int().positive().nullable().optional(),
  minimumNights: z.number().int().min(1).nullable().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

const PromotionUpdateSchema = PromotionCreateSchema.partial().extend({
  status: z.enum(["ACTIVE", "PAUSED"]).optional(),
})

const todayIsoUtc = (): string => new Date().toISOString().slice(0, 10)

const assertOwnership = async (userId: string, propertyId: string) => {
  const db = getDb()
  const [property] = await db
    .select({
      id: schema.properties.id,
      hostId: schema.properties.hostId,
      title: schema.properties.title,
      pricePerNight: schema.properties.pricePerNight,
      hostBasePrice: schema.properties.hostBasePrice,
      currency: schema.properties.currency,
    })
    .from(schema.properties)
    .where(eq(schema.properties.id, propertyId))
    .limit(1)
  if (!property || property.hostId !== userId) {
    const err: any = new Error("Property not found.")
    err.statusCode = 404
    throw err
  }
  return property
}

const validatePromoPayload = (data: z.infer<typeof PromotionCreateSchema>) => {
  if (!isValidIsoDate(data.startDate) || !isValidIsoDate(data.endDate)) {
    const err: any = new Error("Invalid start or end date.")
    err.statusCode = 400
    throw err
  }
  if (data.startDate > data.endDate) {
    const err: any = new Error("Start date must be on or before end date.")
    err.statusCode = 400
    throw err
  }
  if (data.discountType === "PERCENTAGE" && (data.discountValue < 1 || data.discountValue > 100)) {
    const err: any = new Error("Percentage discount must be between 1 and 100.")
    err.statusCode = 400
    throw err
  }
}

const toCandidate = (row: typeof schema.propertyPromotions.$inferSelect): PromotionCandidate => ({
  id: row.id,
  propertyId: row.propertyId,
  hostId: row.hostId,
  name: row.name,
  discountType: row.discountType,
  discountValue: row.discountValue,
  maxDiscountAmount: row.maxDiscountAmount,
  minimumNights: row.minimumNights,
  startDate: row.startDate,
  endDate: row.endDate,
  status: row.status,
  createdAt: row.createdAt,
})

const enrichPromotion = (row: typeof schema.propertyPromotions.$inferSelect) => {
  const today = todayIsoUtc()
  const lifecycle = derivePromotionLifecycle(row, today)
  return {
    ...row,
    lifecycle,
    isEditable: row.status !== "DELETED",
  }
}

export const promotionsService = {
  async listForProperty(userId: string, propertyId: string) {
    await assertOwnership(userId, propertyId)
    const db = getDb()
    const rows = await db
      .select()
      .from(schema.propertyPromotions)
      .where(
        and(
          eq(schema.propertyPromotions.propertyId, propertyId),
          ne(schema.propertyPromotions.status, "DELETED")
        )
      )
      .orderBy(desc(schema.propertyPromotions.createdAt))
    return {
      propertyId,
      promotions: rows.map(enrichPromotion),
      today: todayIsoUtc(),
    }
  },

  async create(userId: string, propertyId: string, body: unknown) {
    const property = await assertOwnership(userId, propertyId)
    const parsed = PromotionCreateSchema.parse(body)
    validatePromoPayload(parsed)
    const db = getDb()
    const id = `promo_${crypto.randomUUID()}`
    const now = new Date()
    const [row] = await db
      .insert(schema.propertyPromotions)
      .values({
        id,
        propertyId: property.id,
        hostId: userId,
        name: parsed.name,
        discountType: parsed.discountType,
        discountValue: parsed.discountValue,
        maxDiscountAmount: parsed.maxDiscountAmount ?? null,
        minimumNights: parsed.minimumNights ?? null,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    return enrichPromotion(row)
  },

  async update(userId: string, propertyId: string, promotionId: string, body: unknown) {
    await assertOwnership(userId, propertyId)
    const parsed = PromotionUpdateSchema.parse(body)
    if (parsed.startDate || parsed.endDate || parsed.discountType || parsed.discountValue) {
      // Validate merged shape below after load
    }
    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.propertyPromotions)
      .where(
        and(
          eq(schema.propertyPromotions.id, promotionId),
          eq(schema.propertyPromotions.propertyId, propertyId),
          ne(schema.propertyPromotions.status, "DELETED")
        )
      )
      .limit(1)
    if (!existing) {
      const err: any = new Error("Promotion not found.")
      err.statusCode = 404
      throw err
    }
    const merged = {
      name: parsed.name ?? existing.name,
      discountType: (parsed.discountType ?? existing.discountType) as "PERCENTAGE" | "FIXED_PER_NIGHT",
      discountValue: parsed.discountValue ?? existing.discountValue,
      maxDiscountAmount:
        parsed.maxDiscountAmount !== undefined
          ? parsed.maxDiscountAmount
          : existing.maxDiscountAmount,
      minimumNights:
        parsed.minimumNights !== undefined ? parsed.minimumNights : existing.minimumNights,
      startDate: parsed.startDate ?? existing.startDate,
      endDate: parsed.endDate ?? existing.endDate,
    }
    validatePromoPayload(merged)
    // createdAt intentionally never updated — preserves win-order
    const [row] = await db
      .update(schema.propertyPromotions)
      .set({
        name: merged.name,
        discountType: merged.discountType,
        discountValue: merged.discountValue,
        maxDiscountAmount: merged.maxDiscountAmount ?? null,
        minimumNights: merged.minimumNights ?? null,
        startDate: merged.startDate,
        endDate: merged.endDate,
        status: parsed.status ?? existing.status,
        updatedAt: new Date(),
      })
      .where(eq(schema.propertyPromotions.id, promotionId))
      .returning()
    return enrichPromotion(row)
  },

  async setStatus(
    userId: string,
    propertyId: string,
    promotionId: string,
    status: "ACTIVE" | "PAUSED" | "DELETED"
  ) {
    await assertOwnership(userId, propertyId)
    const db = getDb()
    const [existing] = await db
      .select()
      .from(schema.propertyPromotions)
      .where(
        and(
          eq(schema.propertyPromotions.id, promotionId),
          eq(schema.propertyPromotions.propertyId, propertyId)
        )
      )
      .limit(1)
    if (!existing || existing.status === "DELETED") {
      const err: any = new Error("Promotion not found.")
      err.statusCode = 404
      throw err
    }
    const [row] = await db
      .update(schema.propertyPromotions)
      .set({ status, updatedAt: new Date() })
      .where(eq(schema.propertyPromotions.id, promotionId))
      .returning()
    return enrichPromotion(row)
  },

  async preview(
    userId: string,
    propertyId: string,
    input: {
      checkInDate: string
      checkOutDate: string
      promotionId?: string
      draft?: z.infer<typeof PromotionCreateSchema>
    }
  ) {
    const property = await assertOwnership(userId, propertyId)
    if (!isValidIsoDate(input.checkInDate) || !isValidIsoDate(input.checkOutDate)) {
      const err: any = new Error("Invalid dates.")
      err.statusCode = 400
      throw err
    }
    if (input.checkOutDate <= input.checkInDate) {
      const err: any = new Error("Check-out must be after check-in.")
      err.statusCode = 400
      throw err
    }
    const nights = Math.round(
      (new Date(`${input.checkOutDate}T00:00:00Z`).getTime() -
        new Date(`${input.checkInDate}T00:00:00Z`).getTime()) /
        86400000
    )
    const commissionRate = await getPlatformCommissionRate()
    const db = getDb()
    let promotions: PromotionCandidate[] = []

    if (input.draft) {
      validatePromoPayload(input.draft)
      promotions = [
        {
          id: "draft_preview",
          propertyId,
          hostId: userId,
          name: input.draft.name,
          discountType: input.draft.discountType,
          discountValue: input.draft.discountValue,
          maxDiscountAmount: input.draft.maxDiscountAmount ?? null,
          minimumNights: input.draft.minimumNights ?? null,
          startDate: input.draft.startDate,
          endDate: input.draft.endDate,
          status: "ACTIVE",
          createdAt: new Date(),
        },
      ]
    } else {
      const rows = await db
        .select()
        .from(schema.propertyPromotions)
        .where(
          and(
            eq(schema.propertyPromotions.propertyId, propertyId),
            eq(schema.propertyPromotions.status, "ACTIVE")
          )
        )
      promotions = rows.map(toCandidate)
      if (input.promotionId) {
        promotions = promotions.filter((p) => p.id === input.promotionId)
      }
    }

    const priced = resolveStayPricingWithDiscount({
      pricePerNight: property.pricePerNight,
      hostBasePrice: property.hostBasePrice,
      nights,
      commissionRate,
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      promotions,
    })

    return {
      propertyId,
      checkInDate: input.checkInDate,
      checkOutDate: input.checkOutDate,
      nights,
      originalAccommodationSubtotal: priced.originalAccommodationSubtotal,
      discountAmount: priced.discountAmount,
      discountedAccommodationSubtotal: priced.accommodationSubtotal,
      savings: priced.discountAmount,
      hostNetAmount: priced.hostNetAmount,
      hostCommissionAmount: priced.hostCommissionAmount,
      eligible: priced.eligible,
      promotion: priced.promotion
        ? {
            id: priced.promotion.id,
            name: priced.promotion.name,
            discountType: priced.promotion.discountType,
            discountValue: priced.promotion.discountValue,
          }
        : null,
      ineligibilityReason: priced.ineligibilityReason,
      calcVersion: priced.calcVersion,
    }
  },

  /** Active promotions for a property (public quote / booking path). */
  async listActiveCandidates(propertyId: string): Promise<PromotionCandidate[]> {
    const db = getDb()
    const rows = await db
      .select()
      .from(schema.propertyPromotions)
      .where(
        and(
          eq(schema.propertyPromotions.propertyId, propertyId),
          eq(schema.propertyPromotions.status, "ACTIVE")
        )
      )
      .orderBy(desc(schema.propertyPromotions.createdAt))
    return rows.map(toCandidate)
  },

  /** Admin read — promotions for a property including paused (not soft-deleted noise unless requested). */
  async adminListForProperty(propertyId: string, includeDeleted = false) {
    const db = getDb()
    const rows = await db
      .select()
      .from(schema.propertyPromotions)
      .where(
        and(
          eq(schema.propertyPromotions.propertyId, propertyId),
          includeDeleted ? sql`true` : ne(schema.propertyPromotions.status, "DELETED")
        )
      )
      .orderBy(desc(schema.propertyPromotions.createdAt))
    return rows.map(enrichPromotion)
  },
}
