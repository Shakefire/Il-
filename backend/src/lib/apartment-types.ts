/**
 * Canonical Nigerian apartment types — code + label + legacy mapping.
 * Codes are stored on properties.property_type; labels are guest-facing.
 */

export type ApartmentTypeMeta = {
  code: string
  label: string
  description: string
}

export const APARTMENT_TYPE_DEFS: ApartmentTypeMeta[] = [
  {
    code: "SELF_CONTAIN",
    label: "Self-Contain",
    description:
      "Single-room self-contained unit with private bathroom and kitchenette.",
  },
  {
    code: "MINI_FLAT",
    label: "Mini Flat",
    description:
      "Compact flat with a separate bedroom plus living area — common 1-bedroom Nigerian layout.",
  },
  {
    code: "STANDARD_FLAT",
    label: "Standard Flat (2–4 bed)",
    description:
      "Full flat typically with 2–4 bedrooms. Set bedroom count separately on the listing.",
  },
  {
    code: "SHARED_APARTMENT",
    label: "Shared Apt/Room",
    description:
      "Private bedroom in a shared flat, or a shared room — set space type accordingly.",
  },
  {
    code: "SHARED_ROOM",
    label: "Shared Room",
    description: "Guest shares a bedroom with others — lowest privacy; price accordingly.",
  },
  {
    code: "SERVICED_APARTMENT",
    label: "Serviced Apartment",
    description: "Fully furnished apartment with hotel-style services.",
  },
  {
    code: "STUDIO",
    label: "Studio",
    description: "Open-plan studio living with combined bedroom and lounge.",
  },
  {
    code: "DUPLEX",
    label: "Duplex",
    description: "Two-level residence with internal stairs.",
  },
  {
    code: "PENTHOUSE",
    label: "Penthouse",
    description: "Top-floor premium residence, often with terrace views.",
  },
  {
    code: "HOUSE",
    label: "House",
    description: "Standalone house or bungalow for exclusive use.",
  },
  {
    code: "VILLA",
    label: "Villa",
    description: "Spacious villa or compound-style home.",
  },
  {
    code: "GUEST_HOUSE",
    label: "Guest House",
    description: "Guest house or lodge-style short stay.",
  },
  {
    code: "HOTEL",
    label: "Hotel",
    description: "Hotel room or suite listed on Ilé.",
  },
]

/** Stable codes used in DB + API. */
export const APARTMENT_TYPE_CODES = APARTMENT_TYPE_DEFS.map((d) => d.code) as readonly string[]

/** Human labels (web selectors may use these or codes). */
export const APARTMENT_TYPES = APARTMENT_TYPE_DEFS.map((d) => d.label) as readonly string[]

const LEGACY_MAP: Record<string, string> = {
  apartment: "STANDARD_FLAT",
  "serviced apartment": "SERVICED_APARTMENT",
  "standard flat": "STANDARD_FLAT",
  "standard flat (2–4 bed)": "STANDARD_FLAT",
  "standard flat (2-4 bed)": "STANDARD_FLAT",
  flat: "STANDARD_FLAT",
  house: "HOUSE",
  villa: "VILLA",
  duplex: "DUPLEX",
  bungalow: "HOUSE",
  penthouse: "PENTHOUSE",
  "short let": "STANDARD_FLAT",
  shortlet: "STANDARD_FLAT",
  "short-let": "STANDARD_FLAT",
  studio: "STUDIO",
  "self contain": "SELF_CONTAIN",
  "self-contain": "SELF_CONTAIN",
  "self-contained": "SELF_CONTAIN",
  selfcontain: "SELF_CONTAIN",
  self_contain: "SELF_CONTAIN",
  "mini flat": "MINI_FLAT",
  "mini-flat": "MINI_FLAT",
  miniflat: "MINI_FLAT",
  mini_flat: "MINI_FLAT",
  "shared apt/room": "SHARED_APARTMENT",
  "shared apartment": "SHARED_APARTMENT",
  "shared room": "SHARED_ROOM",
  room: "SHARED_ROOM",
  "guest house": "GUEST_HOUSE",
  hotel: "HOTEL",
}

export function resolveApartmentTypeCode(
  raw: string | null | undefined,
  fallback = "STANDARD_FLAT"
): string {
  if (!raw || !raw.trim()) return fallback
  const trimmed = raw.trim()
  if (APARTMENT_TYPE_CODES.includes(trimmed)) return trimmed
  const byLabel = APARTMENT_TYPE_DEFS.find(
    (d) => d.label.toLowerCase() === trimmed.toLowerCase()
  )
  if (byLabel) return byLabel.code
  return LEGACY_MAP[trimmed.toLowerCase()] || fallback
}

export function normalizeApartmentType(raw: string | null | undefined): string {
  return resolveApartmentTypeCode(raw)
}

export function apartmentTypeLabel(code: string): string {
  const found = APARTMENT_TYPE_DEFS.find((d) => d.code === code)
  return found?.label || code
}

export function apartmentTypeDescription(codeOrLabel: string): string {
  const code = resolveApartmentTypeCode(codeOrLabel)
  return APARTMENT_TYPE_DEFS.find((d) => d.code === code)?.description || ""
}
