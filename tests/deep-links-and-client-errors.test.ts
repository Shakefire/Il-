import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  normalizeWebDeepLink,
  WEB_DEEP_LINKS,
} from "../backend/src/lib/deep-links"
import { toClientError, AppError, NotFoundError } from "../backend/src/lib/errors"
import { guestFlowError } from "../src/lib/phase13-guest-errors"

describe("deep link normalization", () => {
  it("maps legacy email and inbox paths to real web routes", () => {
    assert.equal(
      normalizeWebDeepLink("/booking/status/ABC123"),
      "/trips?ref=ABC123"
    )
    assert.equal(
      normalizeWebDeepLink("/host/bookings"),
      "/host/dashboard?tab=bookings"
    )
    assert.equal(normalizeWebDeepLink("/host/listings"), "/host/dashboard?tab=bookings")
    assert.equal(normalizeWebDeepLink("/bookings"), "/trips")
    assert.equal(normalizeWebDeepLink("/trips?ref=X"), "/trips?ref=X")
    assert.equal(
      normalizeWebDeepLink("/host/onboarding/identity"),
      WEB_DEEP_LINKS.hostOnboarding
    )
    assert.equal(
      normalizeWebDeepLink("https://evil.example/phish"),
      WEB_DEEP_LINKS.notifications
    )
    assert.equal(
      normalizeWebDeepLink("https://ilestays.ng/trips?ref=1"),
      "/trips?ref=1"
    )
  })
})

describe("client error shaping", () => {
  it("keeps codes and sanitizes internals / enum dumps", () => {
    const notFound = toClientError(new NotFoundError())
    assert.equal(notFound.statusCode, 404)
    assert.equal(notFound.body.code, "NOT_FOUND")
    assert.match(notFound.body.message, /booking|listing|page/i)

    const leaked = toClientError(new Error("ECONNREFUSED 127.0.0.1:5432"), 500)
    assert.equal(leaked.statusCode, 500)
    assert.equal(leaked.body.code, "INTERNAL_ERROR")
    assert.doesNotMatch(leaked.body.message, /ECONNREFUSED/)

    const enums = toClientError(
      { message: "PENDING_HOST,ACCEPTED,CONFIRMED,CANCELLED", statusCode: 400 },
      400
    )
    assert.equal(enums.body.code, "VALIDATION_ERROR")
    assert.doesNotMatch(enums.body.message, /PENDING_HOST/)

    const app = toClientError(new AppError(403, "Host KYC must be approved.", "FORBIDDEN"))
    assert.equal(app.body.code, "FORBIDDEN")
    assert.equal(app.body.message, "Host KYC must be approved.")
  })

  it("guest flow distinguishes session expiry from missing auth", () => {
    assert.equal(
      guestFlowError({ message: "x", statusCode: 401, code: "SESSION_INVALID" }).title,
      "Session expired"
    )
    assert.equal(
      guestFlowError({ message: "x", statusCode: 401, code: "AUTH_REQUIRED" }).title,
      "Sign in required"
    )
    assert.equal(
      guestFlowError({ message: "Forbidden", statusCode: 403 }).title,
      "Permission denied"
    )
  })
})
