"use client"

import Link from "next/link"
import { Plus } from "lucide-react"
import { formatNaira } from "@/lib/utils"
import { HostMessages } from "@/lib/host-messages"
import Button from "@/components/ui/Button"
import type { HostBooking, HostDashboardStats } from "./types"
import { remainingHostSeconds } from "./types"

type Props = {
  stats: HostDashboardStats | null
  pendingRequests: HostBooking[]
  walletAvailable: number
  onOpenReservations: () => void
  onOpenListings: () => void
  onOpenEarnings: () => void
  onCreateListing?: () => void
  nowMs?: number
}

const OverviewPanel = ({
  stats,
  pendingRequests,
  walletAvailable,
  onOpenReservations,
  onOpenListings,
  onOpenEarnings,
  onCreateListing,
  nowMs = Date.now(),
}: Props) => {
  const occupancy = stats?.occupancy
  const hostEarnings =
    stats?.earnings?.lifetimeHostEarnings ?? stats?.earnings?.totalNet ?? 0
  const listingCount = stats?.totalProperties ?? 0

  return (
    <section className="space-y-8" aria-label="Host overview">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2 min-w-0">
          <p className="font-display text-3xl sm:text-4xl text-emerald">Ilé Host</p>
          <h2 className="text-xl font-semibold text-primary">
            {HostMessages.overviewTitle}
          </h2>
          <p className="text-sm text-primary-secondary max-w-2xl">
            {HostMessages.overviewBody}
          </p>
        </div>
        {onCreateListing ? (
          <Button
            type="button"
            onClick={onCreateListing}
            className="shrink-0"
            aria-label="Create listing"
          >
            <Plus size={18} aria-hidden="true" />
            Create listing
          </Button>
        ) : (
          <Link href="/become-a-host" className="ile-btn-primary shrink-0">
            <Plus size={18} aria-hidden="true" />
            Create listing
          </Link>
        )}
      </div>

      {pendingRequests.length > 0 && (
        <div className="border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-5 space-y-3 rounded-[10px]">
          <h3 className="text-sm font-semibold text-[var(--status-warning-text)]">
            {pendingRequests.length} booking request
            {pendingRequests.length === 1 ? "" : "s"} need a response
          </h3>
          <ul className="space-y-2">
            {pendingRequests.slice(0, 3).map((b) => {
              const secs = remainingHostSeconds(b.hostResponseDeadlineAt, nowMs)
              return (
                <li
                  key={b.id}
                  className="text-sm text-amber-950 flex flex-wrap gap-x-3 gap-y-1"
                >
                  <span className="font-medium">
                    {b.guestFirstName} {b.guestLastName}
                  </span>
                  <span>{b.referenceCode}</span>
                  <span aria-live="polite">
                    {secs > 0
                      ? `${secs}s remaining`
                      : "Deadline passed — server will expire"}
                  </span>
                </li>
              )
            })}
          </ul>
          <Button
            type="button"
            onClick={onOpenReservations}
            aria-label="Open booking requests"
          >
            Respond now
          </Button>
        </div>
      )}

      <div className="grid gap-6 sm:grid-cols-3">
        <button
          type="button"
          onClick={onOpenEarnings}
          className="text-left space-y-1 min-h-[44px] cursor-pointer"
          aria-label="Open earnings"
        >
          <p className="text-xs uppercase tracking-wide text-primary-muted">
            {HostMessages.availableToWithdraw}
          </p>
          <p className="text-2xl font-semibold text-emerald tabular-nums">
            {formatNaira(walletAvailable)}
          </p>
        </button>
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wide text-primary-muted">
            {HostMessages.lifetimeEarnings}
          </p>
          <p className="text-2xl font-semibold text-primary">
            {formatNaira(hostEarnings)}
          </p>
        </div>
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wide text-primary-muted">
            Occupancy ({occupancy?.windowDays || 30}d)
          </p>
          <p className="text-2xl font-semibold text-primary">
            {occupancy
              ? `${Math.round((occupancy.occupancyRate || 0) * 100)}%`
              : "—"}
          </p>
          {occupancy && (
            <p className="text-xs text-primary-muted">
              {occupancy.bookedNights} booked / {occupancy.availableNights}{" "}
              available nights
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" onClick={onOpenListings}>
          {listingCount > 0
            ? HostMessages.manageListings
            : "View properties"}
        </Button>
        <Link
          href="/host/onboarding/status"
          className="min-h-[44px] px-4 inline-flex items-center text-sm font-semibold text-primary-secondary underline-offset-4 hover:underline"
        >
          {HostMessages.identityStatus}
        </Link>
      </div>
    </section>
  )
}

export default OverviewPanel
