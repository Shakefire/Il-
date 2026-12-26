/**
 * P1 — Webhook HTTP route + signature + idempotency (local PGlite, mock secret).
 * Exercises the Next.js route handler and the payments service, not live Paystack.
 */
import assert from "node:assert/strict"
import { describe, it, before } from "node:test"
import crypto from "crypto"
import { eq } from "drizzle-orm"

process.env.DATABASE_URL = ""
process.env.ILE_PGLITE_DIR = process.env.ILE_PGLITE_DIR || ".data/webhook-http-test"
process.env.NODE_ENV = "test"
process.env.EMAIL_PROVIDER = "console"
process.env.SMS_PROVIDER = "console"
process.env.PAYSTACK_SECRET_KEY = "sk_test_webhook_http_local_only_not_live"
process.env.PAYSTACK_MOCK_TRANSFERS = "true"

const secret = process.env.PAYSTACK_SECRET_KEY
const sign = (body: string) => crypto.createHmac("sha512", secret!).update(body).digest("hex")

describe("Webhook HTTP route idempotency", () => {
  before(async () => {
    const { initAndSeedDb } = await import("../backend/src/db/seed")
    await initAndSeedDb()
  })

  it("rejects invalid signature via Next route", async () => {
    const { POST } = await import("../src/app/api/payments/webhook/route")
    const body = JSON.stringify({ event: "charge.success", data: { id: "x", reference: "none" } })
    const req = new Request("http://localhost/api/payments/webhook", {
      method: "POST",
      headers: { "x-paystack-signature": "deadbeef", "content-type": "application/json" },
      body,
    })
    const res = await POST(req as any)
    assert.ok(res.status === 400 || res.status === 401 || res.status === 403)
  })

  it("replays same event id twice — second is already processed; journals do not double", async () => {
    const { getDb, schema } = await import("../backend/src/db/client")
    const { POST } = await import("../src/app/api/payments/webhook/route")
    const db = getDb()
    const ts = Date.now()
    const bookingId = `bkg_wh_${ts}`
    const hostId = `host_wh_${ts}`
    const reference = `ile_wh_${ts}`
    const eventId = `chg_wh_${ts}`

    await db.insert(schema.users).values({
      id: hostId,
      email: `${hostId}@test.ile.ng`,
      passwordHash: "h",
      firstName: "W",
      lastName: "H",
      role: "host",
      emailVerified: true,
      status: "ACTIVE",
    }).onConflictDoNothing()
    await db.insert(schema.properties).values({
      id: `prop_wh_${ts}`,
      hostId,
      slug: `wh-${ts}`,
      title: "Webhook Stay",
      description: "wh",
      propertyType: "Apartment",
      pricePerNight: 50000,
      hostBasePrice: 45000,
      city: "Lagos",
      neighborhood: "VI",
      state: "Lagos",
      latitude: 6.4,
      longitude: 3.4,
      powerType: "Grid",
      coverImage: "/x.jpg",
      status: "PUBLISHED",
    }).onConflictDoNothing()
    await db.insert(schema.bookings).values({
      id: bookingId,
      referenceCode: `WH${String(ts).slice(-8)}`,
      propertyId: `prop_wh_${ts}`,
      guestFirstName: "G",
      guestLastName: "W",
      guestEmail: `g_wh_${ts}@test.ile.ng`,
      guestPhone: "+2348010000001",
      checkInDate: "2027-01-10",
      checkOutDate: "2027-01-12",
      numberOfNights: 2,
      nightlyPrice: 50000,
      totalAmount: 100000,
      accommodationSubtotal: 100000,
      hostNetAmount: 90000,
      hostCommissionAmount: 10000,
      currency: "NGN",
      status: "PAYMENT_PENDING",
      accessToken: crypto.randomBytes(8).toString("hex"),
    })
    await db.insert(schema.payments).values({
      id: `pay_wh_${ts}`,
      bookingId,
      reference,
      amount: 100000,
      currency: "NGN",
      method: "card",
      status: "INITIALIZED",
      gatewayProvider: "PAYSTACK",
      gatewayReference: reference,
    })

    const payload = JSON.stringify({
      event: "charge.success",
      data: {
        id: eventId,
        reference,
        amount: 10177700,
        fees: 177700,
        currency: "NGN",
        status: "success",
        paid_at: new Date().toISOString(),
      },
    })
    const signature = sign(payload)
    const journalsBefore = await db.select({ id: schema.ledgerJournals.id }).from(schema.ledgerJournals)

    const req1 = new Request("http://localhost/api/payments/webhook", {
      method: "POST",
      headers: { "x-paystack-signature": signature, "content-type": "application/json" },
      body: payload,
    })
    const res1 = await POST(req1 as any)
    assert.equal(res1.status, 200)
    const body1 = await res1.json()
    assert.ok(body1.success !== false)

    const req2 = new Request("http://localhost/api/payments/webhook", {
      method: "POST",
      headers: { "x-paystack-signature": signature, "content-type": "application/json" },
      body: payload,
    })
    const res2 = await POST(req2 as any)
    assert.equal(res2.status, 200)
    const body2 = await res2.json()
    assert.match(String(body2.message || body2.status || ""), /already processed|duplicate|success/i)

    const journalsAfter = await db.select({ id: schema.ledgerJournals.id }).from(schema.ledgerJournals)
    // Second delivery must not create a second BOOKING_PAYMENT_RECEIVED for the same reference
    const paymentJournals = await db
      .select()
      .from(schema.ledgerJournals)
      .where(eq(schema.ledgerJournals.reference, reference))
    const paymentReceived = paymentJournals.filter((j) => j.eventType === "BOOKING_PAYMENT_RECEIVED")
    assert.ok(paymentReceived.length <= 1)
    assert.ok(journalsAfter.length >= journalsBefore.length)

    const [payment] = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.reference, reference))
      .limit(1)
    assert.equal(payment?.status, "SUCCESS")
  })
})
