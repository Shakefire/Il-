import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { getDb, schema } from "@/../backend/src/db/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  try {
    const db = getDb();
    const rows = await db
      .select()
      .from(schema.reviews)
      .where(eq(schema.reviews.guestId, session.userId))
      .orderBy(desc(schema.reviews.createdAt));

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

    return NextResponse.json({
      reviews: rows.map((row) => ({
        ...row,
        moderationStatus: hidden.has(row.id) ? "HIDDEN" : "VISIBLE",
      })),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || "Failed to load reviews" },
      { status: 500 }
    );
  }
}
