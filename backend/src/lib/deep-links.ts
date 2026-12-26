/**
 * Canonical deep-link helpers for inbox, push, and email destinations.
 * Web paths are authoritative here; Flutter maps aliases in NotificationRouter.
 */

export const WEB_DEEP_LINKS = {
  trips: "/trips",
  notifications: "/notifications",
  hostDashboard: "/host/dashboard",
  hostOnboarding: "/host/onboarding",
  search: "/search",
  login: "/login",
} as const

/**
 * Normalize a relative (or absolute FRONTEND) link into a safe in-app web path.
 * Unknown / unsafe destinations fall back to notifications — never external hosts.
 */
export function normalizeWebDeepLink(
  raw: string | null | undefined,
  fallback: string = WEB_DEEP_LINKS.notifications
): string {
  if (!raw || typeof raw !== "string") return fallback
  const trimmed = raw.trim()
  if (!trimmed) return fallback

  let pathWithQuery = trimmed
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const uri = new URL(trimmed)
      pathWithQuery = `${uri.pathname}${uri.search}`
    } catch {
      return fallback
    }
  }

  if (!pathWithQuery.startsWith("/") || pathWithQuery.startsWith("//")) {
    return fallback
  }

  const uri = new URL(pathWithQuery, "https://ile.local")
  const path = uri.pathname.replace(/\/+$/, "") || "/"
  const search = uri.search

  if (path === "/trips" || path === "/bookings") {
    return `/trips${search}`
  }
  if (path.startsWith("/booking/status/")) {
    const ref = path.split("/").pop() || ""
    if (!ref) return WEB_DEEP_LINKS.trips
    const params = new URLSearchParams(uri.search)
    if (!params.has("ref")) params.set("ref", ref)
    const token = params.get("accessToken") || params.get("token")
    if (token && !params.has("token")) params.set("token", token)
    const qs = params.toString()
    return qs ? `/trips?${qs}` : `/trips?ref=${encodeURIComponent(ref)}`
  }
  if (path === "/host/bookings" || path === "/host/listings" || path === "/host") {
    return `${WEB_DEEP_LINKS.hostDashboard}${search || "?tab=bookings"}`
  }
  if (path === "/host/dashboard" || path.startsWith("/host/dashboard/")) {
    return `${WEB_DEEP_LINKS.hostDashboard}${search}`
  }
  if (path.startsWith("/host/reservations/") || path.startsWith("/host/bookings/")) {
    return `${WEB_DEEP_LINKS.hostDashboard}?tab=bookings`
  }
  if (path.startsWith("/host/onboarding") || path.startsWith("/host/kyc")) {
    return WEB_DEEP_LINKS.hostOnboarding
  }
  if (path.startsWith("/properties/")) {
    return WEB_DEEP_LINKS.hostDashboard
  }
  if (path.startsWith("/stay/") || path.startsWith("/search")) {
    return `${path}${search}`
  }
  if (
    path === "/notifications" ||
    path.startsWith("/notifications/") ||
    path === "/profile" ||
    path.startsWith("/profile/") ||
    path === "/login" ||
    path === "/signup" ||
    path.startsWith("/admin")
  ) {
    return `${path}${search}`
  }

  return fallback
}

/** Preferred inbox / FCM deep links written by backend services. */
export function inboxDeepLinkForGuestTrip(bookingId?: string | null): string {
  // Prefer explicit booking id so mobile can open reservation detail.
  // Web NotificationRouter / trips page also honor ?bookingId=.
  if (bookingId) return `/trips?bookingId=${encodeURIComponent(bookingId)}`
  return WEB_DEEP_LINKS.trips
}

/** Mobile-native guest status path (also accepted by NotificationRouter). */
export function mobileGuestBookingDeepLink(bookingId?: string | null): string {
  if (bookingId) return `/bookings/status/${bookingId}`
  return "/bookings"
}

export function inboxDeepLinkForHostDashboard(tab = "bookings"): string {
  return `${WEB_DEEP_LINKS.hostDashboard}?tab=${encodeURIComponent(tab)}`
}

export function inboxDeepLinkForHostReservation(bookingId: string): string {
  return `/host/reservations/${bookingId}`
}
