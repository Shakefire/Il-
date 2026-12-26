/**
 * Shared location display normalizer (web).
 * Never surface raw lat/lng strings as the human-readable address.
 */

export type StructuredLocation = {
  displayName: string
  name: string
  city: string
  state: string
  country: string
  neighborhood: string
  latitude: number
  longitude: number
}

const COORD_PAIR_RE =
  /^\s*-?\d{1,3}(?:\.\d+)?\s*[,/\s]\s*-?\d{1,3}(?:\.\d+)?\s*$/
const PURE_COORD_RE = /^\s*-?\d{1,3}(?:\.\d+)?\s*$/
/** Embedded pair like "Location near 9.0765, 7.3986, Nigeria" */
const EMBEDDED_COORD_RE =
  /(?:^|[^\d-])(-?\d{1,3}\.\d+)\s*[,/\s]\s*(-?\d{1,3}\.\d+)(?:$|[^\d])/

export const looksLikeCoordinates = (value: string | null | undefined): boolean => {
  if (!value) return false
  const trimmed = value.trim()
  if (!trimmed) return false
  if (COORD_PAIR_RE.test(trimmed)) return true
  if (PURE_COORD_RE.test(trimmed) && Math.abs(Number(trimmed)) <= 180) {
    return true
  }
  // "Lat: 9.0765, Lng: 7.3986" style
  if (/lat(?:itude)?\s*[:=]/i.test(trimmed) && /lng|lon(?:gitude)?/i.test(trimmed)) {
    return true
  }
  // Human wrappers that still embed a decimal lat/lng pair
  if (/location\s+near/i.test(trimmed) && EMBEDDED_COORD_RE.test(` ${trimmed} `)) {
    return true
  }
  if (EMBEDDED_COORD_RE.test(` ${trimmed} `) && !/[a-zA-Z]{3,}/.test(trimmed.replace(/near|location|nigeria|lat|lng|lon|longitude|latitude/gi, ""))) {
    return true
  }
  return false
}

/** Strip any embedded coordinate pair fragments from an address label. */
export const stripCoordinateFragments = (value: string): string => {
  let next = value.trim()
  next = next.replace(/lat(?:itude)?\s*[:=]\s*-?\d+(\.\d+)?/gi, "")
  next = next.replace(/lng|lon(?:gitude)?\s*[:=]\s*-?\d+(\.\d+)?/gi, "")
  next = next.replace(/location\s+near\s*-?\d+(\.\d+)?\s*[,/\s]\s*-?\d+(\.\d+)?/gi, "")
  next = next.replace(/-?\d{1,3}\.\d{3,}\s*[,/\s]\s*-?\d{1,3}\.\d{3,}/g, "")
  next = next.replace(/[,\s]{2,}/g, ", ").replace(/^,\s*|,\s*$/g, "").trim()
  return next
}

export const formatStructuredAddress = (loc: Partial<StructuredLocation>): string => {
  const parts = [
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

export const normalizeLocationResult = (
  raw: Partial<StructuredLocation> & {
    lat?: number
    lng?: number
    lon?: number
  }
): StructuredLocation => {
  const latitude = Number(raw.latitude ?? raw.lat ?? 0)
  const longitude = Number(raw.longitude ?? raw.lng ?? raw.lon ?? 0)
  const nameRaw = (raw.name || "").trim()
  const neighborhoodRaw = (raw.neighborhood || "").trim()
  const cityRaw = (raw.city || "").trim()
  const stateRaw = (raw.state || "").trim()
  const displayRaw = (raw.displayName || "").trim()

  const name = looksLikeCoordinates(nameRaw) ? "" : nameRaw
  const neighborhood = looksLikeCoordinates(neighborhoodRaw) ? "" : neighborhoodRaw
  const city = looksLikeCoordinates(cityRaw) ? "" : cityRaw
  const state = looksLikeCoordinates(stateRaw) ? "" : stateRaw
  const cleanedDisplay = stripCoordinateFragments(displayRaw)
  let displayName =
    looksLikeCoordinates(cleanedDisplay) || looksLikeCoordinates(displayRaw)
      ? ""
      : cleanedDisplay

  const structured: StructuredLocation = {
    displayName:
      displayName ||
      formatStructuredAddress({ name, neighborhood, city, state, displayName: "" }),
    name: name || neighborhood || city || "Location",
    city: city || state || "Nigeria",
    state: state || "Nigeria",
    country: (raw.country || "Nigeria").trim() || "Nigeria",
    neighborhood: neighborhood || city || "",
    latitude: Number.isFinite(latitude) ? latitude : 0,
    longitude: Number.isFinite(longitude) ? longitude : 0,
  }

  structured.displayName = formatStructuredAddress(structured)
  return structured
}
