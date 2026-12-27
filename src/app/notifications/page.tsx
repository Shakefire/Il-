"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Bell, CheckCheck, Settings2 } from "lucide-react"
import { useAuth } from "@/context/AuthContext"
import { normalizeWebDeepLink } from "@/lib/deep-links"

type InboxItem = {
  id: string
  title: string
  body: string
  eventType?: string
  category?: string
  deepLink?: string | null
  readAt?: string | null
  createdAt?: string
}

const FILTERS = [
  "all",
  "unread",
  "bookings",
  "payments",
  "reminders",
  "support",
  "promotions",
  "updates",
] as const

function dayGroup(iso?: string): "Today" | "Yesterday" | "Earlier" {
  if (!iso) return "Earlier"
  const created = new Date(iso)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterday = new Date(today.getTime() - 86400000)
  const day = new Date(created.getFullYear(), created.getMonth(), created.getDate())
  if (day.getTime() === today.getTime()) return "Today"
  if (day.getTime() === yesterday.getTime()) return "Yesterday"
  return "Earlier"
}

export default function NotificationsPage() {
  const router = useRouter()
  const { isAuthenticated, isLoading, authError } = useAuth()
  const [items, setItems] = useState<InboxItem[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all")

  const authHeaders = (): Record<string, string> => {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("ile_token") : null
    const headers: Record<string, string> = {}
    if (token) headers.Authorization = `Bearer ${token}`
    return headers
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const params = new URLSearchParams({ limit: "50" })
      if (filter === "unread") params.set("unreadOnly", "true")
      else if (filter !== "all") params.set("category", filter)
      const res = await fetch(`/api/notifications?${params}`, {
        credentials: "include",
        headers: authHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load notifications")
      setItems(data.notifications || [])
      setUnreadCount(data.unreadCount || 0)
    } catch (err: any) {
      setError(err.message || "Failed to load notifications")
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !authError) {
      router.push("/login?next=/notifications")
      return
    }
    if (isAuthenticated) void load()
  }, [isLoading, isAuthenticated, authError, router, load])

  const handleMarkAll = async () => {
    try {
      await fetch("/api/notifications/read-all", {
        method: "POST",
        credentials: "include",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
      })
      await load()
    } catch {
      // keep list
    }
  }

  const handleMarkRead = async (id: string) => {
    try {
      await fetch(`/api/notifications/${id}/read`, {
        method: "POST",
        credentials: "include",
        headers: { ...authHeaders(), "Content-Type": "application/json" },
      })
      setItems((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, readAt: new Date().toISOString() } : item
        )
      )
      setUnreadCount((n) => Math.max(0, n - 1))
    } catch {
      // ignore
    }
  }

  const grouped = useMemo(() => {
    const map: Record<string, InboxItem[]> = {
      Today: [],
      Yesterday: [],
      Earlier: [],
    }
    for (const item of items) {
      map[dayGroup(item.createdAt)].push(item)
    }
    return map
  }, [items])

  if (isLoading || (!isAuthenticated && loading)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center bg-[#FAFAF8]">
        <div className="w-8 h-8 rounded-full border-2 border-[#0B5D45] border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen ile-section-atmosphere py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
              Inbox
            </p>
            <h1 className="font-display text-3xl text-primary font-normal tracking-tight">
              Notifications
            </h1>
            <p className="text-sm text-primary-secondary mt-1">
              Booking and account updates for your Ilé stays.
              {unreadCount > 0 ? ` ${unreadCount} unread.` : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/notifications/preferences"
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[44px] text-sm font-medium text-emerald hover:bg-sage rounded-lg transition-colors"
              aria-label="Notification preferences"
            >
              <Settings2 size={16} aria-hidden="true" />
              Preferences
            </Link>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAll}
                className="inline-flex items-center gap-2 px-3 py-2 min-h-[44px] text-sm font-medium text-emerald hover:bg-sage rounded-lg transition-colors cursor-pointer"
                aria-label="Mark all notifications as read"
              >
                <CheckCheck size={16} aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter notifications">
          {FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              onClick={() => setFilter(key)}
              className={`px-3 py-2 min-h-[44px] rounded-lg text-sm capitalize ${
                filter === key
                  ? "bg-[#0B5D45] text-white"
                  : "bg-white text-primary border border-border"
              }`}
            >
              {key}
            </button>
          ))}
        </div>

        {loading && (
          <div className="py-16 flex justify-center">
            <div className="w-8 h-8 rounded-full border-2 border-[#0B5D45] border-t-transparent animate-spin" />
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="ile-panel px-6 py-16 text-center" role="status">
            <Bell className="mx-auto text-primary-muted" size={28} aria-hidden />
            <p className="mt-3 text-primary font-medium">No notifications yet</p>
            <p className="mt-1 text-sm text-primary-secondary max-w-md mx-auto">
              Booking and account updates land here. Push denial does not hide this inbox.
            </p>
          </div>
        )}

        {!loading && items.length > 0 && (
          <div className="space-y-6">
            {(["Today", "Yesterday", "Earlier"] as const).map((label) => {
              const section = grouped[label]
              if (!section.length) return null
              return (
                <section key={label} aria-label={label}>
                  <h2 className="text-sm font-semibold text-primary-muted mb-3">{label}</h2>
                  <ul className="space-y-3">
                    {section.map((item) => {
                      const isUnread = !item.readAt
                      const content = (
                        <div
                          className={`rounded-[10px] border px-5 py-4 transition-colors ${
                            isUnread
                              ? "border-emerald/30 bg-white"
                              : "border-border bg-white/80"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-semibold text-[#171717]">{item.title}</p>
                              <p className="text-sm text-[#6B6B67] mt-1 leading-relaxed">
                                {item.body}
                              </p>
                              {item.createdAt && (
                                <p className="text-xs text-[#8B8B86] mt-2">
                                  {new Date(item.createdAt).toLocaleString()}
                                </p>
                              )}
                            </div>
                            {isUnread && (
                              <span
                                className="mt-1 w-2.5 h-2.5 rounded-full bg-[#0B5D45] shrink-0"
                                aria-label="Unread"
                              />
                            )}
                          </div>
                        </div>
                      )

                      const href = item.deepLink
                        ? normalizeWebDeepLink(item.deepLink)
                        : null
                      if (href) {
                        return (
                          <li key={item.id}>
                            <Link
                              href={href}
                              onClick={() => {
                                if (isUnread) void handleMarkRead(item.id)
                              }}
                              className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5D45] rounded-2xl"
                            >
                              {content}
                            </Link>
                          </li>
                        )
                      }

                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B5D45] rounded-2xl"
                            onClick={() => {
                              if (isUnread) void handleMarkRead(item.id)
                            }}
                          >
                            {content}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
