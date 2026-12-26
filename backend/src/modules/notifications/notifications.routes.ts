import { FastifyInstance } from "fastify"
import { z } from "zod"
import { desc, eq } from "drizzle-orm"
import { authenticateRequest, requireRole } from "../../lib/security"
import { getDb, schema } from "../../db/client"
import { inboxService } from "./inbox.service"
import { deviceTokensService } from "./device-tokens.service"
import { getWebPushPublicKey } from "./web-push.service"
import { preferencesService } from "./preferences.service"
import { getFirebaseCredentials } from "./fcm.service"
import { remindersService } from "./reminders.service"
import { campaignsService } from "./campaigns.service"
import { env } from "../../config/env"
import { clientIp, consumeRateLimitAsync } from "../../lib/rate-limit"

const RegisterDeviceSchema = z.object({
  token: z.string().min(8),
  platform: z.enum(["ios", "android", "web"]),
  provider: z.enum(["fcm", "web_push"]).optional(),
  appVersion: z.string().max(40).optional(),
})

const PreferencePatchSchema = z.object({
  category: z.string().min(2).max(60),
  emailEnabled: z.boolean().optional(),
  smsEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  inboxEnabled: z.boolean().optional(),
})

const UserSettingsPatchSchema = z.object({
  timezone: z.string().min(2).max(80).optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietHoursStart: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).nullable().optional(),
  quietHoursEnd: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).nullable().optional(),
  soundEnabled: z.boolean().optional(),
  vibrationEnabled: z.boolean().optional(),
  messagePreviewEnabled: z.boolean().optional(),
  marketingOptIn: z.boolean().optional(),
})

const CampaignCreateSchema = z.object({
  title: z.string().min(3).max(255),
  body: z.string().min(3).max(4000),
  category: z.enum(["marketing", "announcement", "recommendation"]).optional(),
  deepLink: z.string().max(500).optional().nullable(),
  audience: z.enum(["all_users", "guests", "hosts", "test_self"]).optional(),
  scheduledFor: z.string().datetime().optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
  testMode: z.boolean().optional(),
})

const assertCronOrAdmin = async (request: any, reply: any) => {
  const cronSecret = process.env.CRON_SECRET || process.env.INTERNAL_JOB_SECRET
  const provided =
    (request.headers["x-cron-secret"] as string | undefined) ||
    (request.headers["x-internal-job-secret"] as string | undefined)
  if (cronSecret && provided && provided === cronSecret) {
    return { via: "cron" as const }
  }
  const session = await requireRole(request, reply, ["admin"])
  if (!session) return null
  return { via: "admin" as const, session }
}

export async function notificationsRoutes(fastify: FastifyInstance) {
  // GET /api/notifications — in-app inbox for current user
  fastify.get("/", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return

    const query = request.query as {
      limit?: string
      unreadOnly?: string
      category?: string
    }
    const result = await inboxService.listForUser(session.userId, {
      limit: query.limit ? Number(query.limit) : 30,
      unreadOnly: query.unreadOnly === "true" || query.unreadOnly === "1",
      category: query.category,
    })
    return reply.send({
      success: true,
      notifications: result.items,
      unreadCount: result.unreadCount,
    })
  })

  // POST /api/notifications/:id/read
  fastify.post("/:id/read", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    if (id === "read-all" || id === "devices" || id === "preferences") {
      return reply.status(404).send({
        error: "We couldn't find that notification.",
        message: "We couldn't find that notification.",
        code: "NOT_FOUND",
      })
    }
    const updated = await inboxService.markRead(session.userId, id)
    if (!updated) {
      return reply.status(404).send({
        error: "We couldn't find that notification.",
        message: "We couldn't find that notification.",
        code: "NOT_FOUND",
      })
    }
    return reply.send({ success: true, notification: updated })
  })

  // POST /api/notifications/read-all
  fastify.post("/read-all", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    await inboxService.markAllRead(session.userId)
    return reply.send({ success: true })
  })

  // GET /api/notifications/devices — list own devices (tokens redacted)
  fastify.get("/devices", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const db = getDb()
    const rows = await db
      .select({
        id: schema.deviceTokens.id,
        platform: schema.deviceTokens.platform,
        provider: schema.deviceTokens.provider,
        appVersion: schema.deviceTokens.appVersion,
        lastSeenAt: schema.deviceTokens.lastSeenAt,
        revokedAt: schema.deviceTokens.revokedAt,
        createdAt: schema.deviceTokens.createdAt,
        token: schema.deviceTokens.token,
      })
      .from(schema.deviceTokens)
      .where(eq(schema.deviceTokens.userId, session.userId))
      .orderBy(desc(schema.deviceTokens.lastSeenAt))

    return reply.send({
      success: true,
      devices: rows.map((d) => ({
        id: d.id,
        platform: d.platform,
        provider: d.provider,
        appVersion: d.appVersion,
        lastSeenAt: d.lastSeenAt,
        revokedAt: d.revokedAt,
        createdAt: d.createdAt,
        active: !d.revokedAt,
        tokenHint: d.token ? `${d.token.slice(0, 8)}…` : null,
      })),
    })
  })

  // POST /api/notifications/devices — register FCM / web push token
  fastify.post("/devices", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const parse = RegisterDeviceSchema.safeParse(request.body)
    if (!parse.success) {
      return reply
        .status(400)
        .send({ error: parse.error.issues[0]?.message || "Invalid device payload" })
    }
    try {
      const device = await deviceTokensService.register({
        userId: session.userId,
        ...parse.data,
        userAgent: request.headers["user-agent"],
      })
      return reply.status(201).send({
        success: true,
        device: {
          id: device.id,
          platform: device.platform,
          provider: device.provider,
          lastSeenAt: device.lastSeenAt,
        },
      })
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  // DELETE /api/notifications/devices
  fastify.delete("/devices", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { token } = (request.body || {}) as { token?: string }
    if (!token) {
      return reply.status(400).send({ error: "token is required" })
    }
    await deviceTokensService.revoke(session.userId, token)
    return reply.send({ success: true })
  })

  // GET /api/notifications/web-push/public-key
  fastify.get("/web-push/public-key", async (_request, reply) => {
    const { isWebPushSendReady } = await import("./web-push.service")
    const key = getWebPushPublicKey()
    return reply.send({
      success: true,
      publicKey: key,
      configured: !!key,
      sendReady: isWebPushSendReady(),
    })
  })

  // GET /api/notifications/preferences
  fastify.get("/preferences", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const preferences = await preferencesService.listForUser(session.userId)
    const settings = await preferencesService.getUserSettings(session.userId)
    return reply.send({ success: true, preferences, settings })
  })

  // PATCH /api/notifications/preferences
  fastify.patch("/preferences", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const parse = PreferencePatchSchema.safeParse(request.body)
    if (!parse.success) {
      return reply
        .status(400)
        .send({ error: parse.error.issues[0]?.message || "Invalid preferences" })
    }
    try {
      const preference = await preferencesService.upsertPreference(
        session.userId,
        parse.data.category,
        parse.data
      )
      return reply.send({ success: true, preference })
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  // PATCH /api/notifications/settings — quiet hours / marketing / sound
  fastify.patch("/settings", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const parse = UserSettingsPatchSchema.safeParse(request.body)
    if (!parse.success) {
      return reply
        .status(400)
        .send({ error: parse.error.issues[0]?.message || "Invalid settings" })
    }
    try {
      const settings = await preferencesService.upsertUserSettings(
        session.userId,
        parse.data
      )
      return reply.send({ success: true, settings })
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  // POST /api/notifications/jobs/process-reminders — cron / admin
  fastify.post("/jobs/process-reminders", async (request, reply) => {
    const auth = await assertCronOrAdmin(request, reply)
    if (!auth) return
    const incomplete = await remindersService.scheduleIncompleteStateReminders(40)
    const result = await remindersService.processDueReminders(50)
    return reply.send({ success: true, incomplete, ...result })
  })

  // POST /api/notifications/jobs/process-campaigns — cron / admin
  fastify.post("/jobs/process-campaigns", async (request, reply) => {
    const auth = await assertCronOrAdmin(request, reply)
    if (!auth) return
    const result = await campaignsService.processPendingRecipients(40)
    return reply.send({ success: true, ...result })
  })

  // ─── Admin campaigns ───
  fastify.get("/campaigns", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const campaigns = await campaignsService.list(50)
    return reply.send({ success: true, campaigns })
  })

  fastify.post("/campaigns", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const limited = await consumeRateLimitAsync(
      `admin:campaigns:${clientIp(request)}`,
      20,
      10 * 60 * 1000,
      "strict"
    )
    if (!limited.ok) {
      return reply.status(429).send({ error: "Too many campaign requests" })
    }
    const parse = CampaignCreateSchema.safeParse(request.body)
    if (!parse.success) {
      return reply
        .status(400)
        .send({ error: parse.error.issues[0]?.message || "Invalid campaign" })
    }
    try {
      const campaign = await campaignsService.create({
        createdBy: session.userId,
        title: parse.data.title,
        body: parse.data.body,
        category: parse.data.category,
        deepLink: parse.data.deepLink,
        audience: parse.data.audience,
        scheduledFor: parse.data.scheduledFor
          ? new Date(parse.data.scheduledFor)
          : null,
        expiresAt: parse.data.expiresAt ? new Date(parse.data.expiresAt) : null,
        testMode: parse.data.testMode,
      })
      return reply.status(201).send({ success: true, campaign })
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  fastify.get("/campaigns/:id", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const { id } = request.params as { id: string }
    const campaign = await campaignsService.getById(id)
    if (!campaign) return reply.status(404).send({ error: "Campaign not found" })
    const preview = await campaignsService.preview(id)
    return reply.send({ success: true, ...preview })
  })

  fastify.post("/campaigns/:id/preview", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const { id } = request.params as { id: string }
    try {
      const preview = await campaignsService.preview(id)
      return reply.send({ success: true, ...preview })
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  fastify.post("/campaigns/:id/test", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const { id } = request.params as { id: string }
    try {
      const result = await campaignsService.testSend(id, session.userId)
      return reply.send(result)
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  fastify.post("/campaigns/:id/send", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const { id } = request.params as { id: string }
    const body = (request.body || {}) as { confirmLargeSend?: boolean }
    try {
      const queued = await campaignsService.queueRecipients(
        id,
        !!body.confirmLargeSend
      )
      const processed = await campaignsService.processPendingRecipients(40)
      return reply.send({ success: true, queued, processed })
    } catch (err: any) {
      return reply.status(400).send({ error: err.message })
    }
  })

  fastify.post("/campaigns/:id/pause", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const { id } = request.params as { id: string }
    const campaign = await campaignsService.pause(id)
    if (!campaign) return reply.status(400).send({ error: "Cannot pause campaign" })
    return reply.send({ success: true, campaign })
  })

  fastify.post("/campaigns/:id/cancel", async (request, reply) => {
    const session = await requireRole(request, reply, ["admin"])
    if (!session) return
    const { id } = request.params as { id: string }
    const campaign = await campaignsService.cancel(id)
    if (!campaign) return reply.status(400).send({ error: "Cannot cancel campaign" })
    return reply.send({ success: true, campaign })
  })

  /**
   * GET /api/notifications/diagnostics
   * Server-side delivery health — no PII.
   */
  fastify.get("/diagnostics", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const db = getDb()
    const firebaseReady = !!getFirebaseCredentials()
    const devices = await db
      .select({
        revokedAt: schema.deviceTokens.revokedAt,
      })
      .from(schema.deviceTokens)
      .where(eq(schema.deviceTokens.userId, session.userId))

    const recent = await db
      .select({
        channel: schema.notificationDeliveries.channel,
        status: schema.notificationDeliveries.status,
        eventType: schema.notificationDeliveries.eventType,
        mockMode: schema.notificationDeliveries.mockMode,
        createdAt: schema.notificationDeliveries.createdAt,
        lastError: schema.notificationDeliveries.lastError,
      })
      .from(schema.notificationDeliveries)
      .where(eq(schema.notificationDeliveries.userId, session.userId))
      .orderBy(desc(schema.notificationDeliveries.createdAt))
      .limit(20)

    const inboxRows = await db
      .select({
        readAt: schema.notificationInbox.readAt,
      })
      .from(schema.notificationInbox)
      .where(eq(schema.notificationInbox.userId, session.userId))
      .limit(500)

    const deviceCount = {
      active: devices.filter((d) => !d.revokedAt).length,
      revoked: devices.filter((d) => !!d.revokedAt).length,
    }
    const inbox = {
      total: inboxRows.length,
      unread: inboxRows.filter((r) => !r.readAt).length,
    }

    const pendingReminders = await remindersService.countPending()

    return reply.send({
      success: true,
      diagnostics: {
        pushProvider: env.PUSH_PROVIDER || "console",
        firebaseConfigured: firebaseReady,
        fcmConfigVerified: firebaseReady && env.PUSH_PROVIDER === "fcm",
        deviceTokens: {
          active: deviceCount.active,
          revoked: deviceCount.revoked,
        },
        inbox: {
          total: inbox.total,
          unread: inbox.unread,
        },
        pendingReminders,
        recentDeliveries: recent.map((row) => ({
          channel: row.channel,
          status: row.status,
          eventType: row.eventType,
          mockMode: !!row.mockMode,
          createdAt: row.createdAt,
          errorClass: row.lastError
            ? String(row.lastError)
                .slice(0, 80)
                .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, "[redacted]")
            : null,
        })),
        notes: [
          "accepted ≠ displayed: provider acceptance is not physical-device delivery proof",
          "inbox rows are written on event commit for booking lifecycle; push is best-effort fan-out",
          "campaign stats count queue/send/skip only — not opens or engagement",
        ],
      },
    })
  })
}
