import { FastifyInstance } from "fastify";
import {
  initializeBookingPayment,
  verifyPayment,
  handlePaystackWebhook,
} from "./payments.service";
import { BankResolutionService } from "./bank-resolution.service";
import { clientIp, consumeRateLimitAsync } from "../../lib/rate-limit";
import { extractSession } from "../../lib/security";

export async function paymentsRoutes(fastify: FastifyInstance) {
  // ─── GET /api/payments/banks — Nigerian bank list (Paystack + fallback) ───
  // Also mirrored at /api/banks for web/mobile parity with Next route.
  fastify.get("/banks", async (_request, reply) => {
    try {
      const banks = await BankResolutionService.getNigerianBanks();
      return reply.send({ banks });
    } catch (err: any) {
      return reply.status(500).send({ error: err.message || "Failed to retrieve Nigerian banks" });
    }
  });

  // ─── POST /api/payments/initialize ───
  fastify.post("/initialize", async (request, reply) => {
    const limit = await consumeRateLimitAsync(
      `pay-init:${clientIp(request)}`,
      15,
      10 * 60 * 1000,
      "strict"
    );
    if (!limit.ok) {
      const status = limit.backend === "reject" ? 503 : 429;
      reply.header("Retry-After", String(limit.retryAfterSec || 30));
      return reply.status(status).send({
        error:
          status === 503
            ? "Security checks temporarily unavailable. Try again shortly."
            : "Too many payment attempts. Try again shortly.",
        retryAfterSec: limit.retryAfterSec,
        retryable: true,
      });
    }
    const body = request.body as {
      bookingId?: string;
      referenceCode?: string;
      accessToken?: string;
    };

    const targetRef = body?.bookingId || body?.referenceCode;
    const accessToken =
      body?.accessToken ||
      (request.headers["x-booking-access-token"] as string) ||
      (request.headers["x-access-token"] as string) ||
      undefined;
    const session = extractSession(request);
    if (!targetRef) {
      return reply.status(400).send({
        error: "Missing booking identifier (bookingId or referenceCode).",
      });
    }

    try {
      const result = await initializeBookingPayment(targetRef, accessToken, session?.userId);
      if (!result.success) {
        return reply.status(400).send({ error: result.error || "Payment initialization failed." });
      }
      return reply.send(result);
    } catch (err: any) {
      console.error("[Payments] Init route error:", err);
      return reply.status(500).send({ error: err.message || "Failed to initialize payment." });
    }
  });

  // ─── GET /api/payments/verify/:reference ───
  fastify.get("/verify/:reference", async (request, reply) => {
    const params = request.params as { reference: string };
    if (!params.reference) {
      return reply.status(400).send({ error: "Missing transaction reference." });
    }

    try {
      const result = await verifyPayment(params.reference);
      if (!result.verified) {
        if (result.status === "failed") {
          return reply.status(400).send({
            verified: false,
            status: "failed",
            error: result.error || "Payment was declined by financial institution.",
          });
        }
        return reply.status(200).send({
          verified: false,
          status: result.status || "pending",
          pending: true,
          error: result.error || "Payment verification is pending or incomplete.",
        });
      }
      return reply.send(result);
    } catch (err: any) {
      console.error("[Payments] Verify route error:", err);
      return reply.status(500).send({ error: err.message || "Payment verification failed." });
    }
  });

  // ─── POST /api/payments/webhook ───
  fastify.post("/webhook", async (request, reply) => {
    const signature = request.headers["x-paystack-signature"] as string;

    if (!signature) {
      console.warn("[Paystack Webhook] Missing x-paystack-signature header");
      return reply.status(400).send({ error: "Missing signature header." });
    }

    // Handle raw string or JSON parsed body
    const rawBody =
      (request as any).rawBody ||
      (typeof request.body === "string" ? request.body : JSON.stringify(request.body));

    try {
      const res = await handlePaystackWebhook(rawBody, signature);
      return reply.status(200).send({ received: true, message: res.message });
    } catch (err: any) {
      console.error("[Paystack Webhook] Verification error:", err.message);
      return reply.status(400).send({ error: err.message || "Webhook processing error." });
    }
  });
}
