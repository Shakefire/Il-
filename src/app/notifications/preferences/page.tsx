"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useAuth } from "@/context/AuthContext"
import {
  disableWebPush,
  enableWebPushAfterUserAction,
  syncWebPushIfAlreadyGranted,
  type WebPushSyncResult,
} from "@/lib/web-push-client"

type PrefRow = {
  category: string
  pushEnabled: boolean
  emailEnabled: boolean
  smsEnabled?: boolean
  inboxEnabled?: boolean
  locked?: boolean
}

type DeviceRow = {
  id: string
  platform: string
  provider: string
  active: boolean
  tokenHint?: string | null
  lastSeenAt?: string | null
}

type Settings = {
  quietHoursEnabled?: boolean
  marketingOptIn?: boolean
  messagePreviewEnabled?: boolean
  soundEnabled?: boolean
  vibrationEnabled?: boolean
  timezone?: string
  quietHoursStart?: string | null
  quietHoursEnd?: string | null
}

const EDITABLE = [
  { code: "booking", label: "Bookings" },
  { code: "payment", label: "Payments" },
  { code: "reminder", label: "Stay reminders" },
  { code: "kyc", label: "Host account" },
  { code: "listing", label: "Property management" },
  { code: "review", label: "Reviews" },
  { code: "support", label: "Support" },
  { code: "marketing", label: "Promotions" },
] as const

export default function NotificationPreferencesPage() {
  const router = useRouter()
  const { isAuthenticated, isLoading, authError } = useAuth()
  const [prefs, setPrefs] = useState<PrefRow[]>([])
  const [settings, setSettings] = useState<Settings>({})
  const [devices, setDevices] = useState<DeviceRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [webPush, setWebPush] = useState<WebPushSyncResult | null>(null)
  const [webPushBusy, setWebPushBusy] = useState(false)

  const authHeaders = (): Record<string, string> => {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("ile_token") : null
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (token) headers.Authorization = `Bearer ${token}`
    return headers
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [res, devRes] = await Promise.all([
        fetch("/api/notifications/preferences", {
          credentials: "include",
          headers: authHeaders(),
        }),
        fetch("/api/notifications/devices", {
          credentials: "include",
          headers: authHeaders(),
        }).catch(() => null),
      ])
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load preferences")
      setPrefs(data.preferences || [])
      setSettings(data.settings || {})
      if (devRes && devRes.ok) {
        const devData = await devRes.json().catch(() => ({}))
        setDevices(Array.isArray(devData.devices) ? devData.devices : [])
      }
    } catch (err: any) {
      setError(err.message || "Failed to load")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !authError) {
      router.push("/login?next=/notifications/preferences")
      return
    }
    if (isAuthenticated) {
      void load()
      void syncWebPushIfAlreadyGranted().then(setWebPush)
    }
  }, [isLoading, isAuthenticated, authError, router, load])

  const patchPref = async (
    category: string,
    patch: {
      pushEnabled?: boolean
      emailEnabled?: boolean
      smsEnabled?: boolean
      inboxEnabled?: boolean
    }
  ) => {
    const res = await fetch("/api/notifications/preferences", {
      method: "PATCH",
      credentials: "include",
      headers: authHeaders(),
      body: JSON.stringify({ category, ...patch }),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || "Update failed")
    await load()
  }

  const patchSettings = async (patch: Partial<Settings>) => {
    const res = await fetch("/api/notifications/settings", {
      method: "PATCH",
      credentials: "include",
      headers: authHeaders(),
      body: JSON.stringify(patch),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || "Update failed")
    await load()
  }

  if (isLoading || loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center bg-[#FAFAF8]">
        <div className="w-8 h-8 rounded-full border-2 border-[#0B5D45] border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen ile-section-atmosphere py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
              Preferences
            </p>
            <h1 className="font-display text-3xl text-primary font-normal tracking-tight">
              Notification settings
            </h1>
          </div>
          <Link
            href="/notifications"
            className="text-sm text-emerald min-h-[44px] inline-flex items-center"
          >
            Back to inbox
          </Link>
        </div>

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-primary">Browser alerts</h2>
          <p className="text-sm text-primary-secondary">
            Web push is separate from email, SMS, and the mobile app. Enable or
            disable it here without affecting other channels.
          </p>
          <div className="flex flex-wrap items-center gap-3 min-h-[44px]">
            <span className="text-sm text-primary">
              {webPush?.status === "registered"
                ? "Browser alerts are on"
                : webPush?.status === "skipped" && webPush.reason === "unconfigured"
                  ? "Browser alerts are not configured on this environment"
                  : webPush?.status === "skipped" && webPush.reason === "permission-denied"
                    ? "Browser permission blocked — allow notifications in browser settings"
                    : "Browser alerts are off"}
            </span>
            {webPush?.status === "registered" ? (
              <button
                type="button"
                disabled={webPushBusy}
                className="min-h-[44px] rounded-md border border-[#D8E2DC] px-3 text-sm text-primary disabled:opacity-60"
                aria-label="Disable browser push notifications"
                onClick={() => {
                  setWebPushBusy(true)
                  void disableWebPush().then((next) => {
                    setWebPush(next)
                    setWebPushBusy(false)
                  })
                }}
              >
                {webPushBusy ? "Updating…" : "Disable"}
              </button>
            ) : webPush?.status === "skipped" &&
              webPush.reason !== "unconfigured" &&
              webPush.reason !== "unsupported" ? (
              <button
                type="button"
                disabled={webPushBusy}
                className="min-h-[44px] rounded-md bg-[#24483A] px-3 text-sm font-medium text-white disabled:opacity-60"
                aria-label="Enable browser push notifications"
                onClick={() => {
                  setWebPushBusy(true)
                  void enableWebPushAfterUserAction().then((next) => {
                    setWebPush(next)
                    setWebPushBusy(false)
                  })
                }}
              >
                {webPushBusy ? "Enabling…" : "Enable browser alerts"}
              </button>
            ) : null}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-primary">Quiet hours & consent</h2>
          <label className="flex items-center justify-between gap-4 min-h-[44px]">
            <span>Quiet hours</span>
            <input
              type="checkbox"
              checked={!!settings.quietHoursEnabled}
              onChange={(e) =>
                void patchSettings({ quietHoursEnabled: e.target.checked })
              }
              aria-label="Enable quiet hours"
            />
          </label>
          {settings.quietHoursEnabled && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pl-2 pb-2">
              <label className="text-xs space-y-1">
                <span className="text-primary-secondary block">Start</span>
                <input
                  type="time"
                  value={settings.quietHoursStart || "22:00"}
                  onChange={(e) =>
                    void patchSettings({ quietHoursStart: e.target.value })
                  }
                  className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-primary-secondary block">End</span>
                <input
                  type="time"
                  value={settings.quietHoursEnd || "07:00"}
                  onChange={(e) =>
                    void patchSettings({ quietHoursEnd: e.target.value })
                  }
                  className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs space-y-1">
                <span className="text-primary-secondary block">Timezone</span>
                <input
                  type="text"
                  value={settings.timezone || "Africa/Lagos"}
                  onBlur={(e) =>
                    void patchSettings({ timezone: e.target.value.trim() || "Africa/Lagos" })
                  }
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, timezone: e.target.value }))
                  }
                  className="w-full rounded-md border border-border bg-white px-2.5 py-1.5 text-sm"
                />
              </label>
            </div>
          )}
          <label className="flex items-center justify-between gap-4 min-h-[44px]">
            <span>Sound</span>
            <input
              type="checkbox"
              checked={settings.soundEnabled !== false}
              onChange={(e) =>
                void patchSettings({ soundEnabled: e.target.checked })
              }
              aria-label="Enable notification sound"
            />
          </label>
          <label className="flex items-center justify-between gap-4 min-h-[44px]">
            <span>Vibration</span>
            <input
              type="checkbox"
              checked={settings.vibrationEnabled !== false}
              onChange={(e) =>
                void patchSettings({ vibrationEnabled: e.target.checked })
              }
              aria-label="Enable notification vibration"
            />
          </label>
          <label className="flex items-center justify-between gap-4 min-h-[44px]">
            <span>Marketing & promotions</span>
            <input
              type="checkbox"
              checked={settings.marketingOptIn !== false}
              onChange={(e) =>
                void patchSettings({ marketingOptIn: e.target.checked })
              }
              aria-label="Marketing opt in"
            />
          </label>
          <label className="flex items-center justify-between gap-4 min-h-[44px]">
            <span>Message preview</span>
            <input
              type="checkbox"
              checked={settings.messagePreviewEnabled !== false}
              onChange={(e) =>
                void patchSettings({ messagePreviewEnabled: e.target.checked })
              }
              aria-label="Message preview"
            />
          </label>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-primary">Categories &amp; channels</h2>
            <div className="grid grid-cols-4 gap-3 text-[11px] font-semibold uppercase tracking-wider text-primary-muted text-center w-52">
              <span>Push</span>
              <span>Email</span>
              <span>SMS</span>
              <span>Inbox</span>
            </div>
          </div>
          {EDITABLE.map(({ code, label }) => {
            const row = prefs.find((p) => p.category === code) || {
              category: code,
              pushEnabled: true,
              emailEnabled: true,
              smsEnabled: true,
              inboxEnabled: true,
              locked: false,
            }
            return (
              <div
                key={code}
                className="flex items-center justify-between gap-4 min-h-[44px] border-b border-border/60 py-1.5"
              >
                <span className="text-sm text-primary">{label}</span>
                <div className="grid grid-cols-4 gap-3 w-52 place-items-center">
                  <input
                    type="checkbox"
                    checked={row.pushEnabled !== false}
                    disabled={!!row.locked}
                    onChange={(e) => void patchPref(code, { pushEnabled: e.target.checked })}
                    aria-label={`${label} push`}
                  />
                  <input
                    type="checkbox"
                    checked={row.emailEnabled !== false}
                    disabled={!!row.locked}
                    onChange={(e) => void patchPref(code, { emailEnabled: e.target.checked })}
                    aria-label={`${label} email`}
                  />
                  <input
                    type="checkbox"
                    checked={row.smsEnabled !== false}
                    disabled={!!row.locked}
                    onChange={(e) => void patchPref(code, { smsEnabled: e.target.checked })}
                    aria-label={`${label} sms`}
                  />
                  <input
                    type="checkbox"
                    checked={row.inboxEnabled !== false}
                    disabled={!!row.locked}
                    onChange={(e) => void patchPref(code, { inboxEnabled: e.target.checked })}
                    aria-label={`${label} inbox`}
                  />
                </div>
              </div>
            )
          })}
          <p className="text-sm text-primary-secondary">
            Security and account alerts cannot be disabled.
          </p>
        </section>

        {devices.length > 0 && (
          <section className="space-y-3 pt-2 border-t border-border">
            <h2 className="text-lg font-semibold text-primary">Registered devices</h2>
            <div className="space-y-2">
              {devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-lg border border-border bg-white px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <span className="font-medium text-primary capitalize">{d.platform}</span>
                    <span className="text-xs text-primary-muted ml-2">
                      {d.provider} {d.tokenHint ? `· ${d.tokenHint}` : ""}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      d.active ? "text-emerald" : "text-primary-muted"
                    }`}
                  >
                    {d.active ? "Active" : "Revoked"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
