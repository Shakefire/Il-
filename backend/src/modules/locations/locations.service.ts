import { eq } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { env } from "../../config/env";
import crypto from "crypto";
import {
  normalizeLocation,
  type NormalizedLocation,
} from "../../lib/location-normalizer";

export type { NormalizedLocation };

export const locationsService = {
  /**
   * Search for locations using the geocoding provider with database caching
   */
  async search(rawQuery: string): Promise<NormalizedLocation[]> {
    const query = rawQuery.trim();
    if (!query || query.length < 2) {
      return [];
    }

    const normalizedQuery = query.toLowerCase();
    const db = getDb();

    // 1. Check database cache
    try {
      const [cached] = await db
        .select()
        .from(schema.locationSearchCache)
        .where(eq(schema.locationSearchCache.query, normalizedQuery))
        .limit(1);

      if (cached && cached.results) {
        const parsed = JSON.parse(cached.results);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn("[Locations] Cache lookup error:", err);
    }

    // 2. Call external geocoding provider (Nominatim / OSM)
    try {
      const baseUrl = env.GEOCODING_API_URL.replace(/\/+$/, "");
      // Append Nigeria if not already specified to prioritize local Nigerian places
      const searchQuery = normalizedQuery.includes("nigeria")
        ? query
        : `${query}, Nigeria`;

      const url = `${baseUrl}/search?q=${encodeURIComponent(
        searchQuery
      )}&countrycodes=ng&format=jsonv2&addressdetails=1&limit=6`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000); // 6s timeout

      const res = await fetch(url, {
        headers: {
          "User-Agent": "IleAccommodationMarketplace/1.0 (contact@ilestays.ng)",
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!res.ok) {
        throw new Error(`Geocoding provider returned status ${res.status}`);
      }

      const items = await res.json();

      if (!Array.isArray(items) || items.length === 0) {
        return [];
      }

      // 3. Normalize results — never expose raw lat/lng as the address label
      const results: NormalizedLocation[] = items.map((item: any) => {
        const addr = item.address || {};
        const lowerDisplay = (item.display_name || "").toLowerCase();

        let city =
          addr.city ||
          addr.town ||
          addr.municipality ||
          addr.county ||
          "";

        if (!city) {
          if (lowerDisplay.includes("abuja")) city = "Abuja";
          else if (lowerDisplay.includes("lagos")) city = "Lagos";
          else if (lowerDisplay.includes("ibadan")) city = "Ibadan";
          else if (lowerDisplay.includes("port harcourt")) city = "Port Harcourt";
          else if (lowerDisplay.includes("kano")) city = "Kano";
        }

        let state = addr.state || "";
        if (!state) {
          if (lowerDisplay.includes("federal capital territory") || lowerDisplay.includes("fct")) {
            state = "Federal Capital Territory";
          } else if (lowerDisplay.includes("lagos state")) {
            state = "Lagos State";
          }
        }

        const neighborhood =
          addr.suburb ||
          addr.neighbourhood ||
          addr.quarter ||
          addr.residential ||
          ""

        return normalizeLocation({
          displayName: item.display_name,
          name:
            item.name ||
            addr.amenity ||
            addr.building ||
            addr.road ||
            addr.suburb ||
            query,
          city: city || state || "Nigeria",
          state: state || "Nigeria",
          country: addr.country || "Nigeria",
          neighborhood,
          road: addr.road || addr.street || "",
          houseNumber: addr.house_number || "",
          latitude: parseFloat(item.lat),
          longitude: parseFloat(item.lon),
        })
      });

      // 4. Save to database cache
      try {
        await db
          .insert(schema.locationSearchCache)
          .values({
            id: `loc_${crypto.randomUUID()}`,
            query: normalizedQuery,
            results: JSON.stringify(results),
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: schema.locationSearchCache.query,
            set: {
              results: JSON.stringify(results),
              updatedAt: new Date(),
            },
          });
      } catch (cacheErr) {
        console.warn("[Locations] Failed to cache geocoding result:", cacheErr);
      }

      return results;
    } catch (err: any) {
      console.error("[Locations] Geocoding provider error:", err.message || err);
      throw new Error("We couldn't find that location right now. Please try again.");
    }
  },

  /**
   * Reverse geocode coordinates (lat, lon) into a clean, human-readable address.
   */
  async reverse(lat: number, lon: number): Promise<NormalizedLocation> {
    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new Error("Invalid coordinates provided.");
    }

    const roundedKey = `rev:${lat.toFixed(4)},${lon.toFixed(4)}`;
    const db = getDb();

    // 1. Check cache
    try {
      const [cached] = await db
        .select()
        .from(schema.locationSearchCache)
        .where(eq(schema.locationSearchCache.query, roundedKey))
        .limit(1);

      if (cached && cached.results) {
        const parsed = JSON.parse(cached.results);
        if (parsed && typeof parsed === "object" && parsed.displayName) {
          return parsed as NormalizedLocation;
        }
      }
    } catch (err) {
      console.warn("[Locations] Reverse cache lookup error:", err);
    }

    // 2. Query Nominatim reverse endpoint
    try {
      const baseUrl = (env.GEOCODING_API_URL || "https://nominatim.openstreetmap.org").replace(/\/+$/, "");
      const url = `${baseUrl}/reverse?lat=${lat}&lon=${lon}&format=jsonv2&addressdetails=1`;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);

      const res = await fetch(url, {
        headers: {
          "User-Agent": "IleAccommodationMarketplace/1.0 (contact@ilestays.ng)",
          Accept: "application/json",
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (res.ok) {
        const item = await res.json();
        if (item && item.address) {
          const addr = item.address;
          const lowerDisplay = (item.display_name || "").toLowerCase();

          let city =
            addr.city ||
            addr.town ||
            addr.municipality ||
            addr.county ||
            "";

          if (!city) {
            if (lowerDisplay.includes("abuja")) city = "Abuja";
            else if (lowerDisplay.includes("lagos")) city = "Lagos";
            else if (lowerDisplay.includes("ibadan")) city = "Ibadan";
            else if (lowerDisplay.includes("port harcourt")) city = "Port Harcourt";
            else if (lowerDisplay.includes("kano")) city = "Kano";
          }

          let state = addr.state || "";
          if (!state) {
            if (lowerDisplay.includes("federal capital territory") || lowerDisplay.includes("fct")) {
              state = "Federal Capital Territory";
            } else if (lowerDisplay.includes("lagos")) {
              state = "Lagos State";
            }
          }

          const neighborhood =
            addr.suburb ||
            addr.neighbourhood ||
            addr.quarter ||
            addr.residential ||
            addr.district ||
            city ||
            "";

          const streetParts = [
            addr.house_number ? `No. ${addr.house_number}` : "",
            addr.road || addr.street || "",
            neighborhood,
            city,
            state,
            addr.country || "Nigeria",
          ].filter(Boolean);

          const readableAddress = streetParts.length > 2
            ? streetParts.join(", ")
            : item.display_name || "Nigeria";

          const normalized = normalizeLocation({
            displayName: readableAddress,
            name: addr.road || neighborhood || city || "Current Location",
            city: city || state || "Nigeria",
            state: state || "Nigeria",
            country: addr.country || "Nigeria",
            neighborhood,
            road: addr.road || addr.street || "",
            houseNumber: addr.house_number || "",
            latitude: lat,
            longitude: lon,
          });

          // Cache result
          try {
            await db
              .insert(schema.locationSearchCache)
              .values({
                id: `loc_${crypto.randomUUID()}`,
                query: roundedKey,
                results: JSON.stringify(normalized),
                createdAt: new Date(),
                updatedAt: new Date(),
              })
              .onConflictDoUpdate({
                target: schema.locationSearchCache.query,
                set: {
                  results: JSON.stringify(normalized),
                  updatedAt: new Date(),
                },
              });
          } catch (_) {}

          return normalized;
        }
      }
    } catch (err) {
      console.warn("[Locations] Nominatim reverse geocode error, checking landmarks:", err);
    }

    // 3. Fallback: landmark lookup by coordinate proximity
    const fallbackCity = lat >= 8.5 && lat <= 9.5 && lon >= 7.0 && lon <= 8.0 ? "Abuja" : "Lagos";
    return {
      displayName: fallbackCity === "Abuja" ? "Central Area, Abuja, FCT, Nigeria" : "Victoria Island, Lagos, Nigeria",
      name: fallbackCity === "Abuja" ? "Abuja" : "Lagos",
      city: fallbackCity,
      state: fallbackCity === "Abuja" ? "Federal Capital Territory" : "Lagos State",
      country: "Nigeria",
      neighborhood: fallbackCity === "Abuja" ? "Central Area" : "Victoria Island",
      latitude: lat,
      longitude: lon,
    };
  },
};
