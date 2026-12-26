import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { describe, it } from "node:test"
import { join } from "node:path"
import { enrichProperty } from "../backend/src/modules/properties/properties.service"

const root = process.cwd()

describe("Mobile host + marketplace remediation", () => {
  it("includes thingsToKnow on summary enrichments for mobile pet filters", () => {
    const enriched = enrichProperty(
      {
        id: "prop_1",
        slug: "one-guest",
        title: "Studio",
        maxGuests: 1,
        pricePerNight: 30000,
        currency: "NGN",
        city: "Abuja",
        neighborhood: "Wuse",
        coverImage: "/images/a.jpg",
        thingsToKnow: { petsAllowed: true, quietHours: "10pm-7am" },
      },
      [],
      [],
      { firstName: "Ada", lastName: "Host", avatarUrl: null },
      true
    )
    assert.equal(enriched.maxGuests, 1)
    assert.ok(enriched.thingsToKnow)
    assert.equal(enriched.thingsToKnow.petsAllowed, true)
  })

  it("keeps Next.js publish route aligned with mobile publish call", () => {
    assert.equal(
      existsSync(join(root, "src/app/api/host/properties/[id]/publish/route.ts")),
      true
    )
    const env = readFileSync(join(root, "backend/src/config/env.ts"), "utf8")
    assert.match(env, /\.env\.local/)
    assert.match(env, /priorEnvSnapshot/)
  })

  it("documents draft-create KYC gate as intentional product policy", () => {
    const service = readFileSync(
      join(root, "backend/src/modules/hosts/hosts.service.ts"),
      "utf8"
    )
    assert.match(service, /draft creation requires approved host verification/)
    assert.match(service, /Only verified property partners can list properties/)
  })
})
