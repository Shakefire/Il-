/**
 * Phase 7 — production acceptance booking lifecycle + safety invariants.
 * Prefer: powershell -File scripts/run_phase7_tests.ps1
 * Forced local PGlite only (DATABASE_URL emptied by force-phase7-db.mjs).
 */
import "dotenv/config"
import { describe, it } from "node:test"
import assert from "node:assert/strict"
import crypto from "crypto"
import { eq } from "drizzle-orm"
import { getDb, schema } from "../backend/src/db/client"
import { bookingsService } from "../backend/src/modules/bookings/bookings.service"
import { getPublishedProperties } from "../backend/src/modules/properties/properties.service"
import {
  initializeBookingPayment,
  processSuccessfulPayment,
} from "../backend/src/modules/payments/payments.service"
import {
  AVAILABILITY_BLOCK_TYPE,
  BOOKING_STATUS,
  CANCELLATION_REASON,
  HOST_RESPONSE,
  HOST_RESPONSE_WINDOW_SECONDS,
  PAYMENT_WINDOW_MINUTES,
} from "../backend/src/config/constants"
import { ensurePhase2Accounts } from "../backend/src/modules/finance/ledger.service"
import { resolveMediaUrl } from "../backend/src/lib/media-url"
import {
  consumeRateLimitAsync,
  markRateLimitStoreUnhealthy,
} from "../backend/src/lib/rate-limit"

const testEnv = process.env as Record<string, string | undefined>
testEnv.DATABASE_URL = ""
testEnv.NODE_ENV = "test"
testEnv.EMAIL_PROVIDER = "console"
testEnv.SMS_PROVIDER = "console"
testEnv.PUSH_PROVIDER = "console"
testEnv.WEB_PUSH_PROVIDER = "console"
testEnv.PAYSTACK_MOCK_TRANSFERS = "true"

const db = getDb()
const stamp = Date.now()
let dayOffset = 700

const nextDates = (nights = 2) => {
  dayOffset += 3
  const checkIn = new Date(Date.now() + dayOffset * 86400000).toISOString().slice(0, 10)
  const checkOut = new Date(Date.now() + (dayOffset + nights) * 86400000)
    .toISOString()
    .slice(0, 10)
  return { checkInDate: checkIn, checkOutDate: checkOut }
}

async function seedFixture(label: string) {
  await ensurePhase2Accounts(db)
  const uid = crypto.randomUUID().slice(0, 8)
  const hostId = `user_host_p7_${stamp}_${uid}`
  const guestId = `user_guest_p7_${stamp}_${uid}`
  const propertyId = `prop_p7_${stamp}_${uid}`
  const guestEmail = `guest_p7_${stamp}_${uid}@example.test`
  await db.insert(schema.users).values([
    {
      id: hostId,
      email: `host_p7_${stamp}_${uid}@example.test`,
      passwordHash: "x",
      firstName: "Host",
      lastName: label,
      role: "host",
      emailVerified: true,
      status: "ACTIVE",
    },
    {
      id: guestId,
      email: guestEmail,
      passwordHash: "x",
      firstName: "Guest",
      lastName: label,
      role: "guest",
      emailVerified: true,
      status: "ACTIVE",
    },
  ])
  await db.insert(schema.profiles).values({
    id: `prof_${hostId}`,
    userId: hostId,
    isVerified: true,
    verificationStatus: "APPROVED",
    onboardingCompleted: true,
  })
  await db.insert(schema.properties).values({
    id: propertyId,
    hostId,
    slug: `p7-${stamp}-${uid}`,
    title: `Phase7 ${label}`,
    description: "Phase 7 production acceptance fixture",
    propertyType: "Apartment",
    spaceType: "Entire place",
    bedrooms: 1,
    bathrooms: 1,
    beds: 1,
    maxGuests: 2,
    pricePerNight: 60000,
    hostBasePrice: 54000,
    city: "Lagos",
    neighborhood: "Ikoyi",
    state: "Lagos",
    latitude: 6.45,
    longitude: 3.43,
    powerType: "Grid",
    coverImage: "/images/placeholder-property.jpg",
    status: "PUBLISHED",
    moderationStatus: "NONE",
  })
  return { hostId, guestId, propertyId, guestEmail }
}

const createRequest = async (
  propertyId: string,
  guestId: string,
  guestEmail: string,
  dates = nextDates()
) => {
  const created = await bookingsService.createBooking(
    {
      propertyId,
      ...dates,
      guestCount: 1,
      guestFirstName: "A",
      guestLastName: "Guest",
      guestEmail,
      guestPhone: "+2348010000001",
    },
    { userId: guestId, role: "guest" } as any
  )
  return { ...created, dates }
}

describe("Phase 7 production acceptance", () => {
  it("proves Neon is not used — DATABASE_URL empty + PGlite dir set", () => {
    assert.equal(process.env.DATABASE_URL ?? "", "")
    assert.ok(
      (process.env.ILE_PGLITE_DIR || "").includes("phase7-test-db"),
      `expected phase7 PGlite dir, got ${process.env.ILE_PGLITE_DIR}`
    )
  })

  it("preserves 120s host / 10m payment windows", () => {
    assert.equal(HOST_RESPONSE_WINDOW_SECONDS, 120)
    assert.equal(PAYMENT_WINDOW_MINUTES, 10)
  })

  it("guest can discover published properties without auth session", async () => {
    const { propertyId } = await seedFixture("discover")
    const result = await getPublishedProperties({ limit: 50, offset: 0 })
    assert.ok(Array.isArray(result.properties))
    assert.ok(result.properties.some((p: any) => p.id === propertyId))
  })

  it("media URLs resolve absolute (storageKey merge path)", () => {
    const key = "ilestays.ng/properties/p1/abc.jpg"
    const absolute = resolveMediaUrl(`/api/uploads/image?key=${encodeURIComponent(key)}`, key)
    assert.match(absolute, /^https?:\/\//)
    assert.ok(absolute.includes(encodeURIComponent(key)) || absolute.includes(key))
  })

  it("host decline → CANCELLED + hold released", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("decline")
    const created = await createRequest(propertyId, guestId, guestEmail)
    assert.equal(created.booking.status, BOOKING_STATUS.PENDING_HOST)

    const declined = await bookingsService.declineBooking(
      created.booking.id,
      hostId,
      "Dates unavailable"
    )
    assert.equal(declined.booking.status, BOOKING_STATUS.CANCELLED)
    assert.equal(declined.booking.hostResponse, HOST_RESPONSE.DECLINED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 0)

    const avail = await bookingsService.checkAvailability(
      propertyId,
      created.dates.checkInDate,
      created.dates.checkOutDate
    )
    assert.equal(avail.available, true)
  })

  it("host timeout cannot accept — HOST_WINDOW_EXPIRED", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("hostto")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await db
      .update(schema.bookings)
      .set({ hostResponseDeadlineAt: new Date(Date.now() - 1000) })
      .where(eq(schema.bookings.id, created.booking.id))

    await assert.rejects(
      () => bookingsService.acceptBooking(created.booking.id, hostId),
      (err: any) => {
        assert.equal(err.code, "HOST_WINDOW_EXPIRED")
        return true
      }
    )

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.CANCELLED)
    assert.equal(booking.cancellationReason, CANCELLATION_REASON.HOST_WINDOW_EXPIRED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 0)
  })

  it("accept → PAYMENT_PENDING + PAYMENT_HOLD; windows set; never RESERVATION", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("accept")
    const created = await createRequest(propertyId, guestId, guestEmail)
    const before = Date.now()
    const accepted = await bookingsService.acceptBooking(created.booking.id, hostId)
    const after = Date.now()

    assert.equal(accepted.booking.status, BOOKING_STATUS.PAYMENT_PENDING)
    assert.notEqual(accepted.booking.status, BOOKING_STATUS.CONFIRMED)
    assert.ok(accepted.booking.paymentDeadlineAt)
    const deadlineMs = new Date(accepted.booking.paymentDeadlineAt!).getTime()
    const expectedMin = before + PAYMENT_WINDOW_MINUTES * 60 * 1000 - 2000
    const expectedMax = after + PAYMENT_WINDOW_MINUTES * 60 * 1000 + 2000
    assert.ok(deadlineMs >= expectedMin && deadlineMs <= expectedMax)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD)
  })

  it("normal successful booking → CONFIRMED + RESERVATION", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("success")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)
    assert.equal(init.success, true)

    const paid = await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_p7_ok_${stamp}`,
      paidAmountNaira: created.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })
    assert.equal(paid.success, true)
    assert.equal(paid.booking?.status, BOOKING_STATUS.CONFIRMED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.RESERVATION)
  })

  it("guest list reads do not invoke global expire", async () => {
    const { guestId } = await seedFixture("listg")
    const original = bookingsService.expireDueBookingsGlobal.bind(bookingsService)
    let globalCalls = 0
    ;(bookingsService as any).expireDueBookingsGlobal = async (...args: any[]) => {
      globalCalls += 1
      return original(...args)
    }
    try {
      await bookingsService.getUserBookings(guestId, { limit: 10, offset: 0 })
      assert.equal(globalCalls, 0)
    } finally {
      ;(bookingsService as any).expireDueBookingsGlobal = original
    }
  })

  it("host list reads do not invoke global expire", async () => {
    const { hostId } = await seedFixture("listh")
    const original = bookingsService.expireDueBookingsGlobal.bind(bookingsService)
    let globalCalls = 0
    ;(bookingsService as any).expireDueBookingsGlobal = async (...args: any[]) => {
      globalCalls += 1
      return original(...args)
    }
    try {
      const { hostsService } = await import("../backend/src/modules/hosts/hosts.service")
      await hostsService.getHostBookings(hostId)
      assert.equal(globalCalls, 0)
    } finally {
      ;(bookingsService as any).expireDueBookingsGlobal = original
    }
  })

  it("targeted expire releases only that hold; CONFIRMED untouched", async () => {
    const a = await seedFixture("texp_a")
    const b = await seedFixture("texp_b")
    const reqA = await createRequest(a.propertyId, a.guestId, a.guestEmail)
    const reqB = await createRequest(b.propertyId, b.guestId, b.guestEmail)
    await bookingsService.acceptBooking(reqA.booking.id, a.hostId)
    await bookingsService.acceptBooking(reqB.booking.id, b.hostId)

    const initB = await initializeBookingPayment(reqB.booking.id, reqB.accessToken)
    await processSuccessfulPayment({
      reference: initB.reference!,
      gatewayReference: `gw_p7_keep_${stamp}`,
      paidAmountNaira: reqB.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })

    await db
      .update(schema.bookings)
      .set({ paymentDeadlineAt: new Date(Date.now() - 1000) })
      .where(eq(schema.bookings.id, reqA.booking.id))

    const expired = await bookingsService.expireDueBookingsTargeted(reqA.booking.id)
    assert.ok(
      expired.bookingIds.includes(reqA.booking.id) || expired.paymentExpired >= 1
    )
    assert.ok(!expired.bookingIds.includes(reqB.booking.id))

    const [bookingA] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, reqA.booking.id))
    assert.equal(bookingA.status, BOOKING_STATUS.CANCELLED)

    const [bookingB] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, reqB.booking.id))
    assert.equal(bookingB.status, BOOKING_STATUS.CONFIRMED)

    const blocksB = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, reqB.booking.id))
    assert.equal(blocksB[0].type, AVAILABILITY_BLOCK_TYPE.RESERVATION)
  })

  it("cancel after confirmation stays CONFIRMED (refund workflow required)", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("caconf")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)
    await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_p7_caconf_${stamp}`,
      paidAmountNaira: created.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })

    await assert.rejects(
      () =>
        bookingsService.cancelBooking(
          created.booking.id,
          created.accessToken,
          "Guest wants refund"
        ),
      (err: any) => {
        assert.equal(err.code, "REFUND_REQUIRED")
        assert.equal(err.bookingStatus, BOOKING_STATUS.CONFIRMED)
        assert.ok(err.refund?.id)
        return true
      }
    )

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.CONFIRMED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.RESERVATION)
  })

  it("strict rate-limit does not fail-open unlimited when store unhealthy", async () => {
    markRateLimitStoreUnhealthy()
    const key = `login:phase7:${stamp}:${crypto.randomUUID().slice(0, 6)}`
    const limit = 5
    const results = []
    for (let i = 0; i < limit + 3; i++) {
      results.push(await consumeRateLimitAsync(key, limit, 60_000, "strict"))
    }
    const allowed = results.filter((r) => r.ok).length
    const blocked = results.filter((r) => !r.ok)
    assert.equal(allowed, limit)
    assert.ok(blocked.length >= 1)
    assert.ok(blocked[0].retryAfterSec >= 1)
    // Degraded memory fallback is fine; unlimited fail-open is not.
    assert.ok(
      blocked.every((r) => r.backend === "memory" || r.backend === "reject" || r.backend === "postgres")
    )
  })
})
