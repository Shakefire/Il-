import { describe, it } from "node:test"
import assert from "node:assert/strict"
import {
  isWithinQuietHours,
  isValidHhMm,
  parseMinutes,
} from "../backend/src/modules/notifications/quiet-hours"
import {
  isCriticalCategory,
  isMarketingCategory,
} from "../backend/src/modules/notifications/preferences.service"
import {
  resolveAndroidChannel,
  ANDROID_CHANNELS,
} from "../backend/src/modules/notifications/android-channels"
import {
  NOTIFICATION_EVENT,
  getRoutingRule,
  isChannelEligibleForEvent,
} from "../backend/src/modules/notifications/routing-matrix"
import { campaignsService } from "../backend/src/modules/notifications/campaigns.service"

describe("Notification system extensions", () => {
  describe("quiet hours", () => {
    it("parses HH:MM and overnight windows", () => {
      assert.equal(isValidHhMm("22:00"), true)
      assert.equal(isValidHhMm("7:00"), false)
      assert.equal(parseMinutes("22:30"), 22 * 60 + 30)

      // Fixed local evaluation via explicit config + UTC date that maps
      // — use disabled / invalid as safety cases
      assert.equal(
        isWithinQuietHours({ enabled: false, start: "22:00", end: "07:00" }),
        false
      )
      assert.equal(
        isWithinQuietHours({ enabled: true, start: null, end: "07:00" }),
        false
      )
    })

    it("detects overnight quiet window with fixed clock", () => {
      // 23:30 in Lagos (UTC+1) = 22:30 UTC
      const late = new Date("2026-06-01T22:30:00.000Z")
      assert.equal(
        isWithinQuietHours(
          {
            enabled: true,
            start: "22:00",
            end: "07:00",
            timezone: "Africa/Lagos",
          },
          late
        ),
        true
      )
      // 12:00 Lagos = 11:00 UTC
      const noon = new Date("2026-06-01T11:00:00.000Z")
      assert.equal(
        isWithinQuietHours(
          {
            enabled: true,
            start: "22:00",
            end: "07:00",
            timezone: "Africa/Lagos",
          },
          noon
        ),
        false
      )
    })
  })

  describe("preferences policy", () => {
    it("locks critical categories and flags marketing", () => {
      assert.equal(isCriticalCategory("security"), true)
      assert.equal(isCriticalCategory("booking"), false)
      assert.equal(isMarketingCategory("marketing"), true)
      assert.equal(isMarketingCategory("announcement"), true)
      assert.equal(isMarketingCategory("booking"), false)
    })
  })

  describe("android channels", () => {
    it("maps categories to channel ids", () => {
      assert.equal(resolveAndroidChannel("booking"), ANDROID_CHANNELS.booking)
      assert.equal(resolveAndroidChannel("payment"), ANDROID_CHANNELS.payment)
      assert.equal(resolveAndroidChannel("message"), ANDROID_CHANNELS.messages)
      assert.equal(resolveAndroidChannel("reminder"), ANDROID_CHANNELS.reminders)
      assert.equal(resolveAndroidChannel("marketing"), ANDROID_CHANNELS.promotions)
      assert.equal(resolveAndroidChannel("product"), ANDROID_CHANNELS.general)
    })
  })

  describe("routing matrix extensions", () => {
    it("includes reminder and campaign events", () => {
      const checkIn = getRoutingRule(NOTIFICATION_EVENT.CHECK_IN_REMINDER)
      assert.equal(checkIn.category, "reminder")
      assert.equal(isChannelEligibleForEvent(NOTIFICATION_EVENT.CHECK_IN_REMINDER, "mobilePush"), true)

      const promo = getRoutingRule(NOTIFICATION_EVENT.MARKETING_CAMPAIGN)
      assert.equal(promo.category, "marketing")

      const announce = getRoutingRule(NOTIFICATION_EVENT.PLATFORM_ANNOUNCEMENT)
      assert.equal(announce.category, "announcement")
    })
  })

  describe("campaigns policy", () => {
    it("rejects non-relative deep links", async () => {
      await assert.rejects(
        () =>
          campaignsService.create({
            createdBy: "usr_admin_test",
            title: "Hello",
            body: "World body text",
            deepLink: "https://evil.example",
          }),
        /relative paths/
      )
    })

    it("exposes large-send threshold", () => {
      assert.ok(campaignsService.largeSendThreshold >= 100)
    })
  })
})
