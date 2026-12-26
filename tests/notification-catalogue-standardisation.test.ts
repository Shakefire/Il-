import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  CATALOGUE,
  formatCatalogueDate,
  isProbeNotificationTitle,
  labelForCategory,
  renderCatalogue,
} from "../backend/src/modules/notifications/catalogue"
import {
  NOTIFICATION_EVENT,
  getRoutingRule,
  isChannelEligibleForEvent,
} from "../backend/src/modules/notifications/routing-matrix"
import { resolveAndroidChannel, ANDROID_CHANNELS } from "../backend/src/modules/notifications/android-channels"
import {
  isCriticalCategory,
  isMarketingCategory,
  PREFERENCE_UI_CATEGORIES,
} from "../backend/src/modules/notifications/preferences.service"

describe("Notification catalogue standardisation", () => {
  it("renders approved booking titles exactly", () => {
    assert.equal(renderCatalogue("GUEST_REQUEST_SUBMITTED", { property: "Lagoon Suite" }).title, "Request sent")
    assert.equal(
      renderCatalogue("GUEST_REQUEST_SUBMITTED", { property: "Lagoon Suite" }).body,
      "Your request for Lagoon Suite has been sent to the host. We'll let you know when they respond."
    )
    assert.equal(renderCatalogue("HOST_REQUEST_RECEIVED", {
      guest: "Ada",
      property: "Lagoon Suite",
      checkIn: "1 Dec 2026",
      checkOut: "3 Dec 2026",
    }).title, "New booking request")
    assert.equal(renderCatalogue("GUEST_HOST_ACCEPTED", { property: "Lagoon Suite", deadline: "2 Dec" }).title, "Your booking request was accepted")
    assert.equal(renderCatalogue("GUEST_HOST_DECLINED", { property: "Lagoon Suite" }).title, "Booking request declined")
    assert.equal(renderCatalogue("GUEST_PAYMENT_CONFIRMED", { property: "Lagoon Suite", date: "5 Dec" }).title, "Your stay is confirmed")
    assert.equal(renderCatalogue("HOST_BOOKING_CONFIRMED", { guest: "Ada", property: "Lagoon Suite", date: "5 Dec" }).title, "New confirmed booking")
    assert.ok(!renderCatalogue("HOST_BOOKING_CONFIRMED", { guest: "Ada", property: "Lagoon Suite", date: "5 Dec" }).body.includes("Net payout"))
    assert.equal(renderCatalogue("GUEST_CANCELLED_CONFIRMED", { guest: "Ada", property: "Lagoon Suite" }).title, "Booking cancelled")
    assert.equal(renderCatalogue("HOST_CANCELLED_CONFIRMED", { property: "Lagoon Suite" }).title, "Your booking was cancelled")
  })

  it("renders payments, reminders, KYC, support, security copy", () => {
    assert.equal(renderCatalogue("GUEST_PAYMENT_FAILED", { property: "Lagoon Suite" }).title, "Payment unsuccessful")
    assert.equal(renderCatalogue("HOST_PAYOUT_DISBURSED", { currency: "NGN", amount: "50000" }).title, "Payout sent")
    assert.equal(renderCatalogue("BOOKING_REFUND_PROCESSING", { property: "Lagoon Suite" }).title, "Refund processing")
    assert.equal(renderCatalogue("BOOKING_REFUND_PROCESSED", { amount: "NGN 10,000", property: "Lagoon Suite" }).title, "Refund processed")
    assert.equal(renderCatalogue("BOOKING_REFUND_FAILED", { property: "Lagoon Suite" }).title, "Refund needs attention")
    assert.equal(renderCatalogue("HOST_PAYOUT_DELAYED", {}).title, "Payout delayed")
    assert.equal(renderCatalogue("CHECK_IN_REMINDER", { property: "Lagoon Suite" }).title, "Check-in tomorrow")
    assert.equal(renderCatalogue("CHECK_OUT_REMINDER", { property: "Lagoon Suite", time: "11:00" }).title, "Checkout reminder")
    assert.ok(!renderCatalogue("CHECK_OUT_REMINDER", { property: "Lagoon Suite", time: "11:00" }).body.toLowerCase().includes("tomorrow"))
    assert.equal(renderCatalogue("GUEST_ARRIVAL_GUIDE", { property: "Lagoon Suite" }).title, "Arrival details available")
    assert.equal(renderCatalogue("HOST_KYC_APPROVED", {}).title, "You're verified")
    assert.equal(renderCatalogue("LISTING_PUBLISHED", { property: "Lagoon Suite" }).title, "Property published")
    assert.equal(renderCatalogue("HOST_NEW_REVIEW", { guest: "Ada", property: "Lagoon Suite" }).title, "New review received")
    assert.equal(renderCatalogue("PASSWORD_CHANGED", {}).title, "Password changed")
    assert.equal(renderCatalogue("SUPPORT_CASE_REPLY", {}).title, "Support team replied")
    assert.ok(!renderCatalogue("SUPPORT_CASE_REPLY", {}).body.includes("admin"))
    assert.equal(renderCatalogue("SUPPORT_CASE_RESOLVED", {}).title, "Support request resolved")
  })

  it("applies fallbacks for missing vars", () => {
    const msg = renderCatalogue("GUEST_REQUEST_SUBMITTED", {})
    assert.ok(msg.body.includes("your stay"))
    assert.equal(formatCatalogueDate("2026-12-05"), "5 Dec 2026")
  })

  it("isolates probe titles from product catalogue", () => {
    assert.equal(isProbeNotificationTitle("Ilé test"), true)
    assert.equal(isProbeNotificationTitle("Ilé detail test"), true)
    assert.equal(isProbeNotificationTitle("Ilé FCM probe"), true)
    assert.equal(isProbeNotificationTitle("[TEST] Campaign"), true)
    assert.equal(isProbeNotificationTitle("Request sent"), false)
    for (const key of Object.keys(CATALOGUE) as Array<keyof typeof CATALOGUE>) {
      assert.equal(isProbeNotificationTitle(CATALOGUE[key].title), false)
    }
  })

  it("maps categories to Android channels without duplicates", () => {
    assert.equal(resolveAndroidChannel("booking"), ANDROID_CHANNELS.booking)
    assert.equal(resolveAndroidChannel("payment"), ANDROID_CHANNELS.payment)
    assert.equal(resolveAndroidChannel("payout"), ANDROID_CHANNELS.payment)
    assert.equal(resolveAndroidChannel("reminder"), ANDROID_CHANNELS.reminders)
    assert.equal(resolveAndroidChannel("support"), ANDROID_CHANNELS.messages)
    assert.equal(resolveAndroidChannel("marketing"), ANDROID_CHANNELS.promotions)
    assert.equal(resolveAndroidChannel("kyc"), ANDROID_CHANNELS.general)
    const ids = Object.values(ANDROID_CHANNELS)
    assert.equal(new Set(ids).size, ids.length)
  })

  it("wires confirmed-cancel and refund events in routing matrix", () => {
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.GUEST_CANCELLED_CONFIRMED).category, "booking")
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.HOST_CANCELLED_CONFIRMED).category, "booking")
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.BOOKING_REFUND_PROCESSED).category, "payment")
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.BOOKING_REFUND_FAILED).category, "payment")
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.HOST_PAYOUT_DELAYED).category, "payout")
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.PASSWORD_CHANGED).category, "security")
    assert.equal(getRoutingRule(NOTIFICATION_EVENT.SUPPORT_CASE_RESOLVED).category, "support")
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.GUEST_CANCELLED_CONFIRMED, "mobilePush"), true)
    assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.BOOKING_REFUND_PROCESSED, "inbox"), true)
  })

  it("keeps marketing opt-out distinct from transactional categories", () => {
    assert.equal(isMarketingCategory("marketing"), true)
    assert.equal(isMarketingCategory("booking"), false)
    assert.equal(isMarketingCategory("payment"), false)
    assert.equal(isCriticalCategory("security"), true)
    assert.equal(isCriticalCategory("booking"), false)
    assert.equal(PREFERENCE_UI_CATEGORIES.length, 9)
    assert.deepEqual(
      PREFERENCE_UI_CATEGORIES.map((c) => c.label),
      [
        "Bookings",
        "Payments",
        "Stay reminders",
        "Host account",
        "Property management",
        "Reviews",
        "Support",
        "Security",
        "Promotions",
      ]
    )
    assert.equal(labelForCategory("booking"), "Bookings")
    assert.equal(labelForCategory("kyc"), "Host account")
    assert.equal(labelForCategory("marketing"), "Promotions")
  })
})
