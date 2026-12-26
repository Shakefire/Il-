/**
 * Payment-confirmed reservation enforcement + availability repair (local PGlite only).
 * Prefer: powershell -File scripts/run_reservation_enforcement_tests.ps1
 */
import "dotenv/config"
import { describe, it } from "node:test"
import assert from "node:assert/strict"
import crypto from "crypto"
import { eq } from "drizzle-orm"
import { getDb, schema } from "../backend/src/db/client"
import { bookingsService } from "../backend/src/modules/bookings/bookings.service"
import { hostsService } from "../backend/src/modules/hosts/hosts.service"
import {
  initializeBookingPayment,
  processSuccessfulPayment,
  processFailedPayment,
} from "../backend/src/modules/payments/payments.service"
import {
  applyAvailabilityRepair,
  inventoryStaleAvailability,
} from "../backend/src/modules/bookings/availability-repair"
import {
  AVAILABILITY_BLOCK_TYPE,
  BOOKING_STATUS,
  HOST_RESPONSE,
  PAYMENT_WINDOW_MINUTES,
} from "../backend/src/config/constants"
import { ensurePhase2Accounts } from "../backend/src/modules/finance/ledger.service"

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
let dayOffset = 400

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
  const hostId = `user_host_res_${stamp}_${uid}`
  const guestId = `user_guest_res_${stamp}_${uid}`
  const propertyId = `prop_res_${stamp}_${uid}`
  const guestEmail = `guest_res_${stamp}_${uid}@example.test`
  await db.insert(schema.users).values([
    {
      id: hostId,
      email: `host_res_${stamp}_${uid}@example.test`,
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
    slug: `res-enf-${stamp}-${uid}`,
    title: `Reservation Enforcement ${label}`,
    description: "Payment-confirmed reservation fixture",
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

describe("Payment-confirmed reservation enforcement", () => {
  it("accept without payment → PAYMENT_HOLD only (not RESERVATION / not CONFIRMED)", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("accept")
    const created = await createRequest(propertyId, guestId, guestEmail)
    assert.equal(created.booking.status, BOOKING_STATUS.PENDING_HOST)

    const accepted = await bookingsService.acceptBooking(created.booking.id, hostId)
    assert.equal(accepted.booking.status, BOOKING_STATUS.PAYMENT_PENDING)
    assert.equal(accepted.booking.hostResponse, HOST_RESPONSE.ACCEPTED)
    assert.notEqual(accepted.booking.status, BOOKING_STATUS.CONFIRMED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD)
    assert.notEqual(blocks[0].type, AVAILABILITY_BLOCK_TYPE.RESERVATION)

    const cal = await hostsService.getPropertyAvailability(hostId, propertyId)
    const block = cal.blocks.find((b: any) => b.bookingId === created.booking.id)
    assert.equal(block?.isConfirmedReservation, false)
    assert.equal(block?.isTemporaryHold, true)
    assert.equal(block?.holdKind, "payment_hold")
  })

  it("payment-pending temporary hold blocks overlapping purchase", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("hold")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)

    const avail = await bookingsService.checkAvailability(
      propertyId,
      created.dates.checkInDate,
      created.dates.checkOutDate
    )
    assert.equal(avail.available, false)

    const guest2 = `user_g2_${stamp}_${crypto.randomUUID().slice(0, 6)}`
    await db.insert(schema.users).values({
      id: guest2,
      email: `${guest2}@example.test`,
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
            checkInDate: created.dates.checkInDate,
            checkOutDate: created.dates.checkOutDate,
            guestCount: 1,
            guestFirstName: "B",
            guestLastName: "Guest",
            guestEmail: `b_${guest2}@example.test`,
            guestPhone: "+2348020000002",
          },
          { userId: guest2, role: "guest" } as any
        ),
      /available|overlap|booked|conflict|hold/i
    )
  })

  it("verified Paystack payment → CONFIRMED + RESERVATION block", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("pay")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)
    assert.equal(init.success, true)

    const paid = await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_ok_${stamp}`,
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
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.RESERVATION)

    const cal = await hostsService.getPropertyAvailability(hostId, propertyId)
    const block = cal.blocks.find((b: any) => b.bookingId === created.booking.id)
    assert.equal(block?.isConfirmedReservation, true)
    assert.equal(block?.holdKind, "confirmed")
  })

  it("cancel unpaid → availability restored immediately", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("cancel")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    await bookingsService.cancelBooking(
      created.booking.id,
      created.accessToken,
      "Guest cancelled before pay"
    )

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

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.CANCELLED)
  })

  it("expire unpaid → availability restored", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("expire")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    await db
      .update(schema.bookings)
      .set({ paymentDeadlineAt: new Date(Date.now() - 1000) })
      .where(eq(schema.bookings.id, created.booking.id))

    const expired = await bookingsService.expireDueBookingsTargeted(created.booking.id)
    assert.ok(
      expired.bookingIds.includes(created.booking.id) || expired.paymentExpired >= 1
    )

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

  it("failed payment does not confirm; hold remains until window ends", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("fail")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)
    assert.equal(init.success, true)

    const failed = await processFailedPayment({
      reference: init.reference!,
      reason: "Card declined",
      outcome: "failed",
    })
    assert.equal(failed.processed, true)
    assert.equal(failed.bookingStatus, BOOKING_STATUS.PAYMENT_PENDING)

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.PAYMENT_PENDING)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD)
  })

  it("duplicate webhook confirm is idempotent — stays CONFIRMED once", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("dup")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)

    const first = await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_dup_${stamp}`,
      paidAmountNaira: created.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })
    assert.equal(first.booking?.status, BOOKING_STATUS.CONFIRMED)

    const second = await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_dup_${stamp}`,
      paidAmountNaira: created.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })
    assert.equal(second.booking?.status, BOOKING_STATUS.CONFIRMED)

    const earnings = await db
      .select()
      .from(schema.hostEarnings)
      .where(eq(schema.hostEarnings.bookingId, created.booking.id))
    assert.equal(earnings.length, 1)
  })

  it("late payment after expiration → reconciliation only (no revive / no RESERVATION)", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("late")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)

    await db
      .update(schema.bookings)
      .set({ paymentDeadlineAt: new Date(Date.now() - 1000) })
      .where(eq(schema.bookings.id, created.booking.id))
    await bookingsService.expireDueBookingsTargeted(created.booking.id)

    const late = await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_late_${stamp}`,
      paidAmountNaira: created.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })
    assert.equal((late as any).reconciliationRequired || (late as any).bookingConfirmed === false, true)
    assert.notEqual(late.booking?.status, BOOKING_STATUS.CONFIRMED)

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.CANCELLED)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 0)

    const earnings = await db
      .select()
      .from(schema.hostEarnings)
      .where(eq(schema.hostEarnings.bookingId, created.booking.id))
    assert.equal(earnings.length, 0)
  })

  it("two guests same dates — only one active hold succeeds", async () => {
    const { propertyId } = await seedFixture("race")
    const dates = nextDates()
    const body = {
      propertyId,
      guestCount: 1,
      guestFirstName: "Race",
      guestPhone: "+2348030000003",
      ...dates,
    }
    const [a, b] = await Promise.allSettled([
      bookingsService.createBooking({
        ...body,
        guestLastName: "One",
        guestEmail: `race1_${stamp}@example.test`,
      }),
      bookingsService.createBooking({
        ...body,
        guestLastName: "Two",
        guestEmail: `race2_${stamp}@example.test`,
      }),
    ])
    const ok = [a, b].filter((r) => r.status === "fulfilled")
    const fail = [a, b].filter((r) => r.status === "rejected")
    assert.equal(ok.length, 1)
    assert.equal(fail.length, 1)
  })

  it("restore after cancel/expire allows a new booking on same dates", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("restore")
    const dates = nextDates()
    const first = await createRequest(propertyId, guestId, guestEmail, dates)
    await bookingsService.acceptBooking(first.booking.id, hostId)
    await bookingsService.cancelBooking(first.booking.id, first.accessToken, "release")

    const second = await createRequest(
      propertyId,
      guestId,
      `restored_${stamp}@example.test`,
      dates
    )
    assert.equal(second.booking.status, BOOKING_STATUS.PENDING_HOST)
    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, second.booking.id))
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.REQUEST_HOLD)
  })

  it("preserves confirmed paid reservation blocks", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("keep")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    const init = await initializeBookingPayment(created.booking.id, created.accessToken)
    await processSuccessfulPayment({
      reference: init.reference!,
      gatewayReference: `gw_keep_${stamp}`,
      paidAmountNaira: created.booking.totalAmount,
      currency: "NGN",
      method: "CARD",
    })

    // Seed a stale cancelled hold on another property then repair
    const repair = await applyAvailabilityRepair()
    assert.equal(repair.applied, true)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.RESERVATION)

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.CONFIRMED)
  })

  it("preserves manual host blocks through repair", async () => {
    const { hostId, propertyId } = await seedFixture("manual")
    const start = new Date(Date.now() + 900 * 86400000).toISOString().slice(0, 10)
    const end = new Date(Date.now() + 902 * 86400000).toISOString().slice(0, 10)
    const blocked = await hostsService.blockPropertyDates(hostId, propertyId, start, end)
    assert.equal(blocked.block.type, AVAILABILITY_BLOCK_TYPE.MANUAL_BLOCK)

    // Insert a stale cancelled booking hold that repair should release
    const staleBookingId = `bkg_stale_${stamp}`
    await db.insert(schema.bookings).values({
      id: staleBookingId,
      referenceCode: `ILE-STALE-${stamp}`,
      propertyId,
      guestFirstName: "Stale",
      guestLastName: "Hold",
      guestEmail: `stale_${stamp}@example.test`,
      guestPhone: "+2348040000004",
      guestCount: 1,
      checkInDate: start,
      checkOutDate: end,
      numberOfNights: 2,
      nightlyPrice: 50000,
      cleaningFee: 0,
      serviceFee: 0,
      totalAmount: 100000,
      currency: "NGN",
      status: BOOKING_STATUS.CANCELLED,
      cancellationReason: "PAYMENT_WINDOW_EXPIRED",
      cancelledAt: new Date(),
      accessToken: crypto.randomBytes(16).toString("hex"),
    })
    await db.insert(schema.availabilityBlocks).values({
      id: `blk_stale_${stamp}`,
      propertyId,
      bookingId: staleBookingId,
      startDate: start,
      endDate: end,
      type: AVAILABILITY_BLOCK_TYPE.RESERVATION,
    })

    const before = await inventoryStaleAvailability()
    assert.ok(before.cancelledStillBlocking >= 1)

    const repair = await applyAvailabilityRepair()
    assert.equal(repair.applied, true)
    assert.ok(repair.appliedCount >= 1)

    const manual = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.id, blocked.block.id))
    assert.equal(manual.length, 1)
    assert.equal(manual[0].type, AVAILABILITY_BLOCK_TYPE.MANUAL_BLOCK)

    const staleBlocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, staleBookingId))
    assert.equal(staleBlocks.length, 0)

    // Booking history row preserved
    const [staleBooking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, staleBookingId))
    assert.equal(staleBooking.status, BOOKING_STATUS.CANCELLED)
  })

  it("repair retypes mis-labeled PAYMENT_PENDING RESERVATION → PAYMENT_HOLD", async () => {
    const { hostId, guestId, propertyId, guestEmail } = await seedFixture("retype")
    const created = await createRequest(propertyId, guestId, guestEmail)
    await bookingsService.acceptBooking(created.booking.id, hostId)
    // Simulate legacy bug: accept wrote RESERVATION
    await db
      .update(schema.availabilityBlocks)
      .set({ type: AVAILABILITY_BLOCK_TYPE.RESERVATION })
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))

    const repair = await applyAvailabilityRepair()
    assert.equal(repair.applied, true)

    const blocks = await db
      .select()
      .from(schema.availabilityBlocks)
      .where(eq(schema.availabilityBlocks.bookingId, created.booking.id))
    assert.equal(blocks[0].type, AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD)

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, created.booking.id))
    assert.equal(booking.status, BOOKING_STATUS.PAYMENT_PENDING)
    assert.ok(booking.paymentDeadlineAt)
    const remaining =
      new Date(booking.paymentDeadlineAt!).getTime() - Date.now()
    assert.ok(remaining > 0 && remaining <= PAYMENT_WINDOW_MINUTES * 60 * 1000 + 5000)
  })
})
