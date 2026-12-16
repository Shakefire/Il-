import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authenticateRequest } from "../../lib/security";
import { legalService } from "./legal.service";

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

export async function legalRoutes(fastify: FastifyInstance) {
  // GET /api/legal/policies — List all 5 official Ilé policies (optionally with full content)
  fastify.get("/policies", async (request, reply) => {
    const query = (request.query || {}) as { includeContent?: string };
    const includeContent =
      query.includeContent === "true" || query.includeContent === "1";
    return reply.send(legalService.listPolicies({ includeContent }));
  });

  // GET /api/legal/policies/:slug — Retrieve complete document by slug
  fastify.get("/policies/:slug", async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const policy = legalService.getPolicy(slug);
    if (!policy) {
      return reply.status(404).send({
        error: "Policy document not found.",
        code: "NOT_FOUND",
      });
    }
    return reply.send({ policy });
  });

  // GET /api/legal/acceptances — Authenticated user's recorded policy acceptances
  fastify.get("/acceptances", async (request, reply) => {
    const session = await authenticateRequest(request, reply);
    if (!session) return;

    const status = await legalService.getUserAcceptances(session.userId);
    return reply.send(status);
  });

  // POST /api/legal/accept — Record explicit versioned acceptance(s) for authenticated user
  fastify.post("/accept", async (request, reply) => {
    const session = await authenticateRequest(request, reply);
    if (!session) return;

    const parse = AcceptPoliciesSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({
        error: parse.error.issues[0]?.message || "Invalid policy acceptance payload",
      });
    }

    try {
      const ipAddress =
        (request.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        request.ip ||
        null;
      const userAgent = (request.headers["user-agent"] as string) || null;

      const recorded = await legalService.recordAcceptances({
        userId: session.userId,
        acceptances: parse.data.acceptances,
        source: parse.data.source,
        channel: parse.data.channel,
        ipAddress,
        userAgent,
      });

      const status = await legalService.getUserAcceptances(session.userId);
      return reply.send({
        success: true,
        recorded,
        ...status,
      });
    } catch (err: any) {
      return reply.status(err?.statusCode || 400).send({
        error: err.message || "Failed to record policy acceptance.",
        code: err?.code,
        currentVersion: err?.currentVersion,
      });
    }
  });
}
