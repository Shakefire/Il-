import crypto from "crypto"
import { and, desc, eq, inArray, lte, sql } from "drizzle-orm"
import { getDb, schema } from "../../db/client"
import { notifyUserEvent } from "./orchestrator"
import { preferencesService, isMarketingCategory } from "./preferences.service"
import { NOTIFICATION_EVENT } from "./routing-matrix"

export type CampaignAudience =
  | "all_users"
  | "guests"
  | "hosts"
  | "test_self"

export type CreateCampaignInput = {
  createdBy: string
  title: string
  body: string
  category?: string
  deepLink?: string | null
  audience?: CampaignAudience
  scheduledFor?: Date | null
  expiresAt?: Date | null
  testMode?: boolean
}

const LARGE_SEND_CONFIRM_THRESHOLD = 100
const BATCH_SIZE = 40

const validateDeepLink = (link: string | null | undefined): string | null => {
  if (!link) return null
  const trimmed = link.trim()
  if (!trimmed.startsWith("/")) {
    throw new Error("Deep links must be relative paths starting with /")
  }
  if (trimmed.startsWith("//") || trimmed.includes("://")) {
    throw new Error("External deep links are not allowed")
  }
  return trimmed.slice(0, 500)
}

export const campaignsService = {
  largeSendThreshold: LARGE_SEND_CONFIRM_THRESHOLD,

  async create(input: CreateCampaignInput) {
    const category = input.category || "marketing"
    if (!isMarketingCategory(category) && category !== "announcement") {
      throw new Error("Campaigns may only use marketing, recommendation, or announcement categories")
    }
    const deepLink = validateDeepLink(input.deepLink)
    const db = getDb()
    const [row] = await db
      .insert(schema.notificationCampaigns)
      .values({
        id: `ncamp_${crypto.randomUUID()}`,
        createdBy: input.createdBy,
        title: input.title.slice(0, 255),
        body: input.body.slice(0, 4000),
        category,
        deepLink,
        audience: input.audience || "all_users",
        status: input.scheduledFor ? "SCHEDULED" : "DRAFT",
        scheduledFor: input.scheduledFor || null,
        expiresAt: input.expiresAt || null,
        testMode: !!input.testMode,
      })
      .returning()
    return row
  },

  async list(limit = 30) {
    const db = getDb()
    return db
      .select()
      .from(schema.notificationCampaigns)
      .orderBy(desc(schema.notificationCampaigns.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100))
  },

  async getById(id: string) {
    const db = getDb()
    const [row] = await db
      .select()
      .from(schema.notificationCampaigns)
      .where(eq(schema.notificationCampaigns.id, id))
      .limit(1)
    return row || null
  },

  async resolveAudienceUserIds(audience: CampaignAudience, createdBy: string) {
    const db = getDb()
    if (audience === "test_self") return [createdBy]

    let roleFilter: string[] | null = null
    if (audience === "guests") roleFilter = ["guest", "user"]
    if (audience === "hosts") roleFilter = ["host"]

    const rows = roleFilter
      ? await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(inArray(schema.users.role, roleFilter))
          .limit(5000)
      : await db.select({ id: schema.users.id }).from(schema.users).limit(5000)

    return rows.map((r) => r.id)
  },

  async preview(campaignId: string) {
    const campaign = await this.getById(campaignId)
    if (!campaign) throw new Error("Campaign not found")
    const userIds = await this.resolveAudienceUserIds(
      campaign.audience as CampaignAudience,
      campaign.createdBy
    )
    return {
      campaign,
      estimatedRecipients: userIds.length,
      requiresConfirmation: userIds.length >= LARGE_SEND_CONFIRM_THRESHOLD,
      sampleIds: userIds.slice(0, 5),
    }
  },

  async queueRecipients(campaignId: string, confirmLargeSend = false) {
    const campaign = await this.getById(campaignId)
    if (!campaign) throw new Error("Campaign not found")
    if (!["DRAFT", "SCHEDULED", "PAUSED"].includes(campaign.status)) {
      throw new Error(`Cannot queue campaign in status ${campaign.status}`)
    }
    if (campaign.expiresAt && new Date(campaign.expiresAt).getTime() < Date.now()) {
      throw new Error("Campaign has expired")
    }

    const userIds = await this.resolveAudienceUserIds(
      campaign.audience as CampaignAudience,
      campaign.createdBy
    )
    if (userIds.length >= LARGE_SEND_CONFIRM_THRESHOLD && !confirmLargeSend) {
      throw new Error(
        `Confirm large send: ${userIds.length} recipients (threshold ${LARGE_SEND_CONFIRM_THRESHOLD})`
      )
    }

    const db = getDb()
    let queued = 0
    for (const userId of userIds) {
      try {
        await db
          .insert(schema.notificationCampaignRecipients)
          .values({
            id: `ncrec_${crypto.randomUUID()}`,
            campaignId,
            userId,
            status: "PENDING",
          })
          .onConflictDoNothing()
        queued += 1
      } catch {
        // unique race — skip
      }
    }

    await db
      .update(schema.notificationCampaigns)
      .set({
        totalTargeted: userIds.length,
        totalQueued: queued,
        status: "RUNNING",
        startedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.notificationCampaigns.id, campaignId))

    return { targeted: userIds.length, queued }
  },

  async pause(campaignId: string) {
    const db = getDb()
    const [row] = await db
      .update(schema.notificationCampaigns)
      .set({ status: "PAUSED", updatedAt: new Date() })
      .where(
        and(
          eq(schema.notificationCampaigns.id, campaignId),
          eq(schema.notificationCampaigns.status, "RUNNING")
        )
      )
      .returning()
    return row
  },

  async cancel(campaignId: string) {
    const db = getDb()
    const [row] = await db
      .update(schema.notificationCampaigns)
      .set({ status: "CANCELLED", completedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(schema.notificationCampaigns.id, campaignId),
          inArray(schema.notificationCampaigns.status, [
            "DRAFT",
            "SCHEDULED",
            "RUNNING",
            "PAUSED",
          ])
        )
      )
      .returning()
    return row
  },

  /**
   * Process pending campaign recipients for RUNNING campaigns.
   * Respects marketing opt-out. Stats are ledger counts only (not device display).
   */
  async processPendingRecipients(limit = BATCH_SIZE) {
    const db = getDb()
    const [campaign] = await db
      .select()
      .from(schema.notificationCampaigns)
      .where(eq(schema.notificationCampaigns.status, "RUNNING"))
      .orderBy(schema.notificationCampaigns.startedAt)
      .limit(1)

    if (!campaign) {
      // Promote due scheduled campaigns
      const due = await db
        .select()
        .from(schema.notificationCampaigns)
        .where(
          and(
            eq(schema.notificationCampaigns.status, "SCHEDULED"),
            lte(schema.notificationCampaigns.scheduledFor, new Date())
          )
        )
        .limit(1)
      if (due[0]) {
        await this.queueRecipients(due[0].id, true)
        return { campaignId: due[0].id, sent: 0, skipped: 0, failed: 0, promoted: true }
      }
      return { campaignId: null, sent: 0, skipped: 0, failed: 0 }
    }

    if (campaign.expiresAt && new Date(campaign.expiresAt).getTime() < Date.now()) {
      await db
        .update(schema.notificationCampaigns)
        .set({ status: "COMPLETED", completedAt: new Date(), updatedAt: new Date() })
        .where(eq(schema.notificationCampaigns.id, campaign.id))
      return { campaignId: campaign.id, sent: 0, skipped: 0, failed: 0, expired: true }
    }

    const pending = await db
      .select()
      .from(schema.notificationCampaignRecipients)
      .where(
        and(
          eq(schema.notificationCampaignRecipients.campaignId, campaign.id),
          eq(schema.notificationCampaignRecipients.status, "PENDING")
        )
      )
      .limit(Math.min(Math.max(limit, 1), 100))

    let sent = 0
    let skipped = 0
    let failed = 0

    for (const recipient of pending) {
      try {
        const settings = await preferencesService.getUserSettings(recipient.userId)
        if (!settings.marketingOptIn && isMarketingCategory(campaign.category)) {
          await db
            .update(schema.notificationCampaignRecipients)
            .set({ status: "SKIPPED", skipReason: "marketing_opt_out" })
            .where(eq(schema.notificationCampaignRecipients.id, recipient.id))
          skipped += 1
          continue
        }

        const allowPush = await preferencesService.isChannelEnabled(
          recipient.userId,
          campaign.category,
          "pushEnabled"
        )
        const allowInbox = await preferencesService.isChannelEnabled(
          recipient.userId,
          campaign.category,
          "inboxEnabled"
        )
        if (!allowPush && !allowInbox) {
          await db
            .update(schema.notificationCampaignRecipients)
            .set({ status: "SKIPPED", skipReason: "prefs_muted" })
            .where(eq(schema.notificationCampaignRecipients.id, recipient.id))
          skipped += 1
          continue
        }

        const event =
          campaign.category === "announcement"
            ? NOTIFICATION_EVENT.PLATFORM_ANNOUNCEMENT
            : campaign.category === "recommendation"
              ? NOTIFICATION_EVENT.PROPERTY_RECOMMENDATION
              : NOTIFICATION_EVENT.MARKETING_CAMPAIGN

        notifyUserEvent({
          userId: recipient.userId,
          event,
          entityType: "campaign",
          entityId: campaign.id,
          category: campaign.category,
          channels: {
            category: campaign.category,
            inbox: allowInbox
              ? {
                  userId: recipient.userId,
                  title: campaign.title,
                  body: campaign.body,
                  deepLink: campaign.deepLink,
                }
              : undefined,
            push: allowPush,
          },
        })

        await db
          .update(schema.notificationCampaignRecipients)
          .set({ status: "SENT", sentAt: new Date() })
          .where(eq(schema.notificationCampaignRecipients.id, recipient.id))
        sent += 1
      } catch (err: any) {
        await db
          .update(schema.notificationCampaignRecipients)
          .set({
            status: "FAILED",
            skipReason: (err?.message || "send_failed").slice(0, 255),
          })
          .where(eq(schema.notificationCampaignRecipients.id, recipient.id))
        failed += 1
      }
    }

    // Refresh counters from recipient table (real counts, not fabricated engagement)
    const [counts] = await db
      .select({
        sent: sql<number>`count(*) filter (where status = 'SENT')::int`,
        failed: sql<number>`count(*) filter (where status = 'FAILED')::int`,
        skipped: sql<number>`count(*) filter (where status = 'SKIPPED')::int`,
        pending: sql<number>`count(*) filter (where status = 'PENDING')::int`,
      })
      .from(schema.notificationCampaignRecipients)
      .where(eq(schema.notificationCampaignRecipients.campaignId, campaign.id))

    const done = (counts?.pending || 0) === 0
    await db
      .update(schema.notificationCampaigns)
      .set({
        totalSent: counts?.sent || 0,
        totalFailed: counts?.failed || 0,
        totalSkipped: counts?.skipped || 0,
        status: done ? "COMPLETED" : "RUNNING",
        completedAt: done ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(schema.notificationCampaigns.id, campaign.id))

    return { campaignId: campaign.id, sent, skipped, failed, done }
  },

  async testSend(campaignId: string, adminUserId: string) {
    const campaign = await this.getById(campaignId)
    if (!campaign) throw new Error("Campaign not found")
    notifyUserEvent({
      userId: adminUserId,
      event: NOTIFICATION_EVENT.MARKETING_CAMPAIGN,
      entityType: "campaign",
      entityId: `${campaign.id}:test`,
      category: campaign.category,
      channels: {
        category: campaign.category,
        inbox: {
          userId: adminUserId,
          title: `[TEST] ${campaign.title}`,
          body: `[TEST — Admin preview only] ${campaign.body}`,
          deepLink: campaign.deepLink,
        },
        push: true,
      },
    })
    return { success: true, note: "Test queued to admin inbox/push; device display not verified" }
  },
}
