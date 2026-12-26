"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import Image from "next/image"
import BookingPanel from "@/components/BookingPanel"
import PropertyGallery from "@/components/PropertyGallery"
import EmptyState from "@/components/ui/EmptyState"
import Skeleton from "@/components/ui/Skeleton"
import { api } from "@/lib/api"
import { Property } from "@/types"
import {
  Star,
  Zap,
  Wifi,
  Shield,
  Droplets,
  Car,
  ArrowLeft,
  CheckCircle2,
  Share2,
  Building,
  Clock,
  Users,
  Heart,
} from "lucide-react"

export default function StayDetailClient({ slug }: { slug: string }) {
  const [property, setProperty] = useState<Property | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [copiedShare, setCopiedShare] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const [savingFav, setSavingFav] = useState(false)

  useEffect(() => {
    let active = true

    async function loadProperty() {
      setLoading(true)
      setLoadError(null)

      try {
        const res = await api.getProperty(slug)
        if (active && res && res.property) {
          const raw = res.property
          const normalized: Property = {
            id: raw.id,
            slug: raw.slug,
            title: raw.title,
            tagline: raw.tagline || "",
            description: raw.description || "",
            city: (raw.city || "") as Property["city"],
            neighborhood: raw.neighborhood || "",
            state: (raw.state || "") as Property["state"],
            pricePerNight: Number(raw.pricePerNight) || 0,
            currency: raw.currency || "NGN",
            rating: Number(raw.rating) || 0,
            reviewCount: Number(raw.reviewCount) || 0,
            verified: raw.verified === true,
            bedrooms: Number(raw.bedrooms) || 1,
            bathrooms: Number(raw.bathrooms) || 1,
            beds: raw.beds != null ? Number(raw.beds) : undefined,
            maxGuests: Number(raw.maxGuests) || 2,
            spaceType: raw.spaceType || undefined,
            minimumNights: Number(raw.minimumNights) || 1,
            featured: raw.featured === true,
            thingsToKnow: raw.thingsToKnow || null,
            coverImage: raw.coverImage || "/images/placeholder-property.jpg",
            images:
              Array.isArray(raw.images) && raw.images.length > 0
                ? raw.images
                : [raw.coverImage || "/images/placeholder-property.jpg"],
            propertyType: raw.propertyType || "Serviced Apartment",
            infrastructure: raw.infrastructure || {
              power: raw.powerDescription || "",
              powerType: raw.powerType || "",
              internet: raw.internetDescription || "",
              security: raw.securityDescription || "",
              water: raw.waterDescription || "",
              parking: raw.parkingDescription || "",
            },
            amenities: Array.isArray(raw.amenities) ? raw.amenities : [],
            host: raw.host || {
              name: "Host",
              role: "Property Host",
              joinedYear: new Date().getFullYear(),
              avatar: "/images/default-avatar.png",
              responseRate: "",
              responseTime: "",
              bio: "",
            },
            coordinates:
              raw.coordinates &&
              Number.isFinite(Number(raw.coordinates.lat)) &&
              Number.isFinite(Number(raw.coordinates.lng))
                ? { lat: Number(raw.coordinates.lat), lng: Number(raw.coordinates.lng) }
                : { lat: 0, lng: 0 },
            reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
            isReserved: raw.isReserved ?? false,
            isTemporarilyHeld: raw.isTemporarilyHeld ?? false,
            status: raw.status || "PUBLISHED",
          }
          try {
            const reviewRes = await api.getPropertyReviews(raw.id)
            normalized.reviews = (reviewRes.reviews || []).map((rev: any) => ({
              id: rev.id,
              author:
                [rev.guestFirstName, rev.guestLastName].filter(Boolean).join(" ") ||
                "Guest",
              location: "",
              date: rev.createdAt
                ? new Date(rev.createdAt).toLocaleDateString()
                : "",
              rating: rev.overallRating,
              title: rev.title || undefined,
              comment: rev.body || rev.title || "",
              cleanlinessRating: rev.cleanlinessRating ?? null,
              accuracyRating: rev.accuracyRating ?? null,
              locationRating: rev.locationRating ?? null,
              valueRating: rev.valueRating ?? null,
              communicationRating: rev.communicationRating ?? null,
              infrastructureRating: rev.infrastructureRating ?? null,
              hostResponse: rev.hostResponse || null,
              hostRespondedAt: rev.hostRespondedAt || null,
            }))
          } catch {
            normalized.reviews = []
          }
          setProperty(normalized)
          api
            .getFavourites()
            .then((favRes) => {
              if (!active) return
              const favs = Array.isArray(favRes?.favourites) ? favRes.favourites : []
              setIsSaved(favs.some((f: any) => f.id === raw.id || f.propertyId === raw.id))
            })
            .catch(() => {})
        } else if (active) {
          setProperty(null)
          setLoadError("This stay could not be found.")
        }
      } catch (err) {
        console.warn("Could not fetch remote property:", err)
        if (active) {
          setProperty(null)
          setLoadError("Unable to load this stay right now.")
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadProperty()
    return () => {
      active = false
    }
  }, [slug])

  const handleShare = async () => {
    if (typeof window === "undefined") return
    try {
      if (navigator.share) {
        await navigator.share({
          title: property?.title || "Ilé Stay",
          text: `Check out ${property?.title} on Ilé`,
          url: window.location.href,
        })
      } else {
        await navigator.clipboard.writeText(window.location.href)
        setCopiedShare(true)
        setTimeout(() => setCopiedShare(false), 2500)
      }
    } catch {
      // user cancelled share
    }
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] ile-section-atmosphere px-4 sm:px-8 lg:px-12 py-10 max-w-7xl mx-auto space-y-6">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="aspect-[16/9] w-full" rounded="lg" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
          <div className="lg:col-span-5">
            <Skeleton className="h-72 w-full" />
          </div>
        </div>
        <p className="sr-only">Loading stay details</p>
      </div>
    )
  }

  if (!property) {
    return (
      <div className="min-h-[70vh] ile-section-atmosphere flex items-center justify-center p-6">
        <EmptyState
          className="ile-panel max-w-md w-full"
          icon={<Building />}
          title={
            loadError?.includes("Unable")
              ? "Stay unavailable"
              : "Listing not found"
          }
          description={
            loadError ||
            "This listing may have been removed, unpublished, or the link may be invalid."
          }
          action={
            <Link href="/search" className="ile-btn-primary">
              Explore stays
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen pb-28 sm:pb-32 ile-section-atmosphere">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 pt-6 pb-3">
        <Link
          href={`/search?destination=${encodeURIComponent(property.city)}`}
          className="inline-flex items-center gap-2 text-sm text-primary-secondary hover:text-primary transition-colors min-h-[44px]"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to {property.city} stays</span>
        </Link>
      </div>

      <article className="max-w-7xl mx-auto px-4 sm:px-8 lg:px-12 space-y-6 sm:space-y-8">
        {property.status && property.status !== "PUBLISHED" && (
          <div className="p-4 sm:p-5 rounded-[10px] bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning-text)] text-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Shield className="shrink-0" size={22} aria-hidden="true" />
              <div>
                <span className="font-semibold text-sm block">Inspection preview</span>
                <span className="text-xs">
                  This listing is {property.status.toLowerCase().replace(/_/g, " ")} and
                  is not visible in public search.
                </span>
              </div>
            </div>
            <Link href="/admin" className="ile-btn-secondary !h-10 text-xs shrink-0">
              Admin portal
            </Link>
          </div>
        )}

        <header className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              {property.verified ? (
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald">
                  Verified stay
                </p>
              ) : null}
              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl text-primary font-normal tracking-tight">
                {property.title}
              </h1>
              {property.tagline ? (
                <p className="text-base text-primary-secondary">{property.tagline}</p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 self-start">
              <button
                type="button"
                disabled={savingFav}
                onClick={async () => {
                  if (!property?.id || savingFav) return
                  setSavingFav(true)
                  const next = !isSaved
                  setIsSaved(next)
                  try {
                    if (next) {
                      await api.addFavourite(property.id)
                    } else {
                      await api.removeFavourite(property.id)
                    }
                  } catch {
                    setIsSaved(!next)
                  } finally {
                    setSavingFav(false)
                  }
                }}
                className="inline-flex items-center gap-1.5 text-sm text-primary-secondary hover:text-primary py-2 px-3 rounded-lg border border-border bg-white min-h-[44px] cursor-pointer transition-colors disabled:opacity-60"
                aria-label={isSaved ? "Remove from saved stays" : "Save this stay"}
              >
                <Heart
                  size={14}
                  className={isSaved ? "fill-rose-500 text-rose-500" : ""}
                  aria-hidden="true"
                />
                <span>{isSaved ? "Saved" : "Save"}</span>
              </button>
              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center gap-1.5 text-sm text-primary-secondary hover:text-primary py-2 px-3 rounded-lg border border-border bg-white min-h-[44px] cursor-pointer transition-colors"
                aria-label="Share this stay"
              >
                <Share2 size={14} aria-hidden="true" />
                <span>{copiedShare ? "Link copied" : "Share"}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[15px] text-primary-secondary">
            <span className="text-primary font-medium">
              {property.neighborhood}, {property.city}
            </span>
            <span aria-hidden="true">·</span>
            <div className="flex items-center gap-1">
              <Star size={14} className="fill-primary text-primary" aria-hidden="true" />
              <span className="font-medium text-primary">
                {property.rating ? property.rating.toFixed(2) : "—"}
              </span>
              <span>({property.reviewCount || 0} reviews)</span>
            </div>
            <span aria-hidden="true">·</span>
            <span>
              {property.bedrooms}{" "}
              {property.bedrooms === 1 ? "bedroom" : "bedrooms"}
            </span>
            <span aria-hidden="true">·</span>
            <span>Up to {property.maxGuests} guests</span>
          </div>
        </header>

        <PropertyGallery
          title={property.title}
          location={`${property.neighborhood}, ${property.city}`}
          images={property.images}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 xl:gap-16 pt-4 sm:pt-6">
          <div className="lg:col-span-7 space-y-10 sm:space-y-12">
            <div className="flex items-center justify-between pb-8 border-b border-border">
              <div className="space-y-1">
                <h2 className="text-[20px] font-medium text-primary">
                  Hosted by {property.host?.name || "Verified host"}
                </h2>
                <p className="text-[14px] text-primary-secondary">
                  {property.host?.role || "Property host"} · Hosting since{" "}
                  {property.host?.joinedYear || "—"}
                  {property.host?.responseTime
                    ? ` · Responds ${property.host.responseTime.toLowerCase()}`
                    : ""}
                </p>
                {property.host?.bio ? (
                  <p className="text-sm text-primary-secondary mt-2 max-w-xl leading-relaxed">
                    {property.host.bio}
                  </p>
                ) : null}
              </div>
              <div className="relative w-14 h-14 rounded-lg overflow-hidden shrink-0 border border-border bg-surface-muted">
                <Image
                  src={property.host?.avatar || "/images/default-avatar.png"}
                  alt={property.host?.name || "Host"}
                  fill
                  className="object-cover"
                />
              </div>
            </div>

            <section className="space-y-6" aria-labelledby="infra-heading">
              <div>
                <span className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
                  Essential infrastructure
                </span>
                <h3
                  id="infra-heading"
                  className="font-display text-2xl text-primary font-normal mt-1"
                >
                  What you&apos;ll have
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
                {[
                  {
                    icon: Zap,
                    title: "Reliable power",
                    body:
                      property.infrastructure?.power ||
                      "Power details are added by the host.",
                  },
                  {
                    icon: Wifi,
                    title: "Stay connected",
                    body:
                      property.infrastructure?.internet ||
                      "Wi-Fi details appear here when the host adds them.",
                  },
                  {
                    icon: Shield,
                    title: "Estate security",
                    body:
                      property.infrastructure?.security ||
                      "Security details appear when the host adds them.",
                  },
                  {
                    icon: Droplets,
                    title: "Treated water",
                    body:
                      property.infrastructure?.water ||
                      "Water details appear when the host adds them.",
                  },
                  {
                    icon: Car,
                    title: "Parking",
                    body:
                      property.infrastructure?.parking ||
                      "Parking details appear when the host adds them.",
                    wide: true,
                  },
                ].map((item) => {
                  const Icon = item.icon
                  return (
                    <div
                      key={item.title}
                      className={`flex items-start gap-3.5 ${item.wide ? "sm:col-span-2" : ""}`}
                    >
                      <div className="p-2.5 rounded-lg bg-sage text-[#1C3D32] shrink-0 mt-0.5">
                        <Icon size={20} aria-hidden="true" />
                      </div>
                      <div>
                        <h4 className="text-[16px] font-medium text-primary">
                          {item.title}
                        </h4>
                        <p className="text-[14px] text-primary-secondary leading-relaxed mt-0.5">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <section className="space-y-4 pt-4 border-t border-border">
              <h3 className="font-display text-2xl text-primary font-normal">
                The space
              </h3>
              <p className="text-[16px] sm:text-[17px] text-primary-secondary leading-relaxed whitespace-pre-line">
                {property.description || "The host has not added a space description yet."}
              </p>
            </section>

            {property.amenities && property.amenities.length > 0 && (
              <section className="space-y-6 pt-4 border-t border-border">
                <h3 className="font-display text-2xl text-primary font-normal">
                  Amenities
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {property.amenities.map((amenity, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 text-[15px] text-primary"
                    >
                      <CheckCircle2
                        size={17}
                        className="text-emerald shrink-0"
                        aria-hidden="true"
                      />
                      <span>
                        {typeof amenity === "string" ? amenity : amenity.name}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section
              className="space-y-4 pt-4 border-t border-border"
              aria-labelledby="house-rules-heading"
            >
              <h3
                id="house-rules-heading"
                className="font-display text-2xl text-primary font-normal"
              >
                House rules
              </h3>
              <ul className="space-y-3 text-[15px] text-primary-secondary">
                {property.thingsToKnow?.checkInAfter && (
                  <li className="flex items-start gap-3">
                    <Clock size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Check-in after {property.thingsToKnow.checkInAfter}
                      {property.thingsToKnow.checkOutBefore
                        ? ` · Check-out before ${property.thingsToKnow.checkOutBefore}`
                        : ""}
                    </span>
                  </li>
                )}
                <li className="flex items-start gap-3">
                  <Clock size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Minimum stay: {property.minimumNights || 1} night
                    {(property.minimumNights || 1) === 1 ? "" : "s"}
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <Users size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Maximum {property.thingsToKnow?.maxOvernightGuests || property.maxGuests} guests
                  </span>
                </li>
                {property.thingsToKnow?.quietHours && (
                  <li className="flex items-start gap-3">
                    <Clock size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                    <span>Quiet hours: {property.thingsToKnow.quietHours}</span>
                  </li>
                )}
                {property.thingsToKnow && (
                  <li className="flex items-start gap-3">
                    <Shield size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      {[
                        property.thingsToKnow.smokingAllowed === false ? "No smoking" : null,
                        property.thingsToKnow.petsAllowed === false ? "No pets" : null,
                        property.thingsToKnow.partiesAllowed === false ? "No parties or events" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Quiet residential conduct is expected."}
                    </span>
                  </li>
                )}
                {Array.isArray(property.thingsToKnow?.customRules) &&
                  property.thingsToKnow.customRules.map((rule, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                      <CheckCircle2 size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{rule}</span>
                    </li>
                  ))}
                {property.thingsToKnow?.safetyAndPower && (
                  <li className="flex items-start gap-3">
                    <Zap size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Safety &amp; power:{" "}
                      {[
                        property.thingsToKnow.safetyAndPower.hasSolarInverter ? "Solar / Inverter" : null,
                        property.thingsToKnow.safetyAndPower.hasBackupGenerator ? "Backup generator" : null,
                        property.thingsToKnow.safetyAndPower.hasArmedEstateSecurity ? "Estate security" : null,
                        property.thingsToKnow.safetyAndPower.hasExteriorCCTV ? "Exterior CCTV" : null,
                        property.thingsToKnow.safetyAndPower.hasSmokeAlarm ? "Smoke alarm" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Standard estate safety"}
                      {property.thingsToKnow.safetyAndPower.powerScheduleNote
                        ? ` — ${property.thingsToKnow.safetyAndPower.powerScheduleNote}`
                        : ""}
                    </span>
                  </li>
                )}
                <li className="flex items-start gap-3">
                  <Shield size={17} className="text-emerald shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Arrival details unlock after the host accepts and payment is
                    confirmed.
                  </span>
                </li>
              </ul>
              <p className="text-sm text-primary-muted">
                {property.thingsToKnow?.cancellationPolicy
                  ? `Cancellation policy: ${property.thingsToKnow.cancellationPolicy}. `
                  : "Cancellation and refund timing follow Ilé policy — "}
                see{" "}
                <Link href="/terms#cancellation" className="underline underline-offset-2 text-emerald">
                  Terms
                </Link>
                .
              </p>
            </section>

            <section className="space-y-4 pt-4 border-t border-border">
              <h3 className="font-display text-2xl text-primary font-normal">
                Location &amp; neighborhood
              </h3>
              <p className="text-[15px] text-primary-secondary leading-relaxed">
                {[property.neighborhood, property.city].filter(Boolean).join(", ")}.
                The public map uses the listing area only.
              </p>
              <div className="p-4 rounded-[10px] bg-white border border-border text-[14px] text-primary-secondary">
                After payment is confirmed, stay details and any host arrival notes
                appear in Trips.
              </div>
            </section>

            {property.reviews && property.reviews.length > 0 && (
              <section className="space-y-6 pt-4 border-t border-border">
                <div className="flex items-baseline gap-3 flex-wrap">
                  <h3 className="font-display text-2xl text-primary font-normal">
                    Guest reviews
                  </h3>
                  <span className="text-[15px] text-primary-secondary">
                    {property.rating ? property.rating.toFixed(2) : "—"} ·{" "}
                    {property.reviewCount || 0} reviews
                  </span>
                </div>
                <div className="space-y-4">
                  {property.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="p-5 rounded-[10px] bg-white border border-border space-y-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[15px] text-primary">
                            {rev.author}
                          </span>
                          {rev.rating ? (
                            <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-emerald">
                              <Star size={12} className="fill-emerald text-emerald" aria-hidden="true" />
                              {Number(rev.rating).toFixed(1)}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[13px] text-primary-muted">
                          {rev.date}
                        </span>
                      </div>
                      {rev.title && (
                        <p className="text-[14px] font-semibold text-primary">{rev.title}</p>
                      )}
                      <p className="text-[15px] text-primary leading-relaxed">
                        &ldquo;{rev.comment}&rdquo;
                      </p>
                      {(rev.cleanlinessRating ||
                        rev.accuracyRating ||
                        rev.locationRating ||
                        rev.valueRating ||
                        rev.communicationRating ||
                        rev.infrastructureRating) && (
                        <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-primary-secondary">
                          {rev.cleanlinessRating ? <span>Cleanliness {rev.cleanlinessRating}/5</span> : null}
                          {rev.accuracyRating ? <span>Accuracy {rev.accuracyRating}/5</span> : null}
                          {rev.locationRating ? <span>Location {rev.locationRating}/5</span> : null}
                          {rev.valueRating ? <span>Value {rev.valueRating}/5</span> : null}
                          {rev.communicationRating ? <span>Communication {rev.communicationRating}/5</span> : null}
                          {rev.infrastructureRating ? <span>Power &amp; Wifi {rev.infrastructureRating}/5</span> : null}
                        </div>
                      )}
                      {rev.hostResponse && (
                        <div className="mt-2 rounded-lg bg-surface-muted border border-border p-3 text-[13px]">
                          <p className="font-semibold text-primary text-xs mb-1">Host response</p>
                          <p className="text-primary-secondary leading-relaxed">{rev.hostResponse}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          <div className="lg:col-span-5">
            <BookingPanel property={property} />
          </div>
        </div>
      </article>
    </div>
  )
}
