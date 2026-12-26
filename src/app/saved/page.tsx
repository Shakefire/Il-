"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Heart } from "lucide-react"
import { api } from "@/lib/api"
import EmptyState from "@/components/ui/EmptyState"
import PageHeader from "@/components/ui/PageHeader"
import Skeleton from "@/components/ui/Skeleton"

type SavedStay = {
  id: string
  slug: string
  title: string
  city?: string
  neighborhood?: string
  pricePerNight?: number
  coverImage?: string
}

export default function SavedStaysPage() {
  const [stays, setStays] = useState<SavedStay[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const body = await api.getFavourites()
      setStays(body.favourites || [])
      setError(null)
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Sign in to see saved stays."
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10 sm:py-14 ile-section-atmosphere min-h-[60vh]">
      <PageHeader
        eyebrow="Guest"
        title="Saved stays"
        description="Stays you save are stored on your account so you can return to them later."
      />

      {loading && (
        <div className="mt-8 space-y-3" aria-busy="true" aria-label="Loading saved stays">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {error && (
        <p className="mt-8 text-sm text-[var(--status-critical-text)]" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && stays.length === 0 && (
        <EmptyState
          className="mt-8 ile-panel"
          icon={<Heart />}
          title="No saved stays yet"
          description="Tap the heart on a stay to keep it here."
          action={
            <Link href="/search" className="ile-btn-primary">
              Explore stays
            </Link>
          }
        />
      )}

      {!loading && stays.length > 0 && (
        <ul className="mt-8 space-y-3">
          {stays.map((stay) => (
            <li
              key={stay.id}
              className="flex items-center justify-between gap-3 rounded-[10px] border border-border bg-white p-4"
            >
              <div className="min-w-0">
                <Link
                  href={`/stay/${stay.slug}`}
                  className="font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {stay.title}
                </Link>
                <p className="text-xs text-primary-secondary mt-0.5">
                  {[stay.neighborhood, stay.city].filter(Boolean).join(", ")}
                </p>
              </div>
              <button
                type="button"
                className="ile-btn-secondary !h-10 !px-3 text-sm"
                aria-label={`Remove ${stay.title} from saved stays`}
                onClick={async () => {
                  await api.removeFavourite(stay.id)
                  void load()
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
