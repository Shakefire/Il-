import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { uploadImage } from "@/../backend/src/modules/uploads/uploads.service"
import { getDb, schema } from "@/../backend/src/db/client"
import { eq } from "drizzle-orm"

export const dynamic = "force-dynamic"

/**
 * POST /api/uploads/binary — auth required; base64 `data` without data-URI wrapper.
 * Mirrors Fastify `/api/uploads/binary` for edge (ilestays.ng) so mobile does not 404.
 */
export async function POST(req: NextRequest) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json(
      {
        error: "Sign in required. Please sign in to upload listing photos.",
        message: "Sign in required. Please sign in to upload listing photos.",
        code: "AUTH_REQUIRED",
      },
      { status: 401 }
    )
  }

  try {
    const body = await req.json()
    const { data, folder = "properties", propertyId, mimeType: bodyMime } = body as {
      data?: string
      folder?: string
      propertyId?: string
      mimeType?: string
    }

    if (!data || typeof data !== "string") {
      return NextResponse.json({ error: "Missing binary data field." }, { status: 400 })
    }

    if (propertyId && session.role !== "admin") {
      const db = getDb()
      const [prop] = await db
        .select({ hostId: schema.properties.hostId })
        .from(schema.properties)
        .where(eq(schema.properties.id, propertyId))
        .limit(1)
      if (prop && prop.hostId !== session.userId) {
        return NextResponse.json(
          { error: "You do not have permission to upload photos for this property." },
          { status: 403 }
        )
      }
    }

    const mimeType = bodyMime || "image/jpeg"
    const buffer = Buffer.from(data, "base64")
    if (buffer.length > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File exceeds maximum allowed size of 15MB." },
        { status: 400 }
      )
    }

    const result = await uploadImage(buffer, mimeType, {
      folder: folder || "properties",
      propertyId,
    })
    if (!result.success) {
      return NextResponse.json(
        { error: result.error || "Failed to upload file." },
        { status: 400 }
      )
    }

    return NextResponse.json(
      {
        success: true,
        url: result.url,
        storageKey: result.storageKey,
        mediaType: mimeType.startsWith("video/") ? "video" : "image",
        uploadStatus: "completed",
        byteSize: buffer.length,
      },
      { status: 201 }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to upload file"
    console.error("[Upload binary API] Error:", message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
