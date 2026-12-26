import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  resolveWebPushEndpoint,
  isWebPushSendReady,
  isWebPushPublicConfigured,
  getWebPushPublicKey,
} from "../backend/src/modules/notifications/web-push.service"
import { validateDeviceToken } from "../backend/src/modules/notifications/recipient-validator"
import {
  NOTIFICATION_EVENT,
  isChannelEligibleForEvent,
} from "../backend/src/modules/notifications/routing-matrix"

const root = process.cwd()

describe("Web push release completion", () => {
  it("exposes VAPID public helpers and send-ready gate", () => {
    assert.equal(typeof getWebPushPublicKey(), "string")
    assert.equal(isWebPushPublicConfigured(), true)
    // Private key intentionally unset in this environment → send not ready
    assert.equal(isWebPushSendReady(), false)
  })

  it("resolves JSON PushSubscription tokens to endpoint URLs", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc-web-sub"
    const json = JSON.stringify({
      endpoint,
      keys: { p256dh: "x", auth: "y" },
    })
    assert.equal(resolveWebPushEndpoint(json), endpoint)
    assert.equal(resolveWebPushEndpoint(endpoint), endpoint)
    assert.equal(validateDeviceToken(json, "web_push").valid, true)
    assert.equal(validateDeviceToken("not-a-url", "web_push").valid, false)
  })

  it("keeps web push channel independent in routing matrix", () => {
    assert.equal(
      isChannelEligibleForEvent(
        NOTIFICATION_EVENT.HOST_BOOKING_CONFIRMED,
        "webPush"
      ),
      true
    )
    assert.equal(
      isChannelEligibleForEvent(
        NOTIFICATION_EVENT.GUEST_PAYMENT_CONFIRMED,
        "inbox"
      ),
      true
    )
    assert.equal(
      isChannelEligibleForEvent(
        NOTIFICATION_EVENT.SUPPORT_MESSAGE_RECEIVED,
        "webPush"
      ),
      true
    )
  })

  it("service worker + client lifecycle sources exist", () => {
    const sw = readFileSync(join(root, "public/sw.js"), "utf8")
    assert.match(sw, /addEventListener\("push"/)
    assert.match(sw, /notificationclick/)

    const client = readFileSync(join(root, "src/lib/web-push-client.ts"), "utf8")
    assert.match(client, /enableWebPushAfterUserAction/)
    assert.match(client, /disableWebPush/)
    assert.match(client, /revokeWebPushOnLogout/)
    assert.match(client, /syncWebPushIfAlreadyGranted/)
    assert.match(client, /provider:\s*"web_push"/)

    const prefs = readFileSync(
      join(root, "src/app/notifications/preferences/page.tsx"),
      "utf8"
    )
    assert.match(prefs, /Browser alerts/)
    assert.match(prefs, /disableWebPush/)
  })

  it("web-push adapter deactivates expired subs without touching FCM provider filter", () => {
    const src = readFileSync(
      join(root, "backend/src/modules/notifications/web-push.service.ts"),
      "utf8"
    )
    assert.match(src, /deactivateInvalidSubscription/)
    assert.match(src, /provider,\s*"web_push"/)
    assert.match(src, /statusCode === 404 \|\| err\?\.statusCode === 410/)
    assert.match(src, /isWebPushSendReady/)
  })

  it("env example documents WEB_PUSH_VAPID_PRIVATE_KEY secret name", () => {
    const example = readFileSync(join(root, ".env.example"), "utf8")
    assert.match(example, /WEB_PUSH_VAPID_PRIVATE_KEY/)
    assert.match(example, /WEB_PUSH_VAPID_PUBLIC_KEY/)
    assert.match(example, /WEB_PUSH_PROVIDER/)
  })
})

describe("Channel isolation contract", () => {
  it("FCM and web push adapters are separate modules", () => {
    const fcm = readFileSync(
      join(root, "backend/src/modules/notifications/fcm.service.ts"),
      "utf8"
    )
    const web = readFileSync(
      join(root, "backend/src/modules/notifications/web-push.service.ts"),
      "utf8"
    )
    const termii = readFileSync(
      join(root, "backend/src/modules/notifications/termii.service.ts"),
      "utf8"
    )
    assert.match(fcm, /sendFcmPush|PUSH_PROVIDER/)
    assert.match(web, /sendWebPush|WEB_PUSH_PROVIDER/)
    assert.match(termii, /TERMII|SMS_PROVIDER/)
    assert.doesNotMatch(web, /sendFcmPush/)
    assert.doesNotMatch(fcm, /setVapidDetails/)
  })

  it("orchestrator fans out channels independently", () => {
    const orch = readFileSync(
      join(root, "backend/src/modules/notifications/orchestrator.ts"),
      "utf8"
    )
    assert.match(orch, /sendWebPush/)
    assert.match(orch, /sendFcmPush/)
    assert.match(orch, /sendSms/)
    assert.match(orch, /web_push/)
  })
})

describe("FCM token refresh contract", () => {
  it("mobile push service listens for onTokenRefresh and re-registers", () => {
    const src = readFileSync(
      join(root, "apps/mobile/lib/core/push/push_messaging_service.dart"),
      "utf8"
    )
    assert.match(src, /onTokenRefresh/)
    assert.match(src, /syncAfterLogin/)
    assert.match(src, /_syncTokenQuietly/)
  })
})
