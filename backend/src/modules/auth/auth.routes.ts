import { FastifyInstance } from "fastify";
import { z } from "zod";
import { authService, RegisterSchema, RegisterOwnerSchema, LoginSchema } from "./auth.service";
import {
  createSessionToken,
  authenticateRequest,
  extractSession,
  extractSessionForRefresh,
  refreshSessionToken,
} from "../../lib/security";
import { env } from "../../config/env";
import { clientIp, consumeRateLimitAsync } from "../../lib/rate-limit";

const limitAuth = async (request: any, reply: any, bucket: string, limit = 10) => {
  const result = await consumeRateLimitAsync(
    `${bucket}:${clientIp(request)}`,
    limit,
    15 * 60 * 1000,
    "strict"
  );
  if (!result.ok) {
    const status = result.backend === "reject" ? 503 : 429;
    reply.header("Retry-After", String(result.retryAfterSec || 30));
    reply.status(status).send({
      error:
        status === 503
          ? "Security checks temporarily unavailable. Try again shortly."
          : "Too many attempts. Try again shortly.",
      retryAfterSec: result.retryAfterSec,
      retryable: true,
    });
    return false;
  }
  return true;
};

export async function authRoutes(fastify: FastifyInstance) {
  // POST /api/auth/register-owner — Primary public signup for Property Owners
  fastify.post("/register-owner", async (request, reply) => {
    if (!(await limitAuth(request, reply, "register-owner"))) return;
    const parse = RegisterOwnerSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: parse.error.issues[0]?.message || "Validation failed" });
    }

    try {
      const { user, profile } = await authService.registerOwner(parse.data);

      // CRITICAL SECURITY FIX: Do NOT issue a session token or set cookies prior to OTP verification.
      return reply.status(201).send({
        success: true,
        requiresEmailVerification: true,
        email: user.email,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          role: user.role,
          emailVerified: user.emailVerified,
          phoneVerified: user.phoneVerified,
          status: user.status,
        },
        profile,
        message: "Owner account created. Please verify your email with the 6-digit code sent.",
      });
    } catch (err: any) {
      const status =
        err?.code === "23505" ||
        err.message.includes("already exists") ||
        err.message.includes("duplicate")
          ? 409
          : 400;
      return reply.status(status).send({ error: err.message });
    }
  });

  // POST /api/auth/verify-email
  fastify.post("/verify-email", async (request, reply) => {
    if (!(await limitAuth(request, reply, "verify-email", 20))) return;
    const session = extractSession(request);
    const { code, email } = (request.body || {}) as { code?: string; email?: string };

    if (!code || typeof code !== "string" || code.trim().length !== 6) {
      return reply.status(400).send({ error: "Please provide a valid 6-digit verification code." });
    }

    const targetEmail = typeof email === "string" && email.trim() ? email.trim().toLowerCase() : undefined;
    const targetUserId = session?.userId;

    if (!targetEmail && !targetUserId) {
      return reply.status(400).send({
        error: "Please provide the email address associated with your account or sign in to verify.",
      });
    }

    try {
      const result = await authService.verifyEmailOtp(
        { email: targetEmail, userId: targetUserId },
        code.trim()
      );

      // Create session token ONLY upon successful verification
      const token = createSessionToken(result.user.id, result.user.email, result.user.role, true);

      reply.setCookie("session_token", token, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: env.NODE_ENV === "production",
        maxAge: env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60,
      });

      return reply.send({
        success: true,
        token,
        message: "Email successfully verified. You can now proceed with your owner profile.",
        ...result,
      });
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // POST /api/auth/resend-email-otp
  fastify.post("/resend-email-otp", async (request, reply) => {
    if (!(await limitAuth(request, reply, "resend-email-otp", 5))) return;
    const session = extractSession(request);
    const { email } = (request.body || {}) as { email?: string };
    const targetEmail = typeof email === "string" && email.trim() ? email.trim().toLowerCase() : undefined;
    const targetUserId = session?.userId;

    if (!targetEmail && !targetUserId) {
      return reply.status(400).send({
        error: "Email address or active session is required to resend verification code.",
      });
    }

    try {
      const result = await authService.resendEmailOtp({ email: targetEmail, userId: targetUserId });
      return reply.send(result);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // POST /api/auth/send-phone-otp
  fastify.post("/send-phone-otp", async (request, reply) => {
    if (!(await limitAuth(request, reply, "send-phone-otp", 5))) return;
    const session = await authenticateRequest(request, reply);
    if (!session) return;

    const { phone } = (request.body || {}) as { phone?: string };
    if (!phone || typeof phone !== "string" || phone.trim().length < 9) {
      return reply.status(400).send({ error: "Please enter a valid phone number." });
    }

    try {
      const result = await authService.sendPhoneOtp(session.userId, phone.trim());
      return reply.send(result);
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // POST /api/auth/verify-phone
  fastify.post("/verify-phone", async (request, reply) => {
    if (!(await limitAuth(request, reply, "verify-phone", 10))) return;
    const session = await authenticateRequest(request, reply);
    if (!session) return;

    const { code } = (request.body || {}) as { code?: string };
    if (!code || typeof code !== "string" || code.trim().length !== 6) {
      return reply.status(400).send({ error: "Please enter a valid 6-digit phone verification code." });
    }

    try {
      const result = await authService.verifyPhoneOtp(session.userId, code.trim());
      return reply.send({
        success: true,
        message: "Phone number verified successfully.",
        ...result,
      });
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // POST /api/auth/register (legacy / guest registration support)
  fastify.post("/register", async (request, reply) => {
    if (!(await limitAuth(request, reply, "register"))) return;
    const parse = RegisterSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: parse.error.issues[0]?.message || "Validation failed" });
    }

    try {
      const user = await authService.registerUser(parse.data);

      return reply.status(201).send({
        success: true,
        requiresEmailVerification: true,
        email: user.email,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          role: user.role,
        },
        message: "Account created. Please verify your email to continue.",
      });
    } catch (err: any) {
      const status =
        err?.code === "23505" ||
        err.message.includes("already exists") ||
        err.message.includes("duplicate")
          ? 409
          : 400;
      return reply.status(status).send({ error: err.message });
    }
  });

  // POST /api/auth/login
  fastify.post("/login", async (request, reply) => {
    if (!(await limitAuth(request, reply, "login", 15))) return;
    const parse = LoginSchema.safeParse(request.body);
    if (!parse.success) {
      return reply.status(400).send({ error: parse.error.issues[0]?.message || "Validation failed" });
    }

    try {
      const user = await authService.loginUser(parse.data.email, parse.data.password);
      const token = createSessionToken(user.id, user.email, user.role, user.emailVerified);

      reply.setCookie("session_token", token, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60,
      });

      return reply.send({
        success: true,
        token,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          role: user.role,
        },
      });
    } catch (err: any) {
      return reply.status(401).send({ error: err.message });
    }
  });

  // POST /api/auth/logout
  fastify.post("/logout", async (_request, reply) => {
    reply.clearCookie("session_token", { path: "/" });
    return reply.send({ success: true, message: "Logged out successfully." });
  });

  // GET /api/auth/me
  fastify.get("/me", async (request, reply) => {
    const session = await authenticateRequest(request, reply);
    if (!session) return;

    const user = await authService.getCurrentUser(session.userId);
    if (!user) {
      return reply.status(404).send({ error: "User not found" });
    }

    return reply.send({ user });
  });

  // POST /api/auth/session/refresh — sliding JWT for active or grace-window sessions
  fastify.post("/session/refresh", async (request, reply) => {
    const session = extractSessionForRefresh(request);
    if (!session) {
      return reply.status(401).send({
        error: "Your session expired. Please sign in again to continue.",
        code: "SESSION_INVALID",
      });
    }
    const user = await authService.getCurrentUser(session.userId);
    if (!user) {
      return reply.status(401).send({ error: "Account not found", code: "SESSION_INVALID" });
    }
    const accountStatus = String((user as any).status || "active").toLowerCase();
    if (accountStatus === "suspended" || accountStatus === "banned") {
      return reply.status(403).send({ error: "Account is no longer active", code: "FORBIDDEN" });
    }
    const token = createSessionToken(
      user.id,
      user.email,
      user.role,
      (user as any).emailVerified !== false
    );
    reply.setCookie("session_token", token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: env.SESSION_MAX_AGE_DAYS * 24 * 60 * 60,
    });
    return reply.send({ success: true, token, user });
  });

  // PATCH /api/auth/profile — guest/host self profile (name/phone only)
  fastify.patch("/profile", async (request, reply) => {
    const session = await authenticateRequest(request, reply);
    if (!session) return;

    const body = (request.body || {}) as {
      firstName?: string;
      lastName?: string;
      phone?: string;
    };
    try {
      const user = await authService.updateGuestProfile(session.userId, body);
      return reply.send({ success: true, user });
    } catch (err: any) {
      return reply.status(400).send({ error: err.message });
    }
  });

  // POST /api/auth/forgot-password
  fastify.post("/forgot-password", async (request, reply) => {
    if (!(await limitAuth(request, reply, "forgot-password", 5))) return;
    const { email } = request.body as any;
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return reply.status(400).send({ error: "Please enter a valid email address." });
    }

    await authService.requestPasswordReset(email);
    // Do not reveal whether the email exists.
    return reply.send({
      success: true,
      message:
        "If an account exists for that email address, password reset instructions have been sent.",
    });
  });

  // POST /api/auth/reset-password
  fastify.post("/reset-password", async (request, reply) => {
    if (!(await limitAuth(request, reply, "reset-password", 8))) return;
    const { token, password } = (request.body || {}) as any;
    if (!token || typeof token !== "string") {
      return reply.status(400).send({ error: "A valid password reset token is required." });
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      return reply.status(400).send({ error: "Password must be at least 8 characters long." });
    }

    try {
      await authService.resetPassword(token, password);
      return reply.send({
        success: true,
        message: "Your password has been reset successfully. Please log in with your new credentials.",
      });
    } catch (err: any) {
      return reply.status(400).send({ error: err.message || "Failed to reset password." });
    }
  });
}
