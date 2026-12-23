/* Ilé web push service worker.
 * Registers only when VAPID public key is configured on the backend.
 * Safe no-op for clients that never call registration.
 */

self.addEventListener("install", (event) => {
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener("push", (event) => {
  let title = "Ilé"
  let body = "You have a new update"
  let data = {}

  try {
    if (event.data) {
      const payload = event.data.json()
      title = payload.title || title
      body = payload.body || body
      data = payload.data || payload || {}
    }
  } catch (_) {
    try {
      body = event.data ? event.data.text() : body
    } catch (_) {
      // keep defaults
    }
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, {
        body,
        data,
        icon: "/logo.png",
        badge: "/logo.png",
      }),
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((clients) => {
          for (const client of clients) {
            client.postMessage({
              type: "ILE_PUSH_RECEIVED",
              title,
              body,
              data,
            })
          }
        })
        .catch(() => {}),
    ])
  )
})

function normalizeSwDeepLink(raw) {
  if (!raw || typeof raw !== "string") return "/notifications"
  const trimmed = raw.trim()
  if (!trimmed) return "/notifications"
  let pathWithQuery = trimmed
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      pathWithQuery = `${parsed.pathname}${parsed.search}`
    } catch (_) {
      return "/notifications"
    }
  }
  if (!pathWithQuery.startsWith("/") || pathWithQuery.startsWith("//")) {
    return "/notifications"
  }
  const hostResMatch = pathWithQuery.match(/^\/host\/(?:reservations|bookings)\/([^/?#]+)/)
  if (hostResMatch) {
    return `/host/dashboard?tab=bookings&bookingId=${encodeURIComponent(hostResMatch[1])}`
  }
  return pathWithQuery
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close()
  const rawDeepLink =
    (event.notification.data && event.notification.data.deepLink) || "/notifications"
  const targetPath = normalizeSwDeepLink(rawDeepLink)
  const targetUrl = new URL(targetPath, self.location.origin).href

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client && client.url.startsWith(self.location.origin)) {
          if ("navigate" in client) {
            return client.navigate(targetUrl).then(() => client.focus()).catch(() => client.focus())
          }
          return client.focus()
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl)
      }
      return undefined
    })
  )
})
