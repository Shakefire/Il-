import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { eq } from "drizzle-orm";
import { requireAdminSession } from "@/lib/serverAuth";
import { getDb, schema } from "@/../backend/src/db/client";
import { toPlainText } from "@/../backend/src/lib/plain-text";

export const dynamic = "force-dynamic";

async function recalculateRating(propertyId: string) {
  const db = getDb();
  let hidden = new Set<string>();
  try {
    const modRows = await db
      .select({ reviewId: schema.reviewModeration.reviewId })
      .from(schema.reviewModeration)
      .where(eq(schema.reviewModeration.status, "HIDDEN"));
    hidden = new Set(modRows.map((r) => r.reviewId));
  } catch {
    hidden = new Set();
  }
  const allReviews = await db
    .select({ id: schema.reviews.id, overallRating: schema.reviews.overallRating })
    .from(schema.reviews)
    .where(eq(schema.reviews.propertyId, propertyId));
  const visible = allReviews.filter((r) => !hidden.has(r.id));
  const count = visible.length;
  const avg = count > 0 ? visible.reduce((s, r) => s + r.overallRating, 0) / count : 0;
  await db
    .update(schema.properties)
    .set({
      rating: Math.round(avg * 100) / 100,
      reviewCount: count,
      updatedAt: new Date(),
    })
    .where(eq(schema.properties.id, propertyId));
}

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  const session = requireAdminSession(req);
  if (!session) {
    return NextResponse.json({ error: "Admin access required." }, { status: 401 });
  }

  const { id } = await Promise.resolve(params);
  const body = (await req.json().catch(() => ({}))) as { status?: string; reason?: string };
  const status = (body.status || "").toUpperCase();
  if (status !== "VISIBLE" && status !== "HIDDEN") {
    return NextResponse.json({ error: "status must be VISIBLE or HIDDEN." }, { status: 400 });
  }
  const reason = toPlainText(body.reason || "", 1000);
  if (status === "HIDDEN" && !reason) {
    return NextResponse.json({ error: "A reason is required to hide a review." }, { status: 400 });
  }

  const db = getDb();
  const [review] = await db.select().from(schema.reviews).where(eq(schema.reviews.id, id)).limit(1);
  if (!review) {
    return NextResponse.json({ error: "Review not found" }, { status: 404 });
  }

  try {
    await db
      .insert(schema.reviewModeration)
      .values({
        reviewId: id,
        status,
        reason,
        moderatedBy: session.userId,
        moderatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.reviewModeration.reviewId,
        set: { status, reason, moderatedBy: session.userId, moderatedAt: new Date() },
      });
  } catch {
    return NextResponse.json(
      { error: "Review moderation storage is not available." },
      { status: 503 }
    );
  }

  await recalculateRating(review.propertyId);
  await db.insert(schema.auditLogs).values({
    id: `audit_${crypto.randomUUID()}`,
    userId: session.userId,
    action: status === "HIDDEN" ? "REVIEW_HIDDEN" : "REVIEW_RESTORED",
    entityType: "review",
    entityId: id,
    details: JSON.stringify({
      reason,
      old: { moderationStatus: status === "HIDDEN" ? "VISIBLE" : "HIDDEN" },
      new: { moderationStatus: status },
    }),
    ipAddress: req.headers.get("x-forwarded-for") || undefined,
  });

  return NextResponse.json({ success: true, reviewId: id, moderationStatus: status });
}
