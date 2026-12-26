import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractStorageKey,
  normalizeStoredMediaUrl,
  resolveMediaUrl,
} from "../backend/src/lib/media-url";

describe("media URL resolution", () => {
  it("extracts storage key from relative and absolute stream URLs", () => {
    const key = "ilestays.ng/properties/p1/abc.jpg";
    assert.equal(
      extractStorageKey(`/api/uploads/image?key=${encodeURIComponent(key)}`),
      key
    );
    assert.equal(
      extractStorageKey(
        `https://il-production.up.railway.app/api/uploads/image?key=${encodeURIComponent(key)}`
      ),
      key
    );
  });

  it("normalizes stored media to stream path + storageKey", () => {
    const key = "ilestays.ng/properties/p1/abc.jpg";
    const normalized = normalizeStoredMediaUrl(
      `https://example.com/api/uploads/image?key=${encodeURIComponent(key)}`
    );
    assert.equal(normalized.storageKey, key);
    assert.equal(
      normalized.url,
      `/api/uploads/image?key=${encodeURIComponent(key)}`
    );
  });

  it("resolveMediaUrl prefers storageKey and never returns empty", () => {
    const key = "ilestays.ng/properties/p1/abc.jpg";
    const resolved = resolveMediaUrl("/images/placeholder-property.jpg", key);
    assert.ok(resolved.includes(encodeURIComponent(key)) || resolved.includes(key));
    const placeholder = resolveMediaUrl("");
    assert.ok(placeholder.includes("placeholder-property"));
  });
});
