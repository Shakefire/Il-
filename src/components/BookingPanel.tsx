"use client"

import { useState, useEffect } from "react"
import { Property } from "@/types"
import {
  formatNaira,
  calculateNights,
  getDefaultDates,
  getTodayISO,
  calculatePaystackFee,
} from "@/lib/utils"
import { api } from "@/lib/api"
import BookingModal from "./BookingModal"
import {
  Shield,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Users,
  Zap,
  CheckCircle2,
} from "lucide-react"

interface BookingPanelProps {
  property: Property
}

interface SearchContext {
  destination?: string
  apartmentType?: string
  powerPreference?: string
  bedrooms?: number
}

export default function BookingPanel({ property }: BookingPanelProps) {
  const minNights = Math.max(1, property.minimumNights ?? 1)
  const maxGuests = Math.max(1, property.maxGuests || 6)
  const defaultDates = getDefaultDates(Math.max(3, minNights))
  const [checkIn, setCheckIn] = useState(defaultDates.checkIn)
  const [checkOut, setCheckOut] = useState(defaultDates.checkOut)
  const [guests, setGuests] = useState(Math.min(2, maxGuests))
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [searchContext, setSearchContext] = useState<SearchContext>({})
  const [quote, setQuote] = useState<{
    accommodationSubtotal: number
    originalAccommodationSubtotal: number
    discountAmount: number
    paystackFeeEstimate: number
    estimatedTotalWithGatewayFee: number
    listNightlyPrice: number
    discountedNightlyPrice: number | null
    promotionName?: string | null
    discountEligible?: boolean
  } | null>(null)
  const [dateRangeAvailable, setDateRangeAvailable] = useState<boolean | null>(null)

  const todayISO = getTodayISO()

  useEffect(() => {
    if (!checkIn || !checkOut || checkOut <= checkIn) {
      setQuote(null)
      setDateRangeAvailable(null)
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      void (async () => {
        const propId = property.id || property.slug
        try {
          const [quoteRes, availRes] = await Promise.all([
            api.quoteStay({
              propertyId: propId,
              checkIn,
              checkOut,
              guestCount: guests,
            }).catch(() => null),
            api.checkAvailability(propId, checkIn, checkOut).catch(() => null),
          ])
          if (cancelled) return
          if (availRes && typeof availRes.available === "boolean") {
            setDateRangeAvailable(availRes.available)
          } else {
            setDateRangeAvailable(null)
          }
          if (quoteRes) {
            setQuote({
              accommodationSubtotal: Number(quoteRes.accommodationSubtotal) || 0,
              originalAccommodationSubtotal:
                Number(quoteRes.originalAccommodationSubtotal) || 0,
              discountAmount: Number(quoteRes.discountAmount) || 0,
              paystackFeeEstimate: Number(quoteRes.paystackFeeEstimate) || 0,
              estimatedTotalWithGatewayFee:
                Number(quoteRes.estimatedTotalWithGatewayFee) || 0,
              listNightlyPrice: Number(quoteRes.listNightlyPrice) || property.pricePerNight,
              discountedNightlyPrice:
                quoteRes.discountedNightlyPrice != null
                  ? Number(quoteRes.discountedNightlyPrice)
                  : null,
              promotionName: quoteRes.promotion?.name || null,
              discountEligible: Boolean(quoteRes.discountEligible),
            })
          } else {
            setQuote(null)
          }
        } catch {
          if (!cancelled) {
            setQuote(null)
            setDateRangeAvailable(null)
          }
        }
      })()
    }, 280)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [checkIn, checkOut, guests, property.id, property.slug, property.pricePerNight])

  useEffect(() => {
    if (typeof window === "undefined") return
    try {
      const urlParams = new URLSearchParams(window.location.search)
      let stored: Partial<
        SearchContext & { checkIn?: string; checkOut?: string; guests?: number }
      > = {}
      try {
        const raw = sessionStorage.getItem("ile_search_session")
        if (raw) stored = JSON.parse(raw)
      } catch {
        // ignore
      }

      const paramCheckIn = urlParams.get("checkIn") || stored.checkIn
      const paramCheckOut = urlParams.get("checkOut") || stored.checkOut
      const paramGuests =
        urlParams.get("guests") || (stored.guests ? String(stored.guests) : null)
      const paramDest =
        urlParams.get("destination") ||
        urlParams.get("location") ||
        stored.destination
      const paramType = urlParams.get("type") || stored.apartmentType
      const paramPower = urlParams.get("power") || stored.powerPreference
      const paramBedrooms =
        urlParams.get("bedrooms") ||
        (stored.bedrooms ? String(stored.bedrooms) : null)

      if (paramCheckIn && paramCheckIn >= todayISO) {
        setCheckIn(paramCheckIn)
        if (paramCheckOut && paramCheckOut > paramCheckIn) {
          setCheckOut(paramCheckOut)
        } else {
          const d = new Date(paramCheckIn)
          d.setDate(d.getDate() + minNights)
          setCheckOut(d.toISOString().split("T")[0])
        }
      }

      if (paramGuests) {
        const parsedG = parseInt(paramGuests, 10)
        if (!isNaN(parsedG) && parsedG >= 1) {
          setGuests(Math.min(maxGuests, parsedG))
        }
      }

      setSearchContext({
        destination: paramDest || undefined,
        apartmentType: paramType || undefined,
        powerPreference: paramPower || undefined,
        bedrooms: paramBedrooms ? parseInt(paramBedrooms, 10) : undefined,
      })
    } catch {
      // safe fallback
    }
  }, [maxGuests, minNights, todayISO])

  const nights = calculateNights(checkIn, checkOut)
  const fallbackStay = property.pricePerNight * nights
  const stayCost = quote?.accommodationSubtotal ?? fallbackStay
  const originalStay =
    quote?.originalAccommodationSubtotal ?? fallbackStay
  const discountAmount = quote?.discountAmount ?? 0
  const processingFee =
    quote?.paystackFeeEstimate ?? calculatePaystackFee(stayCost)
  const total =
    quote?.estimatedTotalWithGatewayFee ?? stayCost + processingFee
  const displayNightly =
    quote?.discountedNightlyPrice && discountAmount > 0
      ? quote.discountedNightlyPrice
      : quote?.listNightlyPrice || property.pricePerNight
  const nightsValid = nights >= minNights
  const guestsValid = guests >= 1 && guests <= maxGuests
  const isUnavailableForSelectedDates =
    dateRangeAvailable === false ||
    (dateRangeAvailable === null &&
      checkIn <= todayISO &&
      Boolean(property.isReserved || property.isTemporarilyHeld))
  const canOpenModal = !isUnavailableForSelectedDates && nightsValid && guestsValid

  const shiftDate = (dateStr: string, days: number): string => {
    try {
      const d = new Date(dateStr)
      d.setDate(d.getDate() + days)
      return d.toISOString().split("T")[0]
    } catch {
      return dateStr
    }
  }

  const handleShiftCheckIn = (days: number) => {
    const nextDate = shiftDate(checkIn, days)
    if (nextDate >= todayISO) {
      setCheckIn(nextDate)
      if (nextDate >= checkOut) {
        setCheckOut(shiftDate(nextDate, minNights))
      }
    }
  }

  const handleShiftCheckOut = (days: number) => {
    const nextDate = shiftDate(checkOut, days)
    if (nextDate > checkIn) {
      setCheckOut(nextDate)
    }
  }

  return (
    <>
      <div className="bg-white rounded-[10px] border border-border p-5 sm:p-6 shadow-ile-xs sticky lg:top-28">
        <div className="flex items-baseline justify-between pb-5 border-b border-border gap-3">
          <div>
            {discountAmount > 0 && (
              <p className="text-[12px] text-primary-muted line-through tabular-nums mb-0.5">
                {formatNaira(quote?.listNightlyPrice || property.pricePerNight)} / night
              </p>
            )}
            <span className="font-semibold text-2xl sm:text-3xl text-primary tabular-nums">
              {formatNaira(displayNightly)}
            </span>
            <span className="text-primary-secondary text-[15px]"> / night</span>
          </div>
          <p className="text-[12px] text-emerald font-semibold">
            {discountAmount > 0 ? "Discounted stay price" : "Guest list price"}
          </p>
        </div>

        <div className="mt-5 border border-border rounded-[10px] overflow-hidden divide-y divide-border">
          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-border">
            <div className="p-3 bg-background/80">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-primary-secondary flex items-center gap-1">
                  <Calendar size={12} className="text-emerald" aria-hidden="true" />
                  <span>Check-in</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleShiftCheckIn(-1)}
                    className="p-1 rounded-md text-primary-muted hover:text-primary hover:bg-surface-muted transition-colors min-h-[44px] min-w-[36px] flex items-center justify-center cursor-pointer"
                    aria-label="Previous check-in day"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShiftCheckIn(1)}
                    className="p-1 rounded-md text-primary-muted hover:text-primary hover:bg-surface-muted transition-colors min-h-[44px] min-w-[36px] flex items-center justify-center cursor-pointer"
                    aria-label="Next check-in day"
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <input
                type="date"
                value={checkIn}
                min={todayISO}
                onChange={(e) => {
                  setCheckIn(e.target.value)
                  if (e.target.value >= checkOut) {
                    setCheckOut(shiftDate(e.target.value, minNights))
                  }
                }}
                className="w-full text-[14px] text-primary font-semibold bg-transparent focus:outline-none pt-0.5 cursor-pointer"
              />
            </div>

            <div className="p-3 bg-background/80">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-primary-secondary flex items-center gap-1">
                  <Calendar size={12} className="text-emerald" aria-hidden="true" />
                  <span>Check-out</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleShiftCheckOut(-1)}
                    className="p-1 rounded-md text-primary-muted hover:text-primary hover:bg-surface-muted transition-colors min-h-[44px] min-w-[36px] flex items-center justify-center cursor-pointer"
                    aria-label="Previous check-out day"
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleShiftCheckOut(1)}
                    className="p-1 rounded-md text-primary-muted hover:text-primary hover:bg-surface-muted transition-colors min-h-[44px] min-w-[36px] flex items-center justify-center cursor-pointer"
                    aria-label="Next check-out day"
                  >
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <input
                type="date"
                value={checkOut}
                min={checkIn ? shiftDate(checkIn, minNights) : todayISO}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full text-[14px] text-primary font-semibold bg-transparent focus:outline-none pt-0.5 cursor-pointer"
              />
            </div>
          </div>

          <div className="p-3.5 flex items-center justify-between bg-white">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-primary-secondary">
                <span className="inline-flex items-center gap-1">
                  <Users size={12} className="text-emerald" aria-hidden="true" />
                  Guests
                </span>
              </label>
              <div className="text-[14px] text-primary font-semibold mt-0.5">
                {guests} {guests === 1 ? "guest" : "guests"}
                <span className="text-[12px] font-normal text-primary-muted">
                  {" "}
                  · max {maxGuests}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setGuests(Math.max(1, guests - 1))}
                className="w-11 h-11 rounded-lg border border-border flex items-center justify-center text-primary hover:border-primary active:scale-95 transition-all text-sm font-bold cursor-pointer"
                aria-label="Decrease guests"
              >
                -
              </button>
              <span className="font-semibold text-sm min-w-[14px] text-center">
                {guests}
              </span>
              <button
                type="button"
                onClick={() => setGuests(Math.min(maxGuests, guests + 1))}
                className="w-11 h-11 rounded-lg border border-border flex items-center justify-center text-primary hover:border-primary active:scale-95 transition-all text-sm font-bold cursor-pointer"
                aria-label="Increase guests"
              >
                +
              </button>
            </div>
          </div>
        </div>

        {!nightsValid && (
          <p
            className="mt-3 text-xs text-[var(--status-warning-text)] bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-[10px] p-3"
            role="alert"
          >
            Minimum stay is {minNights} night{minNights === 1 ? "" : "s"}. You
            selected {nights}.
          </p>
        )}

        <div className="mt-4 p-3 bg-sage border border-sage-deep/40 rounded-[10px] space-y-2 text-xs">
          <p className="font-semibold text-emerald">Stay summary</p>
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11.5px] text-[#2C4A3E]">
            <div className="flex items-center gap-1.5 bg-white/70 px-2 py-1.5 rounded-md border border-border">
              <CheckCircle2 size={12} className="text-emerald shrink-0" aria-hidden="true" />
              <span className="truncate">{property.propertyType}</span>
            </div>
            {property.infrastructure?.powerType ? (
              <div className="flex items-center gap-1.5 bg-white/70 px-2 py-1.5 rounded-md border border-border">
                <Zap size={12} className="text-emerald shrink-0" aria-hidden="true" />
                <span className="truncate">{property.infrastructure.powerType}</span>
              </div>
            ) : null}
            <div className="flex items-center gap-1.5 bg-white/70 px-2 py-1.5 rounded-md border border-border">
              <CheckCircle2 size={12} className="text-emerald shrink-0" aria-hidden="true" />
              <span className="truncate">
                {property.bedrooms} bed · {property.bathrooms || 1} bath
              </span>
            </div>
            <div className="flex items-center gap-1.5 bg-white/70 px-2 py-1.5 rounded-md border border-border">
              <CheckCircle2 size={12} className="text-emerald shrink-0" aria-hidden="true" />
              <span className="truncate">
                {searchContext.destination ||
                  `${property.neighborhood}, ${property.city}`}
              </span>
            </div>
          </div>
        </div>

        {dateRangeAvailable === false && (
          <div className="p-3.5 mt-4 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-[10px] flex items-start gap-2.5 text-xs text-[var(--status-warning-text)] font-medium">
            <Shield size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-bold block text-sm">Dates unavailable</span>
              These dates overlap an existing reservation or host block. Try different check-in or check-out dates.
            </div>
          </div>
        )}
        {dateRangeAvailable !== false && property.isReserved && (
          <div className="p-3.5 mt-4 bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] rounded-[10px] flex items-start gap-2.5 text-xs text-[var(--status-warning-text)] font-medium">
            <Shield size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-bold block text-sm">Currently reserved today</span>
              A confirmed stay covers today — future open dates can still be requested.
            </div>
          </div>
        )}
        {dateRangeAvailable !== false && !property.isReserved && property.isTemporarilyHeld && (
          <div className="p-3.5 mt-4 bg-surface-muted border border-border rounded-[10px] flex items-start gap-2.5 text-xs text-primary font-medium">
            <Shield size={16} className="text-primary-muted shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-bold block text-sm">Temporarily held today</span>
              An unpaid request or payment hold covers today — future open dates can still be requested.
            </div>
          </div>
        )}

        <div className="mt-5">
          <button
            type="button"
            disabled={!canOpenModal}
            onClick={() => canOpenModal && setIsModalOpen(true)}
            className={`w-full py-4 rounded-lg font-semibold text-[15px] sm:text-[16px] transition-all min-h-[44px] cursor-pointer ${
              !canOpenModal
                ? "bg-stone-200 text-stone-500 cursor-not-allowed"
                : "ile-btn-primary !h-auto !rounded-lg"
            }`}
          >
            {isUnavailableForSelectedDates
              ? "Selected dates unavailable"
              : `Request to book · ${formatNaira(total)}`}
          </button>
          <p className="text-center text-[12px] text-primary-muted mt-2">
            {isUnavailableForSelectedDates
              ? "Try different dates or browse other verified stays"
              : "Host accepts first, then you pay — estimate only until the request is created"}
          </p>
        </div>

        <div className="mt-5 pt-5 border-t border-border space-y-2.5 text-[14px]">
          <div className="flex justify-between text-primary-secondary">
            <span>
              {formatNaira(quote?.listNightlyPrice || property.pricePerNight)} ×{" "}
              {nights} {nights === 1 ? "night" : "nights"}
            </span>
            <span className="tabular-nums">{formatNaira(originalStay)}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-emerald">
              <span>
                Stay discount
                {quote?.promotionName ? ` · ${quote.promotionName}` : ""}
              </span>
              <span className="tabular-nums">−{formatNaira(discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between text-primary-secondary">
            <span>Stay total</span>
            <span className="tabular-nums">{formatNaira(stayCost)}</span>
          </div>
          <div className="flex justify-between text-primary-secondary">
            <span>Est. card fee (applied at checkout)</span>
            <span className="tabular-nums">{formatNaira(processingFee)}</span>
          </div>
          <div className="pt-2.5 border-t border-border flex justify-between font-bold text-[16px] text-primary">
            <span>Estimated card charge</span>
            <span className="text-emerald tabular-nums">{formatNaira(total)}</span>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-border flex items-start gap-2.5 text-[12px] text-primary-secondary">
          <Shield size={16} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">
            Address and gate details unlock after the host accepts and payment is
            verified.
          </span>
        </div>
      </div>

      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-border px-5 py-3.5 flex items-center justify-between safe-area-pb">
        <div>
          <div className="text-[16px] font-bold text-primary tabular-nums">
            {formatNaira(displayNightly)}
            <span className="text-primary-secondary text-[13px] font-normal">
              {" "}
              / night
            </span>
          </div>
          <div className="text-[12px] text-emerald font-medium">
            {nights} nights · {guests} {guests === 1 ? "guest" : "guests"}
          </div>
        </div>
        <button
          type="button"
          disabled={!canOpenModal}
          onClick={() => canOpenModal && setIsModalOpen(true)}
          className={`px-6 py-3 rounded-lg font-semibold text-[14px] transition-colors min-h-[44px] cursor-pointer ${
            !canOpenModal
              ? "bg-stone-200 text-stone-500 cursor-not-allowed"
              : "bg-emerald hover:bg-emerald-hover text-white"
          }`}
        >
          {property.isReserved
            ? "Unavailable"
            : property.isTemporarilyHeld
              ? "On hold"
              : "Request to book"}
        </button>
      </div>

      <BookingModal
        property={property}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        checkIn={checkIn}
        checkOut={checkOut}
        guests={guests}
        searchCriteria={searchContext}
        clientSubmittedTotal={stayCost}
        quoteDiscountAmount={discountAmount}
        quoteOriginalSubtotal={originalStay}
      />
    </>
  )
}
