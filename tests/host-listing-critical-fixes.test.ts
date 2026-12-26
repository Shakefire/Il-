import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { join } from "node:path"
import {
  looksLikeCoordinates,
  normalizeLocationResult,
  stripCoordinateFragments,
  formatStructuredAddress,
} from "../src/lib/location-normalizer"
import {
  looksLikeCoordinates as backendLooksLikeCoordinates,
  normalizeLocation,
  formatStructuredAddress as backendFormat,
} from "../backend/src/lib/location-normalizer"

const root = process.cwd()

describe("host listing — location never stores lat/lng in address", () => {
  it("rejects bare pairs and Location near wrappers", () => {
    assert.equal(looksLikeCoordinates("9.0765, 7.3986"), true)
    assert.equal(
      looksLikeCoordinates("Location near 9.0765, 7.3986, Nigeria"),
      true
    )
    assert.equal(looksLikeCoordinates("14 Mississippi Street, Maitama"), false)
  })

  it("strips embedded coordinate fragments from labels", () => {
    const cleaned = stripCoordinateFragments(
      "Location near 6.5244, 3.3792, Nigeria"
    )
    assert.doesNotMatch(cleaned, /\d+\.\d+\s*,\s*\d+\.\d+/)
    assert.equal(looksLikeCoordinates("Location near 6.5244, 3.3792, Nigeria"), true)
    const loc = normalizeLocationResult({
      displayName: "Location near 9.0765, 7.3986, Nigeria",
      name: "Current Location",
      city: "Abuja",
      state: "FCT",
      neighborhood: "Maitama",
      country: "Nigeria",
      latitude: 9.0765,
      longitude: 7.3986,
    })
    assert.equal(looksLikeCoordinates(loc.displayName), false)
    assert.doesNotMatch(loc.displayName, /\d+\.\d+\s*,\s*\d+\.\d+/)
    assert.match(formatStructuredAddress(loc), /Maitama|Abuja/i)
  })

  it("backend normalizer keeps house numbers and drops coord display", () => {
    const loc = normalizeLocation({
      displayName: "9.0765, 7.3986",
      name: "",
      city: "Abuja",
      state: "FCT",
      country: "Nigeria",
      neighborhood: "Maitama",
      road: "Mississippi Street",
      houseNumber: "14",
      latitude: 9.0765,
      longitude: 7.3986,
    })
    assert.equal(backendLooksLikeCoordinates(loc.displayName), false)
    assert.match(backendFormat(loc), /14/)
    assert.match(loc.displayName, /Mississippi/i)
  })
})

describe("host listing — promotions Next.js routes exist", () => {
  const base = join(root, "src/app/api/host/properties/[id]/promotions")

  it("exposes list/create, preview, update/delete, pause, resume", () => {
    assert.equal(existsSync(join(base, "route.ts")), true)
    assert.equal(existsSync(join(base, "preview/route.ts")), true)
    assert.equal(existsSync(join(base, "[promoId]/route.ts")), true)
    assert.equal(existsSync(join(base, "[promoId]/pause/route.ts")), true)
    assert.equal(existsSync(join(base, "[promoId]/resume/route.ts")), true)

    const listCreate = readFileSync(join(base, "route.ts"), "utf8")
    assert.match(listCreate, /promotionsService\.listForProperty/)
    assert.match(listCreate, /promotionsService\.create/)

    const promo = readFileSync(join(base, "[promoId]/route.ts"), "utf8")
    assert.match(promo, /promotionsService\.update/)
    assert.match(promo, /DELETED/)

    const hosts = readFileSync(
      join(root, "backend/src/modules/hosts/hosts.routes.ts"),
      "utf8"
    )
    assert.match(hosts, /hostPromotionRoutes/)
  })
})

describe("host listing — upload binary edge route + auth", () => {
  it("exposes Next.js /api/uploads/binary with session gate", () => {
    const route = readFileSync(
      join(root, "src/app/api/uploads/binary/route.ts"),
      "utf8"
    )
    assert.match(route, /authenticateNextRequest/)
    assert.match(route, /Missing binary data field/)
    assert.match(route, /uploadImage/)
    assert.match(route, /AUTH_REQUIRED/)
  })

  it("mobile upload client prefers uploadBaseUrl with binary fallback", () => {
    const config = readFileSync(
      join(root, "apps/mobile/lib/core/api/api_config.dart"),
      "utf8"
    )
    assert.match(config, /uploadBaseUrl/)
    assert.match(config, /il-production\.up\.railway\.app/)
    // Native API + uploads must share Railway so Bearer sessions use one secret
    assert.match(config, /static String get baseUrl/)
    assert.doesNotMatch(
      config.split("static String get baseUrl")[1]?.split("static String get uploadBaseUrl")[0] || "",
      /return 'https:\/\/ilestays\.ng'/
    )
    const api = readFileSync(
      join(root, "apps/mobile/lib/core/api/ile_api.dart"),
      "utf8"
    )
    assert.match(api, /postUpload/)
    assert.match(api, /\/api\/uploads\/binary/)
  })
})

describe("host listing — required publish validation parity", () => {
  it("backend publish checks cover title, address, unit, times, media, price", () => {
    const service = readFileSync(
      join(root, "backend/src/modules/hosts/hosts.service.ts"),
      "utf8"
    )
    for (const needle of [
      "Property title",
      "Exact private address",
      "Unit / flat number",
      "Check-in time",
      "Check-out time",
      "Price per night",
      "At least one property photo",
    ]) {
      assert.match(service, new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    }
  })

  it("Flutter editor validates required publish fields including times and coords", () => {
    const editor = readFileSync(
      join(root, "apps/mobile/lib/features/host/host_property_editor_screen.dart"),
      "utf8"
    )
    assert.match(editor, /_validateForPublish/)
    assert.match(editor, /Check-in time is required/)
    assert.match(editor, /Unit \/ flat number is required/)
    assert.match(editor, /Geographic coordinates/)
    assert.match(editor, /_pickCheckTime/)
    assert.match(editor, /checkInTime': _checkInTime/)
  })
})
