import { z } from "zod";
import { eq, and, or, like, gt, lt, lte, gte, desc, sql, inArray, isNull } from "drizzle-orm";
import crypto from "crypto";
import { getDb, schema } from "../../db/client";
import {
  BOOKING_STATUS,
  ACTIVE_HOLD_STATUSES,
  AVAILABILITY_BLOCK_TYPE,
  HOST_RESPONSE,
  CANCELLATION_REASON,
  HOST_RESPONSE_WINDOW_SECONDS,
  PAYMENT_WINDOW_MINUTES,
  DEFAULT_HOST_PAYOUT_PCT,
} from "../../config/constants";
import { parsePagination, paginatedResponse } from "../../lib/pagination";
import { getPlatformCommissionRate, resolveStayPricing } from "../pricing/pricing.service";
import { resolveStayPricingWithDiscount } from "../pricing/discount-pricing.service";
import { promotionsService } from "../promotions/promotions.service";
import { proposeRefundForGuestCancel } from "../finance/refund-calculator.service";
import {
  bookingInitiatedEmail,
  bookingCancelledEmail,
  hostUpcomingArrivalEmail,
  guestHostWindowExpiredEmail,
  guestPaymentWindowExpiredEmail,
  hostBookingRequestEmail,
  guestHostAcceptedEmail,
  guestHostDeclinedEmail,
} from "../notifications/notifications.service";
import {
  dispatchLifecycleEmail,
  LIFECYCLE_EMAIL_EVENT,
} from "../notifications/lifecycle-notify";
import { notifyLifecycleEvent, notifyUserEvent } from "../notifications/orchestrator";
import { inboxService } from "../notifications/inbox.service";
import { remindersService } from "../notifications/reminders.service";
import {
  formatCatalogueDate,
  renderCatalogue,
} from "../notifications/catalogue";
import { recordBookingAudit } from "../../lib/booking-audit";
import { inboxDeepLinkForGuestTrip } from "../../lib/deep-links";

/** Fire-and-forget reminder sync — never throws into booking mutations. */
const syncBookingRemindersSafe = (booking: {
  id: string
  guestId?: string | null
  hostId?: string | null
  status: string
  checkInDate?: Date | string | null
  checkOutDate?: Date | string | null
  checkIn?: Date | string | null
  checkOut?: Date | string | null
  paymentDeadlineAt?: Date | string | null
  hostDecisionDeadlineAt?: Date | string | null
  propertyTitle?: string | null
}, hostIdFallback?: string | null, propertyTitle?: string | null) => {
  if (!booking.guestId) {
    console.warn(`[Reminders] skip sync for booking ${booking.id}: missing guestId`)
    return
  }
  void remindersService
    .syncBookingReminders({
      id: booking.id,
      guestId: booking.guestId,
      hostId: booking.hostId || hostIdFallback || "",
      status: booking.status,
      checkIn: booking.checkIn || booking.checkInDate || new Date(),
      checkOut: booking.checkOut || booking.checkOutDate || new Date(),
      paymentDeadlineAt: booking.paymentDeadlineAt,
      hostDecisionDeadlineAt: booking.hostDecisionDeadlineAt,
      propertyTitle: booking.propertyTitle || propertyTitle,
    })
    .catch((err) =>
      console.warn(`[Reminders] sync failed for booking ${booking.id}:`, err)
    )
}
import { redactBookingFinance, presentGuestCreateResult } from "../../lib/guest-finance-redaction";
import { getStayDetails } from "./stay-details";

export { presentGuestCreateResult };

const isActiveHoldStatus = (status: string | null | undefined): boolean =>
  !!status && (ACTIVE_HOLD_STATUSES as readonly string[]).includes(status);

/**
 * Full booking payload for the guest, host, admin, or access-token holder.
 * An email match may see status only — never the access token, phone, or email.
 */
export function authorizeBookingView(
  result: { booking: any; property: any; recovery?: any },
  viewer: { userId?: string | null; role?: string | null; accessToken?: string | null; email?: string | null }
) {
  const booking = result.booking;
  const hostId = result.property?.hostId;
  const tokenOk = !!viewer.accessToken && viewer.accessToken === booking.accessToken;
  const guestOk = !!viewer.userId && !!booking.guestId && viewer.userId === booking.guestId;
  const hostOk = !!viewer.userId && !!hostId && viewer.userId === hostId;
  const adminOk = viewer.role === "admin";
  const emailOk =
    !!viewer.email &&
    !!booking.guestEmail &&
    viewer.email.toLowerCase().trim() === String(booking.guestEmail).toLowerCase().trim();

  if (!tokenOk && !guestOk && !hostOk && !adminOk && !emailOk) {
    const err: any = new Error(
      "Unauthorized access to booking details. Please log in or provide a valid access token."
    );
    err.statusCode = 403;
    throw err;
  }

  const full = tokenOk || guestOk || adminOk;
  const audience = adminOk ? "admin" : hostOk && !guestOk ? "host" : "guest";
  let safeBooking = redactBookingFinance({ ...booking }, audience);
  if (!full) {
    delete safeBooking.accessToken;
    delete safeBooking.guestPhone;
    delete safeBooking.guestEmail;
    delete safeBooking.guestId;
  } else if (hostOk && !guestOk && !adminOk && !tokenOk) {
    delete safeBooking.accessToken;
  }
  return { ...result, booking: safeBooking };
}

const CreateBookingSchema = z.object({
  propertyId: z.string().min(1, "Property ID is required"),
  guestFirstName: z.string().min(1, "First name is required"),
  guestLastName: z.string().min(1, "Last name is required"),
  guestEmail: z.string().email("Valid email required"),
  guestPhone: z.string().min(6, "Valid phone number required"),
  guestCount: z.number().int().min(1, "At least 1 guest required"),
  checkInDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").optional(),
  checkOutDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD").optional(),
  specialRequests: z.string().optional(),
  clientSubmittedTotal: z.number().optional(),
}).refine((data) => data.checkInDate || data.startDate, {
  message: "Check-in date is required",
}).refine((data) => data.checkOutDate || data.endDate, {
  message: "Check-out date is required",
});

export const bookingsService = {
  /**
   * Create a booking with atomic PostgreSQL transaction protection
   * guaranteeing zero double-bookings or race conditions.
   */
  async createBooking(data: any, session?: any) {
    const parsed = CreateBookingSchema.parse(data);
    const inDateStr = (parsed.checkInDate || parsed.startDate)!;
    const outDateStr = (parsed.checkOutDate || parsed.endDate)!;
    const checkIn = new Date(inDateStr + "T00:00:00Z");
    const checkOut = new Date(outDateStr + "T00:00:00Z");

    // 1. Validate dates
    if (isNaN(checkIn.getTime()) || isNaN(checkOut.getTime())) {
      const err: any = new Error("Invalid check-in or check-out date format.");
      err.statusCode = 400;
      throw err;
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    if (checkIn < today) {
      const err: any = new Error("Check-in date cannot be in the past.");
      err.statusCode = 400;
      throw err;
    }

    if (checkOut <= checkIn) {
      const err: any = new Error("Check-out date must be after check-in date.");
      err.statusCode = 400;
      throw err;
    }

    const db = getDb();

    // 2. Execute within an atomic PostgreSQL transaction
    return await db.transaction(async (tx) => {
      // A. Verify property is bookable & published.
      // Row-lock the property so overlapping concurrent creates serialize
      // before availability conflict checks (Phase 8 concurrency integrity).
      const normalizedPropId = parsed.propertyId.replace("prop-", "prop_");
      const [property] = await tx
        .select()
        .from(schema.properties)
        .where(
          and(
            or(
              eq(schema.properties.id, parsed.propertyId),
              eq(schema.properties.slug, parsed.propertyId),
              sql`LOWER(${schema.properties.slug}) = LOWER(${parsed.propertyId})`,
              like(schema.properties.id, `%${normalizedPropId}%`),
              like(schema.properties.id, `%${parsed.propertyId}%`)
            ),
            eq(schema.properties.status, "PUBLISHED"),
            sql`(${schema.properties.moderationStatus} IS NULL OR ${schema.properties.moderationStatus} != 'SUSPENDED')`
          )
        )
        .limit(1)
        .for("update");

      if (!property) {
        const err: any = new Error("Property not found or not published.");
        err.statusCode = 404;
        throw err;
      }

      // B. Guest capacity verification
      if (parsed.guestCount > property.maxGuests) {
        const err: any = new Error(
          `Guest count (${parsed.guestCount}) exceeds property maximum of ${property.maxGuests}.`
        );
        err.statusCode = 400;
        throw err;
      }

      // C. Minimum stay verification
      const nights = Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24));
      const minNights = property.minimumNights || 1;
      if (nights < minNights) {
        const err: any = new Error(
          `Minimum stay for this property is ${minNights} night${minNights > 1 ? "s" : ""}.`
        );
        err.statusCode = 400;
        throw err;
      }

      // D. Double-booking concurrency (Option A): count PENDING_HOST + PAYMENT_PENDING + CONFIRMED + manual blocks
      const potentialConflicts = await tx
        .select()
        .from(schema.availabilityBlocks)
        .where(
          and(
            eq(schema.availabilityBlocks.propertyId, property.id),
            and(
              lt(schema.availabilityBlocks.startDate, outDateStr),
              gt(schema.availabilityBlocks.endDate, inDateStr)
            )
          )
        );

      const nowDate = new Date();
      const activeConflicts: typeof potentialConflicts = [];

      for (const block of potentialConflicts) {
        if (!block.bookingId) {
          activeConflicts.push(block);
          continue;
        }

        const [linkedBooking] = await tx
          .select({
            status: schema.bookings.status,
            createdAt: schema.bookings.createdAt,
            guestEmail: schema.bookings.guestEmail,
            guestId: schema.bookings.guestId,
            hostResponseDeadlineAt: schema.bookings.hostResponseDeadlineAt,
            paymentDeadlineAt: schema.bookings.paymentDeadlineAt,
          })
          .from(schema.bookings)
          .where(eq(schema.bookings.id, block.bookingId))
          .limit(1);

        if (!linkedBooking) {
          await tx.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, block.id));
          continue;
        }

        if (linkedBooking.status === "CANCELLED" || linkedBooking.status === "FAILED") {
          await tx.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, block.id));
          continue;
        }

        const isSameGuest =
          (linkedBooking.guestEmail &&
            linkedBooking.guestEmail.toLowerCase() === parsed.guestEmail.toLowerCase().trim()) ||
          (session?.userId && linkedBooking.guestId === session.userId);

        // Same guest may supersede their own unpaid request / payment hold
        if (
          isSameGuest &&
          (linkedBooking.status === BOOKING_STATUS.PENDING_HOST ||
            linkedBooking.status === BOOKING_STATUS.PAYMENT_PENDING)
        ) {
          await tx
            .update(schema.bookings)
            .set({
              status: BOOKING_STATUS.CANCELLED,
              cancellationReason: CANCELLATION_REASON.SUPERSEDED,
              cancelledAt: nowDate,
              updatedAt: nowDate,
            })
            .where(eq(schema.bookings.id, block.bookingId));
          await tx.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, block.id));
          continue;
        }

        // Absolute-deadline expiry of soft holds (do not wait for cron)
        const hostDeadlinePassed =
          linkedBooking.status === BOOKING_STATUS.PENDING_HOST &&
          linkedBooking.hostResponseDeadlineAt &&
          new Date(linkedBooking.hostResponseDeadlineAt).getTime() <= nowDate.getTime();

        const paymentDeadlinePassed =
          linkedBooking.status === BOOKING_STATUS.PAYMENT_PENDING &&
          linkedBooking.paymentDeadlineAt &&
          new Date(linkedBooking.paymentDeadlineAt).getTime() <= nowDate.getTime();

        if (hostDeadlinePassed || paymentDeadlinePassed) {
          await tx
            .update(schema.bookings)
            .set({
              status: BOOKING_STATUS.CANCELLED,
              cancellationReason: hostDeadlinePassed
                ? CANCELLATION_REASON.HOST_WINDOW_EXPIRED
                : CANCELLATION_REASON.PAYMENT_WINDOW_EXPIRED,
              ...(hostDeadlinePassed ? { hostResponse: HOST_RESPONSE.EXPIRED } : {}),
              cancelledAt: nowDate,
              updatedAt: nowDate,
            })
            .where(
              and(
                eq(schema.bookings.id, block.bookingId),
                eq(
                  schema.bookings.status,
                  hostDeadlinePassed ? BOOKING_STATUS.PENDING_HOST : BOOKING_STATUS.PAYMENT_PENDING
                )
              )
            );
          await tx.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, block.id));
          continue;
        }

        if (isActiveHoldStatus(linkedBooking.status)) {
          activeConflicts.push(block);
        }
      }

      if (activeConflicts.length > 0) {
        const conflictErr: any = new Error("Property is not available for the selected dates.");
        conflictErr.statusCode = 409;
        conflictErr.code = "DATE_CONFLICT";
        throw conflictErr;
      }

      // E. Authoritative server-side pricing + host payout % snapshot
      let commissionPct = 10;
      let hostPayoutPct = DEFAULT_HOST_PAYOUT_PCT;
      try {
        const [settings] = await tx
          .select({
            pct: schema.platformSettings.defaultHostCommissionPct,
            payoutPct: schema.platformSettings.defaultHostPayoutPct,
          })
          .from(schema.platformSettings)
          .where(eq(schema.platformSettings.id, "default"))
          .limit(1);
        if (settings?.pct !== undefined && settings.pct !== null) {
          commissionPct = settings.pct;
        }
        if (settings?.payoutPct !== undefined && settings.payoutPct !== null) {
          hostPayoutPct = Math.min(100, Math.max(1, settings.payoutPct));
        }
      } catch {}

      const promoRows = await tx
        .select()
        .from(schema.propertyPromotions)
        .where(
          and(
            eq(schema.propertyPromotions.propertyId, property.id),
            eq(schema.propertyPromotions.status, "ACTIVE")
          )
        )
      const priced = resolveStayPricingWithDiscount({
        pricePerNight: property.pricePerNight,
        hostBasePrice: property.hostBasePrice,
        nights,
        commissionRate: commissionPct / 100,
        checkInDate: inDateStr,
        checkOutDate: outDateStr,
        promotions: promoRows.map((row) => ({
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
        })),
      })

      const pricePerNight = priced.eligible
        ? priced.discountedGuestNightly
        : priced.guestNightlyAccommodationPrice
      const accommodationSubtotal = priced.accommodationSubtotal
      const paystackFeeEstimate = priced.paystackFee
      // Snapshot fee estimate for display only when gross-up is disabled; actual fee from Paystack verify.
      const paystackFee = priced.totalGuestPayment === priced.accommodationSubtotal ? 0 : priced.paystackFee
      // Phase 2: host entitlement is 100% of (discounted) host share. Commission stays on host-set price.
      const hostNetAmount = priced.hostNetAmount
      const hostCommissionAmount = priced.hostCommissionAmount
      const totalAmount = priced.totalGuestPayment
      const hostResponseDeadlineAt = new Date(nowDate.getTime() + HOST_RESPONSE_WINDOW_SECONDS * 1000);
      let cancellationPolicySnapshot: string | null = null;
      try {
        const ttk =
          typeof property.thingsToKnow === "string"
            ? JSON.parse(property.thingsToKnow as string)
            : property.thingsToKnow;
        cancellationPolicySnapshot =
          (ttk as any)?.cancellationPolicy || (ttk as any)?.cancellation_policy || "FLEXIBLE_48H";
      } catch {
        cancellationPolicySnapshot = "FLEXIBLE_48H";
      }
      void paystackFeeEstimate;

      // Safe preview→book: never silently charge a different merchandise total
      if (
        parsed.clientSubmittedTotal != null &&
        Number.isFinite(parsed.clientSubmittedTotal) &&
        Math.round(Number(parsed.clientSubmittedTotal)) !== accommodationSubtotal
      ) {
        const mismatch: any = new Error(
          "Price changed since your preview. Please review the updated total and try again."
        )
        mismatch.statusCode = 409
        mismatch.code = "PRICE_CHANGED"
        mismatch.serverAccommodationSubtotal = accommodationSubtotal
        mismatch.discountAmount = priced.discountAmount
        throw mismatch
      }

      const bookingId = `book_${crypto.randomUUID()}`;
      const referenceCode = `ILE-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const accessToken = crypto.randomBytes(32).toString("hex");

      // F. Insert booking as PENDING_HOST — no Paystack init
      const [booking] = await tx
        .insert(schema.bookings)
        .values({
          id: bookingId,
          referenceCode,
          propertyId: property.id,
          guestId: session?.userId || null,
          guestFirstName: parsed.guestFirstName.trim(),
          guestLastName: parsed.guestLastName.trim(),
          guestEmail: parsed.guestEmail.toLowerCase().trim(),
          guestPhone: parsed.guestPhone.trim(),
          guestCount: parsed.guestCount,
          checkInDate: inDateStr,
          checkOutDate: outDateStr,
          numberOfNights: nights,
          nightlyPrice: pricePerNight,
          cleaningFee: 0,
          serviceFee: paystackFee,
          totalAmount,
          currency: "NGN",
          accommodationSubtotal,
          hostCommissionPct: commissionPct,
          hostCommissionAmount,
          paystackFeeAmount: paystackFee,
          hostNetAmount,
          hostPayoutPct,
                    cancellationPolicySnapshot,
          checkInTimeSnapshot:
            property.checkInTime ||
            (typeof property.thingsToKnow === "object" && property.thingsToKnow
              ? (property.thingsToKnow as any).checkInAfter
              : null) ||
            "2:00 PM",
          checkOutTimeSnapshot:
            property.checkOutTime ||
            (typeof property.thingsToKnow === "object" && property.thingsToKnow
              ? (property.thingsToKnow as any).checkOutBefore
              : null) ||
            "11:00 AM",
          propertyTypeSnapshot: property.propertyType || null,
          feeGrossupDisabled: totalAmount === accommodationSubtotal ? 1 : 0,
          originalAccommodationSubtotal: priced.originalAccommodationSubtotal,
          discountAmount: priced.discountAmount,
          promotionId: priced.promotion?.id || null,
          promotionName: priced.promotion?.name || null,
          promotionDiscountType: priced.promotion ? String(priced.promotion.discountType) : null,
          promotionDiscountValue: priced.promotion ? Number(priced.promotion.discountValue) : null,
          promotionMaxDiscountAmount:
            priced.promotion?.maxDiscountAmount != null
              ? Number(priced.promotion.maxDiscountAmount)
              : null,
          promotionMinimumNights:
            priced.promotion?.minimumNights != null
              ? Number(priced.promotion.minimumNights)
              : null,
          discountCalcVersion: priced.calcVersion,
          discountAppliedAt: priced.discountAmount > 0 ? nowDate : null,
          discountSnapshotJson: JSON.stringify(priced.snapshot),
          status: BOOKING_STATUS.PENDING_HOST,
          hostResponseDeadlineAt,
          accessToken,
        })
        .returning();

      // G. Soft inventory hold (temporary — NOT a confirmed reservation)
      await tx.insert(schema.availabilityBlocks).values({
        id: `block_${crypto.randomUUID()}`,
        propertyId: property.id,
        bookingId: booking.id,
        startDate: inDateStr,
        endDate: outDateStr,
        type: AVAILABILITY_BLOCK_TYPE.REQUEST_HOLD,
      });

      const enrichedBooking = {
        ...booking,
        bookingStatus: booking.status,
        totalPrice: booking.totalAmount,
        startDate: booking.checkInDate,
        endDate: booking.checkOutDate,
        totalNights: booking.numberOfNights,
      };

      // Guest + host notifications — failures must not roll back booking
      dispatchLifecycleEmail(
        booking.id,
        LIFECYCLE_EMAIL_EVENT.GUEST_REQUEST_SUBMITTED,
        "guest",
        bookingInitiatedEmail({
          guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
          guestEmail: booking.guestEmail,
          propertyTitle: property.title,
          referenceCode: booking.referenceCode,
          checkIn: booking.checkInDate,
          checkOut: booking.checkOutDate,
          totalAmount: booking.totalAmount,
          currency: booking.currency,
          discountAmount: booking.discountAmount || 0,
          originalAccommodationSubtotal: booking.originalAccommodationSubtotal || undefined,
        }),
        {
          userId: booking.guestId || session?.userId || null,
          phone: booking.guestPhone || null,
          inboxTitle: renderCatalogue("GUEST_REQUEST_SUBMITTED", { property: property.title }).title,
          inboxBody: renderCatalogue("GUEST_REQUEST_SUBMITTED", { property: property.title }).body,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          smsMessage: booking.guestPhone
            ? `Ilé: Your booking request for ${property.title} has been sent. We'll update you when the host responds.`
            : undefined,
        }
      )

      // Mandatory Transactional In-App Outbox: Persist guest notification directly in tx
      if (session?.userId) {
        const guestMsg = renderCatalogue("GUEST_REQUEST_SUBMITTED", { property: property.title })
        const guestInboxKey = `booking:${booking.id}:${LIFECYCLE_EMAIL_EVENT.GUEST_REQUEST_SUBMITTED}:guest:inbox`;
        await inboxService.upsertInboxItem({
          userId: session.userId,
          eventType: LIFECYCLE_EMAIL_EVENT.GUEST_REQUEST_SUBMITTED,
          category: guestMsg.category,
          title: guestMsg.title,
          body: guestMsg.body,
          entityType: "booking",
          entityId: booking.id,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          idempotencyKey: guestInboxKey,
        }, tx);
      }

      recordBookingAudit({
        action: "BOOKING_REQUEST_CREATED",
        bookingId: booking.id,
        userId: session?.userId || null,
        details: {
          status: BOOKING_STATUS.PENDING_HOST,
          referenceCode: booking.referenceCode,
          propertyId: property.id,
          hostResponseDeadlineAt: hostResponseDeadlineAt.toISOString(),
        },
      });

      // Query host profile BEFORE committing/returning to guarantee reliable alerting
      const [host] = await tx
        .select({
          id: schema.users.id,
          email: schema.users.email,
          firstName: schema.users.firstName,
          phone: schema.users.phone,
        })
        .from(schema.users)
        .where(eq(schema.users.id, property.hostId))
        .limit(1);

      if (host) {
        // Mandatory Transactional In-App Outbox: Persist host notification directly in tx
        const hostMsg = renderCatalogue("HOST_REQUEST_RECEIVED", {
          guest: booking.guestFirstName || "A guest",
          property: property.title,
          checkIn: formatCatalogueDate(booking.checkInDate),
          checkOut: formatCatalogueDate(booking.checkOutDate),
        })
        const hostInboxKey = `booking:${booking.id}:${LIFECYCLE_EMAIL_EVENT.HOST_REQUEST_RECEIVED}:host:inbox`;
        await inboxService.upsertInboxItem({
          userId: property.hostId,
          eventType: LIFECYCLE_EMAIL_EVENT.HOST_REQUEST_RECEIVED,
          category: hostMsg.category,
          title: hostMsg.title,
          body: hostMsg.body,
          entityType: "booking",
          entityId: booking.id,
          deepLink: `/host/reservations/${booking.id}`,
          idempotencyKey: hostInboxKey,
        }, tx);

        const hostEmailPayload = host.email
          ? hostBookingRequestEmail({
              hostName: host.firstName || "Host",
              hostEmail: host.email,
              propertyTitle: property.title,
              referenceCode: booking.referenceCode,
              guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
              guestCount: booking.guestCount,
              checkIn: booking.checkInDate,
              checkOut: booking.checkOutDate,
              hostResponseDeadlineAt: hostResponseDeadlineAt.toISOString(),
              totalAmount: booking.totalAmount,
              currency: booking.currency,
            })
          : {
              to: "",
              subject: `New booking request: ${property.title} (${booking.referenceCode})`,
              html: "",
              text: `New booking request from ${booking.guestFirstName} ${booking.guestLastName} for ${property.title}. Reference: ${booking.referenceCode}.`,
            };

        dispatchLifecycleEmail(
          booking.id,
          LIFECYCLE_EMAIL_EVENT.HOST_REQUEST_RECEIVED,
          "host",
          hostEmailPayload,
          {
            userId: property.hostId,
            phone: host.phone || null,
            inboxTitle: hostMsg.title,
            inboxBody: hostMsg.body,
            deepLink: `/host/reservations/${booking.id}`,
            smsMessage: host.phone
              ? `Ilé: ${booking.guestFirstName} requested ${property.title}. Please respond in your host account before it expires.`
              : undefined,
          }
        );
      }

      return {
        booking: enrichedBooking,
        pricing: {
          nights,
          pricePerNight,
          subtotal: accommodationSubtotal,
          accommodationSubtotal,
          cleaningFee: 0,
          serviceFee: paystackFee,
          paystackFee,
          hostCommissionPct: commissionPct,
          hostCommissionAmount,
          /** @deprecated alias of hostNetAmount for older clients */
          classicHostEarnings: hostNetAmount,
          hostPayoutPct,
          hostNetAmount,
          totalAmount,
        },
        accessToken,
        timers: {
          hostResponseDeadlineAt: hostResponseDeadlineAt.toISOString(),
          hostResponseSecondsRemaining: HOST_RESPONSE_WINDOW_SECONDS,
        },
      };
    });
  },

  /**
   * Host accepts a PENDING_HOST booking → PAYMENT_PENDING with 10-minute payment window.
   * Absolute deadline enforced in-transaction even if expire job is late.
   */
  async acceptBooking(bookingId: string, hostUserId: string) {
    const db = getDb();
    const now = new Date();

    // Commit cancel-on-timeout inside the transaction, then surface 409 after
    // commit — throwing inside the tx previously rolled back the expire writes.
    const outcome = await db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.id, bookingId))
        .limit(1)
        .for("update");

      if (!booking) {
        const err: any = new Error("Booking not found");
        err.statusCode = 404;
        throw err;
      }

      const [property] = await tx
        .select()
        .from(schema.properties)
        .where(eq(schema.properties.id, booking.propertyId))
        .limit(1);

      if (!property || property.hostId !== hostUserId) {
        const err: any = new Error("Unauthorized: only the property host may accept this booking.");
        err.statusCode = 403;
        throw err;
      }

      // Idempotent re-accept
      if (
        booking.status === BOOKING_STATUS.PAYMENT_PENDING &&
        booking.hostResponse === HOST_RESPONSE.ACCEPTED
      ) {
        return {
          kind: "ok" as const,
          booking,
          paymentDeadlineAt: booking.paymentDeadlineAt,
          idempotent: true,
        };
      }

      if (booking.status !== BOOKING_STATUS.PENDING_HOST) {
        const err: any = new Error(
          `Booking cannot be accepted in status ${booking.status}.`
        );
        err.statusCode = 409;
        err.code = "ALREADY_RESOLVED";
        throw err;
      }

      if (
        booking.hostResponseDeadlineAt &&
        new Date(booking.hostResponseDeadlineAt).getTime() <= now.getTime()
      ) {
        await tx
          .update(schema.bookings)
          .set({
            status: BOOKING_STATUS.CANCELLED,
            cancellationReason: CANCELLATION_REASON.HOST_WINDOW_EXPIRED,
            hostResponse: HOST_RESPONSE.EXPIRED,
            cancelledAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.bookings.id, bookingId),
              eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST)
            )
          );
        await tx
          .delete(schema.availabilityBlocks)
          .where(eq(schema.availabilityBlocks.bookingId, bookingId));
        return { kind: "host_window_expired" as const, bookingId };
      }

      const paymentDeadlineAt = new Date(now.getTime() + PAYMENT_WINDOW_MINUTES * 60 * 1000);

      const [updated] = await tx
        .update(schema.bookings)
        .set({
          status: BOOKING_STATUS.PAYMENT_PENDING,
          hostResponse: HOST_RESPONSE.ACCEPTED,
          hostRespondedAt: now,
          paymentDeadlineAt,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.bookings.id, bookingId),
            eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST),
            sql`${schema.bookings.hostResponseDeadlineAt} > ${now.toISOString()}`
          )
        )
        .returning();

      if (!updated) {
        const err: any = new Error("Booking could not be accepted (already resolved or expired).");
        err.statusCode = 409;
        err.code = "ALREADY_RESOLVED";
        throw err;
      }

      // Keep temporary hold — host accept is NOT confirmation.
      // Only Paystack verify upgrades the block to RESERVATION.
      await tx
        .update(schema.availabilityBlocks)
        .set({ type: AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD })
        .where(eq(schema.availabilityBlocks.bookingId, bookingId));

      // Mandatory Transactional In-App Outbox: Persist host acceptance for guest
      const acceptedMsg = renderCatalogue("GUEST_HOST_ACCEPTED", {
        property: property.title,
        deadline: formatCatalogueDate(paymentDeadlineAt),
      })
      if (booking.guestId) {
        const guestAcceptKey = `booking:${booking.id}:${LIFECYCLE_EMAIL_EVENT.GUEST_HOST_ACCEPTED}:guest:inbox`;
        await inboxService.upsertInboxItem({
          userId: booking.guestId,
          eventType: LIFECYCLE_EMAIL_EVENT.GUEST_HOST_ACCEPTED,
          category: acceptedMsg.category,
          title: acceptedMsg.title,
          body: acceptedMsg.body,
          entityType: "booking",
          entityId: booking.id,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          idempotencyKey: guestAcceptKey,
        }, tx);
      }

      dispatchLifecycleEmail(
        booking.id,
        LIFECYCLE_EMAIL_EVENT.GUEST_HOST_ACCEPTED,
        "guest",
        guestHostAcceptedEmail({
          guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
          guestEmail: booking.guestEmail,
          propertyTitle: property.title,
          referenceCode: booking.referenceCode,
          checkIn: booking.checkInDate,
          checkOut: booking.checkOutDate,
          totalAmount: booking.totalAmount,
          currency: booking.currency,
          paymentDeadlineAt: paymentDeadlineAt.toISOString(),
          accessToken: booking.accessToken,
        }),
        {
          userId: booking.guestId,
          phone: booking.guestPhone,
          inboxTitle: acceptedMsg.title,
          inboxBody: acceptedMsg.body,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          smsMessage: `Ilé: Your request for ${property.title} was accepted. Complete payment before the deadline to confirm your stay.`,
        }
      )

      syncBookingRemindersSafe(
        {
          id: booking.id,
          guestId: booking.guestId,
          status: BOOKING_STATUS.PAYMENT_PENDING,
          checkInDate: booking.checkInDate,
          checkOutDate: booking.checkOutDate,
          paymentDeadlineAt,
        },
        property.hostId,
        property.title
      )

      recordBookingAudit({
        action: "HOST_ACCEPTED",
        bookingId: booking.id,
        userId: hostUserId,
        details: {
          status: BOOKING_STATUS.PAYMENT_PENDING,
          paymentDeadlineAt: paymentDeadlineAt.toISOString(),
        },
      })

      return {
        kind: "ok" as const,
        booking: updated,
        paymentDeadlineAt,
        idempotent: false,
      };
    });

    if (outcome.kind === "host_window_expired") {
      const err: any = new Error("Host response window has expired.");
      err.statusCode = 409;
      err.code = "HOST_WINDOW_EXPIRED";
      throw err;
    }

    return {
      booking: outcome.booking,
      paymentDeadlineAt: outcome.paymentDeadlineAt,
      idempotent: outcome.idempotent,
    };
  },

  /**
   * Host declines a PENDING_HOST booking → CANCELLED, release hold, no refund.
   */
  async declineBooking(bookingId: string, hostUserId: string, reason?: string) {
    const db = getDb();
    const now = new Date();

    return await db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(schema.bookings)
        .where(eq(schema.bookings.id, bookingId))
        .limit(1)
        .for("update");

      if (!booking) {
        const err: any = new Error("Booking not found");
        err.statusCode = 404;
        throw err;
      }

      const [property] = await tx
        .select()
        .from(schema.properties)
        .where(eq(schema.properties.id, booking.propertyId))
        .limit(1);

      if (!property || property.hostId !== hostUserId) {
        const err: any = new Error("Unauthorized: only the property host may decline this booking.");
        err.statusCode = 403;
        throw err;
      }

      if (booking.status !== BOOKING_STATUS.PENDING_HOST) {
        const err: any = new Error(
          `Booking cannot be declined in status ${booking.status}.`
        );
        err.statusCode = 409;
        err.code = "ALREADY_RESOLVED";
        throw err;
      }

      const [updated] = await tx
        .update(schema.bookings)
        .set({
          status: BOOKING_STATUS.CANCELLED,
          cancellationReason: reason
            ? `${CANCELLATION_REASON.HOST_DECLINED}: ${reason}`.slice(0, 255)
            : CANCELLATION_REASON.HOST_DECLINED,
          hostResponse: HOST_RESPONSE.DECLINED,
          hostRespondedAt: now,
          cancelledAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.bookings.id, bookingId),
            eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST)
          )
        )
        .returning();

      if (!updated) {
        const err: any = new Error("Booking could not be declined (already resolved).");
        err.statusCode = 409;
        err.code = "ALREADY_RESOLVED";
        throw err;
      }

      await tx
        .delete(schema.availabilityBlocks)
        .where(eq(schema.availabilityBlocks.bookingId, bookingId));

      // Mandatory Transactional In-App Outbox: Persist decline for guest
      if (booking.guestId) {
        const guestDeclineKey = `booking:${booking.id}:${LIFECYCLE_EMAIL_EVENT.GUEST_HOST_DECLINED}:guest:inbox`;
        await inboxService.upsertInboxItem({
          userId: booking.guestId,
          eventType: LIFECYCLE_EMAIL_EVENT.GUEST_HOST_DECLINED,
          title: renderCatalogue("GUEST_HOST_DECLINED", { property: property.title }).title,
          body: renderCatalogue("GUEST_HOST_DECLINED", { property: property.title }).body,
          entityType: "booking",
          entityId: booking.id,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          idempotencyKey: guestDeclineKey,
        }, tx);
      }

      void remindersService
        .cancelForEntity("booking", booking.id)
        .catch((err) =>
          console.warn(`[Reminders] cancel on decline failed for ${booking.id}:`, err)
        )

      dispatchLifecycleEmail(
        booking.id,
        LIFECYCLE_EMAIL_EVENT.GUEST_HOST_DECLINED,
        "guest",
        guestHostDeclinedEmail({
          guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
          guestEmail: booking.guestEmail,
          propertyTitle: property.title,
          referenceCode: booking.referenceCode,
          checkIn: booking.checkInDate,
          checkOut: booking.checkOutDate,
          reason: reason || undefined,
        }),
        {
          userId: booking.guestId,
          phone: booking.guestPhone,
          inboxTitle: renderCatalogue("GUEST_HOST_DECLINED", { property: property.title }).title,
          inboxBody: renderCatalogue("GUEST_HOST_DECLINED", { property: property.title }).body,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          smsMessage: `Ilé: Your request for ${property.title} wasn't accepted. You haven't been charged.`,
        }
      )

      recordBookingAudit({
        action: "HOST_DECLINED",
        bookingId: booking.id,
        userId: hostUserId,
        details: { reason: reason || null },
      })

      return {
        success: true,
        message: "Booking declined and dates released.",
        booking: updated,
      };
    });
  },

  /**
   * Expire PENDING_HOST past host deadline and PAYMENT_PENDING past payment deadline.
   * Targeted mode (onlyBookingId set): expires at most that id — never a global sweep.
   * Global mode (no onlyBookingId): advisory-locked sweeper for cron/worker only.
   * CONFIRMED / COMPLETED are never expired.
   */
  async expireDueBookings(limit = 100, onlyBookingId?: string): Promise<{
    expired: number;
    bookingIds: string[];
    hostExpired: number;
    paymentExpired: number;
    scope: "targeted" | "global";
  }> {
    if (onlyBookingId) {
      return this.expireDueBookingsTargeted(onlyBookingId);
    }
    return this.expireDueBookingsGlobal(limit);
  },

  async expireDueBookingsTargeted(bookingId: string): Promise<{
    expired: number;
    bookingIds: string[];
    hostExpired: number;
    paymentExpired: number;
    scope: "targeted";
  }> {
    if (!bookingId || typeof bookingId !== "string") {
      throw Object.assign(new Error("Targeted expiration requires a booking id."), {
        statusCode: 400,
        code: "TARGETED_EXPIRE_REQUIRES_ID",
      });
    }
    const result = await this.runExpirePass(1, bookingId);
    return { ...result, scope: "targeted" };
  },

  async expireDueBookingsGlobal(limit = 100): Promise<{
    expired: number;
    bookingIds: string[];
    hostExpired: number;
    paymentExpired: number;
    scope: "global";
  }> {
    const db = getDb();
    let acquiredLock = false;
    try {
      const lockRes: any = await db.execute(
        sql`SELECT pg_try_advisory_lock(99281) AS acquired`
      );
      const rows = lockRes?.rows || lockRes;
      if (rows && rows.length > 0 && rows[0]?.acquired === false) {
        return { expired: 0, bookingIds: [], hostExpired: 0, paymentExpired: 0, scope: "global" };
      }
      acquiredLock = true;
    } catch {
      // PGlite or environments without advisory lock support
    }

    try {
      const result = await this.runExpirePass(limit, undefined);
      return { ...result, scope: "global" };
    } finally {
      if (acquiredLock) {
        try {
          await db.execute(sql`SELECT pg_advisory_unlock(99281)`);
        } catch {
          // ignore unlock failures on PGlite
        }
      }
    }
  },

  async runExpirePass(limit = 100, onlyBookingId?: string): Promise<{
    expired: number;
    bookingIds: string[];
    hostExpired: number;
    paymentExpired: number;
  }> {
    const db = getDb();
    const now = new Date();
    const expiredIds: string[] = [];
    let hostExpired = 0;
    let paymentExpired = 0;

      const dueHost = await db
        .select({ id: schema.bookings.id })
        .from(schema.bookings)
        .where(
          and(
            eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST),
            lte(schema.bookings.hostResponseDeadlineAt, now),
            onlyBookingId ? eq(schema.bookings.id, onlyBookingId) : sql`true`
          )
        )
        .limit(limit);

    for (const row of dueHost) {
      const result = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(schema.bookings)
          .set({
            status: BOOKING_STATUS.CANCELLED,
            cancellationReason: CANCELLATION_REASON.HOST_WINDOW_EXPIRED,
            hostResponse: HOST_RESPONSE.EXPIRED,
            cancelledAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.bookings.id, row.id),
              eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST),
              lte(schema.bookings.hostResponseDeadlineAt, now)
            )
          )
          .returning();

        if (!updated) return null;

        await tx
          .delete(schema.availabilityBlocks)
          .where(eq(schema.availabilityBlocks.bookingId, row.id));

        const [prop] = await tx
          .select({ title: schema.properties.title })
          .from(schema.properties)
          .where(eq(schema.properties.id, updated.propertyId))
          .limit(1);

        // Persist inbox in the same commit so guests see the update without waiting
        // for the expire worker's post-commit fire-and-forget fan-out.
        if (updated.guestId) {
          const inboxKey = `booking:${updated.id}:${LIFECYCLE_EMAIL_EVENT.GUEST_HOST_WINDOW_EXPIRED}:guest:inbox`;
          await inboxService.upsertInboxItem({
            userId: updated.guestId,
            eventType: LIFECYCLE_EMAIL_EVENT.GUEST_HOST_WINDOW_EXPIRED,
            title: renderCatalogue("GUEST_HOST_WINDOW_EXPIRED", { property: prop?.title || "your stay" }).title,
            body: renderCatalogue("GUEST_HOST_WINDOW_EXPIRED", { property: prop?.title || "your stay" }).body,
            entityType: "booking",
            entityId: updated.id,
            deepLink: inboxDeepLinkForGuestTrip(updated.id),
            idempotencyKey: inboxKey,
          }, tx);
        }

        return { updated, propertyTitle: prop?.title || "Ilé Property" };
      });

      if (result) {
        expiredIds.push(result.updated.id);
        hostExpired += 1;
        const expiredBooking = result.updated;
        const propertyTitle = result.propertyTitle;
        dispatchLifecycleEmail(
          expiredBooking.id,
          LIFECYCLE_EMAIL_EVENT.GUEST_HOST_WINDOW_EXPIRED,
          "guest",
          guestHostWindowExpiredEmail({
            guestName: `${expiredBooking.guestFirstName} ${expiredBooking.guestLastName}`,
            guestEmail: expiredBooking.guestEmail,
            propertyTitle,
            referenceCode: expiredBooking.referenceCode,
            checkIn: expiredBooking.checkInDate,
            checkOut: expiredBooking.checkOutDate,
          }),
          {
            userId: expiredBooking.guestId,
            phone: expiredBooking.guestPhone,
            inboxTitle: renderCatalogue("GUEST_HOST_WINDOW_EXPIRED", { property: propertyTitle }).title,
            inboxBody: renderCatalogue("GUEST_HOST_WINDOW_EXPIRED", { property: propertyTitle }).body,
            deepLink: inboxDeepLinkForGuestTrip(expiredBooking.id),
            smsMessage: expiredBooking.guestPhone
              ? `Ilé: Your request for ${propertyTitle} expired because the host didn't respond in time.`
              : undefined,
          }
        );
        recordBookingAudit({
          action: "HOST_WINDOW_EXPIRED",
          bookingId: expiredBooking.id,
          details: { referenceCode: expiredBooking.referenceCode },
        });
      }
    }

    const remaining = Math.max(0, limit - expiredIds.length);
    if (remaining > 0) {
      const duePay = await db
        .select({ id: schema.bookings.id })
        .from(schema.bookings)
        .where(
          and(
            eq(schema.bookings.status, BOOKING_STATUS.PAYMENT_PENDING),
            lte(schema.bookings.paymentDeadlineAt, now),
            onlyBookingId ? eq(schema.bookings.id, onlyBookingId) : sql`true`
          )
        )
        .limit(remaining);

      for (const row of duePay) {
        const result = await db.transaction(async (tx) => {
          const [updated] = await tx
            .update(schema.bookings)
            .set({
              status: BOOKING_STATUS.CANCELLED,
              cancellationReason: CANCELLATION_REASON.PAYMENT_WINDOW_EXPIRED,
              cancelledAt: now,
              updatedAt: now,
            })
            .where(
              and(
                eq(schema.bookings.id, row.id),
                eq(schema.bookings.status, BOOKING_STATUS.PAYMENT_PENDING),
                lte(schema.bookings.paymentDeadlineAt, now)
              )
            )
            .returning();

          if (!updated) return null;

          await tx
            .delete(schema.availabilityBlocks)
            .where(eq(schema.availabilityBlocks.bookingId, row.id));

          await tx
            .update(schema.payments)
            .set({ status: "EXPIRED" })
            .where(
              and(
                eq(schema.payments.bookingId, row.id),
                inArray(schema.payments.status, ["INITIALIZED", "PENDING"])
              )
            );

          const [prop] = await tx
            .select({ title: schema.properties.title })
            .from(schema.properties)
            .where(eq(schema.properties.id, updated.propertyId))
            .limit(1);

          if (updated.guestId) {
            const inboxKey = `booking:${updated.id}:${LIFECYCLE_EMAIL_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED}:guest:inbox`;
            await inboxService.upsertInboxItem({
              userId: updated.guestId,
              eventType: LIFECYCLE_EMAIL_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED,
              title: renderCatalogue("GUEST_PAYMENT_WINDOW_EXPIRED", { property: prop?.title || "your stay" }).title,
              body: renderCatalogue("GUEST_PAYMENT_WINDOW_EXPIRED", { property: prop?.title || "your stay" }).body,
              entityType: "booking",
              entityId: updated.id,
              deepLink: inboxDeepLinkForGuestTrip(updated.id),
              idempotencyKey: inboxKey,
            }, tx);
          }

          return { updated, propertyTitle: prop?.title || "Ilé Property" };
        });

        if (result) {
          expiredIds.push(result.updated.id);
          paymentExpired += 1;
          const expiredBooking = result.updated;
          const propertyTitle = result.propertyTitle;
          dispatchLifecycleEmail(
            expiredBooking.id,
            LIFECYCLE_EMAIL_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED,
            "guest",
            guestPaymentWindowExpiredEmail({
              guestName: `${expiredBooking.guestFirstName} ${expiredBooking.guestLastName}`,
              guestEmail: expiredBooking.guestEmail,
              propertyTitle,
              referenceCode: expiredBooking.referenceCode,
              checkIn: expiredBooking.checkInDate,
              checkOut: expiredBooking.checkOutDate,
            }),
            {
              userId: expiredBooking.guestId,
              phone: expiredBooking.guestPhone,
              inboxTitle: renderCatalogue("GUEST_PAYMENT_WINDOW_EXPIRED", { property: propertyTitle }).title,
              inboxBody: renderCatalogue("GUEST_PAYMENT_WINDOW_EXPIRED", { property: propertyTitle }).body,
              deepLink: inboxDeepLinkForGuestTrip(expiredBooking.id),
              smsMessage: expiredBooking.guestPhone
                ? `Ilé: Your payment time for ${expiredBooking.referenceCode} has expired. If you were charged, contact support before paying again.`
                : undefined,
            }
          );
          recordBookingAudit({
            action: "PAYMENT_WINDOW_EXPIRED",
            bookingId: expiredBooking.id,
            details: { referenceCode: expiredBooking.referenceCode },
          });
        }
      }
    }

    if (onlyBookingId && expiredIds.some((id) => id !== onlyBookingId)) {
      throw Object.assign(new Error("Targeted expiration swept unrelated bookings."), {
        statusCode: 500,
        code: "TARGETED_EXPIRE_SCOPE_VIOLATION",
      });
    }

    return {
      expired: expiredIds.length,
      bookingIds: expiredIds,
      hostExpired,
      paymentExpired,
    };
  },

  /**
   * Authoritative guest-facing cancel/refund estimate (REF-C).
   * Estimate only — not a completed refund. Clients must not invent REF formulas.
   */
  async getGuestRefundEstimate(bookingId: string, authorizedUserIdOrToken: string) {
    const db = getDb();
    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, bookingId))
      .limit(1);
    if (!booking) {
      const err: any = new Error("Booking not found");
      err.statusCode = 404;
      throw err;
    }
    const isOwner =
      booking.guestId === authorizedUserIdOrToken ||
      booking.accessToken === authorizedUserIdOrToken;
    if (!isOwner) {
      const err: any = new Error("Not authorized to view this booking refund estimate");
      err.statusCode = 403;
      throw err;
    }
    const prior = await db
      .select({
        status: schema.refunds.status,
        amount: schema.refunds.refundableAmount,
      })
      .from(schema.refunds)
      .where(eq(schema.refunds.bookingId, booking.id));
    const consuming = ["SUCCESSFUL", "PROCESSED", "PENDING", "RECONCILIATION_REQUIRED", "REQUESTED", "APPROVED"];
    const priorRefundedAmount = prior
      .filter((r) => consuming.includes(r.status))
      .reduce((sum, r) => sum + (r.amount || 0), 0);
    const proposed = proposeRefundForGuestCancel({
      booking,
      cancelledAt: new Date(),
      priorRefundedAmount,
    });
    const openRefund = prior.find((r) =>
      ["REQUESTED", "APPROVED", "PENDING", "RECONCILIATION_REQUIRED"].includes(r.status)
    );
    return {
      bookingId: booking.id,
      bookingReference: booking.referenceCode,
      bookingStatus: booking.status,
      isEstimate: true,
      isCompletedRefund: false,
      refundMethod: proposed.method,
      refundPercent: proposed.percent,
      estimatedRefundableAmount: proposed.refundAmount,
      nonRefundableProcessingFee: proposed.nonRefundableProcessingFee,
      calculationBase: proposed.calculationBase,
      formulaLabel: proposed.formulaLabel,
      policyName: proposed.policyName,
      policyWindowLabel: proposed.windowLabel,
      cancellationPolicySnapshot: booking.cancellationPolicySnapshot || proposed.policyName,
      merchandise: booking.accommodationSubtotal,
      accommodation: booking.hostNetAmount,
      ileFees: booking.hostCommissionAmount,
      paystackFee: booking.paystackFeeAmount,
      grossPaid: booking.totalAmount,
      exclusions: [
        "Paystack fees are excluded from REF-C (cancellation policy) refunds",
        "Ilé platform fees are excluded from REF-C refund base",
        "This estimate is not a completed refund — admin executes Paystack refunds",
      ],
      openRefundStatus: openRefund?.status || null,
      message:
        "Estimate only. Cancelling a paid stay opens a refund request for Ilé admin review; it does not instantly refund your card.",
    };
  },

  /**
   * Cancel unpaid bookings freely. Paid (CONFIRMED) bookings must use refund workflow.
   */
  async cancelBooking(bookingId: string, authorizedUserIdOrToken: string, reason?: string) {
    const db = getDb();

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      const err: any = new Error("Booking not found");
      err.statusCode = 404;
      throw err;
    }

    const isOwner =
      booking.accessToken === authorizedUserIdOrToken ||
      booking.guestId === authorizedUserIdOrToken;

    if (!isOwner) {
      const err: any = new Error("Unauthorized to cancel this booking");
      err.statusCode = 403;
      throw err;
    }

    if (booking.status === BOOKING_STATUS.CONFIRMED || booking.status === BOOKING_STATUS.COMPLETED) {
      // Phase 9: do NOT bare-cancel. Open/keep admin refund workflow (REQUESTED).
      // Guest never executes Paystack refund. Amount = paid − actual recorded Paystack fee.
      const [existingOpen] = await db
        .select()
        .from(schema.refunds)
        .where(
          and(
            eq(schema.refunds.bookingId, bookingId),
            inArray(schema.refunds.status, ["REQUESTED", "APPROVED"])
          )
        )
        .orderBy(desc(schema.refunds.createdAt))
        .limit(1);

      const [processed] = await db
        .select({ id: schema.refunds.id })
        .from(schema.refunds)
        .where(
          and(eq(schema.refunds.bookingId, bookingId), eq(schema.refunds.status, "PROCESSED"))
        )
        .limit(1);

      if (processed) {
        const err: any = new Error(
          "This paid stay already has a processed refund. Contact Ilé support if you need help."
        );
        err.statusCode = 409;
        err.code = "REFUND_ALREADY_PROCESSED";
        throw err;
      }

      let refund = existingOpen;
      if (!refund) {
        const cancelledAt = new Date();
        const proposed = proposeRefundForGuestCancel({
          booking,
          cancelledAt,
        });
        const refundId = `ref_guest_${crypto.randomUUID()}`;
        const [inserted] = await db
          .insert(schema.refunds)
          .values({
            id: refundId,
            bookingId: booking.id,
            guestId: booking.guestId,
            grossPaid: booking.totalAmount || proposed.calculationBase,
            nonRefundableProcessingFee: proposed.nonRefundableProcessingFee,
            refundableAmount: proposed.refundAmount,
            currency: booking.currency || "NGN",
            status: "REQUESTED",
            refundMethod: proposed.method,
            refundPercent: proposed.percent,
            calculationBase: proposed.calculationBase,
            policyName: proposed.policyName,
            cancelledAt,
            checkInAt: booking.checkInDate,
            reason: reason || CANCELLATION_REASON.GUEST_REFUND_REQUESTED_AFTER_PAYMENT,
            adminNotes:
              `Guest cancel → ${proposed.formulaLabel}. Booking remains CONFIRMED until admin processes refund.`,
          })
          .returning();
        refund = inserted;

        // FREEZE-1: freeze unpaid host entitlements for this booking only
        await db
          .update(schema.payouts)
          .set({
            frozenReason: "REFUND_REQUESTED",
            frozenAt: cancelledAt,
            frozenByRefundId: refundId,
            updatedAt: cancelledAt,
          })
          .where(
            and(
              eq(schema.payouts.bookingId, booking.id),
              inArray(schema.payouts.status, ["HELD", "READY_FOR_PAYOUT"])
            )
          );

        recordBookingAudit({
          action: "REFUND_REQUESTED",
          bookingId: booking.id,
          userId: booking.guestId || null,
          details: {
            refundId,
            method: proposed.method,
            percent: proposed.percent,
            refundableAmount: proposed.refundAmount,
            policyName: proposed.policyName,
            windowLabel: proposed.windowLabel,
            bookingStatusKept: booking.status,
            source: "GUEST_CANCEL_AFTER_PAYMENT",
            freezeApplied: true,
          },
        });

        // Notify host that the guest cancelled the confirmed stay (refund pending admin).
        const [hostProp] = await db
          .select({ title: schema.properties.title, hostId: schema.properties.hostId })
          .from(schema.properties)
          .where(eq(schema.properties.id, booking.propertyId))
          .limit(1)
        if (hostProp?.hostId) {
          const cancelMsg = renderCatalogue("GUEST_CANCELLED_CONFIRMED", {
            guest: booking.guestFirstName || "A guest",
            property: hostProp.title || "your property",
          })
          notifyUserEvent({
            userId: hostProp.hostId,
            event: LIFECYCLE_EMAIL_EVENT.GUEST_CANCELLED_CONFIRMED,
            entityType: "booking",
            entityId: booking.id,
            category: cancelMsg.category,
            channels: {
              category: cancelMsg.category,
              inbox: {
                userId: hostProp.hostId,
                title: cancelMsg.title,
                body: cancelMsg.body,
                deepLink: `/host/reservations/${booking.id}`,
              },
              push: true,
            },
          })
          const guestRefundMsg = renderCatalogue("BOOKING_REFUND_PROCESSING", {
            property: hostProp.title || "your stay",
          })
          if (booking.guestId) {
            notifyUserEvent({
              userId: booking.guestId,
              event: "BOOKING_REFUND_PROCESSING",
              entityType: "refund",
              entityId: refundId,
              category: guestRefundMsg.category,
              channels: {
                category: guestRefundMsg.category,
                inbox: {
                  userId: booking.guestId,
                  title: guestRefundMsg.title,
                  body: guestRefundMsg.body,
                  deepLink: inboxDeepLinkForGuestTrip(booking.id),
                },
                push: true,
              },
            })
          }
        }
      }

      const err: any = new Error(
        "Paid stays cannot be cancelled directly. A refund request is pending admin review — only Ilé admin executes Paystack refunds."
      );
      err.statusCode = 409;
      err.code = "REFUND_REQUIRED";
      err.refund = {
        id: refund.id,
        status: refund.status,
        refundableAmount: refund.refundableAmount,
        nonRefundableProcessingFee: refund.nonRefundableProcessingFee,
        refundMethod: refund.refundMethod,
        refundPercent: refund.refundPercent,
        reason: refund.reason,
        isEstimate: false,
        isCompletedRefund: false,
      };
      err.bookingStatus = booking.status;
      throw err;
    }

    if (
      booking.status !== BOOKING_STATUS.PENDING_HOST &&
      booking.status !== BOOKING_STATUS.PAYMENT_PENDING &&
      booking.status !== BOOKING_STATUS.PENDING
    ) {
      const err: any = new Error(`Booking cannot be cancelled in status ${booking.status}.`);
      err.statusCode = 409;
      throw err;
    }

    const [prop] = await db
      .select({ title: schema.properties.title, hostId: schema.properties.hostId })
      .from(schema.properties)
      .where(eq(schema.properties.id, booking.propertyId))
      .limit(1);

    return await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(schema.bookings)
        .set({
          status: BOOKING_STATUS.CANCELLED,
          cancellationReason: reason || CANCELLATION_REASON.GUEST_CANCELLED_BEFORE_PAYMENT,
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.bookings.id, bookingId),
            inArray(schema.bookings.status, [
              BOOKING_STATUS.PENDING_HOST,
              BOOKING_STATUS.PAYMENT_PENDING,
              BOOKING_STATUS.PENDING,
            ])
          )
        )
        .returning();

      if (!updated) {
        const err: any = new Error("Booking could not be cancelled (status changed).");
        err.statusCode = 409;
        throw err;
      }

      await tx
        .update(schema.hostEarnings)
        .set({ status: "CANCELLED" })
        .where(eq(schema.hostEarnings.bookingId, bookingId));

      await tx
        .update(schema.payouts)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(eq(schema.payouts.bookingId, bookingId));

      await tx
        .delete(schema.availabilityBlocks)
        .where(eq(schema.availabilityBlocks.bookingId, bookingId));

      await tx
        .update(schema.payments)
        .set({ status: "EXPIRED" })
        .where(
          and(
            eq(schema.payments.bookingId, bookingId),
            inArray(schema.payments.status, ["INITIALIZED", "PENDING"])
          )
        );

      void remindersService
        .cancelForEntity("booking", booking.id)
        .catch((err) =>
          console.warn(`[Reminders] cancel on booking cancel failed for ${booking.id}:`, err)
        );

      dispatchLifecycleEmail(
        booking.id,
        LIFECYCLE_EMAIL_EVENT.GUEST_CANCELLED_BEFORE_PAYMENT,
        "guest",
        bookingCancelledEmail({
          guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
          guestEmail: booking.guestEmail,
          propertyTitle: prop?.title || "Ilé Property",
          referenceCode: booking.referenceCode,
          checkIn: booking.checkInDate,
          checkOut: booking.checkOutDate,
          cancellationReason: reason || CANCELLATION_REASON.GUEST_CANCELLED_BEFORE_PAYMENT,
          refundNote: "No payment was collected — no refund is required.",
        }),
        {
          userId: booking.guestId,
          phone: booking.guestPhone,
          inboxTitle: renderCatalogue("GUEST_CANCELLED_BEFORE_PAYMENT", { property: prop?.title || "your stay" }).title,
          inboxBody: renderCatalogue("GUEST_CANCELLED_BEFORE_PAYMENT", { property: prop?.title || "your stay" }).body,
          deepLink: inboxDeepLinkForGuestTrip(booking.id),
          smsMessage: booking.guestPhone
            ? `Ilé: Your booking request ${booking.referenceCode} was cancelled. You haven't been charged.`
            : undefined,
        }
      );

      recordBookingAudit({
        action: "GUEST_CANCELLED_BEFORE_PAYMENT",
        bookingId: booking.id,
        userId: booking.guestId || null,
        details: {
          reason: reason || CANCELLATION_REASON.GUEST_CANCELLED_BEFORE_PAYMENT,
        },
      });

      return { success: true, message: "Booking cancelled and dates released.", booking: updated };
    });
  },

  /**
   * Authoritative stay quote (same engine as createBooking). Public.
   */
  async quoteStay(params: {
    propertyId: string
    checkInDate: string
    checkOutDate: string
    guestCount?: number
  }) {
    const checkInDate = params.checkInDate
    const checkOutDate = params.checkOutDate
    if (!/^\d{4}-\d{2}-\d{2}$/.test(checkInDate) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOutDate)) {
      const err: any = new Error("Invalid date format. Use YYYY-MM-DD.")
      err.statusCode = 400
      throw err
    }
    if (checkOutDate <= checkInDate) {
      const err: any = new Error("Check-out must be after check-in.")
      err.statusCode = 400
      throw err
    }
    const nights = Math.round(
      (new Date(`${checkOutDate}T00:00:00Z`).getTime() -
        new Date(`${checkInDate}T00:00:00Z`).getTime()) /
        86400000
    )
    const db = getDb()
    const normalizedPropId = params.propertyId.replace("prop-", "prop_")
    const [property] = await db
      .select()
      .from(schema.properties)
      .where(
        and(
          or(
            eq(schema.properties.id, params.propertyId),
            eq(schema.properties.slug, params.propertyId),
            sql`LOWER(${schema.properties.slug}) = LOWER(${params.propertyId})`,
            like(schema.properties.id, `%${normalizedPropId}%`),
            like(schema.properties.id, `%${params.propertyId}%`)
          ),
          eq(schema.properties.status, "PUBLISHED")
        )
      )
      .limit(1)
    if (!property) {
      const err: any = new Error("Property not found or not published.")
      err.statusCode = 404
      throw err
    }
    if (params.guestCount != null && params.guestCount > property.maxGuests) {
      const err: any = new Error(
        `Guest count exceeds property maximum of ${property.maxGuests}.`
      )
      err.statusCode = 400
      throw err
    }
    const minNights = property.minimumNights || 1
    if (nights < minNights) {
      const err: any = new Error(
        `Minimum stay for this property is ${minNights} night${minNights > 1 ? "s" : ""}.`
      )
      err.statusCode = 400
      throw err
    }
    const availability = await this.checkAvailability(property.id, checkInDate, checkOutDate)
    const commissionRate = await getPlatformCommissionRate()
    const promotions = await promotionsService.listActiveCandidates(property.id)
    const priced = resolveStayPricingWithDiscount({
      pricePerNight: property.pricePerNight,
      hostBasePrice: property.hostBasePrice,
      nights,
      commissionRate,
      checkInDate,
      checkOutDate,
      promotions,
    })
    return {
      propertyId: property.id,
      checkInDate,
      checkOutDate,
      nights,
      available: availability.available,
      currency: "NGN",
      listNightlyPrice: priced.guestNightlyAccommodationPrice,
      discountedNightlyPrice: priced.eligible ? priced.discountedGuestNightly : null,
      originalAccommodationSubtotal: priced.originalAccommodationSubtotal,
      discountAmount: priced.discountAmount,
      accommodationSubtotal: priced.accommodationSubtotal,
      paystackFeeEstimate: priced.paystackFee,
      /** Merchandise the guest will be charged (authoritative for checkout). */
      merchandiseTotal: priced.accommodationSubtotal,
      estimatedTotalWithGatewayFee: priced.accommodationSubtotal + priced.paystackFee,
      promotion: priced.promotion
        ? {
            id: priced.promotion.id,
            name: priced.promotion.name,
            discountType: priced.promotion.discountType,
            discountValue: priced.promotion.discountValue,
          }
        : null,
      discountEligible: priced.eligible,
      calcVersion: priced.calcVersion,
      calculatedAt: priced.calculatedAt,
    }
  },

  /**
   * Check whether a property is available for specific dates.
   */
  async checkAvailability(propertyId: string, checkInDate: string, checkOutDate: string) {
    const db = getDb();
    const normalizedPropId = propertyId.replace("prop-", "prop_");

    const [prop] = await db
      .select({ id: schema.properties.id })
      .from(schema.properties)
      .where(
        or(
          eq(schema.properties.id, propertyId),
          eq(schema.properties.slug, propertyId),
          sql`LOWER(${schema.properties.slug}) = LOWER(${propertyId})`,
          like(schema.properties.id, `%${normalizedPropId}%`),
          like(schema.properties.id, `%${propertyId}%`)
        )
      )
      .limit(1);

    const canonicalPropertyId = prop ? prop.id : propertyId;

    // Count PENDING_HOST + PAYMENT_PENDING + CONFIRMED + manual blocks
    const blocks = await db
      .select({
        id: schema.availabilityBlocks.id,
        bookingId: schema.availabilityBlocks.bookingId,
        bookingStatus: schema.bookings.status,
        hostResponseDeadlineAt: schema.bookings.hostResponseDeadlineAt,
        paymentDeadlineAt: schema.bookings.paymentDeadlineAt,
      })
      .from(schema.availabilityBlocks)
      .leftJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))
      .where(
        and(
          eq(schema.availabilityBlocks.propertyId, canonicalPropertyId),
          lt(schema.availabilityBlocks.startDate, checkOutDate),
          gt(schema.availabilityBlocks.endDate, checkInDate)
        )
      );

    const now = new Date();
    const activeConflicts = [];

    for (const b of blocks) {
      if (!b.bookingId) {
        activeConflicts.push(b);
        continue;
      }
      if (!b.bookingStatus || b.bookingStatus === "CANCELLED" || b.bookingStatus === "FAILED") {
        await db.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, b.id));
        continue;
      }

      const hostExpired =
        b.bookingStatus === BOOKING_STATUS.PENDING_HOST &&
        b.hostResponseDeadlineAt &&
        new Date(b.hostResponseDeadlineAt).getTime() <= now.getTime();

      const paymentExpired =
        b.bookingStatus === BOOKING_STATUS.PAYMENT_PENDING &&
        b.paymentDeadlineAt &&
        new Date(b.paymentDeadlineAt).getTime() <= now.getTime();

      if (hostExpired || paymentExpired) {
        await db
          .update(schema.bookings)
          .set({
            status: BOOKING_STATUS.CANCELLED,
            cancellationReason: hostExpired
              ? CANCELLATION_REASON.HOST_WINDOW_EXPIRED
              : CANCELLATION_REASON.PAYMENT_WINDOW_EXPIRED,
            ...(hostExpired ? { hostResponse: HOST_RESPONSE.EXPIRED } : {}),
            cancelledAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.bookings.id, b.bookingId),
              eq(
                schema.bookings.status,
                hostExpired ? BOOKING_STATUS.PENDING_HOST : BOOKING_STATUS.PAYMENT_PENDING
              )
            )
          );
        await db.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, b.id));
        continue;
      }

      if (isActiveHoldStatus(b.bookingStatus)) {
        activeConflicts.push(b);
      }
    }

    const checkIn = new Date(checkInDate + "T00:00:00Z");
    const checkOut = new Date(checkOutDate + "T00:00:00Z");
    const totalNights = Math.max(1, Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24)));

    return {
      available: activeConflicts.length === 0,
      propertyId: canonicalPropertyId,
      checkInDate,
      checkOutDate,
      totalNights,
      conflictsCount: activeConflicts.length,
    };
  },

  /**
   * DECOMMISSIONED (P0 Security Remediation)
   * Direct booking payment bypass is permanently disabled.
   * All bookings must be confirmed via paymentsService.processSuccessfulPayment()
   * following authoritative Paystack verification or HMAC-validated webhooks.
   */
  async processPayment(_bookingId: string, _method: string, _accessToken: string): Promise<never> {
    throw new Error(
      "Direct booking payment bypass is disabled for security. All payments must be verified via Paystack gateway."
    );
  },

  /**
   * Phase 7: Guest confirms arrival. Booking-owner only. Idempotent.
   * Does not release earnings by itself — settlement still needs calendar/hold.
   */
  async confirmGuestCheckIn(
    bookingId: string,
    actor: { userId?: string | null; accessToken?: string | null },
    options: { ipAddress?: string | null } = {}
  ) {
    const db = getDb();
    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, bookingId))
      .limit(1);

    if (!booking) {
      const err: any = new Error("Booking not found");
      err.statusCode = 404;
      throw err;
    }

    const isOwner =
      (!!actor.userId && booking.guestId === actor.userId) ||
      (!!actor.accessToken && booking.accessToken === actor.accessToken);

    if (!isOwner) {
      const err: any = new Error("Only the guest on this booking can confirm check-in.");
      err.statusCode = 403;
      err.code = "CHECKIN_FORBIDDEN";
      throw err;
    }

    if (
      booking.status === BOOKING_STATUS.CANCELLED ||
      booking.status === "FAILED"
    ) {
      const err: any = new Error("Cannot confirm check-in for a cancelled or invalid booking.");
      err.statusCode = 409;
      err.code = "CHECKIN_INVALID_STATUS";
      throw err;
    }

    if (
      booking.status !== BOOKING_STATUS.CONFIRMED &&
      booking.status !== BOOKING_STATUS.COMPLETED
    ) {
      const err: any = new Error(
        `Check-in is only available after payment confirmation (status=${booking.status}).`
      );
      err.statusCode = 409;
      err.code = "CHECKIN_NOT_ELIGIBLE";
      throw err;
    }

    const todayStr = new Date().toISOString().split("T")[0];
    if (booking.checkInDate > todayStr) {
      const err: any = new Error(
        `Check-in opens on ${booking.checkInDate}. Too early to confirm arrival.`
      );
      err.statusCode = 409;
      err.code = "CHECKIN_TOO_EARLY";
      throw err;
    }

    if (booking.guestCheckInConfirmedAt) {
      return {
        success: true,
        idempotent: true,
        booking,
        guestCheckInConfirmedAt: booking.guestCheckInConfirmedAt,
        message: "Check-in was already confirmed.",
      };
    }

    const confirmedAt = new Date();
    const actorId = actor.userId || booking.guestId || "guest_token";

    const [updated] = await db
      .update(schema.bookings)
      .set({
        guestCheckInConfirmedAt: confirmedAt,
        guestCheckInConfirmedBy: actorId,
        updatedAt: confirmedAt,
      })
      .where(
        and(
          eq(schema.bookings.id, bookingId),
          isNull(schema.bookings.guestCheckInConfirmedAt)
        )
      )
      .returning();

    const finalBooking = updated || booking;
    await recordBookingAudit({
      action: "GUEST_CHECK_IN_CONFIRMED",
      bookingId,
      userId: actor.userId || null,
      ipAddress: options.ipAddress || null,
      details: {
        confirmedAt: confirmedAt.toISOString(),
        actorId,
        idempotent: !updated,
      },
    });

    // Attempt settlement if calendar + hold already satisfied
    let settlement: { released: boolean; reason?: string } | null = null;
    try {
      const { FinanceService } = await import("../finance/finance.service");
      settlement = await FinanceService.tryReleaseSettlementForBooking(bookingId, {
        triggeredBy: "GUEST_CHECK_IN",
        actorId: actor.userId || null,
      });
    } catch (settleErr: any) {
      console.warn(
        `[Bookings] Check-in saved but settlement not released: ${settleErr.message}`
      );
      settlement = { released: false, reason: settleErr.message };
    }

    return {
      success: true,
      idempotent: !updated,
      booking: finalBooking,
      guestCheckInConfirmedAt: finalBooking.guestCheckInConfirmedAt || confirmedAt,
      settlement,
      message: updated
        ? "Check-in confirmed. Host earnings release when hold rules are met."
        : "Check-in was already confirmed.",
    };
  },

  async getBooking(bookingIdOrRef: string) {
    const db = getDb();
    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(
        or(
          eq(schema.bookings.id, bookingIdOrRef),
          eq(schema.bookings.referenceCode, bookingIdOrRef)
        )
      )
      .limit(1);
    if (!booking) throw new Error("Booking not found");

    const [property] = await db
      .select()
      .from(schema.properties)
      .where(eq(schema.properties.id, booking.propertyId))
      .limit(1);

    const now = new Date();

    // Eager lazy expiration on read: host response deadline
    if (
      booking.status === BOOKING_STATUS.PENDING_HOST &&
      booking.hostResponseDeadlineAt &&
      new Date(booking.hostResponseDeadlineAt).getTime() <= now.getTime()
    ) {
      const [expired] = await db
        .update(schema.bookings)
        .set({
          status: BOOKING_STATUS.CANCELLED,
          cancellationReason: CANCELLATION_REASON.HOST_WINDOW_EXPIRED,
          hostResponse: HOST_RESPONSE.EXPIRED,
          cancelledAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.bookings.id, booking.id),
            eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST)
          )
        )
        .returning();

      if (expired) {
        await db
          .delete(schema.availabilityBlocks)
          .where(eq(schema.availabilityBlocks.bookingId, booking.id));

        dispatchLifecycleEmail(
          booking.id,
          LIFECYCLE_EMAIL_EVENT.GUEST_HOST_WINDOW_EXPIRED,
          "guest",
          guestHostWindowExpiredEmail({
            guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
            guestEmail: booking.guestEmail,
            propertyTitle: property?.title || "Ilé Property",
            referenceCode: booking.referenceCode,
            checkIn: booking.checkInDate,
            checkOut: booking.checkOutDate,
          }),
          {
            userId: booking.guestId,
            phone: booking.guestPhone,
            inboxTitle: renderCatalogue("GUEST_HOST_WINDOW_EXPIRED", { property: property?.title || "your stay" }).title,
            inboxBody: renderCatalogue("GUEST_HOST_WINDOW_EXPIRED", { property: property?.title || "your stay" }).body,
            deepLink: inboxDeepLinkForGuestTrip(booking.id),
            smsMessage: booking.guestPhone
              ? `Ilé: Your request ${booking.referenceCode} expired because the host didn't respond in time.`
              : undefined,
          }
        );

        if (property?.hostId) {
          notifyLifecycleEvent({
            bookingId: booking.id,
            event: "HOST_REQUEST_EXPIRED",
            recipientRole: "host",
            channels: {
              category: "booking",
              inbox: {
                userId: property.hostId,
                title: renderCatalogue("HOST_REQUEST_EXPIRED", { property: property?.title || "your property" }).title,
                body: renderCatalogue("HOST_REQUEST_EXPIRED", { property: property?.title || "your property" }).body,
                deepLink: `/host/dashboard`,
              },
              push: true,
            },
          });
        }

        recordBookingAudit({
          action: "HOST_WINDOW_EXPIRED",
          bookingId: booking.id,
          details: { referenceCode: booking.referenceCode, lazy: true },
        });

        Object.assign(booking, expired);
      }
    } else if (
      booking.status === BOOKING_STATUS.PAYMENT_PENDING &&
      booking.paymentDeadlineAt &&
      new Date(booking.paymentDeadlineAt).getTime() <= now.getTime()
    ) {
      const [expired] = await db
        .update(schema.bookings)
        .set({
          status: BOOKING_STATUS.CANCELLED,
          cancellationReason: CANCELLATION_REASON.PAYMENT_WINDOW_EXPIRED,
          cancelledAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.bookings.id, booking.id),
            eq(schema.bookings.status, BOOKING_STATUS.PAYMENT_PENDING)
          )
        )
        .returning();

      if (expired) {
        await db
          .delete(schema.availabilityBlocks)
          .where(eq(schema.availabilityBlocks.bookingId, booking.id));

        await db
          .update(schema.payments)
          .set({ status: "EXPIRED" })
          .where(
            and(
              eq(schema.payments.bookingId, booking.id),
              inArray(schema.payments.status, ["INITIALIZED", "PENDING"])
            )
          );

        dispatchLifecycleEmail(
          booking.id,
          LIFECYCLE_EMAIL_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED,
          "guest",
          guestPaymentWindowExpiredEmail({
            guestName: `${booking.guestFirstName} ${booking.guestLastName}`,
            guestEmail: booking.guestEmail,
            propertyTitle: property?.title || "Ilé Property",
            referenceCode: booking.referenceCode,
            checkIn: booking.checkInDate,
            checkOut: booking.checkOutDate,
          }),
          {
            userId: booking.guestId,
            phone: booking.guestPhone,
            inboxTitle: renderCatalogue("GUEST_PAYMENT_WINDOW_EXPIRED", { property: property?.title || "your stay" }).title,
            inboxBody: renderCatalogue("GUEST_PAYMENT_WINDOW_EXPIRED", { property: property?.title || "your stay" }).body,
            deepLink: inboxDeepLinkForGuestTrip(booking.id),
            smsMessage: booking.guestPhone
              ? `Ilé: Your payment time for ${booking.referenceCode} has expired. If you were charged, contact support before paying again.`
              : undefined,
          }
        );

        recordBookingAudit({
          action: "PAYMENT_WINDOW_EXPIRED",
          bookingId: booking.id,
          details: { referenceCode: booking.referenceCode, lazy: true },
        });

        Object.assign(booking, expired);
      }
    }

    const [latestPayment] = await db
      .select({
        id: schema.payments.id,
        status: schema.payments.status,
        reference: schema.payments.reference,
        amount: schema.payments.amount,
        paidAt: schema.payments.paidAt,
      })
      .from(schema.payments)
      .where(eq(schema.payments.bookingId, booking.id))
      .orderBy(desc(schema.payments.createdAt))
      .limit(1);

    const [openRefund] = await db
      .select({
        id: schema.refunds.id,
        status: schema.refunds.status,
        reason: schema.refunds.reason,
        refundableAmount: schema.refunds.refundableAmount,
      })
      .from(schema.refunds)
      .where(eq(schema.refunds.bookingId, booking.id))
      .orderBy(desc(schema.refunds.createdAt))
      .limit(1);

    const reconciliationRequired =
      !!openRefund &&
      (openRefund.status === "REQUESTED" || openRefund.status === "APPROVED") &&
      (openRefund.reason === "LATE_PAYMENT_AFTER_CANCEL_OR_EXPIRE" ||
        booking.cancellationReason === CANCELLATION_REASON.LATE_PAYMENT_RECONCILIATION ||
        booking.cancellationReason === CANCELLATION_REASON.PAYMENT_WINDOW_EXPIRED);

    const guestRefundPending =
      !!openRefund &&
      (openRefund.status === "REQUESTED" || openRefund.status === "APPROVED") &&
      (openRefund.reason === CANCELLATION_REASON.GUEST_REFUND_REQUESTED_AFTER_PAYMENT ||
        (typeof openRefund.reason === "string" &&
          openRefund.reason.includes("GUEST_REFUND_REQUESTED")));

    const refundResolutionPending =
      !!openRefund &&
      (openRefund.status === "REQUESTED" || openRefund.status === "APPROVED");

    const canPay =
      booking.status === BOOKING_STATUS.PAYMENT_PENDING &&
      !!booking.paymentDeadlineAt &&
      new Date(booking.paymentDeadlineAt).getTime() > now.getTime();

    const canCancelUnpaid =
      booking.status === BOOKING_STATUS.PENDING_HOST ||
      booking.status === BOOKING_STATUS.PAYMENT_PENDING ||
      booking.status === BOOKING_STATUS.PENDING;

    const canRequestPaidRefund =
      (booking.status === BOOKING_STATUS.CONFIRMED ||
        booking.status === BOOKING_STATUS.COMPLETED) &&
      !guestRefundPending &&
      !(openRefund && openRefund.status === "PROCESSED");

    const todayStr = now.toISOString().split("T")[0];
    const canConfirmCheckIn =
      !booking.guestCheckInConfirmedAt &&
      (booking.status === BOOKING_STATUS.CONFIRMED ||
        booking.status === BOOKING_STATUS.COMPLETED) &&
      booking.checkInDate <= todayStr;

    const enriched = {
      ...booking,
      bookingStatus: booking.status,
      totalPrice: booking.totalAmount,
      startDate: booking.checkInDate,
      endDate: booking.checkOutDate,
      totalNights: booking.numberOfNights,
      guestCheckInConfirmed: !!booking.guestCheckInConfirmedAt,
      guestCheckInConfirmedAt: booking.guestCheckInConfirmedAt,
    };

    // Public property slice — never include private address here
    const publicProperty = property
      ? {
          id: property.id,
          hostId: property.hostId,
          slug: property.slug,
          title: property.title,
          city: property.city,
          neighborhood: property.neighborhood,
          state: property.state,
          coverImage: property.coverImage,
          maxGuests: property.maxGuests,
          minimumNights: property.minimumNights,
          pricePerNight: property.pricePerNight,
          currency: property.currency,
        }
      : null;

    return {
      booking: enriched,
      property: publicProperty,
      recovery: {
        sourceOfTruth: "backend",
        canRefreshWithoutRecreate: true,
        canPay,
        canCancelUnpaid,
        canRequestPaidRefund,
        canInitPayment: canPay,
        canConfirmCheckIn,
        guestCheckInConfirmed: !!booking.guestCheckInConfirmedAt,
        guestCheckInConfirmedAt: booking.guestCheckInConfirmedAt,
        reconciliationRequired,
        guestRefundPending,
        resolutionPending: reconciliationRequired || refundResolutionPending,
        awaitingHost:
          booking.status === BOOKING_STATUS.PENDING_HOST &&
          !!booking.hostResponseDeadlineAt &&
          new Date(booking.hostResponseDeadlineAt).getTime() > now.getTime(),
        payment: latestPayment || null,
        refund: openRefund || null,
        timers: {
          hostResponseDeadlineAt: booking.hostResponseDeadlineAt,
          paymentDeadlineAt: booking.paymentDeadlineAt,
        },
        similarSearchHint:
          booking.status === BOOKING_STATUS.CANCELLED
            ? {
                endpoint: `/api/bookings/${booking.id}/similar`,
                preserves: ["city", "neighborhood", "checkIn", "checkOut", "guestCount"],
                autoBook: false,
              }
            : null,
      },
    };
  },

  /**
   * Similar published properties for decline/expire/unavailable recovery.
   * Preserves destination/dates/guests. Backend prices only.
   * NEVER creates a booking, charge, or transfer.
   */
  async findSimilarProperties(bookingIdOrRef: string, limit = 8) {
    const db = getDb();
    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(
        or(
          eq(schema.bookings.id, bookingIdOrRef),
          eq(schema.bookings.referenceCode, bookingIdOrRef)
        )
      )
      .limit(1);

    if (!booking) {
      const err: any = new Error("Booking not found");
      err.statusCode = 404;
      throw err;
    }

    const [source] = await db
      .select()
      .from(schema.properties)
      .where(eq(schema.properties.id, booking.propertyId))
      .limit(1);

    if (!source) {
      return {
        bookingId: booking.id,
        criteria: null,
        properties: [],
        autoBook: false,
        message: "Source property unavailable; no similar results.",
      };
    }

    const nights = Math.max(
      1,
      booking.numberOfNights ||
        Math.round(
          (new Date(booking.checkOutDate + "T00:00:00Z").getTime() -
            new Date(booking.checkInDate + "T00:00:00Z").getTime()) /
            86400000
        )
    );

    const candidates = await db
      .select()
      .from(schema.properties)
      .where(
        and(
          eq(schema.properties.status, "PUBLISHED"),
          sql`(${schema.properties.moderationStatus} IS NULL OR ${schema.properties.moderationStatus} != 'SUSPENDED')`,
          sql`LOWER(${schema.properties.city}) = LOWER(${source.city})`,
          gte(schema.properties.maxGuests, booking.guestCount),
          lte(schema.properties.minimumNights, nights),
          sql`${schema.properties.id} != ${booking.propertyId}`
        )
      )
      .orderBy(desc(schema.properties.featured), desc(schema.properties.rating))
      .limit(Math.min(40, Math.max(limit * 4, 12)));

    const available: Array<Record<string, unknown>> = [];
    const alternativeRate = await getPlatformCommissionRate();
    for (const prop of candidates) {
      if (available.length >= limit) break;
      const availability = await this.checkAvailability(
        prop.id,
        booking.checkInDate,
        booking.checkOutDate
      );
      if (!availability.available) continue;

      const pricing = resolveStayPricing({
        pricePerNight: prop.pricePerNight,
        hostBasePrice: prop.hostBasePrice,
        nights,
        commissionRate: alternativeRate,
      });

      available.push({
        id: prop.id,
        slug: prop.slug,
        title: prop.title,
        city: prop.city,
        neighborhood: prop.neighborhood,
        state: prop.state,
        coverImage: prop.coverImage,
        maxGuests: prop.maxGuests,
        minimumNights: prop.minimumNights,
        bedrooms: prop.bedrooms,
        bathrooms: prop.bathrooms,
        pricePerNight: pricing.guestNightlyAccommodationPrice,
        currency: prop.currency,
        rating: prop.rating,
        pricing: {
          nights,
          accommodationSubtotal: pricing.accommodationSubtotal,
          paystackFee: pricing.paystackFee,
          totalGuestPayment: pricing.totalGuestPayment,
        },
        preservedSearch: {
          checkInDate: booking.checkInDate,
          checkOutDate: booking.checkOutDate,
          guestCount: booking.guestCount,
          city: source.city,
          neighborhood: source.neighborhood,
        },
      });
    }

    return {
      bookingId: booking.id,
      referenceCode: booking.referenceCode,
      criteria: {
        city: source.city,
        neighborhood: source.neighborhood,
        checkInDate: booking.checkInDate,
        checkOutDate: booking.checkOutDate,
        guestCount: booking.guestCount,
        nights,
        excludePropertyId: booking.propertyId,
      },
      properties: available,
      count: available.length,
      autoBook: false,
      autoCharge: false,
      message:
        "Similar stays matching destination, dates, capacity, and min nights. Guest must manually start a new request — never auto-booked.",
    };
  },

  async getUserBookings(userId: string, paginationQuery: any) {
    // Do not run a global expire sweep from guest list reads — worker/cron owns global scope.
    const db = getDb();
    const params = parsePagination(paginationQuery || {});

    const data = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.guestId, userId))
      .limit(params.limit)
      .offset(params.offset)
      .orderBy(desc(schema.bookings.createdAt));

    // Enrich with property title and coverImage
    const enriched = await Promise.all(
      data.map(async (b) => {
        const [prop] = await db
          .select({
            title: schema.properties.title,
            city: schema.properties.city,
            neighborhood: schema.properties.neighborhood,
            coverImage: schema.properties.coverImage,
          })
          .from(schema.properties)
          .where(eq(schema.properties.id, b.propertyId))
          .limit(1);

        return {
          ...redactBookingFinance(b, "guest"),
          property: prop || null,
        };
      })
    );

    const [countResult] = await db
      .select({ count: sql`count(*)`.mapWith(Number) })
      .from(schema.bookings)
      .where(eq(schema.bookings.guestId, userId));

    const total = countResult?.count || 0;
    return paginatedResponse(enriched, total, params);
  },

  async getBookingContact(
    bookingIdOrRef: string,
    authorizedUserId?: string | null,
    accessToken?: string | null
  ) {
    const stay = await getStayDetails(bookingIdOrRef, authorizedUserId || null, accessToken || null);
    return {
      ...stay,
      bookingReference: stay.reference,
      checkInInstructions: stay.arrivalNotes,
    };
  },

  /**
   * Scan for confirmed bookings checking in on a specific date (defaults to tomorrow)
   * and dispatch arrival reminder emails to property hosts with durable tracking.
   */
  async processUpcomingArrivalReminders(targetDateStr?: string) {
    const db = getDb();

    // Default to tomorrow in UTC
    let dateStr = targetDateStr;
    if (!dateStr) {
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      dateStr = tomorrow.toISOString().split("T")[0];
    }

    // Find confirmed bookings for target check-in date where reminder has not been sent yet
    const upcomingBookings = await db
      .select()
      .from(schema.bookings)
      .where(
        and(
          eq(schema.bookings.status, BOOKING_STATUS.CONFIRMED),
          eq(schema.bookings.checkInDate, dateStr),
          isNull(schema.bookings.hostArrivalReminderSentAt)
        )
      );

    const sent: Array<{ bookingId: string; referenceCode: string; hostEmail: string }> = [];

    for (const b of upcomingBookings) {
      const [property] = await db
        .select()
        .from(schema.properties)
        .where(eq(schema.properties.id, b.propertyId))
        .limit(1);

      if (!property) continue;

      const [host] = await db
        .select({
          email: schema.users.email,
          firstName: schema.users.firstName,
          lastName: schema.users.lastName,
        })
        .from(schema.users)
        .where(eq(schema.users.id, property.hostId))
        .limit(1);

      if (!host?.email) continue;

      // Dispatch reminder email (idempotent per booking)
      dispatchLifecycleEmail(
        b.id,
        LIFECYCLE_EMAIL_EVENT.HOST_ARRIVAL_REMINDER,
        "host",
        hostUpcomingArrivalEmail({
          hostName: host.firstName,
          hostEmail: host.email,
          propertyTitle: property.title,
          referenceCode: b.referenceCode,
          guestName: `${b.guestFirstName} ${b.guestLastName}`,
          guestPhone: b.guestPhone || undefined,
          guestEmail: b.guestEmail,
          checkIn: b.checkInDate,
          checkInTime: "2:00 PM",
          checkOut: b.checkOutDate,
          guestCount: b.guestCount,
        })
      );

      // Durably record timestamp to guarantee exactly-once delivery
      await db
        .update(schema.bookings)
        .set({
          hostArrivalReminderSentAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.bookings.id, b.id));

      sent.push({
        bookingId: b.id,
        referenceCode: b.referenceCode,
        hostEmail: host.email,
      });
    }

    return {
      processedDate: dateStr,
      remindersSentCount: sent.length,
      sent,
    };
  },
};
