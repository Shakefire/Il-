"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Bell, Volume2, X } from "lucide-react"
import { useAuth } from "@/context/AuthContext"
import {
  isBookingChimeEvent,
  playBookingAlertSound,
  unlockWebBookingAudio,
} from "@/lib/web-notification-sound"

type InboxToast = {
  id: string
  title: string
  body: string
  deepLink: string
  category?: string
}

function getHeaders(): Record<string, string> {
  const token = typeof window !== "undefined" ? localStorage.getItem("ile_token") : null
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export default function WebNotificationMonitor() {
  const { isAuthenticated } = useAuth()
  const [toast, setToast] = useState<InboxToast | null>(null)
  const seenIdsRef = useRef<Set<string>>(new Set())
  const initializedRef = useRef(false)
  const soundEnabledRef = useRef(true)
  const recentKeysRef = useRef<Map<string, number>>(new Map())

  const showAlert = useCallback(
    async (item: {
      id: string
      title: string
      body: string
      deepLink?: string | null
      category?: string
      eventType?: string
    }) => {
      const dedupeKey = `${item.title}::${item.body}`.slice(0, 140)
      const now = Date.now()
      const prev = recentKeysRef.current.get(dedupeKey)
      if (prev && now - prev < 4000) return
      recentKeysRef.current.set(dedupeKey, now)

      setToast({
        id: item.id,
        title: item.title,
        body: item.body,
        deepLink: item.deepLink || "/notifications",
        category: item.category,
      })

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("ile:notification-arrived", { detail: item }))
      }

      if (soundEnabledRef.current && isBookingChimeEvent(item.category, item.eventType)) {
        await playBookingAlertSound()
      }
    },
    []
  )

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 9000)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    if (!isAuthenticated) {
      seenIdsRef.current.clear()
      initializedRef.current = false
      return
    }

    const handleGesture = () => {
      void unlockWebBookingAudio()
    }
    window.addEventListener("pointerdown", handleGesture, { passive: true })
    window.addEventListener("keydown", handleGesture, { passive: true })

    // Load sound preference
    fetch("/api/notifications/preferences", {
      credentials: "include",
      headers: getHeaders(),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.settings && typeof d.settings.soundEnabled === "boolean") {
          soundEnabledRef.current = d.settings.soundEnabled
        }
      })
      .catch(() => {})

    const onSoundPrefChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ soundEnabled?: boolean }>).detail
      if (detail && typeof detail.soundEnabled === "boolean") {
        soundEnabledRef.current = detail.soundEnabled
      }
    }
    window.addEventListener("ile:sound-setting-changed", onSoundPrefChanged)

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === "ILE_PUSH_RECEIVED") {
        const payload = event.data
        void showAlert({
          id: String(payload.data?.entityId || Date.now()),
          title: payload.title || "Ilé update",
          body: payload.body || "",
          deepLink: payload.data?.deepLink || "/notifications",
          category: payload.data?.category,
          eventType: payload.data?.event,
        })
      }
    }
    navigator.serviceWorker?.addEventListener("message", onSwMessage)

    const pollInbox = async () => {
      if (document.visibilityState === "hidden") return
      try {
        const res = await fetch("/api/notifications?limit=8", {
          credentials: "include",
          headers: getHeaders(),
        })
        if (!res.ok) return
        const data = await res.json().catch(() => null)
        const items: any[] = Array.isArray(data?.notifications) ? data.notifications : []

        if (!initializedRef.current) {
          items.forEach((it) => seenIdsRef.current.add(it.id))
          initializedRef.current = true
          return
        }

        const fresh = items.filter((it) => !seenIdsRef.current.has(it.id) && !it.readAt)
        items.forEach((it) => seenIdsRef.current.add(it.id))

        if (fresh.length > 0) {
          const newest = fresh[0]
          await showAlert({
            id: newest.id,
            title: newest.title,
            body: newest.body,
            deepLink: newest.deepLink || "/notifications",
            category: newest.category,
            eventType: newest.eventType,
          })
        }
      } catch {
        // non-fatal poll failure
      }
    }

    void pollInbox()
    const interval = setInterval(() => {
      void pollInbox()
    }, 8000)

    const onVisible = () => {
      if (document.visibilityState === "visible") void pollInbox()
    }
    document.addEventListener("visibilitychange", onVisible)

    return () => {
      clearInterval(interval)
      window.removeEventListener("pointerdown", handleGesture)
      window.removeEventListener("keydown", handleGesture)
      window.removeEventListener("ile:sound-setting-changed", onSoundPrefChanged)
      document.removeEventListener("visibilitychange", onVisible)
      navigator.serviceWorker?.removeEventListener("message", onSwMessage)
    }
  }, [isAuthenticated, showAlert])

  if (!toast) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100vw-2rem)] rounded-2xl border border-[#24483A]/20 bg-white shadow-xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2"
    >
      <div className="w-9 h-9 rounded-xl bg-[#EDF3F0] text-[#24483A] flex items-center justify-center shrink-0">
        <Bell className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[#171717] leading-snug">{toast.title}</p>
        {toast.body && (
          <p className="text-xs text-[#525252] mt-1 line-clamp-2 leading-relaxed">{toast.body}</p>
        )}
        <div className="mt-2.5 flex items-center gap-3">
          <Link
            href={toast.deepLink}
            onClick={() => setToast(null)}
            className="text-xs font-semibold text-[#24483A] hover:underline inline-flex items-center gap-1"
          >
            <Volume2 className="w-3.5 h-3.5" />
            View details
          </Link>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs text-[#737373] hover:text-[#171717]"
          >
            Dismiss
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label="Close notification"
        className="text-[#737373] hover:text-[#171717] p-1"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
