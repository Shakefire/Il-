/**
 * Durable property media URL helpers.
 * Prefer storageKey → streaming endpoint; never invent CDN URLs.
 */

import { env } from "../config/env";

const PLACEHOLDER_PATH = "/images/placeholder-property.jpg";

/**
 * Public origin for browser-relative asset paths (placeholders, local /uploads).
 */
export const getAppOrigin = (): string => {
  const raw =
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.FRONTEND_URL ||
    "https://ilestays.ng";
  return raw.replace(/\/+$/, "");
};

/**
 * API origin that serves GET /api/uploads/image (Fastify / Next rewrite).
 */
export const getApiOrigin = (): string => {
  const raw =
    process.env.PUBLIC_API_URL ||
    process.env.BACKEND_PUBLIC_URL ||
    process.env.BACKEND_URL ||
    (env.NODE_ENV === "production"
      ? "https://il-production.up.railway.app"
      : getAppOrigin());
  return raw.replace(/\/+$/, "");
};

/**
 * Extract R2/local storage key from a relative streaming URL or raw key.
 */
export const extractStorageKey = (urlOrKey: string | null | undefined): string | null => {
  if (!urlOrKey) return null;
  const trimmed = urlOrKey.trim();
  if (!trimmed) return null;
  try {
    if (trimmed.includes("key=")) {
      const qIndex = trimmed.indexOf("?");
      const query = qIndex >= 0 ? trimmed.slice(qIndex + 1) : trimmed;
      const params = new URLSearchParams(query.includes("://") ? new URL(trimmed).search : query);
      const key = params.get("key");
      if (key && !key.includes("..") && !key.startsWith("/")) return key;
    }
    if (
      !trimmed.startsWith("http") &&
      !trimmed.startsWith("/") &&
      trimmed.includes("/") &&
      !trimmed.includes(" ")
    ) {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
};

/**
 * Build the durable streaming URL for a storage key.
 */
export const streamingUrlForKey = (storageKey: string): string => {
  if (env.R2_PUBLIC_URL) {
    return `${env.R2_PUBLIC_URL.replace(/\/+$/, "")}/${storageKey.replace(/^\/+/, "")}`;
  }
  return `${getApiOrigin()}/api/uploads/image?key=${encodeURIComponent(storageKey)}`;
};

/**
 * Resolve any stored media URL / key into an absolute, fetchable URL.
 */
export const resolveMediaUrl = (
  url: string | null | undefined,
  storageKey?: string | null
): string => {
  const key = storageKey || extractStorageKey(url);
  if (key) return streamingUrlForKey(key);
  if (!url || !url.trim()) {
    return `${getAppOrigin()}${PLACEHOLDER_PATH}`;
  }
  const trimmed = url.trim();
  if (trimmed === PLACEHOLDER_PATH || trimmed.endsWith(PLACEHOLDER_PATH)) {
    return `${getAppOrigin()}${PLACEHOLDER_PATH}`;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/api/")) {
    return `${getApiOrigin()}${trimmed}`;
  }
  if (trimmed.startsWith("/")) {
    return `${getAppOrigin()}${trimmed}`;
  }
  return trimmed;
};

/**
 * Normalize an inbound image URL for DB persistence (keep relative stream path when possible).
 */
export const normalizeStoredMediaUrl = (
  url: string,
  storageKey?: string | null
): { url: string; storageKey: string | null } => {
  const key = storageKey || extractStorageKey(url);
  if (key) {
    return {
      url: `/api/uploads/image?key=${encodeURIComponent(key)}`,
      storageKey: key,
    };
  }
  return { url, storageKey: null };
};
