-- Listing UX: check-in/out times, booking time snapshots, media state, unit compatibility.
-- Additive only. Do NOT drop/overwrite production data.
-- Legacy property_type values are NOT silently remapped here — application layer maps on write/read.

ALTER TABLE properties
  ADD COLUMN IF NOT EXISTS check_in_time VARCHAR(20),
  ADD COLUMN IF NOT EXISTS check_out_time VARCHAR(20);

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS check_in_time_snapshot VARCHAR(20),
  ADD COLUMN IF NOT EXISTS check_out_time_snapshot VARCHAR(20),
  ADD COLUMN IF NOT EXISTS property_type_snapshot VARCHAR(50);

ALTER TABLE property_images
  ADD COLUMN IF NOT EXISTS media_type VARCHAR(20) NOT NULL DEFAULT 'image',
  ADD COLUMN IF NOT EXISTS upload_status VARCHAR(30) NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS thumb_url TEXT,
  ADD COLUMN IF NOT EXISTS poster_url TEXT,
  ADD COLUMN IF NOT EXISTS width_px INTEGER,
  ADD COLUMN IF NOT EXISTS height_px INTEGER,
  ADD COLUMN IF NOT EXISTS byte_size INTEGER;

-- unit_number already exists on property_private_details (nullable for legacy).
-- Index for host listing filters by apartment type.
CREATE INDEX IF NOT EXISTS properties_property_type_idx
  ON properties (property_type);

CREATE INDEX IF NOT EXISTS property_images_property_status_idx
  ON property_images (property_id, upload_status, display_order);
