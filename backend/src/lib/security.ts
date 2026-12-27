import crypto from "crypto";
import bcrypt from "bcryptjs";
import { FastifyRequest, FastifyReply } from "fastify";
import { getDb, schema } from "../db/client";
import { eq } from "drizzle-orm";
import { env } from "../config/env";
import { BCRYPT_SALT_ROUNDS, SESSION_MAX_AGE_SECONDS } from "../config/constants";

export interface SessionPayload {
  userId: string;
  email: string;
  role: string;
  emailVerified?: boolean;
  exp: number;
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_SALT_ROUNDS);
}

export function comparePassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function createSessionToken(
  userId: string,
  email: string,
  role: string,
  emailVerified: boolean = true
): string {
  const maxAge = env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60;
  const payload: SessionPayload = {
    userId,
    email,
    role,
    emailVerified,
    exp: Math.floor(Date.now() / 1000) + maxAge,
  };

  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", env.SESSION_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");

  return `${header}.${body}.${signature}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [header, body, signature] = parts;
    const expectedSig = crypto
      .createHmac("sha256", env.SESSION_SECRET)
      .update(`${header}.${body}`)
      .digest("base64url");

    if (signature !== expectedSig) return null;

    const payload: SessionPayload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Verify a session token signature and allow a bounded refresh grace window
 * past `exp` (default 7 days) so active users with a slightly expired JWT
 * can seamlessly rotate their token via `/api/auth/session/refresh`.
 */
export function verifySessionTokenForRefresh(
  token: string,
  graceSeconds: number = 7 * 24 * 60 * 60
): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [header, body, signature] = parts;
    const expectedSig = crypto
      .createHmac("sha256", env.SESSION_SECRET)
      .update(`${header}.${body}`)
      .digest("base64url");

    if (signature !== expectedSig) return null;

    const payload: SessionPayload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && payload.exp + graceSeconds < now) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Extract session from request without sending error responses.
 * Checks Authorization Bearer first; if missing or invalid/stale, falls back to
 * the `session_token` cookie so a stale localStorage token never shadows a valid cookie.
 */
export function extractSession(request: FastifyRequest): SessionPayload | null {
  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.substring(7).trim();
    if (bearer) {
      const payload = verifySessionToken(bearer);
      if (payload) return payload;
    }
  }

  const cookieToken = (request as any).cookies?.session_token;
  if (cookieToken && typeof cookieToken === "string") {
    const payload = verifySessionToken(cookieToken);
    if (payload) return payload;
  }

  return null;
}

/**
 * Extract session for `/api/auth/session/refresh` with grace window support.
 */
export function extractSessionForRefresh(request: FastifyRequest): SessionPayload | null {
  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.substring(7).trim();
    if (bearer) {
      const payload = verifySessionTokenForRefresh(bearer);
      if (payload) return payload;
    }
  }

  const cookieToken = (request as any).cookies?.session_token;
  if (cookieToken && typeof cookieToken === "string") {
    const payload = verifySessionTokenForRefresh(cookieToken);
    if (payload) return payload;
  }

  return null;
}

/**
 * Require authentication — sends 401 if not authenticated.
 * Missing Bearer/cookie → AUTH_REQUIRED. Present-but-invalid/expired → SESSION_INVALID.
 * Never use this message for 403 KYC / role denials (see requireRole).
 */
export async function authenticateRequest(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<SessionPayload | null> {
  const authHeader = request.headers.authorization;
  const hasBearer = Boolean(authHeader?.startsWith("Bearer ") && authHeader.length > 7);
  const hasCookie = Boolean((request as { cookies?: { session_token?: string } }).cookies?.session_token);
  const session = extractSession(request);

  if (!session) {
    const hadCredential = hasBearer || hasCookie;
    const code = hadCredential ? "SESSION_INVALID" : "AUTH_REQUIRED";
    const message = hadCredential
      ? "Your session expired. Sign in again to continue your booking or host tasks."
      : "Sign in required. Please sign in to continue with this booking, listing, or host action.";
    reply.status(401).send({
      error: message,
      message,
      code,
    });
    return null;
  }

  return session;
}

/**
 * Re-issue a session token for a still-valid session (sliding expiry).
 * Does not accept expired tokens — caller must already be authenticated.
 */
export function refreshSessionToken(session: SessionPayload): string {
  return createSessionToken(
    session.userId,
    session.email,
    session.role,
    session.emailVerified !== false
  )
}

/**
 * Require specific role(s) — sends 401/403 if not authorized.
 */
export async function requireRole(
  request: FastifyRequest,
  reply: FastifyReply,
  roles: string[]
): Promise<SessionPayload | null> {
  const session = await authenticateRequest(request, reply);
  if (!session) return null;

  if (!roles.includes(session.role)) {
    const message =
      "You are signed in, but this action needs a different Ilé role (guest, host, or admin).";
    reply.status(403).send({
      error: message,
      message,
      code: "FORBIDDEN",
    });
    return null;
  }

  return session;
}
