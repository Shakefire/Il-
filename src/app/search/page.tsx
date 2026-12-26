"use client";

import { useState, useMemo, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import PropertyCard from "@/components/PropertyCard";
import MapPanel from "@/components/MapPanel";
import SearchBar from "@/components/SearchBar";
import { api } from "@/lib/api";
import { Property } from "@/types";
import { SlidersHorizontal, Sun, RotateCcw, Map, List, Loader2 } from "lucide-react";

function SearchContent() {
  const searchParams = useSearchParams();
  const initialDestination = searchParams.get("destination") || searchParams.get("location") || "";
  const initialLat = searchParams.get("lat") || "";
  const initialLng = searchParams.get("lng") || "";
  const initialGuests = Number(searchParams.get("guests")) || 1;
  const initialType = searchParams.get("type") || "All Types";
  const initialCheckIn = searchParams.get("checkIn") || "";
  const initialCheckOut = searchParams.get("checkOut") || "";

  const [selectedCity, setSelectedCity] = useState<string>(
    initialDestination === "Lagos" ? "Lagos" : initialDestination === "Abuja" ? "Abuja" : "All Nigeria"
  );
  const [selectedType, setSelectedType] = useState<string>(initialType);
  const [selectedBedrooms, setSelectedBedrooms] = useState<number | "any">("any");
  const [solarOnly, setSolarOnly] = useState<boolean>(false);
  const [maxPrice, setMaxPrice] = useState<number>(200000);
  const [minPrice, setMinPrice] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [hoveredPropertyId, setHoveredPropertyId] = useState<string | null>(null);
  const [showMobileMap, setShowMobileMap] = useState<boolean>(false);

  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [resolvedGeo, setResolvedGeo] = useState<any>(null);

  // Fetch from Fastify Search API — never fill with static demo apartments
  useEffect(() => {
    let active = true;

    async function doSearch() {
      setLoading(true);
      setSearchError(null);
      try {
        const dest = selectedCity !== "All Nigeria" ? selectedCity : initialDestination;
        const res = await api.search({
          location: dest || undefined,
          lat: initialLat || undefined,
          lng: initialLng || undefined,
          checkIn: initialCheckIn || undefined,
          checkOut: initialCheckOut || undefined,
          guests: initialGuests,
          type: selectedType !== "All Types" ? selectedType : undefined,
          bedrooms: selectedBedrooms !== "any" ? selectedBedrooms : undefined,
          minPrice: minPrice > 0 ? minPrice : undefined,
          maxPrice: maxPrice < 200000 ? maxPrice : undefined,
          powerType: solarOnly ? "Solar + Inverter" : undefined,
          page,
          limit: 20,
        });

        if (active && res && Array.isArray(res.properties)) {
          setProperties(res.properties);
          setResolvedGeo(res.query?.resolvedLocation || res.query?.resolvedGeo || null);
          setTotalPages(Math.max(1, Number(res.pagination?.totalPages) || 1));
        } else if (active) {
          setProperties([]);
          setTotalPages(1);
        }
      } catch (err) {
        console.warn("Backend search fetch failed:", err);
        if (active) {
          setProperties([]);
          setTotalPages(1);
          setSearchError("Search is temporarily unavailable. Please try again.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    doSearch();

    return () => {
      active = false;
    };
  }, [
    selectedCity,
    initialDestination,
    initialLat,
    initialLng,
    initialCheckIn,
    initialCheckOut,
    initialGuests,
    selectedType,
    selectedBedrooms,
    solarOnly,
    minPrice,
    maxPrice,
    page,
  ]);

  // Client-side quick filter refinement
  const filteredProperties = useMemo(() => {
    return properties.filter((property) => {
      // City filter
      if (selectedCity && selectedCity !== "All Nigeria") {
        if (property.city.toLowerCase() !== selectedCity.toLowerCase()) {
          return false;
        }
      }

      // Property type filter
      if (selectedType && selectedType !== "All Types" && selectedType !== "all") {
        const normSelected = selectedType.toLowerCase();
        const propType = (property.propertyType || "").toLowerCase();
        if (!propType.includes(normSelected) && !normSelected.includes(propType)) {
          return false;
        }
      }

      // Guests filter
      if (property.maxGuests < initialGuests) {
        return false;
      }

      // Bedrooms filter
      if (selectedBedrooms !== "any") {
        if (property.bedrooms < selectedBedrooms) {
          return false;
        }
      }

      // Solar / Continuous Power filter
      if (solarOnly) {
        if (!property.infrastructure?.powerType?.includes("Solar")) {
          return false;
        }
      }

      // Price filter
      if (property.pricePerNight > maxPrice) {
        return false;
      }

      return true;
    });
  }, [properties, selectedCity, selectedType, initialGuests, selectedBedrooms, solarOnly, maxPrice]);

  const clearFilters = () => {
    setSelectedCity("All Nigeria");
    setSelectedType("All Types");
    setSelectedBedrooms("any");
    setSolarOnly(false);
    setMaxPrice(200000);
  };

  const hasActiveFilters =
    selectedCity !== "All Nigeria" ||
    selectedType !== "All Types" ||
    selectedBedrooms !== "any" ||
    solarOnly ||
    maxPrice < 200000

  return (
    <div className="min-h-screen ile-section-atmosphere">
      <div className="bg-white border-b border-border py-4 px-6 sm:px-8 lg:px-12 sticky top-20 z-30">
        <div className="max-w-7xl mx-auto">
          <SearchBar
            initialDestination={selectedCity !== "All Nigeria" ? selectedCity : initialDestination || "Abuja"}
            initialPropertyType={selectedType}
            initialGuests={initialGuests}
            initialCheckIn={initialCheckIn}
            initialCheckOut={initialCheckOut}
            compact
          />
        </div>
      </div>

      <div className="border-b border-border bg-background/90 py-4 px-6 sm:px-8 lg:px-12">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="City filter">
            {["All Nigeria", "Abuja", "Lagos"].map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => setSelectedCity(city)}
                className={`px-4 py-2.5 min-h-[44px] rounded-lg text-[14px] font-medium transition-colors cursor-pointer ${
                  selectedCity === city
                    ? "bg-emerald text-white"
                    : "bg-white text-primary-secondary border border-border hover:border-primary hover:text-primary"
                }`}
              >
                {city}
              </button>
            ))}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-4">
            <div className="flex flex-wrap items-center gap-2 bg-white border border-border px-3 py-2 rounded-lg text-[13px] text-primary-secondary">
              <span className="font-medium text-primary shrink-0">Type</span>
              {(["All Types", "Serviced Apartment", "Private Residence", "Penthouse", "Garden Villa"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSelectedType(t)}
                  className={`px-2.5 py-1.5 min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    selectedType === t
                      ? "bg-charcoal text-white"
                      : "text-primary-secondary hover:text-primary hover:bg-surface-muted"
                  }`}
                >
                  {t === "All Types" ? "All" : t.replace("Serviced ", "").replace("Private ", "").replace("Garden ", "")}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 bg-white border border-border px-3 py-2 rounded-lg text-[13px] text-primary-secondary">
              <span className="font-medium text-primary shrink-0">Bedrooms</span>
              {(["any", 1, 2, 3] as const).map((b) => (
                <button
                  key={String(b)}
                  type="button"
                  onClick={() => setSelectedBedrooms(b)}
                  className={`px-2.5 py-1.5 min-h-[36px] rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    selectedBedrooms === b
                      ? "bg-charcoal text-white"
                      : "text-primary-secondary hover:text-primary hover:bg-surface-muted"
                  }`}
                >
                  {b === "any" ? "Any" : `${b}+`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSolarOnly(!solarOnly)}
              className={`inline-flex items-center gap-1.5 px-3 py-2.5 min-h-[44px] rounded-lg text-[13px] font-medium border transition-colors cursor-pointer ${
                solarOnly
                  ? "bg-sage text-[#1C3D32] border-emerald"
                  : "bg-white text-primary-secondary border-border hover:border-primary"
              }`}
              aria-pressed={solarOnly}
            >
              <Sun size={14} className={solarOnly ? "text-emerald" : "text-primary-muted"} aria-hidden="true" />
              <span>Solar backup</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 text-[13px] text-primary-muted hover:text-primary transition-colors min-h-[44px] cursor-pointer"
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            )}

            <div className="lg:ml-auto lg:hidden w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setShowMobileMap(!showMobileMap)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-charcoal text-white text-[13px] font-medium cursor-pointer"
              >
                {showMobileMap ? (
                  <>
                    <List size={14} aria-hidden="true" />
                    <span>Show list</span>
                  </>
                ) : (
                  <>
                    <Map size={14} aria-hidden="true" />
                    <span>Show map</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Results Body */}
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-14 items-start">
          {/* Left Column: Stays List */}
          <div
            className={`lg:col-span-7 space-y-8 ${
              showMobileMap ? "hidden lg:block" : "block"
            }`}
          >
            {/* Results metadata */}
            <div className="flex items-baseline justify-between border-b border-border pb-4 gap-3">
              <div className="flex items-center gap-3">
                <h2 className="text-[17px] font-medium text-primary">
                  {filteredProperties.length}{" "}
                  {filteredProperties.length === 1 ? "stay" : "stays"} available{" "}
                  {selectedCity !== "All Nigeria"
                    ? `in ${selectedCity}`
                    : initialDestination
                    ? `near ${initialDestination}`
                    : "across Nigeria"}
                </h2>
                {loading && (
                  <Loader2
                    size={16}
                    className="animate-spin text-emerald"
                    aria-label="Loading results"
                  />
                )}
              </div>
              <span className="text-[13px] text-primary-muted hidden sm:inline">
                Verified infrastructure
              </span>
            </div>

            {filteredProperties.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-10">
                {filteredProperties.map((property) => (
                  <PropertyCard
                    key={property.id}
                    property={property}
                    onHover={(id) => setHoveredPropertyId(id)}
                    isHovered={hoveredPropertyId === property.id}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-16 px-4 space-y-4 max-w-md mx-auto ile-panel" role="status">
                <h3 className="font-display text-2xl text-primary font-normal">
                  {searchError ? "Search unavailable" : "No stays match"}
                </h3>
                <p className="text-[15px] text-primary-secondary leading-relaxed">
                  {searchError ||
                    "Try adjusting dates, bedrooms, or resetting filters. We never fill empty results with demo listings."}
                </p>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="ile-btn-primary"
                  >
                    Clear all filters
                  </button>
                </div>
              </div>
            )}
            {totalPages > 1 && !loading && (
              <div className="flex items-center justify-center gap-3 pt-6">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-4 py-2 rounded-lg border border-border bg-white text-sm font-medium text-primary disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="text-sm text-primary-secondary tabular-nums">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-4 py-2 rounded-lg border border-border bg-white text-sm font-medium text-primary disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Right Column: Quiet Map */}
          <div
            className={`lg:col-span-5 ${
              showMobileMap ? "block" : "hidden lg:block"
            }`}
          >
            <MapPanel
              properties={filteredProperties}
              hoveredPropertyId={hoveredPropertyId}
              onHoverProperty={(id) => setHoveredPropertyId(id)}
              selectedCity={selectedCity === "All Nigeria" ? "Abuja" : selectedCity}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen ile-section-atmosphere flex items-center justify-center text-primary-secondary">
          Loading stays…
        </div>
      }
    >
      <SearchContent />
    </Suspense>
  )
}
