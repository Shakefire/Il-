/**
 * Quiet-hours evaluation in the user's timezone.
 * Critical security categories always bypass quiet hours.
 */

const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/

export type QuietHoursConfig = {
  enabled: boolean
  start?: string | null
  end?: string | null
  timezone?: string | null
}

export const isValidHhMm = (value: string | null | undefined): boolean =>
  !!value && HH_MM.test(value)

/**
 * Convert "HH:MM" to minutes since midnight.
 */
export const parseMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number)
  return h * 60 + m
}

/**
 * Local wall-clock minutes for a Date in IANA timezone.
 * Falls back to Africa/Lagos on invalid timezone.
 */
export const getLocalMinutes = (
  date: Date,
  timezone: string = "Africa/Lagos"
): number => {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date)
    const hour = Number(parts.find((p) => p.type === "hour")?.value || "0")
    const minute = Number(parts.find((p) => p.type === "minute")?.value || "0")
    return hour * 60 + minute
  } catch {
    return getLocalMinutes(date, "Africa/Lagos")
  }
}

/**
 * Returns true when push/SMS should be deferred (inside quiet hours).
 * Overnight windows (e.g. 22:00–07:00) are supported.
 */
export const isWithinQuietHours = (
  config: QuietHoursConfig,
  now: Date = new Date()
): boolean => {
  if (!config.enabled) return false
  if (!isValidHhMm(config.start) || !isValidHhMm(config.end)) return false
  const start = parseMinutes(config.start!)
  const end = parseMinutes(config.end!)
  if (start === end) return false
  const local = getLocalMinutes(now, config.timezone || "Africa/Lagos")
  if (start < end) {
    return local >= start && local < end
  }
  // Overnight: e.g. 22:00 → 07:00
  return local >= start || local < end
}
