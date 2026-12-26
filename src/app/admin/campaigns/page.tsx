"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { useAuth } from "@/context/AuthContext"

type Campaign = {
  id: string
  title: string
  body: string
  category: string
  audience: string
  status: string
  totalTargeted: number
  totalSent: number
  totalSkipped: number
  totalFailed: number
  scheduledFor?: string | null
  createdAt?: string
}

export default function AdminCampaignsPage() {
  const router = useRouter()
  const { user, isAuthenticated, isLoading } = useAuth()
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [audience, setAudience] = useState("test_self")
  const [category, setCategory] = useState("announcement")
  const [deepLink, setDeepLink] = useState("/notifications")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<any>(null)

  const authHeaders = (): Record<string, string> => {
    const token =
      typeof window !== "undefined" ? localStorage.getItem("ile_token") : null
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    if (token) headers.Authorization = `Bearer ${token}`
    return headers
  }

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/notifications/campaigns", {
      credentials: "include",
      headers: authHeaders(),
    })
    const data = await res.json()
    if (!res.ok) throw new Error(data.error || "Failed to load campaigns")
    setCampaigns(data.campaigns || [])
  }, [])

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || user?.role !== "admin")) {
      router.push("/login?next=/admin/campaigns")
      return
    }
    if (isAuthenticated && user?.role === "admin") {
      void load().catch((err) => setError(err.message))
    }
  }, [isLoading, isAuthenticated, user, router, load])

  const [scheduledFor, setScheduledFor] = useState("")
  const [expiresAt, setExpiresAt] = useState("")
  const [testMode, setTestMode] = useState(false)

  const handleCreate = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch("/api/admin/notifications/campaigns", {
        method: "POST",
        credentials: "include",
        headers: authHeaders(),
        body: JSON.stringify({
          title,
          body,
          audience,
          category,
          deepLink,
          ...(scheduledFor ? { scheduledFor: new Date(scheduledFor).toISOString() } : {}),
          ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
          testMode,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Create failed")
      setTitle("")
      setBody("")
      setScheduledFor("")
      setExpiresAt("")
      setTestMode(false)
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handlePreview = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/notifications/campaigns/${id}/preview`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Preview failed")
      setPreview(data)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleTest = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/notifications/campaigns/${id}/test`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders(),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Test failed")
      alert(data.note || "Test queued")
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleSend = async (id: string, confirmLargeSend = false) => {
    if (!confirmLargeSend && !window.confirm("Queue this campaign for send?")) return
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/notifications/campaigns/${id}/send`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders(),
        body: JSON.stringify({ confirmLargeSend }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (String(data.error || "").includes("Confirm large send")) {
          if (window.confirm(`${data.error}. Confirm large send?`)) {
            await handleSend(id, true)
          }
          return
        }
        throw new Error(data.error || "Send failed")
      }
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handlePause = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/notifications/campaigns/${id}/pause`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders(),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Pause failed")
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/notifications/campaigns/${id}/cancel`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders(),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || "Cancel failed")
      await load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#0B5D45] border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-wider text-[#8B8B86] font-semibold">
            Admin
          </p>
          <h1 className="font-display text-3xl text-[#171717]">Notification campaigns</h1>
          <p className="text-sm text-[#6B6B67] mt-1">
            Stats are queue/send/skip counts only — not device opens or engagement.
          </p>
        </div>
        <Link href="/admin" className="text-sm text-[#0B5D45] min-h-[44px] inline-flex items-center">
          Back to admin
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="space-y-3 border border-[#E8E6DF] rounded-xl p-5 bg-white">
        <h2 className="font-semibold text-[#171717]">Create campaign</h2>
        <input
          className="w-full border border-[#E8E6DF] rounded-lg px-3 py-2 min-h-[44px]"
          placeholder="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label="Campaign title"
        />
        <textarea
          className="w-full border border-[#E8E6DF] rounded-lg px-3 py-2 min-h-[100px]"
          placeholder="Body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          aria-label="Campaign body"
        />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <select
            className="border border-[#E8E6DF] rounded-lg px-3 py-2 min-h-[44px]"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            aria-label="Audience"
          >
            <option value="test_self">Test (self only)</option>
            <option value="guests">Guests</option>
            <option value="hosts">Hosts</option>
            <option value="all_users">All users</option>
          </select>
          <select
            className="border border-[#E8E6DF] rounded-lg px-3 py-2 min-h-[44px]"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Category"
          >
            <option value="announcement">Announcement</option>
            <option value="marketing">Marketing</option>
            <option value="recommendation">Recommendation</option>
          </select>
          <input
            className="border border-[#E8E6DF] rounded-lg px-3 py-2 min-h-[44px]"
            value={deepLink}
            onChange={(e) => setDeepLink(e.target.value)}
            aria-label="Deep link"
            placeholder="/path"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-[#6B6B67] space-y-1">
            <span>Schedule for (optional)</span>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full rounded-lg border border-[#E8E6DF] px-3 py-2 text-sm text-[#171717]"
            />
          </label>
          <label className="text-xs text-[#6B6B67] space-y-1">
            <span>Expires at (optional)</span>
            <input
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full rounded-lg border border-[#E8E6DF] px-3 py-2 text-sm text-[#171717]"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-[#171717] pt-5">
            <input
              type="checkbox"
              checked={testMode}
              onChange={(e) => setTestMode(e.target.checked)}
            />
            <span>Test mode</span>
          </label>
        </div>
        <button
          type="button"
          disabled={busy || title.length < 3 || body.length < 3}
          onClick={handleCreate}
          className="px-4 py-2 min-h-[44px] rounded-lg bg-[#0B5D45] text-white disabled:opacity-50"
        >
          Create draft
        </button>
      </section>

      {preview && (
        <div className="rounded-xl border border-[#E8E6DF] bg-[#FAFAF8] px-4 py-3 text-sm">
          Preview: ~{preview.estimatedRecipients} recipients
          {preview.requiresConfirmation ? " (large send confirmation required)" : ""}
        </div>
      )}

      <section className="space-y-3">
        <h2 className="font-semibold text-[#171717]">History</h2>
        {campaigns.length === 0 && (
          <p className="text-sm text-[#6B6B67]">No campaigns yet.</p>
        )}
        <ul className="space-y-3">
          {campaigns.map((c) => (
            <li key={c.id} className="border border-[#E8E6DF] rounded-xl p-4 bg-white space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#171717]">{c.title}</p>
                  <p className="text-sm text-[#6B6B67]">{c.body.slice(0, 140)}</p>
                  <p className="text-xs text-[#8B8B86] mt-1">
                    {c.status} · {c.audience} · {c.category} · sent {c.totalSent}/
                    {c.totalTargeted} · skipped {c.totalSkipped} · failed {c.totalFailed}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="px-3 py-2 min-h-[44px] text-sm border rounded-lg"
                    onClick={() => void handlePreview(c.id)}
                    disabled={busy}
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    className="px-3 py-2 min-h-[44px] text-sm border rounded-lg"
                    onClick={() => void handleTest(c.id)}
                    disabled={busy}
                  >
                    Test send
                  </button>
                  <button
                    type="button"
                    className="px-3 py-2 min-h-[44px] text-sm bg-[#0B5D45] text-white rounded-lg"
                    onClick={() => void handleSend(c.id)}
                    disabled={busy || ["COMPLETED", "CANCELLED", "RUNNING"].includes(c.status)}
                  >
                    Send
                  </button>
                  <button
                    type="button"
                    className="px-3 py-2 min-h-[44px] text-sm border rounded-lg text-amber-800"
                    onClick={() => void handlePause(c.id)}
                    disabled={busy || !["RUNNING", "SCHEDULED"].includes(c.status)}
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    className="px-3 py-2 min-h-[44px] text-sm border rounded-lg text-red-700"
                    onClick={() => void handleCancel(c.id)}
                    disabled={busy}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
