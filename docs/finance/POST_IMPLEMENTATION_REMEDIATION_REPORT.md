# Ilé Financial System — Post-Implementation Remediation Report

**Date:** 2026-11-29  
**Workspace:** `C:\Users\user\Desktop\NEXT_HOME`  
**Primary spec:** [`FINANCIAL_IMPLEMENTATION_SPEC.md`](./FINANCIAL_IMPLEMENTATION_SPEC.md) (authoritative)  
**Prior report:** [`F0.5_F4_IMPLEMENTATION_REPORT.md`](./F0.5_F4_IMPLEMENTATION_REPORT.md)  
**F0.5 gate:** **PASSED** (unchanged) — `docs/finance/evidence/f0.5/GATE_RESULT.md`

---

## A. Executive summary

P0 defects from the F0.5–F4 report were remediated in-repo: admin refund preview now uses the same funding planner as execution; pre-check-in host recovery no longer posts invalid 2020 journals and restores entitlements on provider failure; customer-borne Paystack fees clear 2030 via `FEE_CLEARING`; Flutter/web estimates align with merchandise-only initialize; concurrent refund locking and webhook HTTP idempotency were verified on local PGlite.

**Production readiness decision:** **NOT READY — REMEDIATION INCOMPLETE**

Remaining gaps: live staging sandbox refund execute against Paystack test API was not re-run in this session; production migration cutover / live dashboard settings / Neon apply remain out of scope; full monorepo unrelated suites were intentionally not run (per focused-then-relevant rule). Separate deployment authorization is still required after staging verification.

---

## B. Original outstanding issues

| Issue (from F0.5–F4 report §12/§14) | Resolution |
|:---|:---|
| Admin refund preview partially legacy (1040 full-amount messaging) | **Fixed** — `getAdminRefundPreview` uses `buildRefundFundingPlan`; UI shows guest / host / Ilé / provider labels |
| Host recovery journal may fail if 2020 not recognized | **Fixed** — skip 2020 journal pre-check-in; restore payouts on FAILED/REVERSED |
| Webhook HTTP replay not executed | **Fixed (local)** — Next route + HMAC + duplicate event id; evidence under `evidence/post-impl/` |
| Flutter estimate surfaces not audited | **Fixed (targeted)** — merchandise vs fee labels; backend `/refund-estimate`; Dart parity tests |
| Exhaustive phase2–phase9 suite not run | **Partial** — ran focused + phase2-gaps + phase4 + Flutter finance; others NOT TESTED |
| Production deploy / live keys | **Out of scope** — sandbox/test only; F0.5 preserved |

### Defect map (investigation)

| ID | Current impl | Root cause | Files | Financial consequence | Fix |
|:---|:---|:---|:---|:---|:---|
| D1 | Preview ignored REF calculator | Legacy preview API | `admin-refund.service.ts` | Wrong shortfall vs 1040 | Shared `refund-funding.service.ts` |
| D2 | Browser could submit arbitrary amounts | No drift/manual gate | execute + admin UI | Silent amount mismatch | Snapshot token + manualAdjustment audit |
| D3 | Pre-check-in recovery skipped journal but failed refund left cancel | No restore path | `host-recovery.service.ts` | Host entitlement permanently consumed | `restoreHostEntitlement` |
| D4 | 2030 credited, never cleared | Missing FEE_CLEARING | `ledger.service.ts` | Uncleared fee escrow | DR 2030 / CR 1010 on payment |
| D5 | Flutter gross-up display | Client estimate + fee | `guest_price_estimate.dart` | Misleading Ilé fee | Merchandise primary; fee estimate only |
| D6 | Concurrent refunds both succeed | Empty refund FOR UPDATE | `admin-refund.service.ts` | Double spend | `pg_advisory_xact_lock` |

---

## C. Admin refunds

- **Calculator:** `refund-calculator.service.ts` remains sole REF-A/B/C math.
- **Funding plan:** `refund-funding.service.ts` builds identical plan for preview + execute (method, %, host recovery estimate, Ilé slice, snapshot token).
- **Preview fields (§4.2):** booking ref, payment refs, A/I/F/G, prior/pending refunds, remaining, method, %, base, calculated amount, host entitlement status, host recovery, Ilé-funded, expected provider amount, policy snapshot, explicit labels: refundable to guest / recoverable from host / funded by Ilé / awaiting provider.
- **1040:** Returned as `fundingAccount: "1040"` with `fundingAccountRole: "ILE_SLICE_ONLY"` — never labeled as funding the entire refund.
- **Drift:** If preview token present and method/% changed without `manualAdjustment` → `CALCULATION_DRIFT`. Explicit amount ≠ calculated → treated as audited manual adjustment (reason required).
- **UI:** Admin modal updated; “Preview only — not a completed refund”; outdated “funds only from 1040” copy removed.

---

## D. Host recovery

| Stage | Treatment |
|:---|:---|
| Pre-check-in (2020 not recognized) | Cancel/reduce HELD/READY payouts only; **no** DR 2020; guest funds remain on 2010 until provider/Ilé journals |
| Post-check-in (recognized) | DR 2020 / CR 2010 for recovered amount |
| PAID | Never clawed back |
| PROCESSING | Block recovery (`HOST_PAYOUT_PROCESSING`) |
| Provider FAILED/REVERSED | `restoreHostEntitlement` reverses payout mutations + reverse journal if posted |
| RECONCILIATION_REQUIRED | Keep freeze + recovery reserved until ops resolves |

Waterfall: host unpaid → Ilé slice (1040) for unrecovered Ilé components → provider confirms guest credit.

---

## E. Paystack fee accounting

| Step | Treatment |
|:---|:---|
| Initialize | Merchandise only (FEE-1; F0.5 PASS) |
| Verify/webhook | Persist `gateway_fees`; associate M+F |
| Journal receive | DR 1010 G / CR 2010 M / CR 2030 F |
| Fee clearing | `FEE_CLEARING`: DR 2030 / CR 1010 (customer-borne; 2030 does not accumulate) |
| REF-B absorb | DR 5010 / CR 2030 (or CR 1010 if already cleared) |
| 1040 | Never absorbs customer-borne fees as commission |

Historical journals immutable; clearing is additive new journals only. Production 2030 backfill **not run** (requires auth).

---

## F. Payment / refund / payout lifecycle

```
Guest pay (merchandise init) → verify/webhook → BOOKING_PAYMENT_RECEIVED + FEE_CLEARING
  → HELD payout (+24h hold) → check-in → CHECKIN_RECOGNITION (2020/4010)
Guest/admin cancel → FREEZE unpaid → REF preview → execute waterfall
  → provider success → SUCCESSFUL (+ CANCELLED if full) | FAILED → restore | RECON → hold
Settlement eligibility blocks REQUESTED/APPROVED/PENDING/RECON/PROCESSED/SUCCESSFUL + frozen rows
```

---

## G. Webhook and concurrency testing

| Test | Result | Evidence |
|:---|:---|:---|
| Next `POST /api/payments/webhook` invalid signature | PASS | `tests/webhook-http-idempotency.test.ts` |
| Same event id twice; ≤1 payment journal | PASS | same + `evidence/post-impl/WEBHOOK_HTTP_IDEMPOTENCY.md` |
| phase2 duplicate charge/transfer/refund webhooks | PASS (10/10) | `tests/phase2-finance-gaps.test.ts` |
| Concurrent admin refunds same booking | PASS | advisory lock + EXCEEDS_REFUNDABLE |
| Live Paystack sandbox HTTP from staging server | NOT TESTED | Use F0.5 evidence; no sk_live |

---

## H. Flutter and web parity

| Surface | Change |
|:---|:---|
| Flutter estimate | Merchandise = stay; fee = gateway estimate only; `isFinalPayable=false` |
| Flutter cancel | Fetches `GET /api/bookings/:id/refund-estimate` (REF-C); shows estimate ≠ completed |
| Backend | `getGuestRefundEstimate` — no Dart REF formulas |
| Web admin | Preview breakdown from server plan |
| Tests | `apps/mobile/test/core/finance_parity_test.dart` + phase11_15 (8/8 PASS) |

---

## I. Reconciliation

OPS doc updated with 2030 clearing table and exception cues. Exception classes: missing fees, uncleared 2030, SUCCESSFUL without provider id, frozen shown as available, recovery left after FAILED, 1040 used for full accommodation.

Provider-vs-ledger production export: **NOT TESTED** (sandbox only; F0.5 numbers remain reference).

---

## J. Database changes

- Existing additive migration `0012_f1_f2_finance.sql` preserved.
- Seed ALTERs already apply 0012 columns on PGlite init.
- No destructive changes; no per-host COA; no second wallet.
- No new production migration required for this remediation (logic-only + docs). Optional future: persist `calculation_snapshot` column (currently in `admin_notes`).

---

## K. Files changed (high level)

**Backend:** `refund-funding.service.ts` (new), `admin-refund.service.ts`, `host-recovery.service.ts`, `ledger.service.ts`, `finance.service.ts`, `bookings.service.ts`, `bookings.routes.ts`  

**Web:** admin refund modal (`src/app/admin/page.tsx`), `src/lib/api.ts`, refund preview/process routes  

**Flutter:** `guest_price_estimate.dart`, `ile_api.dart`, `reservation_status_screen.dart`, `finance_parity_test.dart`  

**Tests:** `post-impl-remediation-finance.test.ts`, `webhook-http-idempotency.test.ts`, phase2-gaps + phase4 assertion updates  

**Docs:** this report, `OPS_RECONCILIATION.md`, `evidence/post-impl/`

---

## L. Tests

| Command | Result |
|:---|:---|
| `npx tsx --test tests/f1-f2-finance-engine.test.ts tests/post-impl-remediation-finance.test.ts` | **19/19 PASS** |
| `tsx --import force-local-db.mjs --test tests/phase2-finance-gaps.test.ts` | **10/10 PASS** |
| `tsx --import force-phase4-db.mjs --test tests/phase4-remediation.test.ts` | **11/11 PASS** |
| `tsx --test tests/webhook-http-idempotency.test.ts` | **2/2 PASS** |
| `flutter test test/core/finance_parity_test.dart test/core/phase11_15_guest_flow_test.dart` | **8/8 PASS** |

Obsolete assertion updates (explained): phase2 EXPIRED bare reject → late refund without revival; phase2 recon reserve = Ilé slice not full amount; phase4 insufficient-1040 uses REF-B.

---

## M. Outstanding issues

1. Staging Paystack **test** refund execute end-to-end not re-run this session.
2. Production Neon migration apply / live dashboard customer-fee confirmation — blocked on ops authorization.
3. Broader suites (phase5–9 full, KYC/listings, notifications) — NOT TESTED here (focused finance first).
4. Provider call still inside DB transaction (residual lock-duration risk); durable outbox remains a follow-up hardening item.
5. Historical uncleared 2030 production balances — recon + authorized backfill only; not executed.

---

## N. Production readiness decision

### **NOT READY — REMEDIATION INCOMPLETE**

Rationale: P0 code fixes and local verification are in place, but staging sandbox refund execute + production cutover checklist items remain, and unrelated regression batteries were intentionally deferred. Do **not** deploy with live keys from this session.

---

## Verification matrix (§16)

| # | Item | Status | Evidence |
|:---:|:---|:---|:---|
| 1 | Admin preview = execution calculator | **PASS** | funding plan + phase4 + post-impl tests |
| 2 | REF-A/B/C amounts | **PASS** | f1-f2 + post-impl |
| 3 | 1040 Ilé slice only | **PASS** | computeIleFundedSlice + UI copy |
| 4 | Pre-check-in recovery (no false 2020) | **PASS** | host-recovery service + tests |
| 5 | Post-check-in recovery journals | **PASS** | recognitionOccurred path |
| 6 | Failed refund restores host entitlement | **PASS** | restoreHostEntitlement + phase2 failed path |
| 7 | FEE_CLEARING 2030→1010 | **PASS** | ledger.service + unit identity test |
| 8 | 5010 on REF-B absorb | **PASS** | executeAdminRefund |
| 9 | Freeze unpaid; settlement SUCCESSFUL block | **PASS** | existing F2 + wallet frozen projection |
| 10 | Concurrent refund safety | **PASS** | advisory lock + phase2 race |
| 11 | Webhook HTTP idempotency | **PASS** | webhook-http-idempotency.test.ts |
| 12 | Flutter/web estimate parity | **PASS** | finance_parity_test + refund-estimate API |
| 13 | phase2 finance gaps regression | **PASS** | 10/10 |
| 14 | phase4 remediation regression | **PASS** | 11/11 |
| 15 | Live staging Paystack refund | **NOT TESTED** | — |
| 16 | Production ledger↔provider recon | **NOT TESTED** | — |
| 17 | F0.5 gate validity | **PASS** | GATE_RESULT.md unchanged |
| 18 | Full app unrelated batteries | **NOT TESTED** | by design |

---

## Definition of done (§20) checklist

1. Admin preview + execute same calc — **YES**  
2. Pre/post check-in host recovery balanced — **YES**  
3. 1040 Ilé-only — **YES**  
4. Actual Paystack fees recognized — **YES** (code path; F0.5 evidence)  
5. 2030 reconciled (no unexplained accumulation on new payments) — **YES** for new journals; historical prod backfill **NO**  
6. 5010 correct on absorb — **YES**  
7. Successful refunds cannot release affected unpaid entitlements — **YES** (cancelled/reduced + SUCCESSFUL settlement block)  
8. Manual/automatic payout respect freezes — **YES** (existing + frozen wallet)  
9. Duplicate webhook HTTP cannot duplicate money — **YES** (local)  
10. Concurrent refund/payout safety — **YES** (refund race); payout×refund race **PARTIAL**  
11. Relevant regression suites — **YES** (focused set)  
12. Flutter/web agree with backend — **YES**  
13. Recon can identify differences — **YES** (docs + prior recon tools)  
14. Historical data intact — **YES**  
15. Automated tests + this report — **YES**

---

*End of report.*
