/**
 * Lists active FCM device rows (token redacted) and optionally sends a test push
 * to the newest android token. Distinguishes provider accept vs device display.
 *
 * Usage:
 *   npx tsx scripts/fcm_device_token_probe.ts
 *   npx tsx scripts/fcm_device_token_probe.ts --send
 */
import path from "path"
import dotenv from "dotenv"
import { eq, desc, isNull, and } from "drizzle-orm"

dotenv.config({ path: path.resolve(process.cwd(), ".env") })
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") })

async function main(): Promise<void> {
  const shouldSend = process.argv.includes("--send")
  const { getDb, schema } = await import("../backend/src/db/client")
  const { sendFcmPush } = await import("../backend/src/modules/notifications/fcm.service")
  const db = getDb()

  const rows = await db
    .select({
      id: schema.deviceTokens.id,
      userId: schema.deviceTokens.userId,
      platform: schema.deviceTokens.platform,
      provider: schema.deviceTokens.provider,
      appVersion: schema.deviceTokens.appVersion,
      lastSeenAt: schema.deviceTokens.lastSeenAt,
      revokedAt: schema.deviceTokens.revokedAt,
      token: schema.deviceTokens.token,
    })
    .from(schema.deviceTokens)
    .where(
      and(eq(schema.deviceTokens.provider, "fcm"), isNull(schema.deviceTokens.revokedAt))
    )
    .orderBy(desc(schema.deviceTokens.lastSeenAt))
    .limit(10)

  console.log(
    JSON.stringify(
      {
        activeFcmDevices: rows.length,
        devices: rows.map((r) => ({
          id: r.id,
          userIdHint: r.userId ? `${r.userId.slice(0, 8)}…` : null,
          platform: r.platform,
          appVersion: r.appVersion,
          lastSeenAt: r.lastSeenAt,
          tokenHint: r.token ? `${r.token.slice(0, 10)}…len=${r.token.length}` : null,
        })),
      },
      null,
      2
    )
  )

  if (!shouldSend) {
    console.log("FCM_DEVICE_PROBE=LIST_ONLY")
    return
  }

  // Prefer newest android by lastSeenAt (rows already ordered desc).
  // On NotRegistered/invalid, try the next active android token.
  const androidRows = rows.filter((r) => r.platform === "android" && r.token)
  const candidates = androidRows.length > 0 ? androidRows : rows.filter((r) => r.token)
  if (candidates.length === 0) {
    console.log("FCM_DEVICE_PROBE=NO_ACTIVE_TOKEN")
    process.exitCode = 2
    return
  }

  const detailProbe = process.argv.includes("--detail")
  const title = detailProbe ? "Ilé detail test" : "Ilé test"
  const body = detailProbe
    ? "Tap to open a booking status deep link"
    : "If you see this, push works — tap to open bookings"
  const deepLink = detailProbe ? "/bookings/status/probe_demo" : "/bookings"
  const attempts: Array<Record<string, unknown>> = []

  for (const target of candidates) {
    const result = await sendFcmPush({
      token: target.token,
      title,
      body,
      data: {
        type: "probe",
        deepLink,
        event: detailProbe ? "ADMIN_PROBE_DETAIL" : "ADMIN_PROBE",
        entityType: detailProbe ? "booking" : "product",
        entityId: detailProbe ? "probe_demo" : "",
      },
      category: "product",
    })

    attempts.push({
      ok: result.ok,
      accepted: result.accepted,
      mock: result.mock,
      skipped: result.skipped,
      notConfigured: result.notConfigured,
      providerMessageId: result.providerMessageId || null,
      error: result.error ? String(result.error).slice(0, 200) : null,
      targetPlatform: target.platform,
      targetLastSeenAt: target.lastSeenAt,
      targetTokenHint: `${target.token.slice(0, 10)}…`,
      androidChannel: "ile_general",
      title,
      body,
    })

    if (result.ok || result.accepted) {
      console.log(JSON.stringify({ send: attempts[attempts.length - 1], attempts }, null, 2))
      console.log("FCM_DEVICE_PROBE=PROVIDER_ACCEPTED")
      console.log("NOTE=Visible display on device still requires FG/BG observation by operator")
      return
    }

    const err = String(result.error || "").toLowerCase()
    const isStaleToken =
      err.includes("notregistered") ||
      err.includes("unregistered") ||
      err.includes("invalid") ||
      err.includes("registration-token")
    if (!isStaleToken) break
  }

  console.log(JSON.stringify({ send: attempts[attempts.length - 1] || null, attempts }, null, 2))
  console.log("FCM_DEVICE_PROBE=PROVIDER_REJECTED")
  process.exitCode = 3
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
