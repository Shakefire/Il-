"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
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

const categories = [
  "BOOKING",
  "PAYMENT",
  "REFUND_REQUEST",
  "LISTING",
  "ACCESS",
  "OTHER",
]

const categoryLabel = (value: string): string => {
  switch (value) {
    case "BOOKING":
      return "Booking"
    case "PAYMENT":
      return "Payment"
    case "REFUND_REQUEST":
      return "Refund request"
    case "LISTING":
      return "Listing"
    case "ACCESS":
      return "Arrival / access"
    default:
      return "Other"
  }
}

const statusTone = (
  status: string
): "success" | "warning" | "info" | "critical" | "neutral" => {
  const value = (status || "").toUpperCase()
  if (value === "RESOLVED" || value === "CLOSED") return "success"
  if (value === "OPEN" || value === "PENDING") return "warning"
  return "neutral"
}

export default function SupportPage() {
  const [cases, setCases] = useState<SupportCase[]>([])
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [category, setCategory] = useState("BOOKING")
  const [subject, setSubject] = useState("")
  const [message, setMessage] = useState("")
  const [bookingId, setBookingId] = useState("")

  const load = async () => {
    setLoading(true)
    try {
      const body = await api.getSupportCases()
      setCases(body.cases || [])
      setError(null)
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Sign in to view your support cases."
      setError(msg)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const handleSubmit = async () => {
    setBusy(true)
    setNotice(null)
    try {
      await api.createSupportCase({
        category,
        subject: subject.trim(),
        message: message.trim(),
        bookingId: bookingId.trim() || undefined,
      })
      setSubject("")
      setMessage("")
      setBookingId("")
      setNotice("Your message was sent. We will reply in this inbox.")
      await load()
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Could not send your message."
      setError(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10 sm:py-14 ile-section-atmosphere min-h-[70vh] space-y-10">
      <PageHeader
        eyebrow="Help"
        title="Support"
        description="Ask about a booking, payment, or stay. Replies appear here — no accounting jargon."
        actions={
          <Link href="/trips" className="ile-btn-secondary">
            My trips
          </Link>
        }
      />

      <section className="ile-panel p-5 sm:p-6 space-y-4" aria-label="New support request">
        <h2 className="text-base font-semibold text-primary">New request</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-primary">Topic</span>
            <select
              className="ile-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium text-primary">Booking reference (optional)</span>
            <input
              className="ile-input"
              value={bookingId}
              onChange={(e) => setBookingId(e.target.value)}
              placeholder="e.g. ILE-…"
            />
          </label>
        </div>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-primary">Subject</span>
          <input
            className="ile-input"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Short summary"
          />
        </label>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium text-primary">Message</span>
          <textarea
            className="ile-input !h-auto min-h-[120px] py-3"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="What happened, and how can we help?"
          />
        </label>
        {notice && (
          <p className="text-sm text-[var(--status-success-text)]" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="text-sm text-[var(--status-critical-text)]" role="alert">
            {error}
          </p>
        )}
        <Button
          type="button"
          isLoading={busy}
          loadingText="Sending…"
          disabled={!subject.trim() || !message.trim()}
          onClick={handleSubmit}
        >
          Send request
        </Button>
      </section>

      <section className="space-y-4" aria-label="Your support cases">
        <h2 className="text-base font-semibold text-primary">Your cases</h2>
        {loading && (
          <div className="space-y-3" aria-busy="true">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {!loading && cases.length === 0 && (
          <EmptyState
            className="ile-panel"
            title="No support cases yet"
            description="When you send a request, it will appear here with any reply from Ilé."
          />
        )}
        {!loading &&
          cases.map((item) => (
            <article
              key={item.id}
              className="ile-panel p-4 sm:p-5 space-y-2"
            >
              <div className="flex flex-wrap items-center gap-2 justify-between">
                <h3 className="font-semibold text-primary">{item.subject}</h3>
                <StatusChip
                  label={item.status.replace(/_/g, " ").toLowerCase()}
                  tone={statusTone(item.status)}
                />
              </div>
              <p className="text-xs text-primary-muted">
                {categoryLabel(item.category)}
                {item.bookingId ? ` · ${item.bookingId}` : ""}
              </p>
              <p className="text-sm text-primary-secondary leading-relaxed">
                {item.message}
              </p>
              {item.adminResponse ? (
                <div className="mt-2 rounded-lg bg-sage px-3 py-2.5 text-sm text-[#1C3D32]">
                  <p className="text-xs font-semibold uppercase tracking-wide mb-1">
                    Ilé reply
                  </p>
                  <p className="leading-relaxed">{item.adminResponse}</p>
                </div>
              ) : null}
            </article>
          ))}
      </section>
    </main>
  )
}
