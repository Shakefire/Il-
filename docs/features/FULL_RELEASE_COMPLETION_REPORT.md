# Ilé — Full Release Completion Report

**Date:** 2026-12-01 (notification catalogue standardisation + APK 1.0.8)  
**Workspace:** `C:\Users\user\Desktop\NEXT_HOME`  
**Scope:** Notification ecosystem catalogue/wiring + prior deep-link/FCM work.

**Status legend used below:** Implemented · Automated-test verified · Provider accepted · Delivered · Opened · Physical device verified · Blocked

---

## 0. 2026-12-01 pass B — notification catalogue & event coverage

### Implemented
- Canonical catalogue: `backend/src/modules/notifications/catalogue.ts` (approved titles/bodies A–I).
- Producers updated to catalogue + missing events wired through orchestrator (confirmed cancel both ways via guest refund request + admin non-guest full cancel; refund processing/processed/failed; payout delayed; password changed; account phone update; support resolved; arrival details when property has arrival fields; incomplete KYC/listing weekly reminders).
- Payment abandon no longer sends “unsuccessful” push.
- Host confirmed booking push no longer includes net payout amounts.
- Support reply push never includes full admin response text.
- Flutter/web centres + prefs: canonical category labels/filters.
- Version bump `apps/mobile` → **1.0.8+11**.

### Automated tests (real)
```text
node --import tsx --test tests/notification-catalogue-standardisation.test.ts tests/notification-system-complete.test.ts
→ 14/14 pass
```
`notification-independence-and-search-flow.test.ts`: 2 failures under local env with FCM configured (expects unconfigured skip) — recorded, not claimed fixed.

### Migrations
- None new; `0012`–`0016` not re-applied.

### Delivery claims
| Claim | Class |
|-------|-------|
| Catalogue + producers | Implemented + Automated-test verified |
| Inbox before external / channel independence architecture | Preserved (Implemented) |
| FCM device shade/open this pass | **Not claimed** |
| Web Push live send | **Blocked** (private key missing) |
| Termii | **Blocked** |
| APK 1.0.8 install | See build/install note below |

### APK / device
- Device previously online: Infinix X6517 (`097784033D004799`).
- Build target: `apps/mobile/build/release-artifacts/ile-1.0.8-release.apk`.
- Install only after build succeeds; visible notification open still needs operator confirm.

### Remaining blockers
- Web Push private key missing.
- Termii unset.
- Independence suite env assumptions vs configured FCM.
- Physical opened/delivered claims require operator confirmation after 1.0.8 install.

---

## 0b. 2026-12-01 pass (deep links / errors / FCM)

### Deep-link audit map (broken → fixed)
| Pattern | Break | Fix |
|---------|-------|-----|
| Push tap → raw `_router.go(deepLink)` | `/trips`, `/host/listings` crash / missing route | `NotificationRouter` + auth `returnTo` + safe fallback |
| Inbox `deepLink: /trips` on mobile | No Flutter `/trips` route | Map → `/bookings` |
| Inbox `/host/listings` | No web/mobile route | Write `/host/dashboard`; redirects for legacy |
| Email `/booking/status/:ref` | No Next page | → `/trips?ref=` (+ Next redirect) |
| Email `/host/bookings`, `/properties/:id`, KYC `/signup` | Wrong destinations | → dashboard / `/stay/:slug` / `/host/onboarding` |
| Web notification centre | Raw href | `normalizeWebDeepLink` |
| Auth-gated | Host-only on mobile; host→signup on web | Guest account routes gate + login `next` |

### Error classes improved
- Auth: `AUTH_REQUIRED` vs `SESSION_INVALID` with booking/host-context `message` (auth not weakened)
- 403 role: clearer role mismatch copy
- 404: domain “booking/listing/notification” instead of bare “Not found”
- 500: sanitized via `toClientError` / global Fastify handler (no stack / enum dumps)
- Flutter + web guest-flow copy: session expired vs sign-in required; 404/409 titles

### FCM / APK
- Device: Infinix X6517 online
- Installed **`1.0.5`** then rebuilt/installed **`1.0.6+9`** (`ile-1.0.6-release.apk`) with deep-link/FCM client fixes
- Channel `ile_booking` present (importance 4)
- Provider: invalid-token probe → credentials accepted; live send to newest android token → **PROVIDER_ACCEPTED** (`projects/ilestays/messages/0:…`)
- Active FCM device rows in DB: 3 (tokens exist — sign out/in refreshes after 1.0.6)
- Visible shade/FG snackbar: **not claimed** from dumpsys (operator confirm after sign-in)
- Railway redeploy: `a6b3679b-e199-4bac-ad2f-620c5809fa5e` (deep-link + error helpers)

### Remaining blockers
- Vercel `SESSION_SECRET` mismatch (web login) — mobile uses Railway; not blocking mobile FCM
- Web Push private key still missing
- Termii SMS still unset
- Physical FG/BG notification display needs operator eyes after sign-out/in on 1.0.6

---

## 1. Implementation summary

Preserved prior completion (Neon `0012`–`0016`, auth/session/401 retry, upload auth, location/unit/check-in, Nigerian types, greeting/badge, gallery pickers). Did **not** reopen finance/locked financial rules.

| Area | Outcome | Evidence class |
|------|---------|----------------|
| Neon migrations `0012`–`0016` | Unchanged — already applied | Implemented (prior) |
| Web Push VAPID public | Configured locally (`WEB_PUSH_VAPID_PUBLIC_KEY` / `NEXT_PUBLIC_VAPID_PUBLIC_KEY`) | Implemented |
| Web Push VAPID private / live send | **Missing** `WEB_PUSH_VAPID_PRIVATE_KEY`; `WEB_PUSH_PROVIDER=console`; `sendReady=false` | Blocked |
| Web Push client lifecycle | SW + subscribe/revoke/disable + prefs UI + expired-sub cleanup (provider-scoped) | Implemented + Automated-test verified + Browser smoke |
| Physical Android device | Infinix X6517 · Android 12 · USB authorized | Physical device verified |
| FCM on device | Channels OK; 3 active DB tokens; live send provider-accepted; FG/BG display not claimed | Provider accepted + Physical partial |
| Durable upload queue | Persistent SharedPreferences queue, concurrency=2, retry/backoff, cancel/remove, publish gate | Implemented + Automated-test verified |
| Channel isolation | Inbox / FCM / email / SMS / web_push independent adapters | Automated-test verified |
| Signed APK | `1.0.6` (versionCode `9`) · `ile-1.0.6-release.apk` · **installed** on Infinix | Physical device verified |
| Termii SMS | Still unset (`TERMII_API_KEY` missing; `SMS_PROVIDER=console`) | Blocked |

---

## 2. Bugs / gaps closed this pass

1. **Discounts “Not found”** — production Fastify lacked promotions routes on the edge path; added Next.js `/api/host/properties/[id]/promotions/**` proxies calling `promotionsService` (list/create/update/pause/resume/delete/preview). Finance rules unchanged.  
2. **Uploads failing on mobile** — `/api/uploads/binary` 404 on Railway; mobile now uses `uploadBaseUrl` (Railway) with longer timeout, binary→`/api/uploads`→edge fallback; added Next.js `/api/uploads/binary`.  
3. **Location filling coordinates** — GPS fallback no longer writes lat/lng into address; normalizers reject `Location near x,y` wrappers; house numbers preserved in structured format.  
4. **Discount UI too compact** — Flutter + web create/edit forms: larger gaps, 48px targets, required labels, forest/ivory styling.  
5. **Check-in/out times not editable** — Flutter Times & fees now opens time pickers; payload sends `checkInTime`/`checkOutTime`; backend syncs columns from `thingsToKnow`.  
6. **Required publish validation** — FE (web + Flutter) aligned with BE missingFields (title, type, address, unit, coords, times, price, media); BE rejects coord-looking exactAddress.  

**Deploy note (2026-11-30):** Railway production **redeployed** from local tree (`railway up`, deployment `9b806143-9088-42a8-97e4-6c1d707e0236`, healthcheck `/health` OK). Post-deploy smoke: `GET/POST /api/host/properties/:id/promotions` and `POST /api/uploads/binary` on `https://il-production.up.railway.app` return **401 AUTH_REQUIRED** (route exists; not 404). Same 401 via edge rewrite on `https://ilestays.ng` and `https://ille-theta.vercel.app`. **Vercel CLI login expired** — Next.js App Router promotions/binary handlers not separately published; mobile/API traffic is unblocked via Railway + Next rewrite fallback.  

**FCM (this pass):** APK `1.0.4` installed + app relaunched while signed-in session present. Release builds strip `debugPrint`, so FG IlePush token lines were not observable in logcat; treat token registration as best-effort until a debug/probe build or admin device list confirms.

---

## 3. Migrations applied (Neon)

**No re-apply.** `0012`–`0016` remain applied from prior pass (17 rows in `drizzle.__drizzle_migrations`). Additive only; no data destroy this session.

---

## 4. Web Push VAPID

| Item | Status |
|------|--------|
| Public key (user-supplied) | **Implemented** — set in `.env` / `.env.local` as `WEB_PUSH_VAPID_PUBLIC_KEY` + `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (`BOiZd3H…apJc`, len 87) |
| Private key | **Blocked** — searched `.env`, `.env.local`, `.ile`, process env, agent stores: **not found**. Exact missing secret: `WEB_PUSH_VAPID_PRIVATE_KEY` |
| Subject | Default `mailto:support@ilestays.ng` (`WEB_PUSH_SUBJECT`) |
| Provider flag | `WEB_PUSH_PROVIDER=console` until private key is supplied (then set `webpush`) |
| Service worker | `public/sw.js` — push + notificationclick |
| Client | `src/lib/web-push-client.ts` — sync / enable / disable / revoke |
| Prefs UI | `/notifications/preferences` — Browser alerts enable/disable |
| Orchestrator | Continues to fan out `web_push` independently; skips cleanly when not send-ready |
| Invalid sub cleanup | `deactivateInvalidSubscription` — web_push only |
| Production `https://ilestays.ng/.../web-push/public-key` | Returns `configured:false` (prod env not yet updated) |
| Local browser smoke (`127.0.0.1:4177`) | **Browser verified:** `configured=true`, `sendReady=false`, SW registered, `PushManager=true`, `Notification.permission=granted`, `SMOKE_OK` |
| Live encrypted delivery to browser | **Blocked** on private key |

---

## 5. Notification verification per channel

| Channel | Provider | Status | Notes |
|---------|----------|--------|-------|
| In-app inbox | DB | **PASS** (prior) | Independent of push |
| Email | Resend | **PASS** (prior acceptance) | Independent |
| SMS | Termii | **Blocked** | `SMS_PROVIDER=console`; missing `TERMII_API_KEY` — does not block other channels |
| FCM | Firebase Admin | **Provider accepted** + **Physical partial** | Invalid-token probe → `The registration token is not a valid FCM registration token`. Device: FirebaseApp init success; token register needs authenticated session |
| Web push | VAPID | **Blocked** for live send | Public OK; private missing |

Quiet hours / prefs / categories / routing: covered by unit suites (see §8).

---

## 6. FCM real-device results

| Check | Result | Class |
|-------|--------|-------|
| Device | **Infinix X6517** · Android **12** (API 31) · serial `097784033D004799` · Wi‑Fi validated · ping 8.8.8.8 OK | Physical device verified |
| Storage before retry | `/data` ~99% full (~574 MB free) → first install `INSTALL_FAILED_INSUFFICIENT_STORAGE` | Observed |
| Free + install | `pm trim-caches` freed space (~2.0 GB avail); `adb install -r ile-1.0.3-release.apk` → **Success** (`lastUpdateTime=2026-11-30 14:12:02`) | Physical device verified |
| Package / version on device | `ng.ilestays.ile_mobile` · `versionName=1.0.3` · `versionCode=6` | Physical device verified |
| Launch | **PASS** — `am start -W` COLD → `MainActivity` Status ok; Flutter Impeller + `FLTFireContextHolder` + FA init | Physical device verified |
| Notification channels | Device created `ile_booking`, `ile_payment`, `ile_messages`, `ile_reminders`, `ile_promotions`, `ile_general` | Physical device verified |
| Notify permission | `POST_NOTIFICATION: allow` (Android 12; no runtime `POST_NOTIFICATIONS` API) | Physical device verified |
| Token → backend register | Log: `[IlePush] quiet token sync failed: Authentication required` and `enable failed: Authentication required` — `getToken()` reached registrar; **API register blocked without login** | Physical partial |
| FG / BG / terminated **visible** FCM | **Not verified** — no authenticated session ⇒ no backend-stored device token ⇒ no targeted live send this session. Do **not** claim display. | Blocked (login) |
| Admin API acceptance | Re-run `scripts/fcm_acceptance_probe.ts` → `CREDENTIALS_ACCEPTED_TOKEN_REJECTED` (`The registration token is not a valid FCM registration token`) | Provider accepted |
| Client re-register on login | Code path `PushMessagingService.syncAfterLogin()` + `onTokenRefresh` retained | Implemented |

**Honesty:** Physical install of **1.0.3+6**, Firebase bootstrap, Ilé notification channels, and FCM credential acceptance are verified. Visible FCM in FG/BG/terminated remains **unproven** until a logged-in session registers a real token and a live send is performed.

---

## 7. iOS / APNs status

**Blocked** — no `GoogleService-Info.plist` / APNs credentials. Does not block Android/backend.

---

## 8. Backend / web / Flutter test results

| Suite | Result |
|-------|--------|
| `tests/web-push-release-completion.test.ts` + `tests/notification-system-complete.test.ts` | **PASS 16/16** |
| `apps/mobile/test/core/durable_upload_queue_test.dart` + `device_token_registrar_test.dart` | **PASS 6/6** |
| Coverage added | VAPID helpers, JSON endpoint resolve, SW/client lifecycle sources, expired-sub cleanup filter, channel isolation modules, FCM `onTokenRefresh` contract, upload queue persist/cancel/publish-gate/concurrency |

Commands:

```bash
node --import tsx --test tests/web-push-release-completion.test.ts tests/notification-system-complete.test.ts
cd apps/mobile && flutter test test/core/durable_upload_queue_test.dart test/core/device_token_registrar_test.dart
```

---

## 9. Durable background uploads

| Capability | Status |
|------------|--------|
| Persistent queue (SharedPreferences JSON) | **Implemented** |
| Survive restart / re-queue `uploading` → `queued` | **Automated-test verified** |
| Bounded concurrency (default 2) | **Automated-test verified** |
| Progress + UI strip on host editor | **Implemented** |
| Retry / exponential backoff | **Implemented** |
| Auth refresh during upload | Uses existing `ApiClient` single-flight 401 retry |
| Cancel / remove / retry | **Automated-test verified** |
| Idempotent task ids | **Implemented** |
| States queued/uploading/completed/failed/cancelled | **Implemented** |
| Publish gate if required media pending/failed | **Automated-test verified** + wired in `_validateForPublish` |
| Temp file copy + cleanup on success | **Implemented** (`path_provider` support dir) |
| Image compression | Retained ImagePicker `imageQuality:85` / `maxWidth:2400` |

---

## 10. Channel isolation

| Check | Status |
|-------|--------|
| Separate adapters (Resend / Termii / FCM / VAPID) | **Automated-test verified** |
| Orchestrator fans out independently | **Automated-test verified** |
| Web push 404/410 deactivates only `web_push` devices | **Implemented** |
| Termii missing does not block others | **Confirmed** by design + env (`SMS_PROVIDER=console`) |

---

## 11. Android signing verification (1.0.3+6)

| Check | Result |
|-------|--------|
| Keystore | `C:\Users\user\.ile\android-release\ile-upload-keystore.jks` |
| Alias | `ile-upload` |
| `apksigner verify` | **PASS** — V2 DN `CN=Ile Stays, OU=Mobile, O=Ile Stays, L=Lagos, ST=Lagos, C=NG` |
| SHA-256 | `0a875c9ff52e867c16b61af245c1d60183890b4e7186123ba68f55a18821b4c6` |
| Package | `ng.ilestays.ile_mobile` |
| Version | **`1.0.3` (versionCode `6`)** — not mislabeled as 1.0.2+5 |

---

## 12–13. Signed APK path

**Primary:**  
`C:\Users\user\Desktop\NEXT_HOME\apps\mobile\build\app\outputs\flutter-apk\app-release.apk` (~62.9 MB)

**Copied artifact:**  
`C:\Users\user\Desktop\NEXT_HOME\apps\mobile\build\release-artifacts\ile-1.0.3-release.apk`

Install/device smoke: **PASS** (installed on Infinix X6517 after storage trim).

---

## 14. Keystore storage / recovery (no secrets)

Unchanged — see prior section. Passwords **not** printed. Gitignore for `*.jks` / `key.properties` retained.

---

## 15. Deployment status

| Target | Status |
|--------|--------|
| Neon schema | **PASS** — prior migrations stand |
| Railway backend (`il-production.up.railway.app`) | **DEPLOYED** 2026-11-30 — promotions + `/api/uploads/binary` live (401 without session) |
| Production API health | **PASS** — `{"status":"ok","service":"ile-backend-api",…}` |
| Edge `ilestays.ng` / `ille-theta.vercel.app` promotions | **PASS via Railway rewrite** (401); dedicated Next route files not redeployed (Vercel auth missing) |
| Mobile API base | `ApiConfig.baseUrl` → `https://ilestays.ng`; `uploadBaseUrl` → `https://il-production.up.railway.app` |
| Local web-push public key | **PASS** |
| Production web-push public key | **NOT UPDATED** on `ilestays.ng` yet (`configured:false`) |
| Cron reminders/campaigns | Still needs ops `x-cron-secret` wiring |

**Railway deploy URL:** https://railway.com/project/c20a3d19-774f-408c-b1ec-7c148f2c535d/service/0cb058e1-dd1b-466b-85dc-d0a5700f602f?id=9b806143-9088-42a8-97e4-6c1d707e0236

**Vercel blocker:** `vercel whoami` → login_required / logged out. Trigger: `vercel login` then `vercel --prod`, or push/connect GitHub → Vercel auto-deploy for `Shakefire/Il-`.

---

## 16. Remaining external blockers (precise)

1. **Vercel CLI auth** — expired; cannot publish Next App Router `/api/host/.../promotions/**` and `/api/uploads/binary` to edge. Functional API already served by Railway (+ rewrite). Re-auth with `vercel login` (or `VERCEL_TOKEN`) then `vercel --prod` if dedicated Next handlers are required.  
2. **`WEB_PUSH_VAPID_PRIVATE_KEY`** — required; then set `WEB_PUSH_PROVIDER=webpush` and redeploy backend/web.  
3. **`TERMII_API_KEY`** (+ `SMS_PROVIDER=termii`) — SMS only; does not block other channels.  
4. **Logged-in physical FCM display proof** — open app → sign in → Enable push → capture device token registration → send booking/payment/message event → observe FG/BG/terminated notification.  
5. **Production env** — ship VAPID public (and private) to hosted API so `/api/notifications/web-push/public-key` returns `configured:true`.  
6. **iOS APNs** credentials.  
7. **Live Paystack refunds / cash proof** — still sandbox/mock by policy.

---

## 17. Outstanding risks

- Quiet hours still **skip** push/SMS rather than re-queue (inbox/email continue).  
- Upload protocol remains base64/`/binary` (no multipart streaming).  
- Device storage nearly full (~99% `/data`) — may block future installs.  
- Prod web push not configured until secrets + redeploy.

---

## Acceptance matrix (mandatory items + this finish)

| # | Item | Status |
|---|------|--------|
| 1–5, 9–12, 14–15 | Prior host/auth/UX items | **PASS** (preserved) |
| 6 | Non-blocking / durable uploads | **PASS** (queue + tests); was PARTIAL |
| 7–8 | Upload/download speed opts | **PARTIAL** (compression + binary + queue; no CDN signed PUT) |
| 13 | FCM on signed APK | **PARTIAL→improved** — APK 1.0.3 installed + Firebase init; visible push **unproven** without login |
| Web push | VAPID lifecycle | **Implemented** locally; live send **Blocked** on private key |
| Tests + APK rebuild | | **PASS** — 16 node + 6 flutter; APK `1.0.3+6` |

---

## Evidence commands (reproducible)

```bash
# Tests
node --import tsx --test tests/web-push-release-completion.test.ts tests/notification-system-complete.test.ts
cd apps/mobile && flutter test test/core/durable_upload_queue_test.dart test/core/device_token_registrar_test.dart

# APK
cd apps/mobile && set GRADLE_USER_HOME=C:\Users\user\.gradle && flutter build apk --release
# artifact: build/release-artifacts/ile-1.0.3-release.apk

# Device
"%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" devices -l
adb install -r build/release-artifacts/ile-1.0.3-release.apk
adb shell dumpsys package ng.ilestays.ile_mobile | findstr version

# Local web-push smoke
node --import tsx scripts/web-push-smoke-server.mjs
# open http://127.0.0.1:4177/push-smoke.html
```
