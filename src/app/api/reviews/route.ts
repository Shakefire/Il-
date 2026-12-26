import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { createReview } from "@/../backend/src/modules/reviews/reviews.routes";

export const dynamic = "force-dynamic";

const CreateReviewSchema = z.object({
  bookingId: z.string().min(1),
  overallRating: z.number().int().min(1).max(5),
  cleanlinessRating: z.number().int().min(1).max(5).optional(),
  accuracyRating: z.number().int().min(1).max(5).optional(),
  locationRating: z.number().int().min(1).max(5).optional(),
  valueRating: z.number().int().min(1).max(5).optional(),
  communicationRating: z.number().int().min(1).max(5).optional(),
  infrastructureRating: z.number().int().min(1).max(5).optional(),
  title: z.string().max(200).optional(),
  body: z.string().max(2000).optional(),
});

export async function POST(req: NextRequest) {
  const session = authenticateNextRequest(req);
  if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const raw = await req.json().catch(() => ({}));
  const parsed = CreateReviewSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((i) => i.message).join("; ") || "Invalid review payload." },
      { status: 400 }
    );
  }
  const result = await createReview(session.userId, parsed.data);
  if (result.error) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ success: true, review: result.review }, { status: 201 });
}
