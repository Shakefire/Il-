import { eq, inArray, count, and, asc, desc, or, gte, lte, lt, gt, sql, isNull } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import { offsetCoordinates } from "../../lib/geocoding";
import { PROPERTY_STATUS, BOOKING_STATUS, MANUAL_BLOCK_TYPES } from "../../config/constants";
import { excludeMarketplaceFixtureHosts } from "../../lib/marketplace-fixture-sql";
import { resolveMediaUrl } from "../../lib/media-url";

export interface ThingsToKnow {
  checkInAfter: string;
  checkOutBefore: string;
  checkInMethod: string;
  maxOvernightGuests: number;
  petsAllowed: boolean;
  smokingAllowed: boolean;
  partiesAllowed: boolean;
  quietHours: string;
  customRules: string[];
  safetyAndPower: {
    hasSolarInverter: boolean;
    hasBackupGenerator: boolean;
    hasExteriorCCTV: boolean;
    hasSmokeAlarm: boolean;
    hasArmedEstateSecurity: boolean;
    powerScheduleNote: string;
  };
  cautionFeeNgn: number;
  cancellationPolicy: "FLEXIBLE_48H" | "MODERATE_5D" | "STRICT";
}

/**
 * Empty / honest defaults only. Do not invent check-in times, smart locks,
 * Solar+Inverter flags, CCTV, or caution fees when the listing has no stored data.
 */
export function defaultThingsToKnow(prop?: any): ThingsToKnow {
  const maxGuests = prop?.maxGuests ?? 2;
  const powerType = String(prop?.powerType || "").toLowerCase();
  const hasSolar =
    powerType.includes("solar") || powerType.includes("inverter")
      ? true
      : false;
  const hasGenerator = powerType.includes("gen") ? true : false;
  return {
    checkInAfter: "",
    checkOutBefore: "",
    checkInMethod: "",
    maxOvernightGuests: maxGuests,
    petsAllowed: false,
    smokingAllowed: false,
    partiesAllowed: false,
    quietHours: "",
    customRules: [],
    safetyAndPower: {
      hasSolarInverter: hasSolar,
      hasBackupGenerator: hasGenerator,
      hasExteriorCCTV: false,
      hasSmokeAlarm: false,
      hasArmedEstateSecurity: false,
      powerScheduleNote: prop?.powerDescription || "",
    },
    cautionFeeNgn: 0,
    cancellationPolicy: "FLEXIBLE_48H",
  };
}

/**
 * Enrich a raw property row with images, amenities, host, coordinates, and infrastructure.
 */
export function enrichProperty(
  prop: any,
  images: any[],
  amenities: any[],
  host: any,
  isSummary: boolean = false
) {
  const coords = offsetCoordinates(prop.latitude, prop.longitude);

  return {
    id: prop.id,
    slug: prop.slug,
    title: prop.title,
    tagline: prop.tagline,
    description: isSummary
      ? (prop.tagline || (prop.description ? prop.description.slice(0, 180) : ""))
      : prop.description,
    status: prop.status,
    propertyType: prop.propertyType,
    spaceType: prop.spaceType,
    bedrooms: prop.bedrooms,
    bathrooms: prop.bathrooms,
    beds: prop.beds,
    maxGuests: prop.maxGuests,
    pricePerNight: prop.pricePerNight,
    minimumNights: prop.minimumNights ?? 1,
    currency: prop.currency,
    city: prop.city,
    neighborhood: prop.neighborhood,
    state: prop.state,
    coverImage: resolveMediaUrl(
      prop.coverImage,
      Array.isArray(images) && images[0] ? images[0].storageKey : null
    ),
    rating: prop.rating,
    reviewCount: prop.reviewCount,
    verified: prop.verified,
    featured: prop.featured,
    powerType: prop.powerType,
    images: images.length > 0
      ? (isSummary ? images.slice(0, 5) : images).map((img: any) =>
          typeof img === "string"
            ? resolveMediaUrl(img)
            : resolveMediaUrl(img.url, img.storageKey)
        )
      : [resolveMediaUrl(prop.coverImage)],
    amenities: isSummary ? amenities.slice(0, 8) : amenities,
    coordinates: {
      lat: coords.lat,
      lng: coords.lng,
    },
    infrastructure: {
      power: prop.powerDescription,
      powerType: prop.powerType,
      internet: prop.internetDescription,
      security: prop.securityDescription,
      water: prop.waterDescription,
      parking: prop.parkingDescription,
    },
    host: host
      ? {
          name: `${host.firstName} ${host.lastName}`,
          avatar: host.avatarUrl || "/images/default-avatar.png",
        }
      : { name: "Host", avatar: "/images/default-avatar.png" },
    // Always include thingsToKnow so mobile marketplace filters (e.g. pets)
    // work on summary feeds as well as detail payloads.
    thingsToKnow: {
      ...defaultThingsToKnow(prop),
      ...(prop.thingsToKnow || prop.things_to_know || {}),
      safetyAndPower: {
        ...defaultThingsToKnow(prop).safetyAndPower,
        ...((prop.thingsToKnow?.safetyAndPower || prop.things_to_know?.safetyAndPower) || {}),
      },
      cautionFeeNgn: 0,
    },
  };
}

/**
 * Get published properties with pagination and batch-fetched relations.
 */
export async function getPublishedProperties(pagination: { limit: number; offset: number }) {
  const db = getDb();

  // Count total
  const [totalResult] = await db
    .select({ total: count(schema.properties.id) })
    .from(schema.properties)
    .leftJoin(schema.users, eq(schema.properties.hostId, schema.users.id))
    .where(
      and(
        eq(schema.properties.status, PROPERTY_STATUS.PUBLISHED),
        sql`(${schema.properties.moderationStatus} IS NULL OR ${schema.properties.moderationStatus} != 'SUSPENDED')`,
        sql`(${schema.users.status} IS NULL OR ${schema.users.status} != 'SUSPENDED')`,
        excludeMarketplaceFixtureHosts()
      )
    );

  const total = Number(totalResult?.total) || 0;

  // Fetch page of properties (select ALL fields)
  const rows = await db
    .select({
      property: schema.properties,
    })
    .from(schema.properties)
    .leftJoin(schema.users, eq(schema.properties.hostId, schema.users.id))
    .where(
      and(
        eq(schema.properties.status, PROPERTY_STATUS.PUBLISHED),
        sql`(${schema.properties.moderationStatus} IS NULL OR ${schema.properties.moderationStatus} != 'SUSPENDED')`,
        sql`(${schema.users.status} IS NULL OR ${schema.users.status} != 'SUSPENDED')`,
        excludeMarketplaceFixtureHosts()
      )
    )
    .orderBy(desc(schema.properties.createdAt))
    .limit(pagination.limit)
    .offset(pagination.offset);

  const properties = rows.map((r: any) => r.property);

  if (properties.length === 0) return { properties: [], total };

  const propertyIds = properties.map((p: any) => p.id);

  // Batch fetch images, amenities, and hosts (avoids N+1)
  const images = await db
    .select()
    .from(schema.propertyImages)
    .where(inArray(schema.propertyImages.propertyId, propertyIds))
    .orderBy(asc(schema.propertyImages.displayOrder));

  const amenities = await db
    .select()
    .from(schema.propertyAmenities)
    .where(inArray(schema.propertyAmenities.propertyId, propertyIds));

  const hostIds = Array.from(new Set(properties.map((p: any) => p.hostId)));
  const hosts = await db
    .select({
      id: schema.users.id,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      avatarUrl: schema.users.avatarUrl,
    })
    .from(schema.users)
    .where(inArray(schema.users.id, hostIds));

  // Determine active reservation status for each property
  const today = new Date().toISOString().split("T")[0];
  const reservedIds = new Set<string>();
  const temporaryHoldIds = new Set<string>();

  try {
    // Clean up cancelled/failed blocks only (absolute deadline expiry handled by expire job / booking create)
    const staleBlocks = await db
      .select({ id: schema.availabilityBlocks.id, bookingId: schema.availabilityBlocks.bookingId, status: schema.bookings.status })
      .from(schema.availabilityBlocks)
      .innerJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))
      .where(
        and(
          inArray(schema.availabilityBlocks.propertyId, propertyIds),
          or(
            eq(schema.bookings.status, "CANCELLED"),
            eq(schema.bookings.status, "FAILED")
          )
        )
      );
    for (const stale of staleBlocks) {
      await db.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, stale.id));
    }

    // Confirmed stays + manual blocks → reserved; unpaid holds → temporary (still blocks today)
    const activeBlocks = await db
      .select({
        propertyId: schema.availabilityBlocks.propertyId,
        bookingId: schema.availabilityBlocks.bookingId,
        blockType: schema.availabilityBlocks.type,
        bookingStatus: schema.bookings.status,
      })
      .from(schema.availabilityBlocks)
      .leftJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))
      .where(
        and(
          inArray(schema.availabilityBlocks.propertyId, propertyIds),
          lte(schema.availabilityBlocks.startDate, today),
          gte(schema.availabilityBlocks.endDate, today),
          or(
            isNull(schema.availabilityBlocks.bookingId),
            eq(schema.bookings.status, BOOKING_STATUS.CONFIRMED),
            eq(schema.bookings.status, BOOKING_STATUS.COMPLETED),
            eq(schema.bookings.status, BOOKING_STATUS.PAYMENT_PENDING),
            eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST)
          )
        )
      );
    for (const b of activeBlocks as any[]) {
      const isManual =
        !b.bookingId ||
        (MANUAL_BLOCK_TYPES as readonly string[]).includes(b.blockType);
      const isConfirmed =
        b.bookingStatus === BOOKING_STATUS.CONFIRMED ||
        b.bookingStatus === BOOKING_STATUS.COMPLETED;
      if (isManual || isConfirmed) reservedIds.add(b.propertyId);
      else if (
        b.bookingStatus === BOOKING_STATUS.PAYMENT_PENDING ||
        b.bookingStatus === BOOKING_STATUS.PENDING_HOST
      ) {
        temporaryHoldIds.add(b.propertyId);
      }
    }
  } catch {}

  // Map enriched properties with isReserved (confirmed) vs isTemporarilyHeld (unpaid)
  const enriched = properties.map((prop: any) => {
    const propImages = images.filter((img: any) => img.propertyId === prop.id);
    const propAmenities = amenities.filter((a: any) => a.propertyId === prop.id);
    const host = hosts.find((h: any) => h.id === prop.hostId);
    const isReserved = reservedIds.has(prop.id);
    const isTemporarilyHeld = !isReserved && temporaryHoldIds.has(prop.id);

    return {
      ...enrichProperty(prop, propImages, propAmenities, host, true),
      isReserved,
      isTemporarilyHeld,
    };
  });

  // Rank: open first, then temporary holds, then confirmed reserved
  enriched.sort((a: any, b: any) => {
    const rank = (p: any) => (p.isReserved ? 2 : p.isTemporarilyHeld ? 1 : 0);
    return rank(a) - rank(b);
  });

  return { properties: enriched, total };
}

/**
 * Get a single property by slug (or ID) with full details.
 */
export async function getPropertyBySlug(slugOrId: string, allowUnpublished = false) {
  const db = getDb();

  const matchCondition = or(
    eq(schema.properties.slug, slugOrId),
    sql`LOWER(${schema.properties.slug}) = LOWER(${slugOrId})`,
    eq(schema.properties.id, slugOrId)
  );

  const [row] = await db
    .select({
      property: schema.properties,
      hostStatus: schema.users.status,
    })
    .from(schema.properties)
    .leftJoin(schema.users, eq(schema.properties.hostId, schema.users.id))
    .where(
      allowUnpublished
        ? matchCondition
        : and(
            matchCondition,
            eq(schema.properties.status, PROPERTY_STATUS.PUBLISHED),
            sql`(${schema.properties.moderationStatus} IS NULL OR ${schema.properties.moderationStatus} != 'SUSPENDED')`,
            sql`(${schema.users.status} IS NULL OR ${schema.users.status} != 'SUSPENDED')`,
            excludeMarketplaceFixtureHosts()
          )
    )
    .limit(1);

  if (!row || !row.property) return null;
  const prop = row.property;

  const images = await db
    .select()
    .from(schema.propertyImages)
    .where(eq(schema.propertyImages.propertyId, prop.id))
    .orderBy(asc(schema.propertyImages.displayOrder));

  const amenities = await db
    .select()
    .from(schema.propertyAmenities)
    .where(eq(schema.propertyAmenities.propertyId, prop.id));

  const [hostUser] = await db
    .select({
      id: schema.users.id,
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      avatarUrl: schema.users.avatarUrl,
    })
    .from(schema.users)
    .where(eq(schema.users.id, prop.hostId))
    .limit(1);

  const [profile] = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, prop.hostId))
    .limit(1);

  // Confirmed reserved vs temporary unpaid hold (today overlap only)
  let isReserved = false;
  let isTemporarilyHeld = false;
  try {
    const today = new Date().toISOString().split("T")[0];

    const staleBlocks = await db
      .select({ id: schema.availabilityBlocks.id, bookingId: schema.availabilityBlocks.bookingId, status: schema.bookings.status })
      .from(schema.availabilityBlocks)
      .innerJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))
      .where(
        and(
          eq(schema.availabilityBlocks.propertyId, prop.id),
          or(
            eq(schema.bookings.status, "CANCELLED"),
            eq(schema.bookings.status, "FAILED")
          )
        )
      );
    for (const stale of staleBlocks) {
      await db.delete(schema.availabilityBlocks).where(eq(schema.availabilityBlocks.id, stale.id));
    }

    const activeBlocks = await db
      .select({
        bookingId: schema.availabilityBlocks.bookingId,
        blockType: schema.availabilityBlocks.type,
        bookingStatus: schema.bookings.status,
      })
      .from(schema.availabilityBlocks)
      .leftJoin(schema.bookings, eq(schema.availabilityBlocks.bookingId, schema.bookings.id))
      .where(
        and(
          eq(schema.availabilityBlocks.propertyId, prop.id),
          lte(schema.availabilityBlocks.startDate, today),
          gte(schema.availabilityBlocks.endDate, today),
          or(
            isNull(schema.availabilityBlocks.bookingId),
            eq(schema.bookings.status, BOOKING_STATUS.CONFIRMED),
            eq(schema.bookings.status, BOOKING_STATUS.COMPLETED),
            eq(schema.bookings.status, BOOKING_STATUS.PAYMENT_PENDING),
            eq(schema.bookings.status, BOOKING_STATUS.PENDING_HOST)
          )
        )
      );
    for (const b of activeBlocks) {
      const isManual =
        !b.bookingId ||
        (MANUAL_BLOCK_TYPES as readonly string[]).includes(b.blockType);
      if (
        isManual ||
        b.bookingStatus === BOOKING_STATUS.CONFIRMED ||
        b.bookingStatus === BOOKING_STATUS.COMPLETED
      ) {
        isReserved = true;
      } else if (
        b.bookingStatus === BOOKING_STATUS.PAYMENT_PENDING ||
        b.bookingStatus === BOOKING_STATUS.PENDING_HOST
      ) {
        isTemporarilyHeld = true;
      }
    }
    if (isReserved) isTemporarilyHeld = false;
  } catch {}

  const enriched = enrichProperty(prop, images, amenities, hostUser);

  return {
    ...enriched,
    isReserved,
    isTemporarilyHeld,
    host: {
      ...enriched.host,
      bio: profile?.bio || "Verified property host on Ilé.",
      responseRate: profile?.responseRate || "100%",
      responseTime: profile?.responseTime || "Within an hour",
      joinedYear: profile?.joinedYear || 2026,
    },
  };
}
