/**
 * Ilé Platform Business Constants
 * Single source of truth — never hardcode these values in modules.
 */

// ─── Currency ───
export const DEFAULT_CURRENCY = "NGN";

// ─── Pricing & Fees ───
/** Platform commission percentage (applied to booking gross) */
export const PLATFORM_COMMISSION_PCT = 8;
/** Default cleaning fee as percentage of nightly rate */
export const DEFAULT_CLEANING_FEE_PCT = 5;
/** Minimum price per night in NGN (₦5,000) */
export const MIN_PRICE_PER_NIGHT = 5_000;

// ─── Booking Rules ───
export const MIN_NIGHTS = 1;
export const MAX_NIGHTS = 90;
export const MAX_GUESTS = 20;
export const BOOKING_REFERENCE_PREFIX = "ILE";

// ─── Pagination ───
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

// ─── Search ───
/** Default search radius in kilometers */
export const DEFAULT_SEARCH_RADIUS_KM = 25;
/** Maximum search radius in kilometers */
export const MAX_SEARCH_RADIUS_KM = 100;

// ─── Security ───
/** Session token expiry in seconds (7 days) */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;
/** Bcrypt salt rounds */
export const BCRYPT_SALT_ROUNDS = 10;
/** Coordinate offset range for location privacy (±0.003 ≈ 300m) */
export const COORDINATE_OFFSET_RANGE = 0.003;

// ─── Uploads ───
/** Max upload size in bytes (15 MB) for pdf, docs, and images */
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_IMAGE_SIZE_BYTES = 15 * 1024 * 1024;
/** Allowed MIME types for images, PDFs, and documents */
export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream",
  "video/webm",
  "video/mp4",
] as const;
/** Max images per property */
export const MAX_IMAGES_PER_PROPERTY = 20;

// ─── User Roles ───
export const ROLES = {
  GUEST: "guest",
  HOST: "host",
  ADMIN: "admin",
} as const;

// ─── Property Statuses ───
export const PROPERTY_STATUS = {
  DRAFT: "DRAFT",
  PENDING_REVIEW: "PENDING_REVIEW",
  PUBLISHED: "PUBLISHED",
  REJECTED: "REJECTED",
  SUSPENDED: "SUSPENDED",
  /** Soft-deleted / archived — hidden from marketplace; financial history retained */
  ARCHIVED: "ARCHIVED",
} as const;

// ─── Booking Statuses ───
export const BOOKING_STATUS = {
  PENDING: "PENDING", // legacy
  PENDING_HOST: "PENDING_HOST",
  PAYMENT_PENDING: "PAYMENT_PENDING",
  CONFIRMED: "CONFIRMED",
  CANCELLED: "CANCELLED",
  COMPLETED: "COMPLETED",
} as const;

/** Statuses that hold inventory / block overlapping dates */
export const ACTIVE_HOLD_STATUSES = [
  BOOKING_STATUS.PENDING_HOST,
  BOOKING_STATUS.PAYMENT_PENDING,
  BOOKING_STATUS.CONFIRMED,
] as const;

/**
 * Availability block types.
 * Only RESERVATION means a payment-confirmed stay.
 * REQUEST_HOLD / PAYMENT_HOLD temporarily block purchase; they are not confirmed.
 */
export const AVAILABILITY_BLOCK_TYPE = {
  /** Guest request awaiting host (120s) — temporary inventory hold */
  REQUEST_HOLD: "REQUEST_HOLD",
  /** Host accepted; guest has 10m to pay — temporary hold, NOT confirmed */
  PAYMENT_HOLD: "PAYMENT_HOLD",
  /** Paystack-verified CONFIRMED stay only */
  RESERVATION: "RESERVATION",
  /** Host-created manual calendar block (no booking) */
  MANUAL_BLOCK: "MANUAL_BLOCK",
  /** Legacy alias still accepted when reading older rows */
  BLOCKED: "BLOCKED",
} as const;

/** Temporary (unconfirmed) hold block types */
export const TEMPORARY_HOLD_BLOCK_TYPES = [
  AVAILABILITY_BLOCK_TYPE.REQUEST_HOLD,
  AVAILABILITY_BLOCK_TYPE.PAYMENT_HOLD,
] as const;

/** Host manual blocks (current + legacy) */
export const MANUAL_BLOCK_TYPES = [
  AVAILABILITY_BLOCK_TYPE.MANUAL_BLOCK,
  AVAILABILITY_BLOCK_TYPE.BLOCKED,
] as const;

/** Host response values recorded on bookings.host_response */
export const HOST_RESPONSE = {
  ACCEPTED: "ACCEPTED",
  DECLINED: "DECLINED",
  EXPIRED: "EXPIRED",
} as const;

export const CANCELLATION_REASON = {
  HOST_DECLINED: "HOST_DECLINED",
  HOST_WINDOW_EXPIRED: "HOST_WINDOW_EXPIRED",
  PAYMENT_WINDOW_EXPIRED: "PAYMENT_WINDOW_EXPIRED",
  GUEST_CANCELLED_BEFORE_PAYMENT: "GUEST_CANCELLED_BEFORE_PAYMENT",
  GUEST_REFUND_REQUESTED_AFTER_PAYMENT: "GUEST_REFUND_REQUESTED_AFTER_PAYMENT",
  SUPERSEDED: "SUPERSEDED_BY_NEW_BOOKING_ATTEMPT",
  LATE_PAYMENT_RECONCILIATION: "LATE_PAYMENT_RECONCILIATION",
} as const;

/** Host must accept/decline within this absolute window from create */
export const HOST_RESPONSE_WINDOW_SECONDS = 120;
/** Guest must pay within this absolute window from host accept */
export const PAYMENT_WINDOW_MINUTES = 10;
/** Default host payout share of classic host earnings (1–100) */
export const DEFAULT_HOST_PAYOUT_PCT = 100;

// ─── Payment Statuses ───
export const PAYMENT_STATUS = {
  INITIALIZED: "INITIALIZED",
  PENDING: "PENDING",
  VERIFIED: "VERIFIED",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
} as const;

// ─── Nigerian Property Types ───
export { APARTMENT_TYPES as PROPERTY_TYPES, normalizeApartmentType } from "../lib/apartment-types";
export const PROPERTY_TYPES_LEGACY = [
  "Apartment",
  "House",
  "Villa",
  "Serviced Apartment",
  "Studio",
  "Hotel",
  "Guest House",
  "Penthouse",
  "Duplex",
  "Bungalow",
  "Self-Contain",
  "Mini Flat",
  "Standard Flat (2–4 bed)",
  "Shared Apt/Room",
] as const;

// ─── Space Types ───
export const SPACE_TYPES = [
  "Entire place",
  "Private room",
  "Shared room",
] as const;

// ─── Power Types (Nigerian Infrastructure) ───
export const POWER_TYPES = [
  "Solar + Inverter",
  "Dual Silent Generator",
  "24/7 Dedicated Grid + Inverter",
  "Generator + Inverter",
  "Full Solar Array",
  "Grid + Solar Hybrid",
] as const;

// ─── Amenity Categories ───
export const AMENITY_CATEGORIES = [
  "comfort",
  "connectivity",
  "kitchen",
  "safety",
  "wellness",
  "entertainment",
  "outdoor",
] as const;
