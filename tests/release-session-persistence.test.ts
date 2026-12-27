import assert from "node:assert/strict"
import crypto from "node:crypto"
import { describe, it } from "node:test"
import {
  createSessionToken,
  verifySessionToken,
  verifySessionTokenForRefresh,
  extractSession,
  extractSessionForRefresh,
} from "../backend/src/lib/security"
import { env } from "../backend/src/config/env"
import { normalizeWebDeepLink } from "../backend/src/lib/deep-links"

function signWithExp(payload: Record<string, unknown>, secret = env.SESSION_SECRET): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url")
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const sig = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url")
  return `${header}.${body}.${sig}`
}

const now = () => Math.floor(Date.now() / 1000)
const fakeReq = (headers: Record<string, string>, cookies: Record<string, string> = {}) =>
  ({ headers, cookies }) as any

describe("Release-blocking session persistence regressions", () => {
  it("default session lifetime is 30 days (no weekly forced logouts)", () => {
    const token = createSessionToken("user_a", "a@ile.ng", "guest", true)
    const payload = verifySessionToken(token)!
    const days = (payload.exp - now()) / 86400
    assert.ok(days > 6.9, `session lifetime too short: ${days} days`)
  })

  it("refresh accepts a recently expired token inside the 7-day grace window", () => {
    const expired = signWithExp({ userId: "u1", email: "u1@ile.ng", role: "guest", exp: now() - 3600 })
    assert.equal(verifySessionToken(expired), null, "expired token must not authenticate normal routes")
    const refreshable = verifySessionTokenForRefresh(expired)
    assert.equal(refreshable?.userId, "u1")
  })

  it("refresh rejects tokens beyond the grace window", () => {
    const stale = signWithExp({ userId: "u1", email: "u1@ile.ng", role: "guest", exp: now() - 8 * 86400 })
    assert.equal(verifySessionTokenForRefresh(stale), null)
  })

  it("refresh rejects tokens signed with a different secret (no cross-secret forgery)", () => {
    const forged = signWithExp(
      { userId: "attacker", email: "x@ile.ng", role: "admin", exp: now() + 3600 },
      "ile_dev_session_secret_not_for_production_use_change_me_now_2026_other"
    )
    assert.equal(verifySessionToken(forged), null)
    assert.equal(verifySessionTokenForRefresh(forged), null)
  })

  it("a stale Bearer header no longer shadows a valid session cookie", () => {
    const valid = createSessionToken("user_b", "b@ile.ng", "host", true)
    const stale = signWithExp({ userId: "user_b", email: "b@ile.ng", role: "host", exp: now() - 60 })
    const session = extractSession(fakeReq({ authorization: `Bearer ${stale}` }, { session_token: valid }))
    assert.equal(session?.userId, "user_b")
  })

  it("identity stays bound to the token's user id (no account switching)", () => {
    const a = createSessionToken("guest_a", "a@ile.ng", "guest", true)
    const b = createSessionToken("host_b", "b@ile.ng", "host", true)
    assert.equal(extractSession(fakeReq({ authorization: `Bearer ${a}` }))?.userId, "guest_a")
    assert.equal(extractSession(fakeReq({}, { session_token: b }))?.userId, "host_b")
    assert.equal(extractSessionForRefresh(fakeReq({})), null)
  })
})

describe("Notification deep links never land on a login loop or blank page", () => {
  it("maps host reservation links to the host dashboard bookings tab", () => {
    assert.equal(normalizeWebDeepLink("/host/reservations/bk_1"), "/host/dashboard?tab=bookings")
  })
  it("maps guest trip links with booking ids", () => {
    assert.equal(normalizeWebDeepLink("/trips?bookingId=bk_2"), "/trips?bookingId=bk_2")
  })
  it("rejects external hosts and protocol-relative links", () => {
    assert.equal(normalizeWebDeepLink("//evil.com/x"), "/notifications")
    assert.equal(normalizeWebDeepLink("javascript:alert(1)"), "/notifications")
  })
})
