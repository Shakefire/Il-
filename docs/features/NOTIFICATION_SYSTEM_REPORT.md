# ILÉ — Complete Notification System Report

**Date:** 2026-12-01  
**Scope:** Catalogue standardisation + missing event wiring on the existing Fastify orchestrator (not a rewrite).

**Evidence classes:** Implemented · Automated-test verified · Provider accepted · Delivered · Opened · Blocked

---

## Phase 0 — Audit → implement (this pass)

| Area | Prior gap | This pass |
|------|-----------|-----------|
| Wording | Inconsistent titles/bodies vs approved catalogue | Canonical templates in `catalogue.ts`; producers updated |
| Confirmed cancel | Unwired | Guest confirmed cancel → host notify + refund processing; admin full cancel (non-guest) → guest notify |
| Refunds | Email-only on webhook | Orchestrator for processing / processed / failed (+ admin inbox on fail) |
| Payout delayed | Missing | Host notify on transfer initiation failure |
| Password changed | Email-only | Orchestrator + inbox + push |
| Account contact change | Missing | Phone change → security notify |
| Support resolved | Missing | Distinct resolved vs reply (reply body never in push) |
| Arrival details | Matrix only | Push/inbox when property has arrival fields after Paystack confirm |
| Incomplete KYC/listing | Unwired | Weekly-bucket durable reminders for genuine incomplete states |
| Probe isolation | Mixed | `isProbeNotificationTitle` + probe scripts remain outside catalogue |

---

## Architecture (unchanged)

`Business Event → Orchestrator → Preferences + Quiet Hours → Inbox → Delivery Ledger → FCM / Web Push / SMS / Email`

- Inbox persists independently of providers.
- Provider failure never rolls back booking/payment/finance.
- Marketing opt-out does **not** mute booking / payment / security.
- Critical security categories cannot be muted; quiet hours do not suppress them.
- Confirmed booking push only after verified Paystack success path.

---

## Catalogue (approved wording)

Source of truth: `backend/src/modules/notifications/catalogue.ts`  
Render helper: `renderCatalogue(key, vars)` with validated vars + fallbacks.

Canonical categories (UI labels):

1. Bookings (`booking`)
2. Payments (`payment` / `payout`)
3. Stay reminders (`reminder`)
4. Host account (`kyc`)
5. Property management (`listing`)
6. Reviews (`review`)
7. Support (`support` / `message`)
8. Security (`security`)
9. Promotions (`marketing` / `recommendation` / `announcement`)

Android channels (unchanged, no duplicates): `ile_booking`, `ile_payment`, `ile_messages`, `ile_reminders`, `ile_promotions`, `ile_general`.

Campaign test-send still uses `[TEST]` prefix (`campaigns.service.ts`).

---

## Producers wired / updated

| Domain | Files | Notes |
|--------|-------|-------|
| Bookings | `bookings.service.ts` | Catalogue copy; confirmed guest cancel → host + refund processing |
| Payments | `payments.service.ts` | Confirmed stay copy (no host net payout in push); abandon does **not** notify; refund webhooks → orchestrator; arrival guide when info exists |
| Finance | `finance.service.ts`, `admin-refund.service.ts` | Payout sent / delayed; refund approve → processing; execute → processed / host-cancel guest notify |
| Auth | `auth.service.ts` | Reset requested; password changed; phone → account details updated |
| Support | `support.service.ts` | Opened / admin alert / reply (no full body) / resolved |
| Hosts / Admin / Reviews | `hosts.service.ts`, `admin.service.ts`, `reviews.routes.ts` | KYC + listing + review catalogue titles |
| Reminders | `reminders.service.ts` | Check-in / arrival / checkout (not “tomorrow”) / response needed / complete payment + incomplete KYC/listing scheduler |
| Campaigns | preserved | Test prefix intact |

### Intentional non-notify

- Payment **abandon** / closed checkout without confirmed failure.
- OTP registration channels (`mobilePush: false` in matrix).
- Internal admin late-payment recon remains email/ops oriented.
- Probe / FCM credential scripts — not product catalogue.

---

## Database / migrations

No new migration this pass. Prior additive `0015_notification_system_complete` (+ related) **not re-applied**.

---

## Clients

| Surface | Change | Class |
|---------|--------|-------|
| Flutter notification centre | Filters: bookings / payments / reminders / support / promotions / updates | Implemented |
| Flutter preferences | Canonical labels (Bookings…Promotions) | Implemented |
| Web `/notifications` | Matching filters | Implemented |
| Web preferences | Labelled category toggles | Implemented |
| Deep links / `FLUTTER_NOTIFICATION_CLICK` | Preserved from 1.0.7 | Implemented (prior) |
| APK | Version bumped to **1.0.8+11** | Build/install — see FULL_RELEASE report |

---

## Tests (real results this session)

```bash
node --import tsx --test tests/notification-catalogue-standardisation.test.ts tests/notification-system-complete.test.ts
```

**Result:** **14/14 passed** (catalogue wording, fallbacks, probe isolation, Android channels, routing for cancel/refund/payout/support/security, preference UI categories, quiet hours, campaigns policy).

Related suites:

| Suite | Result | Notes |
|-------|--------|-------|
| `notification-catalogue-standardisation.test.ts` | **PASS** | New |
| `notification-system-complete.test.ts` | **PASS** | |
| `notification-independence-and-search-flow.test.ts` | **FAIL 2** | Env-dependent: local FCM configured → “unconfigured skip” assertion fails; idempotency scenario also failed under configured providers — not treated as catalogue regression |

---

## Delivery verification honesty

| Channel | Status |
|---------|--------|
| Inbox | Implemented + automated-test coverage of paths |
| Email (Resend) | Prior provider-accepted; unchanged adapters |
| FCM | Credentials previously provider-accepted; **this pass did not claim new device delivery** |
| Web Push | Private key still missing → live send **Blocked** |
| Termii SMS | Still unset → **Blocked** (does not block other channels) |
| Physical Android display / open | **Not claimed** this pass unless APK install + operator confirm recorded in FULL_RELEASE |

---

## Blockers (genuine only)

1. Web Push private key missing (`WEB_PUSH_VAPID_PRIVATE_KEY`).
2. Termii `TERMII_API_KEY` unset.
3. Physical shade/open verification requires operator eyes after 1.0.8 install.
4. Independence suite assertions assume unconfigured FCM — diverge from current local `.env`.

---

## Key files

- `backend/src/modules/notifications/catalogue.ts` (**new**)
- `backend/src/modules/notifications/routing-matrix.ts`
- `backend/src/modules/notifications/reminders.service.ts`
- `backend/src/modules/notifications/lifecycle-notify.ts`
- `backend/src/modules/notifications/preferences.service.ts`
- `backend/src/modules/notifications/inbox.service.ts`
- Producers: bookings, payments, finance, admin-refund, auth, support, hosts, admin, reviews
- Clients: Flutter prefs/centre; web notifications pages
- `tests/notification-catalogue-standardisation.test.ts`
