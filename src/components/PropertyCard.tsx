"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Star, MapPin, Heart, ChevronLeft, ChevronRight } from "lucide-react";
import { Property } from "@/types";
import { api } from "@/lib/api";
import { formatNaira } from "@/lib/utils";
import { getFallbackImage } from "@/lib/placeholders";

let cachedFavIds: Set<string> | null = null;
let favFetchPromise: Promise<Set<string>> | null = null;

async function loadSavedIds(): Promise<Set<string>> {
  if (cachedFavIds) return cachedFavIds;
  if (!favFetchPromise) {
    favFetchPromise = api
      .getFavourites()
      .then((res) => {
        const list = Array.isArray(res?.favourites) ? res.favourites : [];
        cachedFavIds = new Set(list.map((f: any) => String(f.id || f.propertyId)));
        return cachedFavIds;
      })
      .catch(() => new Set<string>())
      .finally(() => {
        favFetchPromise = null;
      });
  }
  return favFetchPromise;
}

interface PropertyCardProps {
  property: Property;
  onHover?: (id: string | null) => void;
  isHovered?: boolean;
}

export default function PropertyCard({
  property,
  onHover,
  isHovered = false,
}: PropertyCardProps) {
  // Gallery images array (guaranteed at least 1 image)
  const images =
    property.images && property.images.length > 0
      ? property.images
      : [property.coverImage];

  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isFavorite, setIsFavorite] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    let active = true;
    void loadSavedIds().then((ids) => {
      if (active && property.id) setIsFavorite(ids.has(property.id));
    });
    return () => {
      active = false;
    };
  }, [property.id]);

  const currentImage = images[currentImageIndex] || property.coverImage;

  const handlePrevImage = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const handleNextImage = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCurrentImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!property.id || favBusy) return;
    const next = !isFavorite;
    setIsFavorite(next);
    setFavBusy(true);
    try {
      if (next) {
        await api.addFavourite(property.id);
        cachedFavIds?.add(property.id);
      } else {
        await api.removeFavourite(property.id);
        cachedFavIds?.delete(property.id);
      }
    } catch {
      setIsFavorite(!next);
    } finally {
      setFavBusy(false);
    }
  };

  return (
    <Link
      href={`/stay/${property.slug}`}
      onMouseEnter={() => onHover && onHover(property.id)}
      onMouseLeave={() => onHover && onHover(null)}
      className="group block focus:outline-none h-full"
    >
      {/* Unified Card Container */}
      <div
        className={`h-full bg-white rounded-[10px] border p-2.5 sm:p-3 flex flex-col transition-[border-color,box-shadow] duration-200 shadow-ile-xs ${
          isHovered
            ? "border-emerald shadow-ile-sm"
            : "border-border hover:border-[#D1CEC7]"
        }`}
      >
        {/* Image Container with Mini-Gallery Affordances */}
        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[8px] bg-[#E7E5E0] select-none">
          <Image
            src={
              imgError
                ? getFallbackImage(property.title, `${property.neighborhood}, ${property.city}`)
                : currentImage
            }
            alt={`${property.title} photo ${currentImageIndex + 1}`}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
            onError={() => setImgError(true)}
          />

          {/* 0. Reserved / temporary-hold badge (today overlap) */}
          {property.isReserved && (
            <div className="absolute top-3 left-3 z-10 pointer-events-none">
              <span className="bg-charcoal/85 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md">
                Booked today
              </span>
            </div>
          )}
          {!property.isReserved && property.isTemporarilyHeld && (
            <div className="absolute top-3 left-3 z-10 pointer-events-none">
              <span className="bg-charcoal/75 text-white text-[11px] font-semibold px-2.5 py-1 rounded-md">
                Hold in progress
              </span>
            </div>
          )}

          {property.verified && !property.isReserved && !property.isTemporarilyHeld && (
            <div className="absolute top-3 left-3 bg-white/95 px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold text-primary tracking-tight border border-border pointer-events-none">
              Verified stay
            </div>
          )}

          {!property.isReserved && (
          <button
            type="button"
            onClick={handleToggleFavorite}
            className="absolute top-2.5 right-2.5 p-2.5 min-h-[44px] min-w-[44px] rounded-lg bg-black/35 hover:bg-black/55 text-white transition-colors duration-150 border border-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 inline-flex items-center justify-center cursor-pointer"
            aria-label={isFavorite ? "Remove from saved shortlist" : "Save stay to shortlist"}
          >
            <Heart
              size={17}
              className={`transition-colors duration-200 ${
                isFavorite
                  ? "fill-[#E11D48] text-[#E11D48]"
                  : "stroke-white fill-black/20 text-white"
              }`}
            />
          </button>
          )}

          {/* 3. Image Affordances: Mini Carousel Navigation Arrows */}
          {images.length > 1 && !property.isReserved && (
            <>
              {/* Previous Arrow */}
              <button
                type="button"
                onClick={handlePrevImage}
                className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 min-h-[44px] min-w-[36px] rounded-lg bg-white/95 hover:bg-white text-primary flex items-center justify-center shadow-ile-xs transition-opacity duration-150 opacity-0 group-hover:opacity-100 focus:outline-none cursor-pointer"
                aria-label="Previous photo"
              >
                <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleNextImage}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 min-h-[44px] min-w-[36px] rounded-lg bg-white/95 hover:bg-white text-primary flex items-center justify-center shadow-ile-xs transition-opacity duration-150 opacity-0 group-hover:opacity-100 focus:outline-none cursor-pointer"
                aria-label="Next photo"
              >
                <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" />
              </button>

              <div className="absolute bottom-2.5 inset-x-0 flex items-center justify-center gap-1.5 pointer-events-none">
                {images.slice(0, 5).map((_, idx) => (
                  <span
                    key={idx}
                    className={`transition-all duration-200 rounded-sm ${
                      idx === currentImageIndex
                        ? "w-3.5 h-1.5 bg-white"
                        : "w-1.5 h-1.5 bg-white/60"
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Content Section: Clearly structured inside the card boundary */}
        <div className="pt-3.5 px-1 pb-0.5 space-y-1.5 flex-1 flex flex-col justify-between">
          <div className="space-y-1">
            {/* Title & Star Rating */}
            <div className="flex items-start justify-between gap-2">
              <h3
                className={`text-[17px] sm:text-[18px] font-semibold tracking-tight transition-colors line-clamp-1 ${
                  isHovered
                    ? "text-[#24483A]"
                    : "text-[#171717] group-hover:text-[#24483A]"
                }`}
              >
                {property.title}
              </h3>
              <div className="flex items-center gap-1 text-[13px] text-[#171717] font-semibold shrink-0 pt-0.5">
                <Star size={13} className="fill-[#171717] text-[#171717] stroke-none" />
                <span>{property.rating.toFixed(2)}</span>
              </div>
            </div>

            {/* Location with Pin */}
            <p className="text-[13.5px] text-[#6B6B67] flex items-center gap-1.5">
              <MapPin size={13} className="text-[#8B8B86] shrink-0" />
              <span className="truncate">
                {property.neighborhood}, {property.city}
              </span>
            </p>

            {/* Apartment type & capacity */}
            <p className="text-[12.5px] text-[#6B6B67] truncate">
              {[
                property.propertyType,
                `${property.bedrooms} ${property.bedrooms === 1 ? "bedroom" : "bedrooms"}`,
                `Up to ${property.maxGuests} ${property.maxGuests === 1 ? "guest" : "guests"}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>

          {/* Pricing & Review count footer */}
          <div className="pt-2 border-t border-[#F2F0EC] flex items-baseline justify-between">
            <div className="flex items-baseline gap-1 text-[#171717]">
              <span className="text-[18px] sm:text-[19px] font-bold tracking-tight">
                {formatNaira(property.pricePerNight)}
              </span>
              <span className="text-[#6B6B67] font-normal text-[13px]">/ night</span>
            </div>
            {property.reviewCount > 0 && (
              <span className="text-[12px] text-[#8B8B86]">
                {property.reviewCount} {property.reviewCount === 1 ? "review" : "reviews"}
              </span>
            )}
          </div>
        </div>
      </div>
    </Link>
  );
}
