import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { getDb, schema } from "@/../backend/src/db/client";
import { toPlainText } from "@/../backend/src/lib/plain-text";

export const dynamic = "force-dynamic";

const HostResponseSchema = z.object({
  response: z.string().min(1).max(1000),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const { id } = await Promise.resolve(params);
  const raw = await req.json().catch(() => ({}));
  const parsed = HostResponseSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  try {
    const db = getDb();
    const [review] = await db
      .select({
        id: schema.reviews.id,
        propertyId: schema.reviews.propertyId,
        hostResponse: schema.reviews.hostResponse,
      })
      .from(schema.reviews)
      .where(eq(schema.reviews.id, id))
      .limit(1);

    if (!review) {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    if (review.hostResponse) {
      return NextResponse.json(
        { error: "You have already responded to this review." },
        { status: 409 }
      );
    }

    const [property] = await db
      .select({ hostId: schema.properties.hostId })
      .from(schema.properties)
      .where(eq(schema.properties.id, review.propertyId))
      .limit(1);

    if (!property || property.hostId !== session.userId) {
      return NextResponse.json(
        { error: "You can only respond to reviews on your own properties." },
        { status: 403 }
      );
    }

    const responseText = toPlainText(parsed.data.response, 1000);
    if (!responseText) {
      return NextResponse.json({ error: "Response is empty." }, { status: 400 });
    }

    const [updated] = await db
      .update(schema.reviews)
      .set({
        hostResponse: responseText,
        hostRespondedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(schema.reviews.id, id))
      .returning();

    return NextResponse.json({
      success: true,
      message: "Response posted successfully.",
      review: updated,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to post response" },
      { status: 500 }
    );
  }
}
