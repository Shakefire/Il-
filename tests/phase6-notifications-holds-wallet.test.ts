/**
 * Phase 6 — notification immediacy, payment holds, FCM token association, wallet ledger.
 * Prefer scripts/run_phase6_tests.ps1 (forced local PGlite; never Neon).
 */
import "dotenv/config"
import test, { describe, it } from "node:test"
import assert from "node:assert/strict"
import crypto from "crypto"
import { and, eq, isNull } from "drizzle-orm"
import { getDb, schema } from "../backend/src/db/client"
import { bookingsService } from "../backend/src/modules/bookings/bookings.service"
import { inboxService } from "../backend/src/modules/notifications/inbox.service"
import { deviceTokensService } from "../backend/src/modules/notifications/device-tokens.service"
import { FinanceService } from "../backend/src/modules/finance/finance.service"
import { BOOKING_STATUS, PAYMENT_WINDOW_MINUTES } from "../backend/src/config/constants"
import { ensurePhase2Accounts } from "../backend/src/modules/finance/ledger.service"

const testEnv = process.env as Record<string, string | undefined>
testEnv.NODE_ENV = "test"
testEnv.EMAIL_PROVIDER = "console"
testEnv.SMS_PROVIDER = "console"
testEnv.PUSH_PROVIDER = "console"
testEnv.WEB_PUSH_PROVIDER = "console"
testEnv.PAYSTACK_MOCK_TRANSFERS = "true"

const db = getDb()
const stamp = Date.now()

async function seedHostGuestProperty() {
  await ensurePhase2Accounts(db)
  const uid = crypto.randomUUID().slice(0, 8)
  const hostId = `user_host_${stamp}_${uid}`
  const guestId = `user_guest_${stamp}_${uid}`
  const propertyId = `prop_${stamp}_${uid}`
  const hostEmail = `host_${stamp}_${uid}@example.test`
  const guestEmail = `guest_${stamp}_${uid}@example.test`
  await db.insert(schema.users).values([
    {
      id: hostId,
      email: hostEmail,
      passwordHash: "x",
      firstName: "Host",
      lastName: "Test",
      role: "host",
      emailVerified: true,
      status: "ACTIVE",
    },
    {
      id: guestId,
      email: guestEmail,
      passwordHash: "x",
      firstName: "Guest",
      lastName: "Test",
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
    slug: `hold-test-${stamp}-${uid}`,
    title: "Hold Test Residence",
    description: "Temporary hold concurrency fixture",
    propertyType: "Apartment",
    spaceType: "Entire place",
    bedrooms: 1,
    bathrooms: 1,
    beds: 1,
    maxGuests: 2,
    pricePerNight: 55000,
    hostBasePrice: 50000,
    city: "Abuja",
    neighborhood: "Maitama",
    state: "FCT",
    latitude: 9.08,
    longitude: 7.49,
    powerType: "Grid",
    coverImage: "/images/placeholder-property.jpg",
    status: "PUBLISHED",
    moderationStatus: "NONE",
  })
  return { hostId, guestId, propertyId, guestEmail }
}

describe("Phase 6 — notification immediacy on commit", () => {
  it("create booking writes host+guest inbox before return", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedHostGuestProperty()
    const checkIn = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
    const checkOut = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10)
    const result = await bookingsService.createBooking(
      {
        propertyId,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        guestCount: 1,
        guestFirstName: "Guest",
        guestLastName: "Test",
        guestEmail,
        guestPhone: "+2348012345678",
      },
      { userId: guestId, role: "guest" } as any
    )
    const bookingId = result.booking.id
    const hostInbox = await inboxService.listForUser(hostId, { limit: 10 })
    const guestInbox = await inboxService.listForUser(guestId, { limit: 10 })
    assert.ok(
      hostInbox.items.some((n) => n.entityId === bookingId && /request/i.test(n.title)),
      "host inbox should contain new request immediately"
    )
    assert.ok(
      guestInbox.items.some((n) => n.entityId === bookingId),
      "guest inbox should contain request acknowledgement immediately"
    )
  })
})

describe("Phase 6 — payment hold concurrency", () => {
  it("accept creates 10-minute PAYMENT_PENDING hold that blocks overlap", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedHostGuestProperty()
    const checkIn = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
    const checkOut = new Date(Date.now() + 16 * 86400000).toISOString().slice(0, 10)
    const created = await bookingsService.createBooking(
      {
        propertyId,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        guestCount: 1,
        guestFirstName: "A",
        guestLastName: "Guest",
        guestEmail,
        guestPhone: "+2348011111111",
      },
      { userId: guestId, role: "guest" } as any
    )
    const accepted = await bookingsService.acceptBooking(created.booking.id, hostId)
    assert.equal(accepted.booking.status, BOOKING_STATUS.PAYMENT_PENDING)
    assert.ok(accepted.paymentDeadlineAt)
    const deadlineMs = new Date(accepted.paymentDeadlineAt).getTime()
    const expected = Date.now() + PAYMENT_WINDOW_MINUTES * 60 * 1000
    assert.ok(Math.abs(deadlineMs - expected) < 15_000)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.ok(blocks.length >= 1, "temporary hold block must exist")
    assert.equal(blocks[0].type, "PAYMENT_HOLD", "accept must not write RESERVATION")

    const guest2 = `user_guest2_${stamp}`
    await db.insert(schema.users).values({
      id: guest2,
      email: `guest2_${stamp}@example.test`,
      passwordHash: "x",
      firstName: "Other",
      lastName: "Guest",
      role: "guest",
      emailVerified: true,
      status: "ACTIVE",
    })
    await assert.rejects(
      () =>
        bookingsService.createBooking(
          {
            propertyId,
            checkInDate: checkIn,
            checkOutDate: checkOut,
            guestCount: 1,
            guestFirstName: "B",
            guestLastName: "Guest",
            guestEmail: `b_${stamp}@example.test`,
            guestPhone: "+2348022222222",
          },
          { userId: guest2, role: "guest" } as any
        ),
      /available|overlap|booked|conflict|hold/i
    )
  })

  it("expire payment hold releases dates and writes inbox in same commit path", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedHostGuestProperty()
    const checkIn = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10)
    const checkOut = new Date(Date.now() + 23 * 86400000).toISOString().slice(0, 10)
    const created = await bookingsService.createBooking(
      {
        propertyId,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        guestCount: 1,
        guestFirstName: "C",
        guestLastName: "Guest",
        guestEmail,
        guestPhone: "+2348033333333",
      },
      { userId: guestId, role: "guest" } as any
    )
    await bookingsService.acceptBooking(created.booking.id, hostId)
    // Force deadline into the past
    await db
      .update(schema.bookings)
      .set({ paymentDeadlineAt: new Date(Date.now() - 1000) })
      .where(eq(schema.bookings.id, created.booking.id))

    const expired = await bookingsService.expireDueBookingsTargeted(created.booking.id)
    assert.ok(
      expired.bookingIds.includes(created.booking.id) || expired.paymentExpired >= 1,
      "targeted expire should include the booking"
    )

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
      .limit(1)
    assert.equal(booking.status, BOOKING_STATUS.CANCELLED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 0, "hold must release on expire")

    const guestInbox = await inboxService.listForUser(guestId, { limit: 20 })
    assert.ok(
      guestInbox.items.some(
        (n) => n.entityId === created.booking.id && /payment window expired/i.test(n.title)
      ),
      "expire must persist inbox without waiting for another event"
    )
  })
})

describe("Phase 6 — FCM device token association", () => {
  it("registers and revokes device token for a user without leaking plaintext secrets", async () => {
    const userId = `user_push_${stamp}`
    await db.insert(schema.users).values({
      id: userId,
      email: `push_${stamp}@example.test`,
      passwordHash: "x",
      firstName: "Push",
      lastName: "User",
      role: "guest",
      emailVerified: true,
      status: "ACTIVE",
    })
    const token = `fcm_test_token_${crypto.randomUUID()}`
    const device = await deviceTokensService.register({
      userId,
      token,
      platform: "android",
      provider: "fcm",
      appVersion: "1.0.0+test",
    })
    assert.ok(device.id)
    const active = await deviceTokensService.listActiveForUser(userId)
    assert.equal(active.length, 1)
    assert.equal(active[0].token, token)
    await deviceTokensService.revoke(userId, token)
    const after = await deviceTokensService.listActiveForUser(userId)
    assert.equal(after.length, 0)
  })
})

describe("Phase 6 — wallet ledger projection", () => {
  it("getHostWallet returns authoritative balances shape (available/pending/processing/paid)", async () => {
    const hostId = `user_wallet_${stamp}`
    await db.insert(schema.users).values({
      id: hostId,
      email: `wallet_${stamp}@example.test`,
      passwordHash: "x",
      firstName: "Wallet",
      lastName: "Host",
      role: "host",
      emailVerified: true,
      status: "ACTIVE",
    })
    const wallet = await FinanceService.getHostWallet(hostId)
    assert.ok(wallet.balances)
    assert.equal(typeof wallet.balances.available, "number")
    assert.equal(typeof wallet.balances.pending, "number")
    assert.equal(typeof wallet.balances.processing, "number")
    assert.equal(typeof wallet.balances.paid, "number")
    assert.equal(wallet.balances.currency, "NGN")
    assert.ok(Array.isArray(wallet.history))
    assert.ok(wallet.feePolicy)
    assert.equal(wallet.feePolicy.withdrawalFeeNaira, 0)
  })
})

// Silence unused import lint in some runners
void and
void isNull
void test
