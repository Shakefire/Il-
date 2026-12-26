"use client"

import { useState } from "react"
import Image from "next/image"
import { ChevronLeft, ChevronRight, Grid, X } from "lucide-react"
import { getFallbackImage } from "@/lib/placeholders"

interface PropertyGalleryProps {
  title: string
  location: string
  images: string[]
}

export default function PropertyGallery({
  title,
  location,
  images = [],
}: PropertyGalleryProps) {
  const safeImages =
    images.length > 0 ? images : [getFallbackImage(title, location)]
  const [currentIndex, setCurrentIndex] = useState(0)
  const [showAllModal, setShowAllModal] = useState(false)

  const handlePrev = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    setCurrentIndex((prev) => (prev === 0 ? safeImages.length - 1 : prev - 1))
  }

  const handleNext = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    setCurrentIndex((prev) =>
      prev === safeImages.length - 1 ? 0 : prev + 1
    )
  }

  return (
    <section aria-label="Photo gallery" className="space-y-3">
      <div className="md:hidden relative w-full aspect-[4/3] rounded-[10px] overflow-hidden bg-[#E7E5E0] select-none">
        <Image
          src={safeImages[currentIndex]}
          alt={`${title} photo ${currentIndex + 1}`}
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />

        {safeImages.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-lg bg-black/45 hover:bg-black/60 text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Previous photo"
            >
              <ChevronLeft size={20} strokeWidth={2.5} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-lg bg-black/45 hover:bg-black/60 text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Next photo"
            >
              <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </>
        )}

        <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-black/60 text-white text-xs font-medium tracking-wide">
          {currentIndex + 1} / {safeImages.length}
        </div>

        <button
          type="button"
          onClick={() => setShowAllModal(true)}
          className="absolute bottom-3 left-3 px-3 py-2 min-h-[44px] rounded-lg bg-white/95 text-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Grid size={13} aria-hidden="true" />
          <span>All photos</span>
        </button>
      </div>

      {safeImages.length > 1 && (
        <div className="md:hidden flex items-center gap-2 overflow-x-auto pb-1 pt-1">
          {safeImages.map((img, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              className={`relative w-16 h-12 rounded-md overflow-hidden shrink-0 transition-opacity min-h-[44px] ${
                idx === currentIndex
                  ? "ring-2 ring-emerald opacity-100"
                  : "opacity-60 hover:opacity-100"
              }`}
              aria-label={`Show photo ${idx + 1}`}
            >
              <Image
                src={img}
                alt={`Thumbnail ${idx + 1}`}
                fill
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}

      <div className="hidden md:grid md:grid-cols-12 gap-3 sm:gap-4 rounded-[10px] overflow-hidden aspect-[21/10] max-h-[560px] relative">
        <button
          type="button"
          onClick={() => setShowAllModal(true)}
          className="md:col-span-8 relative h-full w-full bg-[#E7E5E0] cursor-pointer group text-left"
          aria-label="Open photo gallery"
        >
          <Image
            src={safeImages[0]}
            alt={`${title} main interior`}
            fill
            priority
            sizes="65vw"
            className="object-cover group-hover:scale-[1.01] transition-transform duration-300"
          />
        </button>

        <div className="md:col-span-4 grid grid-rows-2 gap-3 sm:gap-4 h-full">
          <button
            type="button"
            onClick={() => setShowAllModal(true)}
            className="relative h-full w-full bg-[#E7E5E0] overflow-hidden cursor-pointer group"
            aria-label="Open photo gallery"
          >
            <Image
              src={safeImages[1] || safeImages[0]}
              alt={`${title} bedroom`}
              fill
              sizes="35vw"
              className="object-cover group-hover:scale-[1.01] transition-transform duration-300"
            />
          </button>
          <button
            type="button"
            onClick={() => setShowAllModal(true)}
            className="relative h-full w-full bg-[#E7E5E0] overflow-hidden cursor-pointer group"
            aria-label="Open photo gallery"
          >
            <Image
              src={safeImages[2] || safeImages[0]}
              alt={`${title} living area`}
              fill
              sizes="35vw"
              className="object-cover group-hover:scale-[1.01] transition-transform duration-300"
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAllModal(true)}
          className="absolute bottom-4 right-4 px-4 py-2.5 min-h-[44px] rounded-lg bg-white/95 hover:bg-white text-primary text-xs font-semibold shadow-ile-xs transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <Grid size={14} aria-hidden="true" />
          <span>Show all {safeImages.length} photos</span>
        </button>
      </div>

      {showAllModal && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex flex-col p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`${title} photo gallery`}
        >
          <div className="flex items-center justify-between text-white max-w-5xl mx-auto w-full pb-4 border-b border-white/20">
            <h3 className="font-semibold text-lg font-display">{title}</h3>
            <button
              type="button"
              onClick={() => setShowAllModal(false)}
              className="p-2.5 min-h-[44px] min-w-[44px] rounded-lg hover:bg-white/10 text-white transition-colors cursor-pointer inline-flex items-center justify-center"
              aria-label="Close gallery"
            >
              <X size={24} aria-hidden="true" />
            </button>
          </div>

          <div className="max-w-4xl mx-auto w-full py-6 space-y-6">
            {safeImages.map((img, i) => (
              <div
                key={i}
                className="relative w-full aspect-[16/10] rounded-[10px] overflow-hidden bg-neutral-900"
              >
                <Image
                  src={img}
                  alt={`${title} photo ${i + 1}`}
                  fill
                  className="object-cover"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
