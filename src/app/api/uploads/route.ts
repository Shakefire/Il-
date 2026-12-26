import { NextRequest, NextResponse } from "next/server"
import { authenticateNextRequest } from "@/lib/serverAuth"
import { uploadImage, deleteImage } from "@/../backend/src/modules/uploads/uploads.service"
import { getDb, schema } from "@/../backend/src/db/client"
import { eq } from "drizzle-orm"

export const dynamic = "force-dynamic"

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
    const { image, folder = "kyc", propertyId, mimeType: bodyMime } = body as {
      image?: string
      folder?: string
      propertyId?: string
      mimeType?: string
    }

    if (!image || typeof image !== "string") {
      return NextResponse.json({ error: "No image payload provided" }, { status: 400 })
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

    if (image.startsWith("http://") || image.startsWith("https://")) {
      return NextResponse.json({ success: true, url: image })
    }

    const matches = image.match(/^data:([A-Za-z0-9_+./-]+);base64,(.+)$/)
    let mimeType = bodyMime || "image/jpeg"
    let buffer: Buffer
    if (matches && matches.length === 3) {
      mimeType = matches[1]
      buffer = Buffer.from(matches[2], "base64")
    } else {
      buffer = Buffer.from(image, "base64")
    }

    if (buffer.length > 15 * 1024 * 1024) {
      return NextResponse.json(
        {
          error: `File exceeds maximum allowed size of 15MB (${(buffer.length / (1024 * 1024)).toFixed(1)}MB)`,
        },
        { status: 400 }
      )
    }

    const result = await uploadImage(buffer, mimeType, {
      folder: folder || "listings",
      propertyId,
    })
    if (result.success && result.url) {
      return NextResponse.json({
        success: true,
        url: result.url,
        storageKey: result.storageKey,
      })
    }

    return NextResponse.json(
      { error: result.error || "Failed to upload file" },
      { status: 400 }
    )
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to upload file"
    console.error("[Upload API] Error processing upload:", message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const session = authenticateNextRequest(req)
  if (!session) {
    return NextResponse.json(
      { error: "Sign in required.", code: "AUTH_REQUIRED" },
      { status: 401 }
    )
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      storageKey?: string
      propertyId?: string
    }

    if (!body?.storageKey) {
      return NextResponse.json({ error: "Missing storageKey." }, { status: 400 })
    }

    if (body.propertyId && session.role !== "admin") {
      const db = getDb()
      const [prop] = await db
        .select({ hostId: schema.properties.hostId })
        .from(schema.properties)
        .where(eq(schema.properties.id, body.propertyId))
        .limit(1)
      if (prop && prop.hostId !== session.userId) {
        return NextResponse.json(
          { error: "You do not have permission to delete photos for this property." },
          { status: 403 }
        )
      }
    }

    const success = await deleteImage(body.storageKey)
    return NextResponse.json({ success })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to delete file"
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
