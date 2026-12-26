import { MetadataRoute } from "next";

const BASE = "https://ilestays.ng";

/**
 * Build-safe sitemap: avoid importing the DB client during `next build`
 * prerender (previously logged ERR_INVALID_ARG_TYPE when path/db args
 * were undefined under empty DATABASE_URL). Dynamic listings are appended
 * only when a runtime DB is available.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: BASE, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${BASE}/search`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/become-a-host`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/host`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  const isBuild =
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.NEXT_PHASE === "phase-export";
  if (isBuild || !process.env.DATABASE_URL) {
    return staticRoutes;
  }

  let propertyRoutes: MetadataRoute.Sitemap = [];
  try {
    const { getPublishedProperties } = await import(
      "@/../backend/src/modules/properties/properties.service"
    );
    const result = await getPublishedProperties({ limit: 200, offset: 0 });
    if (result?.properties?.length) {
      propertyRoutes = result.properties
        .map((p: { slug?: string; id: string; updatedAt?: string | Date }) => {
          const segment = String(p?.slug || p?.id || "").trim()
          if (!segment) return null
          const raw = p.updatedAt ? new Date(p.updatedAt) : now
          const lastModified =
            raw instanceof Date && !Number.isNaN(raw.getTime()) ? raw : now
          return {
            url: `${BASE}/stay/${encodeURIComponent(segment)}`,
            lastModified,
            changeFrequency: "weekly" as const,
            priority: 0.8,
          }
        })
        .filter(Boolean) as MetadataRoute.Sitemap
    }
  } catch {
    // fall through with static routes only
  }

  return [...staticRoutes, ...propertyRoutes];
}
