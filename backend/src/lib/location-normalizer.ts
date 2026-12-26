/**
 * Shared location display normalizer (backend).
 * Never surface raw lat/lng strings as the human-readable address.
 */

export type NormalizedLocation = {
  displayName: string
  name: string
  city: string
  state: string
  country: string
  neighborhood: string
  road?: string
  houseNumber?: string
  latitude: number
  longitude: number
}

export type StructuredLocation = NormalizedLocation

const COORD_PAIR_RE =
  /^\s*-?\d{1,3}(?:\.\d+)?\s*[,/\s]\s*-?\d{1,3}(?:\.\d+)?\s*$/
const EMBEDDED_COORD_RE =
  /(?:^|[^\d-])(-?\d{1,3}\.\d+)\s*[,/\s]\s*(-?\d{1,3}\.\d+)(?:$|[^\d])/

export function looksLikeCoordinates(value: string | null | undefined): boolean {
  if (!value) return false
  const trimmed = value.trim()
  if (!trimmed) return false
  if (COORD_PAIR_RE.test(trimmed)) return true
  // Require a decimal for lone numeric coords so house numbers like "14" stay valid.
  if (
    /^-?\d+\.\d+$/.test(trimmed) &&
    Math.abs(Number(trimmed)) <= 180
  ) {
    return true
  }
  if (/lat(?:itude)?\s*[:=]/i.test(trimmed) && /lng|lon(?:gitude)?/i.test(trimmed)) {
    return true
  }
  if (/location\s+near/i.test(trimmed) && EMBEDDED_COORD_RE.test(` ${trimmed} `)) {
    return true
  }
  return false
}

export function stripCoordinateFragments(value: string): string {
  let next = value.trim()
  next = next.replace(/lat(?:itude)?\s*[:=]\s*-?\d+(\.\d+)?/gi, "")
  next = next.replace(/lng|lon(?:gitude)?\s*[:=]\s*-?\d+(\.\d+)?/gi, "")
  next = next.replace(/location\s+near\s*-?\d+(\.\d+)?\s*[,/\s]\s*-?\d+(\.\d+)?/gi, "")
  next = next.replace(/-?\d{1,3}\.\d{3,}\s*[,/\s]\s*-?\d{1,3}\.\d{3,}/g, "")
  next = next.replace(/[,\s]{2,}/g, ", ").replace(/^,\s*|,\s*$/g, "").trim()
  return next
}

export function formatStructuredAddress(loc: Partial<NormalizedLocation>): string {
  const parts = [
    loc.houseNumber && loc.road ? `${loc.houseNumber} ${loc.road}` : loc.road || null,
    loc.name,
    loc.neighborhood && loc.neighborhood !== loc.name ? loc.neighborhood : null,
    loc.city,
    loc.state,
  ]
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter((p) => p.length > 0 && !looksLikeCoordinates(p))

  const unique: string[] = []
  for (const part of parts) {
    if (!unique.some((u) => u.toLowerCase() === part.toLowerCase())) {
      unique.push(part)
    }
  }

  if (unique.length > 0) return unique.join(", ")

  const fallback = (loc.displayName || "").trim()
  if (fallback && !looksLikeCoordinates(fallback)) return fallback
  if (loc.city && !looksLikeCoordinates(loc.city)) return loc.city
  return "Selected location"
}

export function normalizeLocation(
  raw: Partial<NormalizedLocation> & {
    lat?: number
    lng?: number
    lon?: number
  }
): NormalizedLocation {
  const latitude = Number(raw.latitude ?? raw.lat ?? 0)
  const longitude = Number(raw.longitude ?? raw.lng ?? raw.lon ?? 0)
  const nameRaw = (raw.name || "").trim()
  const neighborhoodRaw = (raw.neighborhood || "").trim()
  const cityRaw = (raw.city || "").trim()
  const stateRaw = (raw.state || "").trim()
  const displayRaw = (raw.displayName || "").trim()
  const roadRaw = (raw.road || "").trim()
  const houseRaw = (raw.houseNumber || "").trim()

  const name = looksLikeCoordinates(nameRaw) ? "" : nameRaw
  const neighborhood = looksLikeCoordinates(neighborhoodRaw) ? "" : neighborhoodRaw
  const city = looksLikeCoordinates(cityRaw) ? "" : cityRaw
  const state = looksLikeCoordinates(stateRaw) ? "" : stateRaw
  const road = looksLikeCoordinates(roadRaw) ? "" : roadRaw
  const houseNumber = looksLikeCoordinates(houseRaw) ? "" : houseRaw

  const structured: NormalizedLocation = {
    displayName: "",
    name: name || neighborhood || city || "Location",
    city: city || state || "Nigeria",
    state: state || "Nigeria",
    country: (raw.country || "Nigeria").trim() || "Nigeria",
    neighborhood: neighborhood || city || "",
    road,
    houseNumber,
    latitude: Number.isFinite(latitude) ? latitude : 0,
    longitude: Number.isFinite(longitude) ? longitude : 0,
  }

  const cleanedDisplay = stripCoordinateFragments(displayRaw)
  const safeDisplay =
    looksLikeCoordinates(cleanedDisplay) || looksLikeCoordinates(displayRaw)
      ? ""
      : cleanedDisplay
  structured.displayName = safeDisplay || formatStructuredAddress(structured)
  return structured
}

export const normalizeLocationResult = normalizeLocation
