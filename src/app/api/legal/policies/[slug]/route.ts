import { NextRequest, NextResponse } from "next/server";
import { legalService } from "@/../backend/src/modules/legal/legal.service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: { slug: string } }
) {
  const policy = legalService.getPolicy(context.params.slug);
  if (!policy) {
    return NextResponse.json(
      { error: "Policy document not found.", code: "NOT_FOUND" },
      { status: 404 }
    );
  }
  return NextResponse.json({ policy });
}
