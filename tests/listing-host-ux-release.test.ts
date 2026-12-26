import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  looksLikeCoordinates,
  normalizeLocation,
  formatStructuredAddress,
} from "../backend/src/lib/location-normalizer"
import {
  resolveApartmentTypeCode,
  APARTMENT_TYPE_DEFS,
  apartmentTypeDescription,
} from "../backend/src/lib/apartment-types"
import { HostPropertyDraftSchema } from "../backend/src/modules/hosts/hosts.service"

describe("Listing host UX — location normalizer", () => {
  it("rejects coordinate-looking strings as addresses", () => {
    assert.equal(looksLikeCoordinates("9.0765, 7.3986"), true)
    assert.equal(looksLikeCoordinates("14 Mississippi Street"), false)
  })

  it("builds readable display names without lat/lng labels", () => {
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
    assert.equal(looksLikeCoordinates(loc.displayName), false)
    assert.match(loc.displayName, /Mississippi/i)
    assert.match(formatStructuredAddress(loc), /14/)
    assert.equal(loc.latitude, 9.0765)
  })
})

describe("Listing host UX — apartment types", () => {
  it("exposes Nigerian accommodation enums with descriptions", () => {
    assert.ok(APARTMENT_TYPE_DEFS.length >= 5)
    for (const t of APARTMENT_TYPE_DEFS) {
      assert.ok(t.label.length > 0)
      assert.ok(t.description.length > 10)
    }
  })

  it("maps legacy labels safely without inventing unknown remaps", () => {
    assert.equal(resolveApartmentTypeCode("Studio"), "STUDIO")
    assert.equal(resolveApartmentTypeCode("Mini Flat"), "MINI_FLAT")
    assert.equal(resolveApartmentTypeCode("Exotic Treehouse XYZ"), "STANDARD_FLAT")
    assert.equal(resolveApartmentTypeCode("Apartment"), "STANDARD_FLAT")
    assert.equal(resolveApartmentTypeCode("SELF_CONTAIN"), "SELF_CONTAIN")
    assert.ok(apartmentTypeDescription("SELF_CONTAIN").length > 5)
  })

  it("draft schema accepts check-in/out times and unit number", () => {
    const parsed = HostPropertyDraftSchema.parse({
      title: "Maitama Mini Flat",
      propertyType: "MINI_FLAT",
      unitNumber: "Flat 2",
      checkInTime: "3:00 PM",
      checkOutTime: "12:00 PM",
    })
    assert.equal(parsed.unitNumber, "Flat 2")
    assert.equal(parsed.checkInTime, "3:00 PM")
    assert.equal(resolveApartmentTypeCode(parsed.propertyType), "MINI_FLAT")
  })
})
