import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { buildAllEmailPreviews } from "../scripts/preview_all_emails"
import {
  bookingConfirmationEmail,
  bookingRefundEmail,
  emailOtpEmail,
  formatDisplayDateTime,
  hostBookingConfirmedEmail,
  hostBookingRequestEmail,
} from "../backend/src/modules/notifications/notifications.service"
import { CATALOGUE, renderCatalogue } from "../backend/src/modules/notifications/catalogue"
import {
  NOTIFICATION_EVENT,
  getRoutingRule,
  isChannelEligibleForEvent,
} from "../backend/src/modules/notifications/routing-matrix"
import {
  ESSENTIAL_UNCAPPED_EVENTS,
  getFrequencyPolicy,
} from "../backend/src/modules/notifications/frequency-control"
import { GuestMessages, sanitizeGuestAlert } from "../src/lib/guest-messages"
import { HostMessages } from "../src/lib/host-messages"
import { guestRefundStatusMessage } from "../src/lib/phase9-cancel-ui"

describe("Ilé communications refinement & noise reduction", () => {
  it("renders all 34 email previews cleanly without undefined/null/NaN or unsupported claims", () => {
    const previews = buildAllEmailPreviews()
    assert.ok(previews.length >= 34)

    for (const { id, payload } of previews) {
      assert.ok(payload.subject.trim().length > 0, `${id} missing subject`)
      assert.ok(payload.html.includes("<!DOCTYPE html>"), `${id} missing doctype`)
      assert.ok(payload.html.includes("ile-logo.png"), `${id} missing Ilé logo`)
      assert.ok(payload.html.includes("color-scheme"), `${id} missing dark-mode meta`)
      assert.ok(!payload.html.includes("undefined"), `${id} contains 'undefined'`)
      assert.ok(!payload.html.includes("NaN"), `${id} contains 'NaN'`)
      assert.ok(!payload.html.includes("24/7 Helpline"), `${id} has unsupported 24/7 helpline claim`)
      assert.ok(!payload.html.includes("+234 800 453 7829"), `${id} has hardcoded helpline phone`)
      assert.ok(!payload.html.includes("AWAITING HOST"), `${id} exposes raw enum`)
      assert.ok((payload.text || "").trim().length > 0, `${id} missing plain text fallback`)
    }
  })

  it("never exposes host private phone or gate code in ordinary booking confirmation email", () => {
    const confirmed = bookingConfirmationEmail({
      guestName: "Amaka Okafor",
      guestEmail: "guest@example.test",
      propertyTitle: "The Palms Terrace",
      referenceCode: "ILE-9911",
      checkIn: "2026-12-28",
      checkOut: "2026-12-30",
      totalAmount: 250000,
      bookingStatus: "CONFIRMED",
      hostPhone: "+2348099999999",
      accessGateCode: "SECRET-GATE-42",
    })
    assert.equal(confirmed.subject, "Your stay is confirmed — The Palms Terrace")
    assert.ok(!confirmed.html.includes("+2348099999999"))
    assert.ok(!confirmed.html.includes("SECRET-GATE-42"))
    assert.ok(!confirmed.html.toLowerCase().includes("separate arrival email"))
  })

  it("formats ISO deadlines cleanly into Lagos time instead of raw ISO strings", () => {
    const formatted = formatDisplayDateTime("2026-12-27T14:30:00.000Z")
    assert.ok(formatted.includes("WAT"))
    assert.ok(!formatted.includes("T14:30:00"))

    const req = hostBookingRequestEmail({
      hostName: "Tunde",
      hostEmail: "host@example.test",
      propertyTitle: "Maitama Loft",
      referenceCode: "ILE-1001",
      guestName: "Amaka",
      guestCount: 2,
      checkIn: "2026-12-28",
      checkOut: "2026-12-30",
      hostResponseDeadlineAt: "2026-12-27T14:30:00.000Z",
      totalAmount: 200000,
    })
    assert.ok(!req.html.includes("2026-12-27T14:30:00.000Z"))
    assert.ok(req.html.includes("WAT"))
  })

  it("distinguishes refund processing, completed, and failed states accurately", () => {
    const proc = bookingRefundEmail({
      guestName: "Amaka",
      guestEmail: "guest@example.test",
      propertyTitle: "Maitama Loft",
      referenceCode: "ILE-1001",
      refundAmount: 180000,
      status: "PROCESSING",
    })
    assert.match(proc.subject, /being processed/i)

    const done = bookingRefundEmail({
      guestName: "Amaka",
      guestEmail: "guest@example.test",
      propertyTitle: "Maitama Loft",
      referenceCode: "ILE-1001",
      refundAmount: 180000,
      status: "PROCESSED",
    })
    assert.match(done.subject, /has been processed/i)

    const failed = bookingRefundEmail({
      guestName: "Amaka",
      guestEmail: "guest@example.test",
      propertyTitle: "Maitama Loft",
      referenceCode: "ILE-1001",
      refundAmount: 180000,
      status: "FAILED",
    })
    assert.match(failed.html, /needs attention/i)
  })

  it("preserves OTP code, expiry, and security warning", () => {
    const otp = emailOtpEmail({ name: "Amaka", email: "guest@example.test", code: "551209" })
    assert.ok(otp.html.includes("551209"))
    assert.match(otp.html, /15 minutes/i)
    assert.match(otp.html, /never share/i)
  })

  it("never describes held host earnings as already paid", () => {
    const hostConf = hostBookingConfirmedEmail({
      hostName: "Tunde",
      hostEmail: "host@example.test",
      propertyTitle: "Maitama Loft",
      referenceCode: "ILE-1001",
      guestName: "Amaka",
      guestEmail: "guest@example.test",
      checkIn: "2026-12-28",
      checkOut: "2026-12-30",
      numberOfNights: 2,
      guestCount: 2,
      grossAmount: 200000,
      commissionAmount: 20000,
      netPayout: 180000,
    })
    assert.match(hostConf.html, /expected earnings/i)
    assert.match(hostConf.html, /payout schedule/i)
  })

  it("enforces noise reduction in routing matrix while keeping essential SMS/push intact", () => {
    // Noisy SMS suppressed
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_REQUEST_SUBMITTED, "sms"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_HOST_DECLINED, "sms"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_HOST_WINDOW_EXPIRED, "sms"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_CANCELLED_BEFORE_PAYMENT, "sms"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_ARRIVAL_GUIDE, "sms"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.CHECK_IN_REMINDER, "sms"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.LISTING_PUBLISHED, "sms"), false)

    // Transient / redundant push suppressed
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_PAYMENT_PROCESSING, "mobilePush"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.HOST_KYC_SUBMITTED, "mobilePush"), false)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.ACCOUNT_DETAILS_UPDATED, "mobilePush"), false)

    // Essential SMS preserved
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.HOST_REQUEST_RECEIVED, "sms"), true)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_HOST_ACCEPTED, "sms"), true)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_PAYMENT_CONFIRMED, "sms"), true)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.HOST_BOOKING_CONFIRMED, "sms"), true)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_PAYMENT_FAILED, "sms"), true)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_PAYMENT_WINDOW_EXPIRED, "sms"), true)

    // Essential email & inbox preserved
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.GUEST_PAYMENT_CONFIRMED).email, true)
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.GUEST_PAYMENT_CONFIRMED).inbox, true)
  })

  it("enforces frequency caps on non-critical events and never caps essential events", () => {
    for (const essential of Array.from(ESSENTIAL_UNCAPPED_EVENTS)) {
      assert.equal(getFrequencyPolicy(essential), null, `${essential} must never be capped`)
    }
    assert.ok(getFrequencyPolicy(NOTIFICATION_EVENT.MARKETING_CAMPAIGN) !== null)
    assert.ok(getFrequencyPolicy(NOTIFICATION_EVENT.KYC_INCOMPLETE_REMINDER) !== null)
    assert.ok(getFrequencyPolicy(NOTIFICATION_EVENT.LISTING_INCOMPLETE_REMINDER) !== null)
  })

  it("renders all 43 catalogue templates without raw placeholders", () => {
    const keys = Object.keys(CATALOGUE) as Array<keyof typeof CATALOGUE>
    assert.equal(keys.length, 43)
    for (const key of keys) {
      const rendered = renderCatalogue(key, {})
      assert.ok(rendered.title.length > 0)
      assert.ok(!rendered.body.includes("{"))
      assert.ok(!rendered.body.includes("}"))
    }
  })

  it("sanitizes raw technical errors cleanly in shared web copy modules", () => {
    assert.equal(
      sanitizeGuestAlert("Error: Request failed with status code 403"),
      "You don't have permission to make this change."
    )
    assert.equal(
      sanitizeGuestAlert("Failed to update property"),
      "We couldn't save your changes. Please try again."
    )
    assert.ok(!GuestMessages.genericError.includes("Something went wrong"))
    assert.ok(!HostMessages.earningsReleaseNote.includes("payout mode"))
    assert.ok(!(guestRefundStatusMessage({ status: "PROCESSED" }) || "").includes("Paystack"))
  })
})
