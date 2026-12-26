import { FastifyReply } from "fastify"

/**
 * Application error with HTTP status code.
 */
export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string
  ) {
    super(message)
    this.name = "AppError"
  }
}

export class NotFoundError extends AppError {
  constructor(message = "We couldn't find that booking, listing, or page.") {
    super(404, message, "NOT_FOUND")
  }
}

export class UnauthorizedError extends AppError {
  constructor(
    message = "Sign in to continue.",
    code: "AUTH_REQUIRED" | "SESSION_INVALID" = "AUTH_REQUIRED"
  ) {
    super(401, message, code)
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = "You don't have permission for this booking, listing, or host action."
  ) {
    super(403, message, "FORBIDDEN")
  }
}

export class ConflictError extends AppError {
  constructor(message = "That action conflicts with the current booking or listing state.") {
    super(409, message, "CONFLICT")
  }
}

export class ValidationError extends AppError {
  constructor(message = "Please check the details and try again.") {
    super(400, message, "VALIDATION_ERROR")
  }
}

export type ClientErrorBody = {
  error: string
  message: string
  code: string
}

type ErrorLike = {
  message?: string
  statusCode?: number
  code?: string
  issues?: Array<{ message?: string }>
}

const INTERNAL_HINTS = [
  "stack",
  "at Object.",
  "node_modules",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOENT",
  "drizzle",
  "postgres",
  "sql",
  "firebase-admin",
  "Cannot read properties",
]

/**
 * Map thrown errors into a safe, domain-appropriate client payload.
 * Keeps machine codes; never leaks stacks or raw enum dumps.
 */
export function toClientError(
  error: unknown,
  fallbackStatus = 400
): { statusCode: number; body: ClientErrorBody } {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: {
        error: error.message,
        message: error.message,
        code: error.code || statusToCode(error.statusCode),
      },
    }
  }

  const err = (error || {}) as ErrorLike
  const statusFromErr =
    typeof err.statusCode === "number" && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : null
  const zodMessage = err.issues?.[0]?.message
  const rawMessage = (zodMessage || err.message || "").toString().trim()
  const codeFromErr =
    typeof err.code === "string" && err.code && !isNumericCode(err.code)
      ? sanitizeCode(err.code)
      : null

  const statusCode = statusFromErr ?? inferStatusFromMessage(rawMessage, fallbackStatus)
  const message = sanitizeClientMessage(rawMessage, statusCode)
  const code = codeFromErr || statusToCode(statusCode)

  return {
    statusCode,
    body: {
      error: message,
      message,
      code,
    },
  }
}

export function sendError(reply: FastifyReply, error: AppError): void {
  const mapped = toClientError(error, error.statusCode)
  reply.status(mapped.statusCode).send(mapped.body)
}

/**
 * Reply helper for route catch blocks — use instead of raw `error.message`.
 */
export function replyWithError(
  reply: FastifyReply,
  error: unknown,
  fallbackStatus = 400
): void {
  const mapped = toClientError(error, fallbackStatus)
  reply.status(mapped.statusCode).send(mapped.body)
}

/**
 * Fastify error handler for AppError instances and unexpected failures.
 */
export function handleError(error: unknown, reply: FastifyReply): void {
  const mapped = toClientError(error, 500)
  if (mapped.statusCode >= 500) {
    console.error("[Ilé] Unhandled error:", error)
  }
  reply.status(mapped.statusCode).send(mapped.body)
}

function statusToCode(status: number): string {
  if (status === 401) return "AUTH_REQUIRED"
  if (status === 403) return "FORBIDDEN"
  if (status === 404) return "NOT_FOUND"
  if (status === 409) return "CONFLICT"
  if (status === 422) return "VALIDATION_ERROR"
  if (status === 429) return "RATE_LIMITED"
  if (status >= 500) return "INTERNAL_ERROR"
  return "VALIDATION_ERROR"
}

function isNumericCode(code: string): boolean {
  return /^\d+$/.test(code)
}

function sanitizeCode(code: string): string {
  // Avoid dumping raw TS/Postgres enums like "PENDING_HOST,CONFIRMED,..."
  if (code.includes(",") || code.length > 64) return "VALIDATION_ERROR"
  return code.toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 64)
}

function inferStatusFromMessage(message: string, fallback: number): number {
  const lower = message.toLowerCase()
  if (!message) return fallback
  if (lower.includes("unauthorized") || lower.includes("sign in") || lower.includes("log in")) {
    return 401
  }
  if (lower.includes("forbidden") || lower.includes("permission") || lower.includes("not allowed")) {
    return 403
  }
  if (lower.includes("not found") || lower.includes("does not exist")) {
    return 404
  }
  if (lower.includes("conflict") || lower.includes("already") || lower.includes("not available")) {
    return 409
  }
  if (fallback >= 500) return 500
  return fallback
}

function sanitizeClientMessage(raw: string, statusCode: number): string {
  if (!raw) return defaultMessage(statusCode)
  const lower = raw.toLowerCase()
  if (INTERNAL_HINTS.some((hint) => lower.includes(hint.toLowerCase()))) {
    return defaultMessage(statusCode >= 500 ? 500 : statusCode)
  }
  // Raw enum / status dump heuristic
  if ((raw.match(/,/g) || []).length >= 3 && raw === raw.toUpperCase()) {
    return defaultMessage(statusCode)
  }
  if (raw.length > 280) {
    return defaultMessage(statusCode)
  }
  if (statusCode >= 500) {
    return "Something went wrong on our side. Please try again in a moment."
  }
  if (lower === "not found" || lower === "error" || lower === "failed") {
    return defaultMessage(statusCode)
  }
  return raw
}

function defaultMessage(statusCode: number): string {
  if (statusCode === 401) {
    return "Sign in to continue with your booking or host account."
  }
  if (statusCode === 403) {
    return "You don't have permission for this booking, listing, or host action."
  }
  if (statusCode === 404) {
    return "We couldn't find that booking, listing, or notification."
  }
  if (statusCode === 409) {
    return "That booking or listing can't be updated in its current state."
  }
  if (statusCode === 429) {
    return "Too many requests. Try again shortly."
  }
  if (statusCode >= 500) {
    return "Something went wrong on our side. Please try again in a moment."
  }
  return "Please check the details and try again."
}
