import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateNextRequest } from "@/lib/serverAuth";
import { legalService } from "@/../backend/src/modules/legal/legal.service";

export const dynamic = "force-dynamic";

const AcceptPoliciesSchema = z.object({
  acceptances: z
    .array(
      z.object({
        policyId: z.string().min(1),
        policyVersion: z.string().optional(),
      })
    )
    .min(1, "At least one policy acceptance is required"),
  source: z.string().max(80).optional().default("web"),
  channel: z.enum(["web", "mobile"]).optional().default("web"),
});

export async function POST(req: NextRequest) {
  const session = authenticateNextRequest(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parse = AcceptPoliciesSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json(
        { error: parse.error.issues[0]?.message || "Invalid policy acceptance payload" },
        { status: 400 }
      );
    }

    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      null;
    const userAgent = req.headers.get("user-agent") || null;

    const recorded = await legalService.recordAcceptances({
      userId: session.userId,
      acceptances: parse.data.acceptances,
      source: parse.data.source,
      channel: parse.data.channel,
      ipAddress,
      userAgent,
    });

    const status = await legalService.getUserAcceptances(session.userId);
    return NextResponse.json({
      success: true,
      recorded,
      ...status,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        error: err.message || "Failed to record policy acceptance.",
        code: err?.code,
        currentVersion: err?.currentVersion,
      },
      { status: err?.statusCode || 400 }
    );
  }
}
