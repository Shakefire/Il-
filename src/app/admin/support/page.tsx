"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { api } from "@/lib/api"
import EmptyState from "@/components/ui/EmptyState"
import PageHeader from "@/components/ui/PageHeader"
import StatusChip from "@/components/ui/StatusChip"
import Button from "@/components/ui/Button"
import Skeleton from "@/components/ui/Skeleton"

type SupportCase = {
  id: string
  category: string
  subject: string
  message: string
  status: string
  adminResponse?: string | null
  bookingId?: string | null
}

const statusTone = (
  status: string
): "success" | "warning" | "info" | "critical" | "neutral" => {
  const value = (status || "").toUpperCase()
  if (value === "RESOLVED" || value === "CLOSED") return "success"
  if (value === "OPEN" || value === "PENDING" || value === "IN_REVIEW")
    return "warning"
  return "neutral"
}

export default function AdminSupportPage() {
  const [cases, setCases] = useState<SupportCase[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [statusDrafts, setStatusDrafts] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const body = await api.getSupportCases()
      setCases(body.cases || [])
      setError(null)
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Admin sign-in required."
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <main className="min-h-screen ile-section-atmosphere mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-12 space-y-6">
      <Link
        href="/admin"
        className="inline-flex items-center gap-2 text-sm text-primary-secondary hover:text-primary min-h-[44px]"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        Admin portal
      </Link>

      <PageHeader
        eyebrow="System"
        title="Support inbox"
        description="Replies stay on the case. They do not execute a refund or change a booking."
      />

      {error && (
        <p className="text-sm text-[var(--status-critical-text)]" role="alert">
          {error}
        </p>
      )}

      {loading && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-36 w-full" />
        </div>
      )}

      {!loading && cases.length === 0 && !error && (
        <EmptyState
          className="ile-panel"
          title="No support cases"
          description="Guest requests appear here when submitted from Support."
        />
      )}

      {!loading && (
        <ul className="space-y-4">
          {cases.map((item) => (
            <li key={item.id} className="ile-panel p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary-muted">
                  {item.category.replace(/_/g, " ")}
                  {item.bookingId ? ` · ${item.bookingId}` : ""}
                </p>
                <StatusChip
                  label={item.status.replace(/_/g, " ").toLowerCase()}
                  tone={statusTone(item.status)}
                />
              </div>
              <h2 className="font-semibold text-primary">{item.subject}</h2>
              <p className="text-sm text-primary-secondary leading-relaxed">
                {item.message}
              </p>
              {item.adminResponse ? (
                <div className="rounded-lg bg-sage px-3 py-2.5 text-sm text-[#1C3D32]">
                  <p className="text-xs font-semibold uppercase tracking-wide mb-1">
                    Current reply
                  </p>
                  <p>{item.adminResponse}</p>
                </div>
              ) : null}
              <label
                className="block text-xs font-semibold text-primary"
                htmlFor={`reply-${item.id}`}
              >
                Admin response
              </label>
              <textarea
                id={`reply-${item.id}`}
                value={drafts[item.id] || ""}
                onChange={(event) =>
                  setDrafts((current) => ({
                    ...current,
                    [item.id]: event.target.value,
                  }))
                }
                className="ile-input !h-auto min-h-[96px] py-3"
                rows={3}
              />
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-primary">
                  <span>Status:</span>
                  <select
                    value={statusDrafts[item.id] || item.status || "IN_REVIEW"}
                    onChange={(event) =>
                      setStatusDrafts((current) => ({
                        ...current,
                        [item.id]: event.target.value,
                      }))
                    }
                    className="rounded-lg border border-border bg-white px-2.5 py-2 text-xs font-medium text-primary"
                    aria-label={`Status for case ${item.subject}`}
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_REVIEW">In review</option>
                    <option value="WAITING_ON_REQUESTER">Waiting on requester</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </label>
                <Button
                  type="button"
                  isLoading={busyId === item.id}
                  loadingText="Saving…"
                  onClick={async () => {
                    setBusyId(item.id)
                    setError(null)
                    try {
                      await api.respondSupportCase(item.id, {
                        response: drafts[item.id] || "",
                        status: statusDrafts[item.id] || item.status || "IN_REVIEW",
                      })
                      setDrafts((current) => ({ ...current, [item.id]: "" }))
                      await load()
                    } catch (err: unknown) {
                      setError(
                        err instanceof Error ? err.message : "Could not save support reply."
                      )
                    } finally {
                      setBusyId(null)
                    }
                  }}
                >
                  Save reply
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
