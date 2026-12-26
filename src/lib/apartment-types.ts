/**
 * Canonical Nigerian apartment / stay types for Ilé (web).
 * Codes match backend + Flutter; labels shown in selectors.
 */

export type ApartmentTypeOption = {
  value: string
  label: string
  description: string
}

export const APARTMENT_TYPES: ApartmentTypeOption[] = [
  {
    value: "SELF_CONTAIN",
    label: "Self-Contain",
    description: "Single-room apartment with private bathroom and kitchenette.",
  },
  {
    value: "MINI_FLAT",
    label: "Mini Flat",
    description: "Compact one-bedroom flat, ideal for solo travelers or couples.",
  },
  {
    value: "STANDARD_FLAT",
    label: "Standard Flat (2–4 bed)",
    description: "Family-sized flat with 2 to 4 bedrooms and full living spaces.",
  },
  {
    value: "SHARED_APARTMENT",
    label: "Shared Apt/Room",
    description: "Private room or shared apartment within a larger residence.",
  },
  {
    value: "SERVICED_APARTMENT",
    label: "Serviced Apartment",
    description: "Fully furnished apartment with hotel-style services.",
  },
  {
    value: "STUDIO",
    label: "Studio",
    description: "Open-plan studio living with combined bedroom and lounge.",
  },
  {
    value: "DUPLEX",
    label: "Duplex",
    description: "Two-level residence with internal stairs.",
  },
  {
    value: "PENTHOUSE",
    label: "Penthouse",
    description: "Top-floor premium residence, often with terrace views.",
  },
  {
    value: "HOUSE",
    label: "House",
    description: "Standalone house or bungalow for exclusive use.",
  },
  {
    value: "VILLA",
    label: "Villa",
    description: "Spacious villa or compound-style home.",
  },
  {
    value: "GUEST_HOUSE",
    label: "Guest House",
    description: "Guest house or lodge-style short stay.",
  },
  {
    value: "HOTEL",
    label: "Hotel",
    description: "Hotel room or suite listed on Ilé.",
  },
]

const LEGACY_MAP: Record<string, string> = {
  apartment: "STANDARD_FLAT",
  "serviced apartment": "SERVICED_APARTMENT",
  "self-contain": "SELF_CONTAIN",
  "self contain": "SELF_CONTAIN",
  "mini flat": "MINI_FLAT",
  "standard flat (2–4 bed)": "STANDARD_FLAT",
  "shared apt/room": "SHARED_APARTMENT",
  bungalow: "HOUSE",
  studio: "STUDIO",
}

export const normalizeApartmentType = (raw: string | null | undefined): string => {
  if (!raw || !raw.trim()) return "STANDARD_FLAT"
  const trimmed = raw.trim()
  const exact = APARTMENT_TYPES.find(
    (t) =>
      t.value.toLowerCase() === trimmed.toLowerCase() ||
      t.label.toLowerCase() === trimmed.toLowerCase()
  )
  if (exact) return exact.value
  return LEGACY_MAP[trimmed.toLowerCase()] || trimmed
}

export const apartmentTypeDescription = (value: string): string => {
  const code = normalizeApartmentType(value)
  return APARTMENT_TYPES.find((t) => t.value === code)?.description || ""
}

export const apartmentTypeLabel = (value: string): string => {
  const code = normalizeApartmentType(value)
  return APARTMENT_TYPES.find((t) => t.value === code)?.label || value
}
