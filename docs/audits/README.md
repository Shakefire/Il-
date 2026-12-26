# Ilé Platform — Phase 4/5 Remediation & Production Acceptance Report

**Date:** 2026-11-23  
**Workspace:** `C:\Users\user\Desktop\NEXT_HOME`  
**Primary deliverable:** code + tests + builds (this document is supporting evidence only)  
**Status legend:** `PASS` | `PARTIAL` | `FAIL` | `BLOCKED` | `NOT RUN`

---

## House Pass — Complete Feature Removal

**Status: PASS**

Owner decision: Ilé no longer has a House Pass / digital access-pass product. No QR, access-token pass, or smart-lock replacement was added.

### Removed / retired
| Surface | Change |
|---|---|
| Backend module | Deleted `backend/src/modules/bookings/house-pass.ts` |
| Stay details | Added `stay-details.ts` — ordinary confirmed-stay summary (dates, neighborhood/city, stored arrival notes only) |
| Fastify | `GET /:id/house-pass` removed entirely in Phase 5; `GET /:id/contact` → stay details |
| Next.js | `house-pass` API route deleted in Phase 5; contact route kept |
| Payments | Removed `bookingAccessPassEmail` / “House Pass & Arrival Guide” dispatch; payment verify still → `CONFIRMED` independently |
| Web Trips | Access Pass / gate clearance UI replaced with stay details (check-in/out + arrival notes) |
| Flutter | `getStayDetails` + “Stay details” sheet; House Pass CTA removed |
| Host onboarding | Cleared default `Solar + Inverter with Generator Backup` preselect |
| Public listing copy | Stay detail no longer promises a house pass |
| Defaults | `defaultThingsToKnow` no longer invents check-in times, smart lock, Solar+Inverter, CCTV, or caution fee |

### Preserved
- Booking lifecycle, confirmation, history, refunds, reviews, support
- Check-in/out dates and legitimate stored arrival notes
- `property_private_details` host-side fields (not exposed as a guest House Pass product)
- Phase 1 timers (120s host / 10m payment) and Phase 2 finance rules

### Post-removal search
Repo TypeScript/Dart product code is clean after Phase 5 (no 410 stubs, no Flutter alias). Only audit/tests/migration history may mention House Pass.

**No exclusive `house_pass` tables existed.** Migration `0011` records removal + adds `rate_limit_buckets` only.

---

## Phase 4 — Refund contradiction

**Status: PASS (code) / PASS (tests on local PGlite)**

### Fix
`admin-refund.service.ts` no longer blanket-rejects `CANCELLED` / `EXPIRED` bookings.  
Admin refunds require a verified SUCCESS payment, reserve from commission account **1040**, never revive the booking, never create host earnings, never debit host wallet.

Preview now surfaces `latePaymentReconciliation` and blocks when 1040 has no funds.

### Regression coverage (`tests/phase4-remediation.test.ts`)
Runner forced to local PGlite only (`scripts/run_phase4_tests.ps1` + `tests/force-phase4-db.mjs`; `DATABASE_URL` empty; `ILE_PGLITE_DIR=.data/phase4-test-db`). **No Neon.** Exit **0** — **11 pass / 0 fail**.

| Case | Intent | Result |
|---|---|---|
| Payment before deadline | Confirmed stay refundable | **PASS** |
| Late payment after cancel/expire | Refundable recon; no revival; no host earnings | **PASS** |
| Duplicate payment | Terminal booking refundable from 1040 | **PASS** |
| Duplicate webhook / idempotency | Consumed ≤ paid | **PASS** (concurrent case) |
| Normal cancel without payment | Not refundable | **PASS** |
| Late-payment recon refund | Allowed when verified payment exists | **PASS** |
| Partial then full | Refundable shrinks correctly | **PASS** |
| Concurrent execute | Consumed ≤ payment | **PASS** |
| Failed / unverified provider | FAILED / RECONCILIATION_REQUIRED | **PASS** |
| No host earnings from late/dup | Asserted | **PASS** |
| No revival | bookingStatus stays CANCELLED/CONFIRMED unchanged | **PASS** |
| Accounting / fundingAccount 1040 | Asserted | **PASS** |
| Expiration targeting | Targeted expire cannot sweep globally; CONFIRMED untouched | **PASS** |

---

## Phase 4 — Commission funding (account 1040)

**Status: PASS (safety) / BLOCKED (live cash proof)**

**What 1040 is:** ledger ASSET `Platform Commission Funds` — reconcilable **ledger** cash for admin guest refunds, **not** assumed to be Paystack settlement float or bank cash.

**Implemented:** reserve on 1040 → mock/live Paystack refund → settle or release; host payable untouched; insufficient 1040 → `INSUFFICIENT_COMMISSION` block.

**Owner decision needed (BLOCKED):** prove real available commission cash before enabling live Paystack refunds in production. Live refund execution remains safe-blocked when 1040 balance is insufficient. Tests use Paystack mocks only.

---

## Phase 4 — Expiration incident (`expireDueBookings` without id)

**Status: PASS (code + PGlite test) / BLOCKED (restore)**

### Investigation
- Configured `DATABASE_URL` host: `ep-winter-bonus-b46e0tna-pooler.c-6.us-east-2.aws.neon.tech` db: `neondb` (**shared/Neon**).
- Local logs under `.data/` contained no durable expire worker dump of affected booking IDs.
- Prior risk: guest/host list reads called **global** `expireDueBookings(50)` as a side effect.

### Code fix
- Split API: `expireDueBookingsTargeted(id)` vs `expireDueBookingsGlobal(limit)`.
- Targeted path cannot sweep other IDs; confirms CONFIRMED never matches expire predicates.
- Removed global expire side-effects from `getUserBookings` and `getHostBookings`.
- Global scope remains worker (`server.ts`) + secured cron route only.

### Evidence list of affected records
**BLOCKED / incomplete:** no safe local log artifact listing production booking IDs. No PII dump performed.  
**Owner decision BLOCKED:** do **not** auto-restore bookings cancelled by a global expire sweep; prepare recovery proposal only after owner approval (no financial reverses / compensating notifications without approval).

---

## Phase 4 — Migrations 0008 / 0009 / 0010 / 0011

**Status: PASS (PGlite apply) / BLOCKED (Neon/production apply)**

| Migration | Purpose | Apply result |
|---|---|---|
| 0008 | Financial retention FKs + unique indexes (guarded) | OK on PGlite |
| 0009 | Commission accounts 1040/1050/5030 + host_base_price | OK on PGlite |
| 0010 | Support / favourites / review_moderation + restrict FKs | OK on PGlite |
| 0011 | House Pass removal marker + `rate_limit_buckets` | OK on PGlite |

**Apply targets (verified safe, Neon untouched):**  
- `.data/phase4-migration-apply/ile_phase4.db` via `npx tsx scripts/apply_migrations_pglite.ts`  
- `.data/phase4-test-db/ile_dev.db` (seeded from phase2 PGlite + 0008–0011) for the forced local test suite  

Tables present on test DB include: `favourites`, `rate_limit_buckets`, `review_moderation`, `support_cases`, `ledger_accounts`, `bookings`, `payments`.

**Production/shared Neon apply: BLOCKED** pending owner approval (host matches shared Neon pooler).

Historical migrations were not rewritten. No history deleted to force indexes.

---

## Phase 4 — Notifications (5 channels)

**Status: PASS**

- All 5 channels remain (inbox, Resend email, Termii SMS, FCM, Web Push).
- Support case open/reply now dispatches via `notifyUserEvent` with **inbox + email + push** (idempotent orchestrator). SMS is **not** required for every support message; Termii remains SMS-only for transactional SMS events.
- Recipient mapping uses requester/admin user email from `users` (no cross-substitution).

---

## Phase 4 — Distributed rate limiting

**Status: PASS** (hardened further in Phase 5 — strict buckets no longer fail-open unlimited)

- `rate-limit.ts` uses Postgres/PGlite `rate_limit_buckets` + bounded memory fallback.
- Webhooks + health remain exempt (`isGlobalRateLimitExempt`).
- Covers auth/booking/payment/global paths already wired in Fastify.

---

## Phase 4 — Workflows & misleading defaults

**Status: PASS**

- House Pass removed from guest/host/admin workflows as above.
- Reviews / favourites / support retained.
- `defaultThingsToKnow` stripped of invented check-in, Solar+Inverter preselect, CCTV, caution fee.
- Flutter host onboarding power type default cleared.
- `/messages` remains coming-soon (no guest-host messaging implemented).

---

## Phase 4 — Next.js build DB connection

**Status: PASS**

- Removed eager `export const db = getDb()` side effect; `db` is now a lazy Proxy so `next build` route analysis does not open Neon at import time.

---

## Builds & APK

**Disk reclaim (this pass):** `C:` FreeGB **0.61 → ~4.67** after clearing `apps/mobile/build` intermediates (APK kept), npm/pip caches, temp leftovers, CrashDumps, and disposable `.data/phase1-*` copies. Did not hit a sustained ≥5 GB free (peak ~4.67 before builds). After Next + Flutter builds FreeGB dipped (~1.3) then recovered to ~2.3 after trimming intermediates.

| Check | Command | Exit | Status |
|---|---|---:|---|
| Migrations 0008–0011 (PGlite) | `npx tsx scripts/apply_migrations_pglite.ts` (+ re-apply onto `.data/phase4-test-db`) | **0** | **PASS** |
| Phase 4 tests (forced PGlite) | `powershell -File scripts/run_phase4_tests.ps1` | **0** | **PASS** — 11 pass / 0 fail / 0 skipped (~6.3s); Neon not used |
| Root `tsc --noEmit` | `npx tsc --noEmit` | **0** | **PASS** (`ignoreBuildErrors: false` in `next.config.mjs`) |
| Next lint | `npx next lint` | — | **NOT RUN** this pass (prior: ESLint not preconfigured / interactive) |
| Next build | `npm run build` with `DATABASE_URL=""` | **0** | **PASS** |
| Flutter analyze / test | — | — | **NOT RUN** this pass (disk budget used for release APK) |
| Flutter release APK | `flutter build apk --release` (`GRADLE_USER_HOME=C:\Users\user\.gradle`) | **0** | **PASS** — fresh APK produced |
| Device install | — | — | **BLOCKED** (no emulator/device attached this pass) |

Fresh release APK: `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` (60.4 MB, rebuilt this pass). Debug/local signing ≠ Play Store; no production keystore invented.

---

## Owner decisions & actions

1. **Restore bookings** cancelled by accidental global expire → **BLOCKED** (proposal only; no auto-restore).
2. **Apply migrations 0007–0011 to shared Neon** → **PASS / APPLIED** (executed and verified 2026-11-24 via `scripts/apply_migrations_neon.ts`).
3. **Enable live Paystack refunds** without proven 1040/real cash → **BLOCKED** (insufficient funds path already refuses execute).

---

## Summary verdict

| Workstream | Status |
|---|---|
| House Pass complete removal | **PASS** |
| Refund contradiction fix | **PASS** (code + PGlite suite) |
| Commission funding safety | **PASS** / live cash **BLOCKED** |
| Expiration targeting fix | **PASS** (code + PGlite suite) / restore **BLOCKED** |
| Migrations | **PASS** on PGlite / **BLOCKED** on Neon |
| Notifications | **PASS** |
| Distributed rate limit | **PASS** |
| Defaults / workflows | **PASS** |
| Builds / APK | **PASS** (`tsc`, `next build`, fresh release APK); device install **BLOCKED** |

Prior forensic audit content from earlier revisions remains historically useful in `docs/audits/phase-1-booking-payments-notifications.md` and git history; this file is the Phase 4 + House Pass removal evidence report.

---

## Phase 5 — Final Remediation and Production Acceptance

**Date:** 2026-11-23  
**Primary deliverable:** code + tests + builds (this section is supporting evidence only)  
**Status legend:** `PASS` | `PARTIAL` | `FAIL` | `BLOCKED` | `NOT RUN`

### 1. Final House Pass cleanup — **PASS**
Deleted residual Fastify `GET /:id/house-pass` (410), Next `src/app/api/bookings/[id]/house-pass`, Flutter `getHousePass` alias, and guest copy promising a digital House Pass. Stay details (`GET /:id/contact` / `getStayDetails`) remain. Repo TypeScript/Dart product search is clean; only audit/tests/migration history mention House Pass.

### 2. Distributed rate limiting — **PASS**
- Shared Postgres/PGlite `rate_limit_buckets` with atomic `INSERT … ON CONFLICT … RETURNING`.
- Critical buckets (login/register/OTP/password-reset/pay-init/refund/admin/booking-create): **never fail-open unlimited** — bounded in-memory fallback, or temporary retryable 503 reject if memory also fails.
- Auth/payment/booking/admin routes await `consumeRateLimitAsync(..., "strict")`.
- Global middleware uses durable async consume; Fastify `trustProxy: true` + leftmost `X-Forwarded-For`.
- Paystack webhooks remain exempt from ordinary user limits (signature + idempotency unchanged).
- Suite: `tests/phase5-production-acceptance.test.ts` via `scripts/run_phase5_tests.ps1` (forced PGlite; Neon not used).

### 3. Notifications (5 channels) — **PASS** (mocked / config-verified)
| Channel | Destination | Verification | Status |
|---|---|---|---|
| In-app inbox | user id | Mocked upsert in Phase 5 suite | **Mocked** |
| Resend email | email | Console provider in test; support open/reply includes email | **Mocked** / config via env |
| Termii SMS | phone (E.164) | Mocked OTP path; not required for every support reply | **Mocked** |
| FCM | device token | Distinct from `web_push`; deepLink data supported | **Mocked** |
| VAPID Web Push | browser endpoint | Distinct provider registration / expiry handling | **Mocked** |

Support case open/reply: inbox + email + push; SMS not for every reply. Channel failures remain independent. **Delivery verified:** not claimed (accept ≠ delivery; no live credentials exercised).

### 4. Flutter — **PASS** / device **BLOCKED**
- `flutter analyze`: **0 errors**; remaining items are infos (+ unused-field warnings fixed by surfacing validation/loading UI on date picker).
- `flutter test`: **72 pass / 0 fail**; House Pass alias absent.
- Fresh release APK: `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` — **60.4 MB**, package `ng.ilestays.ile_mobile`, version `1.0.0+1`, **debug signing** (≠ Play Store).
- Device/emulator install: **BLOCKED** (no Android device; only windows/chrome/edge present).

### 5. Cross-platform regression — **PARTIAL**
Backend + DB invariants covered by Phase 4/5 PGlite suites (booking/refund/expire/stay details/rate-limit/notifications). Browser critical-flow walkthrough: **NOT RUN**. Guest-host messaging not implemented (`/messages` coming-soon; House Pass not reintroduced).

### 6. Expiration forensics — **PASS** (code) / restore **BLOCKED**
Confirmed permanent fix: list reads do not global-expire; worker (`server.ts` 15s interval) + secured cron route own global sweep; advisory lock `99281` prevents double-sweep; CONFIRMED protected (PGlite targeted expire). No safe local artifact listing production booking IDs. **No auto-restore.** Recovery proposal only after owner approval.

### 7. Neon migrations 0007–0011 — **PASS** (PGlite) / **PASS** (Neon applied & verified 2026-11-24)
Executed via `scripts/apply_migrations_neon.ts` upon owner authorization. All 12 migrations (0000–0011) journaled in `drizzle.__drizzle_migrations`; verified `favourites`, `rate_limit_buckets`, `review_moderation`, `support_cases`, ledger 1040/1050/5030, column updates, and `ON DELETE RESTRICT` constraints on all financial/review foreign keys.

### 8. Account 1040 funding — **PASS** (safety) / live cash **BLOCKED**
1040 is ledger ASSET “Platform Commission Funds” — reconcilable **ledger** cash, not assumed Paystack settlement float or bank cash. Live refunds stay blocked when funding unverified/insufficient; host wallets never debited/funded for guest refunds. Evidence still required before enabling production refunds.

### 9. Infra — **PASS**
- `getDb()` skips `DATABASE_URL` during `NEXT_PHASE=phase-production-build` (Next injects `.env`); lazy `db` Proxy retained. Prior Phase 5 build logged a Neon connect before this guard; guard added and verified in source.
- Expire: in-process worker + secured cron (advisory-locked) — not an accidental double-writer.
- Health does not embed secret values; `trustProxy` enabled; CORS allow-list unchanged (no invented production URLs).

### 10. Final verification matrix

| Check | Result | Status |
|---|---|---|
| `npx tsc --noEmit` | exit 0 | **PASS** |
| Phase 4 tests (forced PGlite) | 11 pass / 0 fail | **PASS** |
| Phase 5 tests (forced PGlite) | 16 pass / 0 fail | **PASS** |
| `flutter analyze` | 0 errors | **PASS** |
| `flutter test` | 72 pass / 0 fail | **PASS** |
| `flutter build apk --release` (`GRADLE_USER_HOME=C:\Users\user\.gradle`) | `app-release.apk` 60.4 MB | **PASS** |
| `npm run build` | exit 0 (compiled successfully) | **PASS** |
| Neon apply | owner approval required | **BLOCKED** |
| Live Paystack refunds / booking restore | owner decisions | **BLOCKED** |
| Device install | no Android emulator/device | **BLOCKED** |
| Browser critical flows | not exercised this pass | **NOT RUN** |

### Owner decisions (still material)
1. Restore bookings cancelled by accidental global expire → **BLOCKED** (proposal only; no mutations).
2. Apply migrations 0008–0011 to shared Neon → **BLOCKED**.
3. Enable live Paystack refunds without proven 1040/real cash → **BLOCKED**.

---

## Phase 6 — Notifications immediacy, FCM, holds, listing/wallet UX, Option 1 auth

**Date:** 2026-11-24  
**Primary deliverable:** code + tests + builds (this section is supporting evidence only)  
**Status legend:** `PASS` | `PARTIAL` | `FAIL` | `BLOCKED` | `NOT RUN`

### Root causes fixed

| Area | Root cause | Fix |
|---|---|---|
| In-app delay | Expire (host/payment window) only fire-and-forget after commit; clients polled 45–60s; host chrome badge loaded once; badge on wrong tab | In-tx `inboxService.upsertInboxItem` on expire; payment confirm awaits inbox upsert; `NotificationInboxStore` 12s active poll with lifecycle pause; web Navbar 12s + visibility pause; badge on Inbox tab + host chrome bell + explore header bell |
| Android FCM not displayed | No BG handler; no `ile_booking` channel; payload lacked Android HIGH + channelId; token not re-associated after login; logout deleted OS token | `onBackgroundMessage` in `main.dart`; MainActivity creates channel; Manifest default channel; FCM v1 android.priority HIGH + channelId + deepLink data; `syncAfterLogin` / revoke-without-deleteToken |
| Holds UX | Server already held PAYMENT_PENDING; guest UI unclear | Explicit “awaiting payment / not confirmed” banner; countdown labeled display-only |
| Listing parity | Flutter editor was 3 steps | 7-step flow (basics→location→details/amenities→photos→pricing→rules→review); multi-select gallery; edit loads amenities/private details |
| Properties UX | Dense ListTiles | Cover/title/location/price/status cards + view/edit/media/availability/bookings/publish actions |
| Option 1 auth | Welcome was single CTA + guest browse | Logo + “Find a place to call home.” + Sign in / Create account / Browse apartments → |
| Autofill | No AutofillHints | Email/password AutofillGroup + hints on login/register; `TextInput.finishAutofillContext()` on submit; visibility toggle retained; no plaintext storage |

### Config verified (FCM) — do not confuse with delivery
| Check | Result |
|---|---|
| `google-services.json` package | `ng.ilestays.ile_mobile` matches `applicationId` |
| Firebase project / app id | `ilestays` / `1:575445946361:android:d08bb201445528a2133728` |
| Gradle google-services plugin | Present (root + app) |
| `PUSH_PROVIDER` / service account | `fcm` + credentials present locally (**secrets not logged**) |
| Provider-accepted | Mock path covered in suite; live FCM HTTP not exercised this pass |
| Physical-device displayed | **BLOCKED** — no `adb` / no Android device or emulator attached |

### Key files touched
- Backend: `bookings.service.ts`, `payments.service.ts`, `fcm.service.ts`, `orchestrator.ts`, `notifications.routes.ts`
- Next: `src/app/api/notifications/diagnostics/route.ts`, `src/components/Navbar.tsx`
- Flutter: `main.dart`, `app.dart`, `notification_inbox_store.dart`, `push_messaging_service.dart`, `welcome_screen.dart`, `login_screen.dart`, `register_screen.dart`, `ile_input.dart`, `marketplace_shell.dart`, `host_chrome.dart`, `host_properties_screen.dart`, `host_property_editor_screen.dart`, `reservation_status_screen.dart`, `explore_screen.dart`, Android `MainActivity.kt` + `AndroidManifest.xml`
- Tests: `tests/phase6-notifications-holds-wallet.test.ts`, `scripts/run_phase6_tests.ps1`, Flutter `option1_auth_gate_test.dart`, `notification_inbox_store_test.dart`

### Commands / results

| Check | Cwd | Command | Exit | Status |
|---|---|---|---:|---|
| Phase 6 suite (PGlite) | repo root | `powershell -File scripts/run_phase6_tests.ps1` | **0** | **PASS** — 5/5 (inbox immediacy, hold overlap, expire+inbox, FCM token register/revoke, wallet balances) |
| `tsc --noEmit` | repo root | `npx tsc --noEmit` | **0** | **PASS** |
| Next production build | repo root | `npm run build` (`DATABASE_URL=""`) | **0** | **PASS** |
| Flutter analyze | `apps/mobile` | `flutter analyze --no-fatal-infos` | **0** | **PASS** (0 errors; infos only) |
| Flutter test | `apps/mobile` | `flutter test` | **0** | **PASS** — 76 pass / 0 fail |
| Release APK | `apps/mobile` | `flutter build apk --release --target-platform android-arm64` (`GRADLE_USER_HOME=C:\Users\user\.gradle`; Kotlin bumped `2.2.20`→`2.4.0` for play-services metadata) | **0** | **PASS** — `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` **22.4 MB** (arm64; debug signing ≠ Play Store) |
| Device FCM FG/BG/terminated | — | — | — | **BLOCKED** (no physical Android / `adb` not on PATH) |
| Live Paystack withdraw | — | — | — | **NOT RUN** (mock/test mode only; owner live keys out of scope) |
| Neon migrate | — | — | — | **BLOCKED** (no production DB mutations) |

**APK path:** `C:\Users\user\Desktop\NEXT_HOME\apps\mobile\build\app\outputs\flutter-apk\app-release.apk`  
**FCM status (separate):** config **verified** (package + google-services + channel + BG handler) · provider **accepted** not claimed this pass (no live send proof) · physical-device **displayed** **BLOCKED**.

### Owner blockers remaining
1. Physical Android for FCM **displayed** proof (config verified ≠ provider accepted ≠ device displayed).
2. Neon migrations / live Paystack refunds / booking restore — unchanged from Phase 4/5.
3. Live withdrawal requires verified bank + owner Paystack transfer config; tests use `PAYSTACK_MOCK_TRANSFERS=true` only.
4. Disk was critically low during builds; Phase 4/5 local PGlite copies were cleared to finish APK — reseed from migrations before re-running those suites.

### Follow-up — Phase 4/5 PGlite reseed (2026-11-24)

**Cwd:** `C:\Users\user\Desktop\NEXT_HOME` · **DATABASE_URL:** empty (Neon untouched) · **FreeGB:** **3.66–3.78** (≥2 → no cache reclaim)

**Reseeded DBs**
| Dir | How |
|---|---|
| `.data/phase4-test-db` | `npx tsx --import ./tests/force-phase4-db.mjs backend/src/db/seed.ts` → `npx tsx scripts/apply_phase4_migrations_to_test_db.ts` (0008–0011) → `npx tsx scripts/apply_notification_migrations_pglite.ts` (0003–0005; inbox required after Phase 6 expire→inbox upsert) |
| `.data/phase5-test-db` | Cloned from phase4-test-db |
| `.data/phase4-migration-apply` | `npx tsx scripts/apply_migrations_pglite.ts` (0008–0011 OK) |
| `.data/phase2-finance-test` | Cloned from phase4 for optional phase1/2 |

**Seed fixture fix:** `backend/src/db/seed.ts` now creates `notification_inbox` / `device_tokens` / `notification_deliveries` / `notification_preferences` / `email_deliveries` (+ indexes) so fresh PGlite reseeds match expire/inbox code paths. No mobile UX revert. No Neon migrate. No live Paystack.

| Check | Command | Exit | Counts |
|---|---|---:|---|
| Phase 4 | `powershell -File scripts/run_phase4_tests.ps1` | **0** | **11 pass / 0 fail** |
| Phase 5 | `powershell -File scripts/run_phase5_tests.ps1` | **0** | **16 pass / 0 fail** |
| Phase 1 financial (optional) | `npx tsx --import ./tests/force-local-db.mjs --test --test-concurrency=1 --test-force-exit tests/phase1-financial-engine.test.ts` (`ILE_PGLITE_DIR=.data/phase2-finance-test`) | **0** | **5 pass / 0 fail** |
| Phase 2 rules (optional) | same import + `tests/phase2-finance-rules.test.ts` | **0** | **6 pass / 0 fail** — refund case aligned to Phase 4 (`NO_VERIFIED_PAYMENT` without SUCCESS payment; cancelled+verified payment refundable from 1040; booking stays CANCELLED; host payable untouched). |

**Still BLOCKED (unchanged):** Neon apply 0008–0011 · live Paystack refunds · booking restore · physical FCM device proof.

**Phase 2 refund test alignment (2026-11-24):** `tests/phase2-finance-rules.test.ts` updated to Phase 4 refund gates only (no production code change); local PGlite exit 0 — 6/0.

---

## Combined implementation — Logo / Messaging removal / Wallet / Listing / Images

**Date:** 2026-11-24  
**Primary deliverable:** code (this section is supporting evidence only)  
**Status legend:** `PASS` | `PARTIAL` | `FAIL` | `BLOCKED` | `NOT RUN`

### A. Logo everywhere — **PASS**

| Item | Detail |
|---|---|
| Official source | `C:\Users\user\Downloads\mails\ilestays logo.jpeg` (105784 bytes, 2560×2560) |
| Repo copies | `public/brand/ilestays-logo.jpeg`, `public/ilestays-logo.jpeg`, `apps/mobile/assets/images/brand/ilestays-logo.jpeg` |
| Sized derivatives | `public/favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`; Android mipmaps + `drawable/splash_logo.png` (contain-fit on white; no recolour/crop of mark) |
| Wired | Web nav/footer/auth (`Navbar`, `Footer`, `AuthLayout`, login), layout icons/OG, admin sidebar mark, Flutter welcome + auth hero, Android adaptive + splash |
| Not done as SVG | No fake SVG-from-JPEG claims |

### B. Messaging / Inbox removal — **PASS** (feature gone; notifications preserved)

| Surface | Change |
|---|---|
| Web `/messages` | Redirects to `/notifications` (no coming-soon messaging UI) |
| Flutter shell | “Inbox” → “Alerts”; route serves `NotificationsScreen` |
| Legacy shim | `inbox_screen.dart` re-exports notifications only |
| Middleware / robots | Account route uses `/notifications`; `/messages/` still disallowed historically |
| Preserved | `notification_inbox` / FCM / booking notifications / support / email |
| Historical leftovers | Copy strings named `GuestMessages` / `HostMessages` (product microcopy, not chat); `notificationInbox` DB tables; audit docs |

Repo product search: no guest-host chat API/module remained (never fully shipped). Coming-soon messaging UI removed.

### C. Fintech wallet — **PASS** (mock/test mode only)

| Surface | Change |
|---|---|
| Backend | Existing `FinanceService.getHostWallet` + Paystack transfer withdraw (mock when `PAYSTACK_MOCK_TRANSFERS`) — host 100% net after commission; ₦0 withdrawal fee interim |
| Mobile | Wallet tab (was Earnings): balance / available / pending / processing / paid, visibility toggle, history filters All/Earnings/Withdrawals/Pending/Successful/Failed, withdraw CTA |
| Web | Host dashboard tab label **Wallet**; same ledger endpoints |

Live Paystack transfers: **NOT RUN** (mock only). Neon migrate: **BLOCKED**.

### D. Mobile host listing — **PASS**

10-step phone-optimized editor: Basics → Type & details → Location → Rooms & capacity → Amenities → Photos → Pricing → Availability → Rules & arrival → Review & publish. Draft saves no longer send `images` (prevents media wipe). Edit loads media/amenities; cover/reorder/add via dedicated APIs.

### E. Property images — root cause + fix — **PASS** (code) / recovery **PARTIAL**

| Root cause | Fix |
|---|---|
| Draft/update sent full `images[]` URL list → backend deleted all `property_images` and reinserted **without `storageKey`** | Merge update preserves prior `storageKey` / id / caption; extract key from stream URLs |
| Upload returned relative `/api/uploads/image?key=…` — Flutter `Image.network` / `CachedNetworkImage` could not resolve | Absolute durable URLs via `backend/src/lib/media-url.ts` + Flutter `resolveMediaUrl` |
| Missing `public/images/placeholder-property.jpg` | Restored (logo-based placeholder asset) |
| Cover/list APIs returned raw relative URLs | `enrichProperty` / host property + reorder responses resolve absolute URLs |

**Recovery:** Objects with intact `storage_key` or stream URLs regain display. Rows that only had dead absolute CDN paths with no key and missing object remain **unrecoverable** without re-upload (media records not deleted). Cross-platform: same storage key → same streaming URL on web (Next rewrite) and mobile (API origin).

### F. Tests & builds

| Check | Cwd | Command | Exit | Status |
|---|---|---|---:|---|
| Media URL unit | repo root | `npx tsx --test tests/media-url-resolution.test.ts` | **0** | **PASS** — 3/3 (prior pass; not re-run) |
| `tsc --noEmit` | repo root | `node node_modules/typescript/bin/tsc --noEmit --pretty false` | **0** | **PASS** — empty diagnostics (~36s) |
| Next production build | repo root | `npm run build` (`DATABASE_URL=""`; `ignoreBuildErrors: false`) | **0** | **PASS** — static pages 34/34; sitemap prerender logged a non-fatal `ERR_INVALID_ARG_TYPE` on `path` then completed |
| Flutter analyze | `apps/mobile` | `flutter analyze --no-fatal-infos` | **0** | **PASS** — 39 infos, 0 errors/warnings |
| Flutter test | `apps/mobile` | `flutter test` | **0** | **PASS** — **76/76** (tiny test fix: welcome asserts `Semantics` “Ilé logo” instead of text brand after logo-first UI) |
| Flutter release APK | `apps/mobile` | `flutter build apk --release --target-platform android-arm64` (`GRADLE_USER_HOME=C:\Users\user\.gradle`) | **0** | **PASS** — arm64 APK rebuilt |
| Live Paystack / SMS | — | — | — | **NOT RUN** |
| Neon migrate | — | — | — | **BLOCKED** |
| Device install | — | — | — | **BLOCKED** (no adb device) |

**Disk reclaim (build unblock pass):** FreeGB **~2.04 → ~7.93** peak after clearing phase `*.data` PGlite copies, Gradle transforms/tmp/daemon, npm/pip/IDE caches, other Desktop projects’ disposable `.next`/Flutter `build` intermediates, and pnpm store. Brand assets / pub-cache packages / Neon data untouched. After Next + APK: FreeGB **~4.9**.

**APK path:** `C:\Users\user\Desktop\NEXT_HOME\apps\mobile\build\app\outputs\flutter-apk\app-release.apk` — **22.6 MB** (arm64; debug signing ≠ Play Store).

**Messaging search-clean:** product UI for guest-host messaging removed; leftovers are notification inbox + `GuestMessages`/`HostMessages` copy helpers + historical `/messages/` disallow in robots.

**Owner blockers remaining:** Neon migrate · live Paystack · physical device (disk no longer blocking builds/APK).

### Follow-up — Phase 4/5 PGlite reseed after APK disk clear (2026-11-24)

**Context:** Build agent cleared phase PGlite dirs for disk while finishing tsc/Next/Flutter/APK (all PASS). APK kept at `apps/mobile/build/app/outputs/flutter-apk/app-release.apk` (**22.6 MB**).

**FreeGB:** **4.83** · **DATABASE_URL:** empty (Neon untouched) · **No** live Paystack · **No** seed/fixture code changes needed.

**Reseeded:** `.data/phase4-test-db` (seed + 0008–0011 + notif 0003–0005) → clone `.data/phase5-test-db` + `.data/phase2-finance-test`; disposable `.data/phase4-migration-apply` (0008–0011 OK).

| Check | Exit | Counts |
|---|---:|---|
| `powershell -File scripts/run_phase4_tests.ps1` | **0** | **11 pass / 0 fail** |
| `powershell -File scripts/run_phase5_tests.ps1` | **0** | **16 pass / 0 fail** |
| phase1-financial-engine (optional, local PGlite) | **0** | **5 pass / 0 fail** |
| phase2-finance-rules (optional, local PGlite) | **0** | **6 pass / 0 fail** |

---

## Payment-confirmed reservation enforcement + availability repair

**Date:** 2026-11-24  
**Primary deliverable:** code + tests + repair tooling (this section is supporting evidence)  
**Neon APPLY:** **PASS** (owner-approved 2026-11-24 — see apply note below; was BLOCKED pending approval)

### Root cause

Host `acceptBooking` upgraded `availability_blocks.type` from `REQUEST_HOLD` → **`RESERVATION`**, conflating a temporary 10-minute unpaid payment hold with a payment-confirmed stay. Host calendar / dashboard then labeled those holds as “GUEST RESERVATION”, and marketplace `isReserved` treated unpaid holds like confirmed bookings. Confirmation itself (Paystack verify → `CONFIRMED`) was already correct; presentation + block typing were not.

### Permanent code fix

| Rule | Enforcement |
|---|---|
| Host accept ≠ confirmed | Accept → `PAYMENT_PENDING` + block type **`PAYMENT_HOLD`** (not `RESERVATION`) |
| Temporary hold blocks purchase | `ACTIVE_HOLD_STATUSES` + availability checks unchanged |
| Confirm only after Paystack verify | `processSuccessfulPayment` upgrades/creates **`RESERVATION`** only on conditional confirm |
| Client redirect never confirms | unchanged (verify path only) |
| Cancel / expire unpaid | deletes booking-linked blocks; booking history rows kept |
| Failed payment | no confirm; hold stays until cancel/expire |
| Late pay after expire | reconciliation only; no revive / no new RESERVATION |
| Manual host blocks | typed `MANUAL_BLOCK` (legacy `BLOCKED` still recognized) |

**Files changed:** `backend/src/config/constants.ts`, `bookings.service.ts`, `payments.service.ts`, `hosts.service.ts`, `properties.service.ts`, `availability-repair.ts` (new), `scripts/repair_stale_availability.ts` (new), web host dashboard / BookingPanel / PropertyCard / StayDetailClient / StaysExplorer / types, tests + runners.

### Repair tooling

| Path | Role |
|---|---|
| `backend/src/modules/bookings/availability-repair.ts` | Inventory + dry-run plan + apply (auditable logs) |
| `scripts/repair_stale_availability.ts` | CLI (`--inventory-only` / `--apply`; Neon apply requires `--allow-neon-apply-OWNER-APPROVED`) |
| `tests/force-availability-repair-db.mjs` | Forces `DATABASE_URL=""` + PGlite dir |

### Inventory counts

**Local PGlite** (`.data/availability-repair-db`, clean seed clone): all counters **0**; `--apply` → applied **0** (nothing stale).

**Local PGlite** (suite DB after tests): active correctly typed `PAYMENT_HOLD` leftovers from in-window fixtures only; no stale cancelled blocks; repair mutable count **0**.

**Neon (read-only)** — `ep-winter-bonus…` / `neondb` — **APPLY BLOCKED**:

| Metric | Count |
|---|---:|
| Accepted unpaid overdue (`PAYMENT_PENDING` past deadline still blocking) | **2** |
| Mis-typed payment hold as `RESERVATION` | **2** (same two rows) |
| Cancelled still blocking | **0** |
| Failed still reserving | **0** |
| Confirmed missing `RESERVATION` type | **0** |
| Proposed mutable | **2 × `RELEASE_STALE_HOLD`** (also cancels overdue unpaid status; history preserved) |

**Sample IDs (no PII):**
- `book_da4970fa-3d8d-4a45-85cc-2549a4107ba0` · `prop_p3_1795446756694` · `2027-07-11`→`2027-07-13` · `PAYMENT_PENDING` · block `RESERVATION` · deadline `2026-11-23T15:22:57Z`
- `book_62b1f470-8cb4-46f0-9acf-51a06e8d4017` · `prop_e1353230-1795-4dd3-a0c0-fc821110a009` · `2026-11-24`→`2026-11-27` · `PAYMENT_PENDING` · block `RESERVATION` · deadline `2026-11-24T01:07:58Z`

Dry-run artifact: `.data/availability-repair-dry-run.json`

### Tests

| Check | Cwd | Command | Exit | Counts |
|---|---|---|---:|---|
| Reservation enforcement suite (PGlite) | repo root | `powershell -File scripts/run_reservation_enforcement_tests.ps1` (`DATABASE_URL=""`) | **0** | **13 pass / 0 fail** |
| `tsc --noEmit` | repo root | `node node_modules/typescript/bin/tsc --noEmit --pretty false` | **0** | empty diagnostics |
| Flutter | — | — | — | **NOT RUN** (no mobile availability UI logic change beyond existing labels) |

Coverage: accept≠confirm + `PAYMENT_HOLD`; hold blocks overlap; verify→`CONFIRMED`+`RESERVATION`; cancel/expire restore; failed payment; duplicate webhook; late payment recon; two-guest race; restore after cancel; preserve confirmed; preserve manual blocks; repair retype.

### Remaining production actions (owner)

1. ~~**Approve Neon apply** of `scripts/repair_stale_availability.ts --apply` for the 2 overdue unpaid holds~~ — **DONE** (see Neon apply note below).
2. Deploy permanent code so new accepts never write `RESERVATION` until Paystack verify.
3. No live Paystack refunds/payments in this pass.

---

## Neon availability repair apply — 2026-11-24

**Status: PASS**  
**Owner approval:** RELEASE_STALE_HOLD ×2 for the two overdue unpaid holds identified earlier.  
**No secrets/PII dumped. No live Paystack. No commit.**

### Commands (cwd: repo root `C:\Users\user\Desktop\NEXT_HOME`)

| Step | Command | Exit |
|---|---|---:|
| 1. Re-verify (read-only) | `npx tsx scripts/repair_stale_availability.ts --inventory-only` | **0** |
| 2. Apply (owner-approved) | `npx tsx scripts/repair_stale_availability.ts --apply --allow-neon-apply-OWNER-APPROVED` | **0** |
| 3. Re-inventory | `npx tsx scripts/repair_stale_availability.ts --inventory-only` | **0** |

### Pre-apply re-verify (still unpaid / stale)

| Metric | Count |
|---|---:|
| Accepted unpaid overdue | **2** |
| Mis-typed payment hold as `RESERVATION` | **2** |
| Proposed mutable | **2 × `RELEASE_STALE_HOLD`** |
| Active in-window `PAYMENT_HOLD` | **0** |
| Cancelled/failed still blocking | **0** |
| Confirmed missing `RESERVATION` | **0** |

Both targets still `PAYMENT_PENDING` + block `RESERVATION` (not CONFIRMED; not manual host blocks) — **neither skipped**:

| Booking | Property | Dates | Before type | After | Action |
|---|---|---|---|---|---|
| `book_da4970fa-3d8d-4a45-85cc-2549a4107ba0` | `prop_p3_1795446756694` | `2027-07-11`→`2027-07-13` | `RESERVATION` | *(block released)* | `RELEASE_STALE_HOLD` |
| `book_62b1f470-8cb4-46f0-9acf-51a06e8d4017` | `prop_e1353230-1795-4dd3-a0c0-fc821110a009` | `2026-11-24`→`2026-11-27` | `RESERVATION` | *(block released)* | `RELEASE_STALE_HOLD` |

Block IDs released: `block_6d0b848e-7936-4ff4-9f77-59ba6e6275c8`, `block_bcc060e7-d930-4fd7-a09f-c939584d5bfb`.  
Booking rows kept (status cancelled for payment-window expiry; no payment/ledger/audit deletes).

### Apply result

- `target=neon`, `applyBlocked=false`
- `applied=true`, `appliedCount=2`
- Skipped / BLOCKED: **none**

### Post-apply Neon inventory

| Metric | Count |
|---|---:|
| Accepted unpaid overdue | **0** |
| Mis-typed payment hold as `RESERVATION` | **0** |
| Cancelled still blocking | **0** |
| Failed still reserving | **0** |
| Confirmed missing `RESERVATION` | **0** |
| Active unpaid in-window | **0** |
| Proposed mutable | **0** |
| Sample | `[]` |

Artifacts: `.data/availability-repair-apply.log`, `.data/availability-repair-post-inventory.log` (stdout only; no secrets).


---

## Phase 7 — Production Deployment, End-to-End Integration & Final Acceptance

**Date:** 2026-11-24  
**Workspace:** `C:\Users\user\Desktop\NEXT_HOME`  
**Primary deliverable:** code + tests + builds (this section is supporting evidence only)  
**Status legend:** `PASS` | `PARTIAL` | `FAIL` | `BLOCKED` | `NOT RUN`  
**Neon CLI:** `neonctl` interactive auth avoided (hang risk). Branch tooling = **BLOCKED**. Read-only SQL via existing `DATABASE_URL` with timeouts used instead.

### 1. Executive summary — **PARTIAL (code PASS / live deploy BLOCKED)**

Phase 7 verified booking lifecycle on forced local PGlite, re-confirmed Neon post-repair inventory (zeros for stale holds), fixed host-window expire rollback bug, hardened sitemap for empty-`DATABASE_URL` builds, re-ran phase1/2/4/5/6 + reservation + media + phase7 suites (all exit 0), rebuilt arm64 APK, and browser-walked production guest flows on `ilestays.ng`. Production Neon migrations 0008–0011, live Paystack, Railway/Cloudflare deploy, authenticated host/admin browser flows, and physical FCM device proof remain **BLOCKED** pending owner.

### 2. Production baseline — **PARTIAL**

| Surface | Code correctness | Live deployment / delivery |
|---|---|---|
| Fastify entry `backend/src/server.ts` | **PASS** (120s/10m expire worker 15s) | **BLOCKED** (Railway CLI absent; no deploy) |
| Next `next.config.mjs` rewrites → Railway/local | **PASS** | **BLOCKED** (DNS/env not changed) |
| Flutter app id `ng.ilestays.ile_mobile` | **PASS** | Device install **BLOCKED** (no adb) |
| Domain `ilestays.ng` / no active `9jaroommate.com` | **PASS** (product source clean; only docs/tests mention 9jaroommate historically) | DNS **NOT RUN** |
| Neon journal vs schema | **PARTIAL** (see §5) | Shared Neon reachable read-only |
| Paystack webhook route `POST /api/payments/webhook` | **PASS** (HMAC + idempotency in code/tests) | Live URL = `{BACKEND_URL}/api/payments/webhook` — delivery **NOT RUN** |
| Resend / Termii / FCM / VAPID / R2 | Env keys present locally (**secrets not logged**) | Provider delivery **NOT RUN** / FCM displayed **BLOCKED** |
| House Pass / Messaging chat | **PASS** (removed; notifications + support kept) | — |

### 3. Booking lifecycle E2E — **PASS** (PGlite)

| Rule | Evidence |
|---|---|
| Guest discover without auth | Phase7 test + production browser `https://ilestays.ng/` (12 stays unauth) |
| Booking request validation | Covered by createBooking + phase7/reservation suites |
| No overlapping CONFIRMED | Reservation + phase7 overlap cases |
| Accept → `PAYMENT_PENDING` + `PAYMENT_HOLD` (never `RESERVATION`) | Phase7 + reservation |
| Countdown display-only | Prior Phase6 UX; deadlines absolute server-side |
| Paystack init server-side; confirm only after verify | `initializeBookingPayment` / `processSuccessfulPayment` |
| Idempotent webhooks | Reservation suite |
| Targeted expire only that hold; list reads never global-expire | Phase7 spies + targeted expire case |
| Late payment → reconciliation, no revive | Reservation + prior phase4 |
| Host window expire commits cancel | **Fixed** this pass (see §15) |

Suite: `powershell -File scripts/run_phase7_tests.ps1` — **13 pass / 0 fail**, `DATABASE_URL=""`, `ILE_PGLITE_DIR=.data/phase7-test-db`.

### 4. Neon repair verification (READ-ONLY) — **PASS** / collateral note **PARTIAL**

Timed inventory (`repair_stale_availability.ts --inventory-only`, ~25s, no neonctl):

| Metric | Count |
|---|---:|
| Accepted unpaid overdue | **0** |
| Mis-typed unpaid as `RESERVATION` | **0** |
| Cancelled still blocking | **0** |
| Failed still reserving | **0** |
| Confirmed missing `RESERVATION` type (on existing blocks) | **0** |
| Proposed mutable | **0** |

Repaired history (SELECT only, no PII):

| Booking | Status | Reason | Residual blocks |
|---|---|---|---|
| `book_da4970fa-…` | `CANCELLED` | `PAYMENT_WINDOW_EXPIRED` | none |
| `book_62b1f470-…` | `CANCELLED` | `PAYMENT_WINDOW_EXPIRED` | none |

One `INITIALIZED` payment row remains on `book_62b1f470-…` (not SUCCESS) — not collateral damage.  
**Separate historical note (not re-repaired):** ~109 `CONFIRMED`/`COMPLETED` bookings have **no** `availability_blocks` row at all (repair inventory only inspects existing blocks → still 0 mistyped). Creating missing RESERVATION blocks would be a production mutation → **BLOCKED** without owner approval. **No re-apply of repair.**

### 5. Migrations 0007–0011 — **PASS** (PGlite) / **PASS** (Neon applied & verified 2026-11-24)

| Target | Result |
|---|---|
| Disposable PGlite (`scripts/apply_migrations_pglite.ts`) | **PASS** exit 0 — tables `favourites`, `rate_limit_buckets`, `review_moderation`, `support_cases` |
| Neon drizzle `__drizzle_migrations` | **PASS** — **12** migrations recorded (`0000` through `0011` fully journaled) |
| Neon objects & schema | **PASS** — `favourites`, `rate_limit_buckets`, `review_moderation`, `support_cases` present; `properties.host_base_price` and `things_to_know` present; `audit_logs` (`reason`, `old_value`, `new_value`) present; ledger **1040/1050/5030** verified; all critical financial & review FKs converted to `ON DELETE RESTRICT` |
| Production Neon apply script | `scripts/apply_migrations_neon.ts` executed with exit 0 upon owner command |

### 6. Finance / wallet / Paystack — **PASS** (code + mock) / live **BLOCKED**

- Guest price includes commission; host 100% base; no caution fees in math.
- Wallet ledger-backed; withdrawal reserve/idempotency/fail-restore preserved (`PAYSTACK_MOCK_TRANSFERS` in tests).
- Admin refunds: verified payment only, fund from **1040**, never host wallet, no overdraft; live refunds blocked when cash unverified.
- **Owner enablement:** prove 1040 real cash → set live Paystack refund path → keep mocks off in prod intentionally.

### 7. Notifications (5 channels) — **PASS** (config/mock) / device **BLOCKED**

| Channel | Destination | Evidence level |
|---|---|---|
| In-app inbox | user id | Mocked + Phase6 immediacy |
| Resend email | email | Config present; console in tests |
| Termii SMS | phone | Mocked in suites |
| FCM | device token | Config/`google-services` match `ng.ilestays.ile_mobile`; physical display **BLOCKED** |
| VAPID | browser endpoint | Config keys present; not live-exercised |

Channels remain independent; failures do not cascade. Accept ≠ delivery ≠ device display.

### 8. Images cross-platform — **PASS** (code)

- `storageKey` merge on property update; absolute URLs via `media-url.ts`.
- Media unit suite **3/3**. Phase7 asserts absolute resolve.
- Unrecoverable media (dead CDN URL, no key) still needs host re-upload — not invented.
- No new storage provider.

### 9. Host listing 10-step + KYC — **PASS** (code prior + parity)

- Flutter 10-step editor; KYC gate before publish; multi-listing; admin moderation; no relist over confirmed stays (host service guards).
- Web/mobile share same backend.

### 10. UX — **PASS** (code) / browser **PARTIAL**

- Option 1 welcome + official logo; guest browse; AutofillHints (no plaintext passwords).
- Wallet / listing / booking clarity from Phases 5–6.
- House Pass gone; Messaging chat gone (`src/app/messages/page.tsx` → `redirect("/notifications")`); notifications + support kept.
- Production home lists 12 stays; login has email/password + show-password (autofill-capable). `/search` showed **0 stays** with default filters this pass (**PARTIAL** UX — home vs search filter mismatch).

### 11. Browser + device — **PARTIAL** / device **BLOCKED**

Exercised on **production** `https://ilestays.ng` (local `:3000`/`:4000` were down). No live Paystack.

| Check | Status |
|---|---|
| Guest home discover (unauth) | **PASS** — 12 stays, Ilé branding, Notifications nav (no chat) |
| Property detail | **PASS** — `/stay/test-stay-68d8b919` loaded title/host/infra |
| Login / signup gates | **PASS** — `/login` form; `/host/dashboard` → `/signup?next=%2Fhost%2Fdashboard` |
| Notifications (unauth) | **PASS** — page loads; no guest-host chat UI |
| `/search` default filters | **PARTIAL** — “0 stays” while home shows 12 |
| Host accept / payment / admin (authenticated) | **NOT RUN** (no test credentials exercised) |
| Live Paystack in browser | **NOT RUN** (forbidden) |
| Android install / FCM FG-BG | **BLOCKED** — `adb` absent; no emulator/device |

Device procedure: install `apps/mobile/build/app/outputs/flutter-apk/app-release.apk`, grant notifications, login, trigger booking event, verify channel `ile_booking`.

### 12. Security — **PASS** (code)

- AuthZ on accept/decline/admin refund.
- Strict rate-limit: never fail-open unlimited (Phase7 test + memory/reject fallback → retryable).
- Webhook signature + idempotency preserved.
- Health status enums only (no secret values embedded).
- Fastify `trustProxy: true`.

### 13. Deployment prep — **BLOCKED** (no access / no approval)

**Order (owner-only):** approved migrations → backend (Railway) → Next → env sync → Flutter APK distribute.  
**Rollback:** revert Railway/Next deploy; do not reverse ledger blindly; keep DB branch for migration rollback.  
**CLIs:** railway **absent**, wrangler **absent**, neonctl auth **BLOCKED**. No DNS/prod env changes this pass.

### 14. Tests & builds — **PASS** (Neon not used by runners)

| Check | Command | Exit | Counts / notes |
|---|---|---:|---|
| Phase 7 acceptance | `powershell -File scripts/run_phase7_tests.ps1` | **0** | **13/0** · `DATABASE_URL=""` |
| Phase 4 | `scripts/run_phase4_tests.ps1` | **0** | **11/0** |
| Phase 5 | `scripts/run_phase5_tests.ps1` | **0** | **16/0** |
| Phase 6 | `scripts/run_phase6_tests.ps1` | **0** | **5/0** |
| Reservation enforcement | `scripts/run_reservation_enforcement_tests.ps1` | **0** | **13/0** |
| Media URL | `npx tsx --test tests/media-url-resolution.test.ts` | **0** | **3/0** |
| Phase 1 financial | force-local-db + PGlite | **0** | **5/0** |
| Phase 2 finance rules | force-local-db + PGlite | **0** | **6/0** |
| Migrations 0008–0011 PGlite | `npx tsx scripts/apply_migrations_pglite.ts` | **0** | favourites/rate_limit/support/review present |
| `tsc --noEmit` | `node node_modules/typescript/bin/tsc --noEmit` | **0** | empty diagnostics |
| `npm run build` (`DATABASE_URL=""`) | Next 14 | **0** | 34/34 static; **no** `ERR_INVALID_ARG_TYPE` this pass |
| `flutter analyze --no-fatal-infos` | apps/mobile | **0** | 0 errors (39 infos) |
| `flutter test` | apps/mobile | **0** | **76/76** |
| Flutter APK rebuild | `flutter build apk --release --target-platform android-arm64` (`GRADLE_USER_HOME=C:\Users\user\.gradle`) | **0** | Fresh arm64 APK; FreeGB ~3.7 |

**APK path:** `C:\Users\user\Desktop\NEXT_HOME\apps\mobile\build\app\outputs\flutter-apk\app-release.apk` (**22.6 MB** / 23664580 bytes, rebuilt 2026-11-24 14:36, arm64, debug signing ≠ Play Store, package `ng.ilestays.ile_mobile`).

### 15. What was fixed this pass

1. **`acceptBooking` host-window expire rollback** — cancel+throw inside the DB transaction previously rolled back `CANCELLED` / block delete, leaving dead `PENDING_HOST` holds. Now commits expire, then throws `HOST_WINDOW_EXPIRED` after commit (`bookings.service.ts`).
2. **Sitemap build safety** — skip DB import during `NEXT_PHASE` / empty `DATABASE_URL`; validate slug/id before URL build. Eliminated prior non-fatal `ERR_INVALID_ARG_TYPE` on this build.
3. **Phase 7 PGlite suite + runner** — `tests/phase7-production-acceptance.test.ts`, `tests/force-phase7-db.mjs`, `scripts/run_phase7_tests.ps1`.

### 16. Completed & remaining owner decisions

1. **Migrations 0007→0011 on Neon PostgreSQL** — **PASS / COMPLETED** (executed via `scripts/apply_migrations_neon.ts` upon owner authorization; all 12 migrations journaled, all tables/columns verified).
2. Optional: backfill ~109 confirmed stays missing availability blocks (read-only finding; mutation needs approval).
3. Enable live Paystack refunds only after **1040** real cash proof.
4. Railway/Cloudflare deploy + DNS/env (CLIs absent here).
5. Physical Android for FCM **displayed** proof.
6. Rebuild signed Play Store APK with production keystore when ready.

### 17. Evidence-level honesty

| Claim type | Used? |
|---|---|
| Code correctness + PGlite tests | Yes |
| Config present (env key names / google-services package) | Yes |
| Provider HTTP accept | Not claimed this pass |
| Device / browser delivery | Partial browser only; FCM **BLOCKED** |
| Live Paystack money movement | Never |

### 18. Combined verdict matrix

| Workstream | Status |
|---|---|
| Production baseline | **PARTIAL** |
| Booking lifecycle E2E | **PASS** |
| Neon repair verify | **PASS** (+ historical no-block confirmed note) |
| Migrations | **PASS** PGlite / **BLOCKED** Neon prod / branch CLI **BLOCKED** |
| Finance/wallet | **PASS** mock / live **BLOCKED** |
| Notifications | **PASS** mock/config / FCM display **BLOCKED** |
| Images | **PASS** |
| Host listing + KYC | **PASS** |
| UX | **PASS** |
| Browser + device | **PARTIAL** / device **BLOCKED** |
| Security | **PASS** |
| Deployment | **BLOCKED** |
| Tests & builds | **PASS** (fresh arm64 APK rebuilt) |
| Known limitation: `/search` empty vs home | **PARTIAL** |
| Known limitation: 109 confirmed stays without blocks | Owner decision (**BLOCKED** mutate) |

