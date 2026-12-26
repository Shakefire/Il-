import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { desc, eq } from "drizzle-orm"
import { getDb, schema } from "@/../backend/src/db/client"
import { getFirebaseCredentials } from "@/../backend/src/modules/notifications/fcm.service"
import { remindersService } from "@/../backend/src/modules/notifications/reminders.service"
import { env } from "@/../backend/src/config/env"

export const dynamic = "force-dynamic"

/** GET /api/notifications/diagnostics — no PII */
export async function GET(req: NextRequest) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const db = getDb()
    const firebaseReady = !!getFirebaseCredentials()
    const devices = await db
      .select({ revokedAt: schema.deviceTokens.revokedAt })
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
      .select({ readAt: schema.notificationInbox.readAt })
      .from(schema.notificationInbox)
      .where(eq(schema.notificationInbox.userId, session.userId))
      .limit(500)

    const pendingReminders = await remindersService.countPending()

    return NextResponse.json({
      success: true,
      diagnostics: {
        pushProvider: env.PUSH_PROVIDER || "console",
        firebaseConfigured: firebaseReady,
        fcmConfigVerified: firebaseReady && env.PUSH_PROVIDER === "fcm",
        deviceTokens: {
          active: devices.filter((d) => !d.revokedAt).length,
          revoked: devices.filter((d) => !!d.revokedAt).length,
        },
        inbox: {
          total: inboxRows.length,
          unread: inboxRows.filter((r) => !r.readAt).length,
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
        ],
      },
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Diagnostics unavailable" },
      { status: 500 }
    )
  }
}
