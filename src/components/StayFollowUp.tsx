"use client"

import { useEffect, useState } from "react"
import { api } from "@/lib/api"

type Stay = {
  id: string
  status: string
  checkOutDate: string
}

export function StayFollowUp({ booking }: { booking: Stay }) {
  const today = new Date().toISOString().slice(0, 10)
  const canReview =
    (booking.status === "CONFIRMED" || booking.status === "COMPLETED") &&
    booking.checkOutDate < today
  const [alreadyReviewed, setAlreadyReviewed] = useState(false)
  const [rating, setRating] = useState(5)
  const [title, setTitle] = useState("")
  const [review, setReview] = useState("")
  const [showSubRatings, setShowSubRatings] = useState(false)
  const [subRatings, setSubRatings] = useState({
    cleanlinessRating: 5,
    accuracyRating: 5,
    locationRating: 5,
    valueRating: 5,
    communicationRating: 5,
    infrastructureRating: 5,
  })
  const [message, setMessage] = useState("")
  const [category, setCategory] = useState("BOOKING")
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!canReview) return
    let active = true
    api
      .getMyReviews()
      .then((res) => {
        if (!active) return
        const found = Array.isArray(res?.reviews)
          ? res.reviews.some((r: any) => r.bookingId === booking.id)
          : false
        if (found) setAlreadyReviewed(true)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [booking.id, canReview])

  const handleReview = async () => {
    setBusy(true)
    setNotice(null)
    try {
      await api.createReview({
        bookingId: booking.id,
        overallRating: rating,
        ...(title.trim() ? { title: title.trim() } : {}),
        body: review,
        ...(showSubRatings ? subRatings : {}),
      })
      setNotice("Review submitted.")
      setAlreadyReviewed(true)
      setTitle("")
      setReview("")
    } catch (err: any) {
      setNotice(err.message || "Could not submit review.")
    } finally {
      setBusy(false)
    }
  }

  const handleCase = async () => {
    setBusy(true)
    setNotice(null)
    try {
      await api.createSupportCase({
        bookingId: booking.id,
        category,
        subject: `Stay ${booking.id}`,
        message,
      })
      setNotice("Support case opened. Ilé will reply in the app. This does not issue a refund.")
      setMessage("")
    } catch (err: any) {
      setNotice(err.message || "Could not open a case.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="w-full space-y-3 border-t border-[#E7E5E0] pt-3">
      {canReview && alreadyReviewed && (
        <p className="text-xs font-medium text-[#0B5D45]">
          You have already reviewed this stay. Thank you!
        </p>
      )}
      {canReview && !alreadyReviewed && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#171717]" htmlFor={`rating-${booking.id}`}>
              Review this stay
            </label>
            <button
              type="button"
              onClick={() => setShowSubRatings((v) => !v)}
              className="text-xs text-[#0B5D45] underline underline-offset-2"
            >
              {showSubRatings ? "Hide category ratings" : "Rate categories (optional)"}
            </button>
          </div>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Headline (optional)"
            maxLength={200}
            className="w-full rounded-lg border border-[#E7E5E0] px-3 py-1.5 text-sm"
            aria-label="Review title"
          />
          {showSubRatings && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              {(
                [
                  ["cleanlinessRating", "Cleanliness"],
                  ["accuracyRating", "Accuracy"],
                  ["locationRating", "Location"],
                  ["valueRating", "Value"],
                  ["communicationRating", "Communication"],
                  ["infrastructureRating", "Power & Wifi"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-1 rounded border border-[#E7E5E0] px-2 py-1">
                  <span className="text-[#4A4A45]">{label}</span>
                  <select
                    value={subRatings[key]}
                    onChange={(e) =>
                      setSubRatings((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                    }
                    className="bg-transparent font-semibold"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n}★</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <select
              id={`rating-${booking.id}`}
              value={rating}
              onChange={(event) => setRating(Number(event.target.value))}
              className="rounded-lg border border-[#E7E5E0] px-2 py-2 text-sm"
            >
              {[5, 4, 3, 2, 1].map((value) => (
                <option key={value} value={value}>{value} stars</option>
              ))}
            </select>
            <input
              value={review}
              onChange={(event) => setReview(event.target.value)}
              placeholder="How was the stay?"
              className="flex-1 rounded-lg border border-[#E7E5E0] px-3 py-2 text-sm"
              aria-label="Review text"
            />
            <button
              type="button"
              disabled={busy}
              onClick={handleReview}
              className="rounded-lg bg-[#0B5D45] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              Submit
            </button>
          </div>
        </div>
      )}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-[#171717]" htmlFor={`support-${booking.id}`}>
          Ask support about this stay
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            aria-label="Support category"
            className="rounded-lg border border-[#E7E5E0] px-2 py-2 text-sm"
          >
            <option value="BOOKING">Booking</option>
            <option value="PAYMENT">Payment</option>
            <option value="REFUND_REQUEST">Refund request</option>
            <option value="ACCESS">Access</option>
            <option value="OTHER">Other</option>
          </select>
          <input
            id={`support-${booking.id}`}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Describe the issue. Refunds are reviewed by admin."
            className="flex-1 rounded-lg border border-[#E7E5E0] px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busy || message.trim().length < 3}
            onClick={handleCase}
            className="rounded-lg border border-[#0B5D45] px-3 py-2 text-sm font-semibold text-[#0B5D45] disabled:opacity-60"
          >
            Send
          </button>
        </div>
      </div>
      {notice && <p className="text-xs text-[#4A4A45]">{notice}</p>}
    </div>
  )
}
