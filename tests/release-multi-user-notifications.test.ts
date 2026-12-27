import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"
import { getDb, schema } from "../backend/src/db/client"
import { deviceTokensService } from "../backend/src/modules/notifications/device-tokens.service"
import { inboxService } from "../backend/src/modules/notifications/inbox.service"
import { getFirebaseCredentials } from "../backend/src/modules/notifications/fcm.service"
import { getWebPushPublicKey, isWebPushSendReady } from "../backend/src/modules/notifications/web-push.service"
import { notifyUserEvent } from "../backend/src/modules/notifications/orchestrator"

describe("Ilé Multi-User, Multi-Device Notification & Security Isolation", () => {
  const db = getDb()
  const runId = `rel_${Date.now()}`
  const guestA = `usr_ga_${runId}`
  const guestB = `usr_gb_${runId}`
  const hostA = `usr_ha_${runId}`
  const hostB = `usr_hb_${runId}`
  const testUsers = [guestA, guestB, hostA, hostB]

  const tokenA1 = `fcm_token_guest_a_device_1_${runId}_abcdefgh`
  const tokenA2 = `fcm_token_guest_a_device_2_${runId}_ijklmnop`
  const tokenB1 = `fcm_token_guest_b_device_1_${runId}_qrstuvwx`
  const tokenHostA = `fcm_token_host_a_device_1_${runId}_yzabcdef`
  const tokenHostB = `fcm_token_host_b_device_1_${runId}_ghijklmn`
  const webPushA = JSON.stringify({
    endpoint: `https://fcm.googleapis.com/fcm/send/web_a_${runId}`,
    keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8p8REfXKk", auth: "tBHItJI5svbpez7KI4CCXg" },
  })
  const allTokens = [tokenA1, tokenA2, tokenB1, tokenHostA, tokenHostB, webPushA]

  before(async () => {
    for (const [id, email, role] of [
      [guestA, `ga_${runId}@ile-test.ng`, "guest"],
      [guestB, `gb_${runId}@ile-test.ng`, "guest"],
      [hostA, `ha_${runId}@ile-test.ng`, "host"],
      [hostB, `hb_${runId}@ile-test.ng`, "host"],
    ] as const) {
      await db.insert(schema.users).values({
        id,
        email,
        passwordHash: "not_for_login",
        firstName: role === "host" ? "Host" : "Guest",
        lastName: id.slice(-4),
        role,
        emailVerified: true,
        phoneVerified: true,
      })
    }
  })

  after(async () => {
    await db.delete(schema.deviceTokens).where(inArray(schema.deviceTokens.token, allTokens))
    await db.delete(schema.notificationInbox).where(inArray(schema.notificationInbox.userId, testUsers))
    await db.delete(schema.notificationDeliveries).where(inArray(schema.notificationDeliveries.userId, testUsers))
    await db.delete(schema.users).where(inArray(schema.users.id, testUsers))
  })

  it("aligns backend Firebase Admin credentials with Android google-services.json", () => {
    const creds = getFirebaseCredentials()
    assert.ok(creds, "Firebase credentials must load from env or service account")
    const gsPath = path.resolve(process.cwd(), "apps/mobile/android/app/google-services.json")
    const gs = JSON.parse(fs.readFileSync(gsPath, "utf8"))
    assert.equal(creds.projectId, gs.project_info.project_id)
    assert.equal(gs.client[0].client_info.android_client_info.package_name, "ng.ilestays.ile_mobile")
    assert.ok(getWebPushPublicKey(), "WEB_PUSH_VAPID_PUBLIC_KEY must be configured")
    assert.equal(isWebPushSendReady(), true, "Web Push must have both public and private VAPID keys")
  })

  it("supports multiple active devices per user (phone 1 + phone 2 + browser web push)", async () => {
    await deviceTokensService.register({ userId: guestA, token: tokenA1, platform: "android", provider: "fcm" })
    await deviceTokensService.register({ userId: guestA, token: tokenA2, platform: "android", provider: "fcm" })
    await deviceTokensService.register({ userId: guestA, token: webPushA, platform: "web", provider: "web_push" })
    await deviceTokensService.register({ userId: guestB, token: tokenB1, platform: "android", provider: "fcm" })
    await deviceTokensService.register({ userId: hostA, token: tokenHostA, platform: "android", provider: "fcm" })
    await deviceTokensService.register({ userId: hostB, token: tokenHostB, platform: "android", provider: "fcm" })

    const activeA = await deviceTokensService.listActiveForUser(guestA)
    assert.equal(activeA.length, 3)
    const activeB = await deviceTokensService.listActiveForUser(guestB)
    assert.equal(activeB.length, 1)
  })

  it("prevents cross-user notification leakage on inbox and account-switch", async () => {
    await inboxService.upsertInboxItem({
      userId: guestA,
      eventType: "BOOKING_CONFIRMED",
      category: "bookings",
      title: "Private booking for Guest A",
      body: "Stay confirmed",
      deepLink: "/trips?bookingId=bk_a_1",
      idempotencyKey: `inbox_a_${runId}`,
    })
    await inboxService.upsertInboxItem({
      userId: hostA,
      eventType: "HOST_BOOKING_REQUEST_RECEIVED",
      category: "bookings",
      title: "New request for Host A",
      body: "Guest requested dates",
      deepLink: "/host/reservations/bk_a_1",
      idempotencyKey: `inbox_ha_${runId}`,
    })

    const inboxA = await inboxService.listForUser(guestA)
    const inboxB = await inboxService.listForUser(guestB)
    const inboxHostB = await inboxService.listForUser(hostB)

    assert.ok(inboxA.items.some((i) => i.title === "Private booking for Guest A"))
    assert.equal(inboxB.items.length, 0, "Guest B must never see Guest A notifications")
    assert.equal(inboxHostB.items.length, 0, "Host B must never see Host A notifications")

    // Re-registering phone 1 under Guest B transfers device ownership away from Guest A
    await deviceTokensService.register({ userId: guestB, token: tokenA1, platform: "android", provider: "fcm" })
    const activeAAfterSwitch = await deviceTokensService.listActiveForUser(guestA)
    const activeBAfterSwitch = await deviceTokensService.listActiveForUser(guestB)
    assert.equal(activeAAfterSwitch.some((d) => d.token === tokenA1), false)
    assert.equal(activeBAfterSwitch.some((d) => d.token === tokenA1), true)
  })

  it("revokes device token cleanly on logout", async () => {
    await deviceTokensService.revoke(guestA, tokenA2)
    const activeA = await deviceTokensService.listActiveForUser(guestA)
    assert.equal(activeA.some((d) => d.token === tokenA2), false)

    const [row] = await db
      .select()
      .from(schema.deviceTokens)
      .where(eq(schema.deviceTokens.token, tokenA2))
      .limit(1)
    assert.ok(row?.revokedAt, "revokedAt timestamp must be persisted")
  })

  it("fans out inbox + email + push + web_push safely without throwing on bad provider tokens", async () => {
    // Trigger notification orchestrator in non-blocking production path; must isolate channel errors.
    notifyUserEvent({
      userId: hostA,
      event: "KYC_APPROVED",
      category: "account",
      entityType: "user",
      entityId: `${hostA}_${crypto.randomUUID().slice(0, 8)}`,
      channels: {
        inbox: {
          userId: hostA,
          title: "Host verification approved",
          body: "You can now publish your properties.",
          deepLink: "/host/dashboard",
        },
        push: true,
      },
    })

    // Poll briefly for async inbox write
    let found = false
    for (let i = 0; i < 15; i++) {
      const list = await inboxService.listForUser(hostA)
      if (list.items.some((n) => n.title === "Host verification approved")) {
        found = true
        break
      }
      await new Promise((r) => setTimeout(r, 150))
    }
    assert.equal(found, true, "Inbox must persist even when external push encounters invalid test tokens")
  })
})
