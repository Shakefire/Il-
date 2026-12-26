import { FastifyInstance } from "fastify"
import { authenticateRequest } from "../../lib/security"
import { promotionsService } from "./promotions.service"

/**
 * Host promotion routes — mounted under /api/host
 */
export async function hostPromotionRoutes(fastify: FastifyInstance) {
  fastify.get("/properties/:id/promotions", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    try {
      const result = await promotionsService.listForProperty(session.userId, id)
      return reply.send(result)
    } catch (error: any) {
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })

  fastify.post("/properties/:id/promotions", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    try {
      const result = await promotionsService.create(session.userId, id, request.body)
      return reply.status(201).send(result)
    } catch (error: any) {
      if (error.issues) {
        return reply.status(400).send({ error: error.issues[0]?.message || "Validation failed" })
      }
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })

  fastify.put("/properties/:id/promotions/:promoId", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id, promoId } = request.params as { id: string; promoId: string }
    try {
      const result = await promotionsService.update(session.userId, id, promoId, request.body)
      return reply.send(result)
    } catch (error: any) {
      if (error.issues) {
        return reply.status(400).send({ error: error.issues[0]?.message || "Validation failed" })
      }
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })

  fastify.post("/properties/:id/promotions/:promoId/pause", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id, promoId } = request.params as { id: string; promoId: string }
    try {
      const result = await promotionsService.setStatus(session.userId, id, promoId, "PAUSED")
      return reply.send(result)
    } catch (error: any) {
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })

  fastify.post("/properties/:id/promotions/:promoId/resume", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id, promoId } = request.params as { id: string; promoId: string }
    try {
      const result = await promotionsService.setStatus(session.userId, id, promoId, "ACTIVE")
      return reply.send(result)
    } catch (error: any) {
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })

  fastify.delete("/properties/:id/promotions/:promoId", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id, promoId } = request.params as { id: string; promoId: string }
    try {
      const result = await promotionsService.setStatus(session.userId, id, promoId, "DELETED")
      return reply.send(result)
    } catch (error: any) {
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })

  fastify.post("/properties/:id/promotions/preview", async (request, reply) => {
    const session = await authenticateRequest(request, reply)
    if (!session) return
    const { id } = request.params as { id: string }
    const body = (request.body || {}) as {
      checkInDate?: string
      checkOutDate?: string
      promotionId?: string
      draft?: unknown
    }
    if (!body.checkInDate || !body.checkOutDate) {
      return reply.status(400).send({ error: "checkInDate and checkOutDate are required." })
    }
    try {
      const result = await promotionsService.preview(session.userId, id, {
        checkInDate: body.checkInDate,
        checkOutDate: body.checkOutDate,
        promotionId: body.promotionId,
        draft: body.draft as any,
      })
      return reply.send(result)
    } catch (error: any) {
      if (error.issues) {
        return reply.status(400).send({ error: error.issues[0]?.message || "Validation failed" })
      }
      return reply.status(error.statusCode || 400).send({ error: error.message })
    }
  })
}
