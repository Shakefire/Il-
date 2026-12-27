import { env } from "../../config/env"
import { validateDeviceToken } from "./recipient-validator"
import type { ChannelSendResult } from "./delivery-ledger"
import { getDb, schema } from "../../db/client"
import { and, eq, isNull } from "drizzle-orm"

export type WebPushSendResult = ChannelSendResult

type PushSubscriptionJson = {
  endpoint: string
  keys?: { p256dh?: string; auth?: string }
}

/** Accept raw endpoint or JSON PushSubscription.toJSON() from the web client. */
export function resolveWebPushEndpoint(tokenOrEndpoint: string): string {
  const raw = tokenOrEndpoint.trim()
  if (!raw.startsWith("{")) return raw
  try {
    const parsed = JSON.parse(raw) as { endpoint?: string }
    return parsed.endpoint || raw
  } catch {
    return raw
  }
}

const parseSubscription = (tokenOrEndpoint: string): PushSubscriptionJson | null => {
  const raw = tokenOrEndpoint.trim()
  if (!raw.startsWith("{")) {
    return { endpoint: raw }
  }
  try {
    const parsed = JSON.parse(raw) as PushSubscriptionJson
    if (!parsed.endpoint) return null
    return parsed
  } catch {
    return null
  }
}

/**
 * Web Push adapter.
 * Validates endpoint format, deactivates 404/410 expired subscriptions,
 * distinguishes provider acceptance vs delivery, and never throws to callers.
 */
export async function sendWebPush(params: {
  endpoint: string
  title: string
  body: string
  data?: Record<string, string>
}): Promise<WebPushSendResult> {
  // 1. Strict recipient validation
  const validation = validateDeviceToken(params.endpoint, "web_push")
  if (!validation.valid) {
    return {
      ok: false,
      mock: false,
      skipped: true,
      error: validation.error,
    }
  }

  const ready = isWebPushSendReady()

  // 2. Unconfigured / Console Provider handling
  if (!ready) {
    if (env.NODE_ENV === "production") {
      console.log("ℹ [WebPush] Web push not configured in production — skipping channel.")
      return {
        ok: false,
        mock: false,
        notConfigured: true,
        skipped: true,
        error: "Web push not configured (optional in current environment)",
      }
    }
    const endpoint = resolveWebPushEndpoint(params.endpoint)
    console.log(
      `🌐 [WebPush Mock] endpoint=${endpoint.slice(0, 48)}… | ${params.title}`
    )
    return {
      ok: true,
      mock: true,
      accepted: true,
      providerMessageId: `webpush_mock_${Date.now()}`,
    }
  }

  // 3. Live Web Push dispatch via VAPID
  const subscription = parseSubscription(params.endpoint)
  if (!subscription?.endpoint) {
    return { ok: false, mock: false, error: "Invalid web push subscription" }
  }
  if (!subscription.keys?.p256dh || !subscription.keys?.auth) {
    return {
      ok: false,
      mock: false,
      error: "Web push subscription missing p256dh/auth keys; re-register device",
    }
  }

  try {
    const webpush = await import("web-push")
    webpush.setVapidDetails(
      env.WEB_PUSH_SUBJECT,
      env.WEB_PUSH_VAPID_PUBLIC_KEY as string,
      env.WEB_PUSH_VAPID_PRIVATE_KEY as string
    )
    const payload = JSON.stringify({
      title: params.title,
      body: params.body,
      data: params.data || {},
    })
    const result = await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
      },
      payload
    )
    return {
      ok: true,
      mock: false,
      accepted: true,
      providerMessageId: String(result.statusCode || "webpush_sent"),
    }
  } catch (err: any) {
    console.warn("[WebPush] Encrypted send failed:", err?.message || err)
    // Deactivate expired or unsubscribed subscription
    if (err?.statusCode === 404 || err?.statusCode === 410) {
      await deactivateInvalidSubscription(params.endpoint)
    }
    return {
      ok: false,
      mock: false,
      error: err?.message || "Web push send failed",
    }
  }
}

/** True when public+private VAPID keys and provider allow live encrypted send. */
export function isWebPushSendReady(): boolean {
  const provider = process.env.WEB_PUSH_PROVIDER || env.WEB_PUSH_PROVIDER
  const pub = process.env.WEB_PUSH_VAPID_PUBLIC_KEY || env.WEB_PUSH_VAPID_PUBLIC_KEY
  const priv = process.env.WEB_PUSH_VAPID_PRIVATE_KEY || env.WEB_PUSH_VAPID_PRIVATE_KEY
  return provider === "webpush" && !!pub && !!priv
}

/**
 * Clean up expired / unsubscribed browser endpoints from device_tokens.
 * Matches exact stored token OR JSON PushSubscription whose endpoint equals the dead URL.
 * Does not touch FCM / other channels.
 */
export async function deactivateInvalidSubscription(
  tokenOrEndpoint: string
): Promise<number> {
  try {
    const db = getDb()
    const endpoint = resolveWebPushEndpoint(tokenOrEndpoint)
    const rows = await db
      .select({
        id: schema.deviceTokens.id,
        token: schema.deviceTokens.token,
      })
      .from(schema.deviceTokens)
      .where(
        and(
          eq(schema.deviceTokens.provider, "web_push"),
          isNull(schema.deviceTokens.revokedAt)
        )
      )
    const matches = rows.filter((row) => {
      if (row.token === tokenOrEndpoint) return true
      return resolveWebPushEndpoint(row.token) === endpoint
    })
    if (matches.length === 0) return 0
    const now = new Date()
    for (const row of matches) {
      await db
        .update(schema.deviceTokens)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(schema.deviceTokens.id, row.id))
    }
    console.log(
      `[WebPush] Deactivated ${matches.length} expired subscription(s) (${endpoint.slice(0, 32)}...)`
    )
    return matches.length
  } catch (e) {
    console.warn("[WebPush] Failed to deactivate expired subscription:", e)
    return 0
  }
}

export function getWebPushPublicKey(): string | null {
  return env.WEB_PUSH_VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null
}

/** Public key present for browser subscribe; private may still be missing for send. */
export function isWebPushPublicConfigured(): boolean {
  return !!getWebPushPublicKey()
}
