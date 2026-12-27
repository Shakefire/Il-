import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  createSessionToken,
  verifySessionToken,
  refreshSessionToken,
} from "../backend/src/lib/security"

function decodeMiddlewareJwtPayload(token: string) {
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/")
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4)
  return JSON.parse(atob(padded))
}

describe("Web middleware JWT padding & session persistence contracts", () => {
  it("decodes base64url JWT payloads across all padding remainders (0, 2, 3)", () => {
    const emails = [
      "a@ile.ng",
      "ab@ile.ng",
      "abc@ile.ng",
      "abcd@ile.ng",
      "host.long.email.address@ilestays.ng",
    ]
    const seenMods = new Set<number>()

    for (const email of emails) {
      const token = createSessionToken("usr_" + email.length, email, "host", true)
      const bodyPart = token.split(".")[1]
      seenMods.add(bodyPart.length % 4)

      const edgeDecoded = decodeMiddlewareJwtPayload(token)
      assert.equal(edgeDecoded.email, email)
      assert.equal(edgeDecoded.role, "host")
      assert.equal(edgeDecoded.emailVerified, true)

      const verified = verifySessionToken(token)
      assert.ok(verified)
      assert.equal(verified.userId, "usr_" + email.length)
      assert.equal(verified.email, email)
    }

    // Confirm we actually exercised unpadded lengths that previously broke atob()
    assert.ok(seenMods.has(2) || seenMods.has(3))
  })

  it("refreshSessionToken preserves userId, role, and emailVerified", () => {
    const initial = createSessionToken("usr_guest_99", "amaka@example.test", "guest", true)
    const verified = verifySessionToken(initial)
    assert.ok(verified)

    const refreshed = refreshSessionToken(verified)
    const verifiedRefreshed = verifySessionToken(refreshed)
    assert.ok(verifiedRefreshed)
    assert.equal(verifiedRefreshed.userId, "usr_guest_99")
    assert.equal(verifiedRefreshed.role, "guest")
    assert.equal(verifiedRefreshed.emailVerified, true)
  })
})
