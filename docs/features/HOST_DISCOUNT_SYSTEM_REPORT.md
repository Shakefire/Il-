# Host Discount System — Consolidated Report

**Status:** Implemented locally (Phases 0–9); **not** production-ready without ops migrate + E2E  
**Date:** 2026-11-29  
**Authority:** Product decisions LOCKED in task brief; finance LOCKED in `docs/finance/FINANCIAL_IMPLEMENTATION_SPEC.md`  
**Non-goals:** No production migrate/deploy; no financial architecture redesign; no refund/payout timing changes; no commit unless asked.

---

## 1. Codebase audit (Phase 0)

### 1.1 Exact touchpoints (verified paths)

| Area | Exact paths |
|:---|:---|
| **1. Property / listing management** | `backend/src/modules/hosts/hosts.service.ts` (`createProperty`, `updateProperty`, publish/archive); `backend/src/modules/hosts/hosts.routes.ts` (`/api/host/properties*`); `backend/src/modules/properties/properties.service.ts` + `properties.routes.ts`; web host UI `src/app/host/dashboard/page.tsx` (Edit Listing modal); Flutter `apps/mobile/lib/features/host/host_property_editor_screen.dart`, `host_properties_screen.dart` |
| **2. Pricing & nightly rates** | `backend/src/modules/pricing/pricing.service.ts` (`calculateFromHostBase`, `calculateFromGuestPrice`, `resolveStayPricing`, `calculatePaystackFee`, `resolveChargeableTotal`); property columns `pricePerNight`, `hostBasePrice` in `backend/src/db/schema/properties.ts`; host sets `hostBasePrice`, guest list price = `round(hostBase × 1.10)` in `src/app/become-a-host/page.tsx` / host dashboard edit |
| **3. Guest search & property details** | `backend/src/modules/search/search.service.ts` + `search.routes.ts`; web `src/app/search/page.tsx`, `src/components/PropertyCard.tsx`, `src/app/stay/[slug]/StayDetailClient.tsx`; Flutter search/reserve via `apps/mobile/lib/core/api/ile_api.dart` |
| **4. Availability & date selection** | Table `availability_blocks` in `backend/src/db/schema/properties.ts`; conflict checks in `bookings.service.ts` `createBooking` / `checkAvailability`; host CRUD `hosts.service.ts` block/unblock; routes `GET/POST/DELETE /api/host/properties/:id/availability*`; public `GET /api/bookings/availability` |
| **5. Booking creation & price snapshots** | `bookings.service.ts` `createBooking` (~L108–397): server `resolveStayPricing` → snapshots `nightlyPrice`, `accommodationSubtotal`, `hostCommissionPct/Amount`, `paystackFeeAmount`, `hostNetAmount`, `hostPayoutPct`, `totalAmount`, `feeGrossupDisabled`, `cancellationPolicySnapshot`; schema `backend/src/db/schema/bookings.ts` |
| **6. Paystack init/verify/webhooks** | `backend/src/modules/payments/payments.service.ts` (`initializeBookingPayment`, verify, webhook/`processSuccessfulPayment`); `paystack-fee.util.ts`; routes `payments.routes.ts` |
| **7. Commission** | Embedded markup in `pricing.service.ts`; rate from `platform_settings.defaultHostCommissionPct` (`backend/src/db/schema/settings.ts`); snapshotted on booking; revenue recognition at check-in via `ledger.service.ts` → **4010** |
| **8. Host earnings / payout eligibility** | `finance.service.ts` (`evaluateSettlementEligibility`, wallet projection); check-in + `payoutHoldHours` (default 24); `hosts.service.ts` wallet/payouts; freeze via FREEZE-1 paths in refund/cancel |
| **9. Refunds REF-A/B/C & cancellation** | `refund-calculator.service.ts` (`buildSnapshotFromBooking`, `calculateRefundAmount`); `admin-refund.service.ts`; `refund-funding.service.ts`; `host-recovery.service.ts`; guest cancel in `bookings.service.ts`; policy from `cancellationPolicySnapshot` |
| **10. Admin financial reporting** | `admin.routes.ts` `/api/admin/finance/reports/:type` (collections, payouts, refunds, settlements); admin UI `src/app/admin/page.tsx` |
| **11. Notifications** | `notifications.service.ts` (email builders already accept optional `discount`); `lifecycle-notify.ts`, `orchestrator.ts`, `routing-matrix.ts`; FCM/web-push |
| **12. Flutter host/guest** | Host: `apps/mobile/lib/features/host/*`; Guest pricing display: `apps/mobile/lib/core/pricing/guest_price_estimate.dart`, `features/property/reserve_screen.dart`; API client `ile_api.dart` |
| **13. Existing tests & invariants** | `tests/phase1-financial-engine.test.ts`, `phase2-finance-*.test.ts`, `f1-f2-finance-engine.test.ts`, `phase9-cancellation-refund.test.ts`, `payment-confirmed-reservation.test.ts`, `flutter-host-api-parity.test.ts`, `apps/mobile/test/core/finance_parity_test.dart` |

### 1.2 Direct answers to audit questions

| Question | Answer |
|:---|:---|
| **Listing price stored once vs by type?** | **Two fields per property:** `properties.host_base_price` (host earn-per-night intent) and `properties.price_per_night` (guest-facing nightly, typically `round(hostBase × (1+commission))`). Not per room type / season table. |
| **Uniform nightly vs date-varying?** | **Uniform nightly only** today. No calendar rate schedule. Discounts will be the first date-scoped price modifier. |
| **Availability mechanism?** | `availability_blocks` rows (`RESERVATION`, `REQUEST_HOLD`, host `MANUAL`/`BLOCK`, etc.) with half-open date overlap `start < checkOut AND end > checkIn`. Soft holds expire by absolute deadlines. |
| **Authoritative booking price location?** | **Backend only** at `createBooking` via `resolveStayPricing`. Client amounts are not trusted for charge. |
| **Guest totals on FE and BE?** | FE shows estimates from `pricePerNight × nights` (+ optional Paystack estimate). BE recomputes and persists. Mobile mirrors estimate in `GuestPriceEstimate` — **not** charge authority. |
| **Prices persisted before payment?** | **Yes.** Snapshot written at booking create (`PENDING_HOST`), before accept and before Paystack init. |
| **Snapshot fields at booking create?** | `nightlyPrice`, `accommodationSubtotal`, `hostCommissionPct`, `hostCommissionAmount`, `paystackFeeAmount`, `hostNetAmount`, `hostPayoutPct`, `totalAmount`, `serviceFee`, `cleaningFee=0`, `feeGrossupDisabled`, `cancellationPolicySnapshot`, currency NGN. |
| **Commission uses original host-set price?** | **Yes today:** `hostEarnings = hostBase × nights`; `platformCommission = accommodationSubtotal − hostEarnings` with guest subtotal from host-base markup. See §2 for discount reconciliation. |
| **Paystack amount derivation/verification?** | Init: merchandise (`accommodationSubtotal`) × 100 kobo when fee gross-up disabled; else legacy `totalAmount`. Verify/webhook associate paid amount; fees from gateway when F1 path enabled. |
| **Booking fields used by refunds?** | `buildSnapshotFromBooking`: `hostNetAmount`→A, `hostCommissionAmount`→I, `accommodationSubtotal`→M, `paystackFeeAmount`→F, `totalAmount`→G; plus `cancellationPolicySnapshot` for REF-C. |
| **Existing promo/coupon structures?** | **None.** Zero promo/discount tables/routes. Email builder has unused optional `discount` display field only. |
| **Mobile same pricing endpoint as web?** | **Same booking create API** (`/api/bookings`). Mobile estimate is local mirror of nightly×nights; no independent charge engine. Search/property payloads share backend property `pricePerNight`. |

### 1.3 Finance docs read

- `docs/finance/FINANCIAL_IMPLEMENTATION_SPEC.md` (LOCKED F0 + F1–F4 notes)
- `docs/finance/README.md` (two-tier pricing, CoA, journal events)
- Supporting: `F0.5_F4_IMPLEMENTATION_REPORT.md`, refund evidence under `docs/finance/evidence/`

---

## 2. Architecture impact & financial reconciliation (Phase 1) — CRITICAL

### 2.1 Naming bridge (product brief vs finance SPEC)

| Product brief | Finance SPEC | Booking column |
|:---|:---|:---|
| B = original accommodation (guest merchandise before discount) | M_original = A + I | Pre-discount `accommodationSubtotal` |
| D = discount amount | Host-funded reduction of merchandise | New snapshot `discountAmount` |
| A = B − D (discounted accommodation guest pays) | M' = merchandise charged | Post-discount `accommodationSubtotal` |
| (finance) A = host share | `hostNetAmount` | Post-discount host entitlement |
| (finance) I = Ilé fees | `hostCommissionAmount` | **Unchanged vs pre-discount** under locked rule below |
| (finance) G / F | Gross / Paystack fee | Unchanged REF engine inputs from snapshots |

### 2.2 Commission basis — reconciled decision (LOCKED for this feature)

**Decision: Commission is calculated on the original host-set price (pre-discount). The host funds 100% of D from host entitlement.**

Proof against locked model:

1. Pre-discount (unchanged formulas):  
   `M = round(hostBase × nights × (1+r))`, `A_host = hostBase × nights`, `I = M − A_host`.
2. Apply discount to **guest merchandise only**: `D` per brief (percentage or fixed/night + optional cap); `M' = M − D`.
3. Host-funded split: `A_host' = A_host − D` (floor at 0), `I' = I`.  
   Balance: `A_host' + I' = M − D = M'` ✓
4. Paystack initialize / guest merchandise = `M'` (`accommodationSubtotal` after discount).
5. REF-A/B/C continue to read **immutable post-discount snapshots** (`A_host'`, `I'`, `M'`, `F`, `G`) — no reconstruction from live promo rows.
6. Check-in journal unchanged in shape: DR 2010 `M'` / CR 2020 `A_host'` / CR 4010 `I'`.
7. No new ledger accounts, no guest wallet, no mutable host balance, no discount contra-revenue account.

**Why not “commission on discounted merchandise”?**  
That would silently shrink `I` when hosts discount and would change the locked “commission on host-set price” product economics without a SPEC amendment. The brief explicitly required reconciling this before coding — host-funded + host-set commission basis is the consistent reading.

**Guard:** If `D > A_host`, clamp `D` so `A_host' ≥ 0` and adjust `M'` accordingly (never negative host entitlement; never charge guest less than remaining `I` alone without product override — clamp discount to `min(computed D, A_host)` so platform commission is never funded by a host promo).

### 2.3 What does NOT change

- REF-A/B/C formulas, funding waterfall, FREEZE-1, HOLD-1, 1040 rules  
- Payout timing / settlement eligibility gates  
- Embedded commission **rate** model  
- Historical bookings  
- Client-trusted money  

### 2.4 Accounting representation for host-funded discounts

| Layer | Representation |
|:---|:---|
| **Operational** | Promo row on `property_promotions`; applied at quote/book time only |
| **Booking** | Immutable discount snapshot columns + JSON detail (promo id/name/type/value/cap/min nights/calc version/timestamp) |
| **Ledger** | No separate discount journal. Guest pays `M'`; recognition splits `M'` into host payable + commission as snapshotted. Economic “cost” of promo is lower host entitlement vs undiscounted counterfactual (audit fields only). |
| **Reports** | Surface snapshot discount fields; do not rewrite history |

### 2.5 SPEC vs code notes (pre-existing; not blockers for promos)

- F0.5/F1 fee gross-up removal is already partially implemented (`isFeeGrossupDisabled` / `feeGrossupDisabled`). Promos use merchandise = discounted `accommodationSubtotal` consistent with FEE-1.  
- No discrepancy that blocks host-discount calc under the decision in §2.2.

---

## 3. Database / migration

**Additive migration:** `backend/src/db/migrations/0014_host_promotions.sql`  
**Journal entry:** `backend/src/db/migrations/meta/_journal.json` (tag `0014_host_promotions`)  
**Drizzle schema:** `backend/src/db/schema/promotions.ts` + booking snapshot columns in `bookings.ts`  
**Local seed ensure:** `backend/src/db/seed.ts` CREATE + ALTER IF NOT EXISTS for promotions + booking discount columns  

**Table `property_promotions`:** id, property_id, host_id, name, discount_type (`PERCENTAGE`|`FIXED_PER_NIGHT`), discount_value, max_discount_amount?, minimum_nights?, start_date/end_date (inclusive YYYY-MM-DD), status (`ACTIVE`|`PAUSED`|`DELETED`), created_at (**immutable for win-order**), updated_at. Indexes on property+status, property+dates, host, created_at.

**Booking snapshot columns:** original_accommodation_subtotal, discount_amount, promotion_id/name/type/value/cap/min_nights, discount_calc_version, discount_applied_at, discount_snapshot_json.

**Production migrate:** **NOT executed.** Apply only with explicit ops authorization.

---

## 4. API contracts + authz

| Method | Path | Auth | Notes |
|:---|:---|:---|:---|
| GET | `/api/host/properties/:id/promotions` | Host owner | List non-deleted + derived lifecycle |
| POST | `/api/host/properties/:id/promotions` | Host owner | Create ACTIVE |
| PUT | `/api/host/properties/:id/promotions/:promoId` | Host owner | Edit fields; **created_at unchanged** |
| POST | `.../pause` / `.../resume` | Host owner | Status PAUSED/ACTIVE |
| DELETE | `.../:promoId` | Host owner | Soft DELETED |
| POST | `.../promotions/preview` | Host owner | Preview draft or existing vs dates |
| GET | `/api/bookings/quote?propertyId&checkIn&checkOut&guestCount?` | Public | Same engine as create |
| POST | `/api/bookings` | Guest/session | Applies promo; `clientSubmittedTotal` → 409 `PRICE_CHANGED` on mismatch |
| GET | `/api/admin/properties/:id/promotions` | Admin | Inspect only (no new edit perms) |

Authz: host routes require session + property.hostId match. Admin inspect is read-only.

---

## 5. UI map (web + Flutter)

| Surface | Path / entry |
|:---|:---|
| **Host web** | Dashboard property card → **Discounts** → `PropertyDiscountsPanel` (`src/components/host/PropertyDiscountsPanel.tsx`) — list/create/edit/pause/resume/delete + preview |
| **Guest web** | Stay `BookingPanel` + `BookingModal` — quote API, discount lines, `clientSubmittedTotal` on create |
| **Flutter host** | Properties ⋮ → **Discounts** → `HostDiscountsScreen` |
| **Flutter guest** | `reserve_screen.dart` — `quoteStay` + merchandise on create |
| **Admin** | `GET /api/admin/properties/:id/promotions` (API inspect; booking snapshots already on booking rows) |
| **Notifications** | `bookingInitiatedEmail` shows stay discount when `discountAmount > 0` |

Promo date ranges are **not** availability blocks; date picker unavailability unchanged.

---

## 6. Financial reconciliation proof

See §2. Unit proofs in `tests/host-discount-pricing.test.ts`:

- Eligibility: 11–14 Dec ✓; 8–12 / 19–22 / 2n min-nights ✗  
- Fixed: 200k − 15k cap → D=15k, A=185k  
- Host-funded: `I` unchanged; `M' = A' + I`; clamp D ≤ hostNet  
- Latest `created_at` wins (no stack)  
- REF-A uses post-discount snapshot merchandise  

**Ledger:** no new accounts; payment/check-in journals use post-discount `accommodationSubtotal` / `hostNetAmount` / `hostCommissionAmount` snapshots. REF-A/B/C unchanged.

---

## 7. Implementation record (files changed)

**Backend:**  
`schema/promotions.ts`, `schema/bookings.ts`, `schema/index.ts`, `migrations/0014_host_promotions.sql`, `migrations/meta/_journal.json`, `seed.ts`, `pricing/discount-pricing.service.ts`, `promotions/promotions.service.ts`, `promotions/promotions.routes.ts`, `hosts/hosts.routes.ts`, `bookings/bookings.service.ts`, `bookings/bookings.routes.ts`, `admin/admin.routes.ts`, `notifications/notifications.service.ts`

**Web:**  
`src/components/host/PropertyDiscountsPanel.tsx`, `src/app/host/dashboard/page.tsx`, `src/lib/api.ts`, `src/components/BookingPanel.tsx`, `src/components/BookingModal.tsx`

**Flutter:**  
`apps/mobile/lib/core/api/ile_api.dart`, `features/host/host_discounts_screen.dart`, `features/host/host_properties_screen.dart`, `features/property/reserve_screen.dart`

**Tests / docs:**  
`tests/host-discount-pricing.test.ts`, `docs/features/HOST_DISCOUNT_SYSTEM_REPORT.md`

---

## 8. Test commands + results

```bash
node --import tsx --test tests/host-discount-pricing.test.ts
```

**Result (2026-11-29):** 10/10 pass (eligibility, money formulas, win-order, REF-A snapshot).  

Existing finance suites not exhaustively re-run in this pass (per “focused then relevant — not excessive”). Recommend before merge: `tests/phase1-financial-engine.test.ts`, `tests/f1-f2-finance-engine.test.ts`, `tests/phase9-cancellation-refund.test.ts` after local schema ensure.

**Limitation:** Local unit tests ≠ production readiness. Migration not applied to production. End-to-end Paystack + promo path not live-exercised here.

---

## 9. Outstanding decisions / risks

| Item | Status |
|:---|:---|
| Commission on host-set (host absorbs D) vs proportional shrink of I | **Resolved** — host absorbs (§2.2) |
| Search cards without dates | Show list price; discounted quote only when stay dates known |
| Promo ≠ availability | Promo windows never create `availability_blocks` |
| Production migration | **Not run** — local/additive only |
| Production readiness | **Not claimed** from local tests alone |
| Search result cards with dates in query | Optional: batch quote — not required for MVP; stay detail/quote is authoritative |
| PGlite/local DB without seed migrate | Run seed ensure or apply `0014_host_promotions.sql` before integration tests |
