import { NextRequest, NextResponse } from "next/server";
import { requireAdminSession } from "@/lib/serverAuth";
import { sendEmail, emailOtpEmail } from "@/../backend/src/modules/notifications/notifications.service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = requireAdminSession(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized or not an admin" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const to = (body?.to || "").trim() || session.email;
    if (!to) {
      return NextResponse.json(
        { error: "Recipient email address (`to`) is required." },
        { status: 400 }
      );
    }

    const success = await sendEmail({
      to,
      subject: "Ilé Integration Test — Email Delivery",
      html: `
        <div style="font-family: -apple-system, sans-serif; padding: 24px; color: #1C1917;">
          <h2 style="color: #0B5D45; margin-top: 0;">Ilé Email System Check</h2>
          <p>This test email confirms outbound delivery is operational.</p>
          <p style="font-size: 12px; color: #78716C;">Triggered by admin ${session.email} at ${new Date().toISOString()}</p>
        </div>
      `,
    });

    return NextResponse.json({
      success,
      message: `Test email dispatched to ${to}`,
      provider: process.env.EMAIL_PROVIDER || "resend",
    });
  } catch (err: any) {
    console.error("[Test Email] Dispatch error:", err);
    return NextResponse.json({ error: err.message || "Failed to dispatch test email" }, { status: 500 });
  }
}
