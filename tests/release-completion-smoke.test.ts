import { describe, expect, it } from "vitest"
import {
  looksLikeCoordinates,
  formatStructuredAddress,
  normalizeLocationResult,
} from "../src/lib/location-normalizer"
import {
  normalizeApartmentType,
  apartmentTypeDescription,
  APARTMENT_TYPES,
} from "../src/lib/apartment-types"
import {
  resolveApartmentTypeCode,
  APARTMENT_TYPE_CODES,
} from "../backend/src/lib/apartment-types"
import { classifyAuthError, getAuthHeaders } from "../src/lib/auth-headers"

describe("location normalizer", () => {
  it("rejects lat/lng pairs as addresses", () => {
    expect(looksLikeCoordinates("9.0765, 7.3986")).toBe(true)
    expect(looksLikeCoordinates("Lat: 9.07, Lng: 7.39")).toBe(true)
    expect(looksLikeCoordinates("Location near 6.5244, 3.3792, Nigeria")).toBe(true)
    expect(looksLikeCoordinates("Maitama, Abuja")).toBe(false)
  })

  it("formats structured address without coordinates", () => {
    const loc = normalizeLocationResult({
      displayName: "9.0765, 7.3986",
      name: "Maitama",
      city: "Abuja",
      state: "FCT",
      neighborhood: "Maitama",
      latitude: 9.0765,
      longitude: 7.3986,
    })
    expect(looksLikeCoordinates(loc.displayName)).toBe(false)
    expect(formatStructuredAddress(loc)).toContain("Maitama")
    expect(formatStructuredAddress(loc)).not.toMatch(/9\.0765/)
  })
})

describe("apartment types", () => {
  it("includes Nigerian primary types", () => {
    const labels = APARTMENT_TYPES.map((t) => t.label)
    expect(labels).toContain("Self-Contain")
    expect(labels).toContain("Mini Flat")
    expect(labels).toContain("Standard Flat (2–4 bed)")
    expect(labels).toContain("Shared Apt/Room")
  })

  it("maps legacy apartment labels to codes", () => {
    expect(normalizeApartmentType("Apartment")).toBe("STANDARD_FLAT")
    expect(normalizeApartmentType("Self-Contain")).toBe("SELF_CONTAIN")
    expect(resolveApartmentTypeCode("mini flat")).toBe("MINI_FLAT")
    expect(APARTMENT_TYPE_CODES).toContain("STANDARD_FLAT")
    expect(apartmentTypeDescription("MINI_FLAT").length).toBeGreaterThan(10)
  })
})

describe("auth headers / error classification", () => {
  it("classifies 401 vs 403 distinctly", () => {
    expect(classifyAuthError(401).code).toBe("UNAUTHENTICATED")
    expect(classifyAuthError(403).code).toBe("FORBIDDEN")
    expect(classifyAuthError(403).message.toLowerCase()).not.toContain("sign in again")
  })

  it("getAuthHeaders returns object", () => {
    expect(getAuthHeaders({ "Content-Type": "application/json" })["Content-Type"]).toBe(
      "application/json"
    )
  })
})
