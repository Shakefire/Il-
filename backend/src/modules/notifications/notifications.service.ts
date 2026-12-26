/**
 * Notification Service
 * Handles transactional emails for booking lifecycle, host onboarding,
 * moderation status, payouts, reviews, and account security.
 *
 * Configured provider: Resend (domain: ilestays.ng)
 * Templates & responsive layout live in ./email-layout.ts and ./email-templates.ts
 */

import crypto from "crypto"
import { eq, sql } from "drizzle-orm"
import { env } from "../../config/env"
import { getDb, schema } from "../../db/client"
import { validateEmail, maskRecipient } from "./recipient-validator"

export interface EmailPayload {
  to: string
  subject: string
  html: string
  text?: string
  replyTo?: string
  /** Unique key for durable idempotent delivery (Phase 6) */
  idempotencyKey?: string
  eventType?: string
  entityType?: string
  entityId?: string
  /** Bounded retries; default 3. Never infinite. */
  maxAttempts?: number
}

export type SendEmailResult = {
  sent: boolean
  idempotent?: boolean
  exhausted?: boolean
  skipped?: boolean
  notConfigured?: boolean
  accepted?: boolean
  delivered?: boolean
  attempts?: number
  providerMessageId?: string
  error?: string
}

/** Max Resend attempts per idempotency key (hard ceiling). */
export const EMAIL_MAX_ATTEMPTS = 3

// Re-export layout utilities and all 32 transactional email templates
export {
  escapeHtml,
  safeUrl,
  formatCurrency,
  formatDisplayDate,
  formatDisplayDateTime,
  calculateStayNights,
  renderIleEmail,
  renderSummaryTable,
  type EmailSummaryRow,
  type EmailNotice,
  type EmailLayoutOptions,
} from "./email-layout"

export * from "./email-templates"

// ─── Dispatch Function (Phase 6: idempotent + bounded retry) ───

/**
 * Send transactional email. When idempotencyKey is set, duplicate calls are
 * skipped after a successful send. Failures are logged and retried up to
 * maxAttempts (default 3) — never infinite. Does not throw for provider errors.
 */
export async function sendEmail(payload: EmailPayload): Promise<boolean> {
  const result = await sendTransactionalEmail(payload)
  return result.sent || !!result.idempotent
}

export async function sendTransactionalEmail(
  payload: EmailPayload
): Promise<SendEmailResult> {
  const maxAttempts = Math.min(
    Math.max(1, payload.maxAttempts || EMAIL_MAX_ATTEMPTS),
    EMAIL_MAX_ATTEMPTS
  )
  const eventType = payload.eventType || "GENERIC"
  const entityType = payload.entityType || "booking"
  const entityId = payload.entityId || null

  // 1. Strict recipient email validation
  const emailValidation = validateEmail(payload.to)
  if (!emailValidation.valid) {
    if (payload.idempotencyKey) {
      try {
        await ensureEmailDeliveryRow({
          idempotencyKey: payload.idempotencyKey,
          eventType,
          entityType,
          entityId,
          recipient: String(payload.to || ""),
          subject: payload.subject,
          maxAttempts: 1,
        })
        await recordEmailDeliveryAttempt({
          idempotencyKey: payload.idempotencyKey,
          success: false,
          error: `SKIPPED: ${emailValidation.error}`,
          maxAttempts: 1,
        })
      } catch {}
    }
    return {
      sent: false,
      skipped: true,
      error: emailValidation.error,
    }
  }

  const validEmail = emailValidation.value

  if (payload.idempotencyKey) {
    try {
      const ledger = await ensureEmailDeliveryRow({
        idempotencyKey: payload.idempotencyKey,
        eventType,
        entityType,
        entityId,
        recipient: validEmail,
        subject: payload.subject,
        maxAttempts,
      })

      if (
        ledger.status === "SENT" ||
        ledger.status === "ACCEPTED" ||
        ledger.status === "DELIVERED"
      ) {
        return {
          sent: true,
          idempotent: true,
          accepted: true,
          attempts: ledger.attempts,
          providerMessageId: ledger.providerMessageId || undefined,
        }
      }

      if (ledger.status === "SKIPPED" || ledger.status === "NOT_CONFIGURED") {
        return {
          sent: false,
          idempotent: true,
          skipped: true,
          notConfigured: ledger.status === "NOT_CONFIGURED",
          error: ledger.lastError || undefined,
        }
      }

      if (ledger.attempts >= ledger.maxAttempts || ledger.status === "EXHAUSTED") {
        console.warn(
          `[Email] Attempts exhausted for ${payload.idempotencyKey} (${ledger.attempts}/${ledger.maxAttempts})`
        )
        return {
          sent: false,
          exhausted: true,
          attempts: ledger.attempts,
          error: ledger.lastError || "Max email attempts exhausted",
        }
      }
    } catch (err) {
      console.warn(
        "[Email] Delivery ledger unavailable; sending without durable idempotency:",
        err
      )
    }
  }

  const provider = env.EMAIL_PROVIDER
  const apiKey = env.RESEND_API_KEY || env.EMAIL_API_KEY

  let sendOk = false
  let isAccepted = false
  let isSkipped = false
  let isNotConfigured = false
  let providerMessageId: string | undefined
  let sendError: string | undefined

  if (provider === "console" || !apiKey) {
    if (env.NODE_ENV === "production") {
      console.error(
        `❌ [Email] Refusing mock email success in production (provider=${provider}, key=${apiKey ? "set" : "missing"}) | To: ${validEmail}`
      )
      sendOk = false
      isSkipped = true
      isNotConfigured = true
      sendError = "Email provider not configured for production"
    } else {
      console.log(
        `\n📧 [Email Mock] To: ${validEmail} | Subject: ${payload.subject} | Key: ${payload.idempotencyKey || "none"}`
      )
      sendOk = true
      isAccepted = true
      providerMessageId = `mock_${Date.now()}`
    }
  } else if (provider === "resend") {
    const resend = await sendViaResend({ ...payload, to: validEmail })
    sendOk = resend.ok
    isAccepted = resend.ok
    providerMessageId = resend.id
    sendError = resend.error
  } else if (env.NODE_ENV === "production") {
    console.error(`[Email] Unknown provider in production: ${provider}`)
    sendOk = false
    isSkipped = true
    sendError = `Unknown email provider: ${provider}`
  } else {
    console.warn(`[Email] Unknown provider: ${provider}, falling back to console`)
    sendOk = true
    isAccepted = true
    providerMessageId = `fallback_${Date.now()}`
  }

  if (payload.idempotencyKey) {
    try {
      await recordEmailDeliveryAttempt({
        idempotencyKey: payload.idempotencyKey,
        success: sendOk,
        status: isNotConfigured
          ? "NOT_CONFIGURED"
          : isSkipped
            ? "SKIPPED"
            : isAccepted
              ? "ACCEPTED"
              : undefined,
        providerMessageId,
        error: sendError,
        maxAttempts,
      })
    } catch (err) {
      console.warn("[Email] Failed to update delivery ledger:", err)
    }
  }

  if (!sendOk && !isSkipped) {
    console.error(
      `[Email] Send failed (logged, non-fatal): ${sendError || "unknown"}`
    )
  }

  return {
    sent: sendOk,
    accepted: isAccepted,
    skipped: isSkipped,
    notConfigured: isNotConfigured,
    attempts: sendOk ? 1 : undefined,
    providerMessageId,
    error: sendError,
  }
}

const ensureEmailDeliveryRow = async (params: {
  idempotencyKey: string
  eventType: string
  entityType: string
  entityId: string | null
  recipient: string
  subject: string
  maxAttempts: number
}): Promise<{
  status: string
  attempts: number
  maxAttempts: number
  lastError: string | null
  providerMessageId: string | null
}> => {
  const db = getDb()
  const [existing] = await db
    .select()
    .from(schema.emailDeliveries)
    .where(eq(schema.emailDeliveries.idempotencyKey, params.idempotencyKey))
    .limit(1)

  if (existing) {
    return {
      status: existing.status,
      attempts: existing.attempts,
      maxAttempts: existing.maxAttempts,
      lastError: existing.lastError,
      providerMessageId: existing.providerMessageId,
    }
  }

  try {
    await db.insert(schema.emailDeliveries).values({
      id: `eml_${crypto.randomUUID()}`,
      idempotencyKey: params.idempotencyKey,
      eventType: params.eventType,
      entityType: params.entityType,
      entityId: params.entityId,
      recipient: maskRecipient(params.recipient, "email"),
      subject: params.subject,
      status: "PENDING",
      attempts: 0,
      maxAttempts: params.maxAttempts,
    })
  } catch {
    // Unique race — re-read
  }

  const [row] = await db
    .select()
    .from(schema.emailDeliveries)
    .where(eq(schema.emailDeliveries.idempotencyKey, params.idempotencyKey))
    .limit(1)

  return {
    status: row?.status || "PENDING",
    attempts: row?.attempts || 0,
    maxAttempts: row?.maxAttempts || params.maxAttempts,
    lastError: row?.lastError || null,
    providerMessageId: row?.providerMessageId || null,
  }
}

const recordEmailDeliveryAttempt = async (params: {
  idempotencyKey: string
  success: boolean
  status?: string
  providerMessageId?: string
  error?: string
  maxAttempts: number
}): Promise<void> => {
  const db = getDb()
  const now = new Date()

  if (params.success) {
    await db
      .update(schema.emailDeliveries)
      .set({
        status: params.status || "ACCEPTED",
        attempts: sql`${schema.emailDeliveries.attempts} + 1`,
        providerMessageId: params.providerMessageId || null,
        lastError: null,
        sentAt: now,
        updatedAt: now,
      })
      .where(eq(schema.emailDeliveries.idempotencyKey, params.idempotencyKey))
    return
  }

  const [row] = await db
    .select()
    .from(schema.emailDeliveries)
    .where(eq(schema.emailDeliveries.idempotencyKey, params.idempotencyKey))
    .limit(1)

  const isSkipped =
    params.status === "SKIPPED" ||
    params.status === "NOT_CONFIGURED" ||
    params.error?.startsWith("SKIPPED") ||
    params.error?.startsWith("NOT_CONFIGURED")

  const nextAttempts = (row?.attempts || 0) + (isSkipped ? 0 : 1)
  const exhausted =
    !isSkipped && nextAttempts >= (row?.maxAttempts || params.maxAttempts)
  const finalStatus =
    params.status || (isSkipped ? "SKIPPED" : exhausted ? "EXHAUSTED" : "FAILED")

  await db
    .update(schema.emailDeliveries)
    .set({
      status: finalStatus,
      attempts: nextAttempts,
      providerMessageId: params.providerMessageId || null,
      lastError: (params.error || "Send failed").slice(0, 2000),
      updatedAt: now,
    })
    .where(eq(schema.emailDeliveries.idempotencyKey, params.idempotencyKey))
}

async function sendViaResend(
  payload: EmailPayload
): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const apiKey = env.RESEND_API_KEY || env.EMAIL_API_KEY
    const fromAddress = env.EMAIL_FROM || "Ilé <hello@notifications.ilestays.ng>"
    const replyTo = payload.replyTo || env.EMAIL_SUPPORT || "support@ilestays.ng"
    console.log(
      `[Email] Sending via Resend → To: ${payload.to} | Subject: ${payload.subject} | From: ${fromAddress} | Reply-To: ${replyTo}`
    )

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [payload.to],
        reply_to: replyTo,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      }),
    })

    const resBody = await res.json().catch(() => ({}))

    if (!res.ok) {
      const error = `HTTP ${res.status} — ${JSON.stringify(resBody)}`
      console.error(`[Email] Resend error: ${error}`)
      return { ok: false, error }
    }

    const id = (resBody as any).id || undefined
    console.log(`[Email] Resend delivered ✓ id=${id || "unknown"} → ${payload.to}`)
    return { ok: true, id }
  } catch (err: any) {
    console.error("[Email] Resend network error:", err)
    return { ok: false, error: err?.message || "Resend network error" }
  }
}

/**
 * Health check connectivity probe for Resend without leaking secrets
 */
export async function testResendConnectivity(): Promise<{
  connected: boolean
  domain: string
  error?: string
}> {
  const domain = env.RESEND_DOMAIN || "notifications.ilestays.ng"
  const apiKey = env.RESEND_API_KEY || env.EMAIL_API_KEY
  if (!apiKey) {
    return {
      connected: false,
      domain,
      error: "RESEND_API_KEY / EMAIL_API_KEY not configured",
    }
  }

  try {
    const res = await fetch("https://api.resend.com/api-keys", {
      headers: { Authorization: `Bearer ${apiKey}` },
    })

    if (res.ok) {
      return { connected: true, domain }
    }

    return { connected: false, domain, error: `Resend HTTP ${res.status}` }
  } catch (err: any) {
    return {
      connected: false,
      domain,
      error: err.message || "Failed to reach Resend API",
    }
  }
}
