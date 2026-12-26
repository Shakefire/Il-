# Financial Implementation Specification (Locked F0)

**Status:** F0 locked; **F0.5 PASSED** (sandbox evidence in `docs/finance/evidence/f0.5/`); F1–F4 implementation landed 2026-11-29 — see `F0.5_F4_IMPLEMENTATION_REPORT.md`.  
**Document version:** 1.0.0-LOCKED (+ implementation notes)  
**Date:** 2026-11-29  
**Audience:** Engineering, Finance Controllers, Product  
**Related architecture:** [`docs/finance/README.md`](./README.md)  
**Authority:** Stakeholder-locked F0 decisions below supersede prior Phase 2/4/9 refund funding behaviour where they conflict.

---

## 1. Purpose & scope

### 1.1 Purpose

Carry locked F0 financial decisions into an implementation-ready plan covering:

1. Removal of application-level Paystack fee gross-up (after sandbox verification).
2. A three-method refund engine (A / B / C).
3. Host recovery waterfall with Ilé absorption of unrecovered balance.
4. Restriction of account **1040** to Ilé-funded components only.
5. Preservation of check-in + 24h payout hold, plus freeze of unpaid host entitlements during relevant refund/cancel processing.

### 1.2 In scope (future implementation phases)

- Pricing / checkout amount composition after dashboard customer fee is confirmed ON.
- Persistence and association of Paystack `fees` from verify/webhook.
- Refund amount calculation, method selection, funding waterfall, freeze rules.
- Ledger journals for customer-borne fees, fee expense recognition (2030 → 5010), refund funding, host recovery.
- Settlement eligibility updates for `SUCCESSFUL` refunds and freeze states.
- Admin/guest UI copy and estimate surfaces aligned to new formulas.
- Tests, recon reports, operational docs.

### 1.3 Out of scope / non-goals

- **No runtime financial code changes in this specification task.**
- No production schema mutations, journal postings, or data backfills as part of writing this doc.
- No per-host Chart of Accounts.
- No rewrite of Paystack Transfer / NUBAN recipient flows except where freeze/hold interacts with payout status.
- No change to commission *rate* product model (embedded commission in guest nightly) unless Product opens that separately.
- No clawback of **PAID** host payouts unless Product explicitly locks a clawback policy (see §12).

---

## 2. Locked decisions (authoritative requirements)

| ID | Requirement |
|:---|:---|
| **FEE-1** | Paystack Dashboard **customer fee remains ENABLED**. Application-level fee gross-up is removed **only after** sandbox verification proves dashboard ON + app gross-up OFF works for amount, fees, settlement, and verify/webhook association. |
| **REF-A** | **Refund A (Normal partial):** `percentage × (accommodation + Ilé fees)`, **excluding** Paystack fees. |
| **REF-B** | **Refund B (Full):** full original guest payment, **including** Paystack fees. Ilé absorbs any non-recoverable Paystack fee. |
| **REF-C** | **Refund C (Cancellation policy):** `percentage × accommodation only` (Ilé fees and Paystack fees excluded from the base). |
| **HOST-1** | Host recovery first where available and contractually permitted; Ilé absorbs the unrecovered balance. |
| **FUND-1** | Account **1040** is restricted to **Ilé-funded components** — it is **not** the sole source of accommodation refunds. |
| **HOLD-1** | Preserve existing **check-in + 24-hour** payout hold (`platform_settings.payoutHoldHours`, default 24). |
| **FREEZE-1** | Freeze unpaid host entitlements while a relevant cancellation/refund is being processed. |

---

## 3. Current-state verification (re-audit claims, re-checked)

Ground truth as of this document. Paths are relative to repo root.

| Claim | Verified? | Evidence |
|:---|:---|:---|
| App still grosses up via `calculatePaystackFee` | **Yes** | `backend/src/modules/pricing/pricing.service.ts` — `calculatePaystackFee`, used in `calculateFromHostBase` / `calculateFromGuestPrice` / `resolveStayPricing` so `totalGuestPayment = accommodationSubtotal + paystackFee`. Client mirror: `src/lib/utils.ts`, `src/lib/phase12-guest-estimate.ts`, `BookingPanel` / `BookingModal`. |
| Initialize amount = `totalAmount * 100` | **Yes** | `backend/src/modules/payments/payments.service.ts` ≈ L269–L300 (`amountKobo = booking.totalAmount * 100`). |
| Initialize “has no bearer” | **Superseded** | Current code **does** send `Authorization: Bearer ${env.PAYSTACK_SECRET_KEY}` on initialize (≈ L295) and verify (≈ L1779). Treat prior “no bearer” note as stale. |
| Paystack `fees` never persisted from verify/webhook | **Yes** | `payments` schema (`backend/src/db/schema/payments.ts`) has no `fees` column. `verifyPayment` / `processSuccessfulPayment` use booking snapshot `paystackFeeAmount`, not `body.data.fees`. Full JSON may sit in `raw_payload` but is not extracted. |
| Admin refunds fund from 1040 only; host rows untouched | **Yes** | `backend/src/modules/finance/admin-refund.service.ts` — reserve 1040→1050, settle via 5030; comments and `HOST_PAYABLE_TOUCHED` guard; host payable/earnings/payouts not debited. |
| Guest cancel REQUESTED ≈ paid − estimated/recorded fee | **Yes** | `bookings.service.ts` `cancelBooking` ≈ L1231–L1246: `refundableAmount = max(0, grossPaid − paystackFeeAmount)`. |
| Cancellation policy on property not used in refund calc | **Yes** | Policy lives in `ThingsToKnow.cancellationPolicy` (`properties.service.ts`); **no** refund math references it. |
| Settlement eligibility blocks `PROCESSED` but not `SUCCESSFUL` | **Yes** | `FinanceService.evaluateSettlementEligibility` ≈ L1099: open statuses include `PROCESSED` but **omit** `SUCCESSFUL`. Admin path marks success as `SUCCESSFUL` (`admin-refund.service.ts` ≈ L342). |
| 2030 credited, never cleared to 5010 | **Yes** | `LedgerService.recordBookingPayment` credits **2030**; `ACCOUNT_CODES.PROCESSING_EXPENSE` (**5010**) is defined but **no** posting clears 2030→5010. |
| Host wallet = payout projection; check-in + 24h hold | **Yes** | Wallet SQL projection over `payouts` statuses; `recordBookingPayment` schedules `HELD` with `checkIn + payoutHoldHours` (default 24). |

---

## 4. Sandbox verification gate (pre-F1) — F0.5

**Gate rule:** Do **not** remove app gross-up until every checklist item passes on **Paystack test/sandbox** with Dashboard **Customer bears fee = ON**.

### 4.1 Preconditions

1. Dashboard: Customer fee / fee bearer setting **ENABLED** (customer pays gateway fee).
2. App still grossing up (current production behaviour) for the control case, then a branch/build with gross-up **OFF** for the candidate case.
3. Known test booking: accommodation + Ilé fees (commission-inclusive merchandise) = **₦110,000** canonical example below (or equivalent).

### 4.2 Checklist

| # | Step | Capture | Pass criteria |
|:---|:---|:---|:---|
| S1 | Create booking with **gross-up OFF**; merchandise = accommodation + Ilé fees only | Booking snapshot: `accommodationSubtotal`, `hostCommissionAmount`, `hostNetAmount`, `paystackFeeAmount`, `totalAmount` | `totalAmount === accommodationSubtotal` (no app-added fee). `paystackFeeAmount` may be 0 or estimate-only until verify. |
| S2 | `POST` initialize | Request body `amount` (kobo), response `authorization_url` / `access_code` | Amount sent = merchandise × 100 (e.g. 11_000_000 for ₦110,000). Bearer auth present. |
| S3 | Complete Paystack checkout as guest | Checkout UI: amount charged to card | Guest is charged merchandise **+** Paystack-applied customer fee (not double-grossed). |
| S4 | `GET /transaction/verify/:reference` | Persist: `data.amount`, `data.fees`, `data.fees_split` (if any), `data.status`, `data.id`, `paid_at`, raw JSON | `amount/100` equals what guest paid (merchandise + fee) **or** documented Paystack rule for amount vs fees when customer bears fee; `fees` > 0 when fee applied. |
| S5 | Webhook `charge.success` | Same fee fields; `webhook_events` row; payment `SUCCESS` | Idempotent; associates to same `payments.reference`; no double journal. |
| S6 | Association rules | Booking ↔ payment ↔ ledger | Amount match tolerance (±₦1 existing rule in payments association) accounts for fee composition; booking confirms only on correct association. |
| S7 | Settlement / balance | Paystack balance / settlement view (sandbox) | Fee deducted per Paystack; Ilé expected net ≈ merchandise − (fee if merchant-borne) — with customer fee ON, merchant settlement should reflect merchandise (fee borne by customer). Document actual sandbox numbers. |
| S8 | Negative control | One run with **gross-up ON** + dashboard ON | Detect **double fee** (guest overcharged). Confirms why gross-up must be removed only after S1–S7 pass. |

### 4.3 Fail criteria (block F1)

- Guest charged app fee **and** dashboard fee (double gross-up).
- Verify/webhook missing or zero `fees` when checkout showed a fee (cannot trust association).
- Initialize amount still includes estimated fee while dashboard also adds fee.
- Booking confirmation / ledger posts wrong total (off by fee amount).

### 4.4 Artefacts to attach before F1

- Redacted Paystack initialize request/response.
- Verify JSON (amount, fees, reference, id).
- Webhook payload excerpt for same reference.
- Screenshot or note of Dashboard customer-fee setting.
- Spreadsheet row: expected vs actual guest charge, fees, settlement.

---

## 5. Target fee flow (FEE-1)

### 5.1 Checkout amount sent to Paystack

After F0.5 pass and F1 cutover for **new bookings**:

```
merchandise = accommodation + Ilé fees
            = hostNetAmount + hostCommissionAmount
            = accommodationSubtotal  (existing snapshot field)

initialize.amount (kobo) = merchandise × 100
```

**Do not** add `calculatePaystackFee(merchandise)` into `totalAmount` for initialize.

### 5.2 What guest pays

| Component | Bearer |
|:---|:---|
| Accommodation (host share) | Guest |
| Ilé fees (platform commission) | Guest |
| Paystack domestic fee | Guest (Dashboard customer fee ON) |

Guest card charge ≈ `merchandise + paystack_fees` as applied by Paystack.

### 5.3 What is persisted

| Field / store | Target |
|:---|:---|
| `bookings.accommodationSubtotal` | Merchandise (accommodation + Ilé fees) |
| `bookings.hostNetAmount` / `hostCommissionAmount` | Unchanged split model |
| `bookings.paystackFeeAmount` | **Authoritative value from Paystack** after verify/webhook (`data.fees`), not solely pre-init estimate |
| `bookings.totalAmount` | **Gross guest payment** = merchandise + confirmed Paystack fee (once known); until verify, may equal merchandise with fee pending |
| `payments.amount` | Amount associated to success — must match verified paid amount (merchandise + fee) within tolerance |
| New recommended: `payments.gateway_fees` (or extract from payload) | Integer Naira Paystack `fees` from verify/webhook |

UI estimates may still *display* an estimated fee using `calculatePaystackFee` as **estimate only**, clearly labelled, not written into initialize amount.

### 5.4 Association / verify rules when Paystack adds fee

1. Initialize with merchandise only.
2. On verify/webhook success:
   - Read `paidAmountNaira = round(data.amount / 100)`.
   - Read `gatewayFees = round(data.fees)` (or Paystack’s documented unit — confirm kobo vs naira in sandbox; persist in Naira consistently).
   - Accept association if `paidAmountNaira` equals `merchandise + gatewayFees` (±₦1) **or** equals merchandise if Paystack reports fee separately without inflating `amount` (record which sandbox behaviour is true; implement the observed rule).
3. Reject / recon path if paid amount cannot be explained by merchandise ± fees.
4. Idempotent: second webhook does not double-post journals.

### 5.5 Ledger posting model for customer-borne fees

**Payment received (target):**

| Leg | Account | Amount |
|:---|:---|:---|
| DR | 1010 Paystack Clearing | Gross paid (merchandise + fee) |
| CR | 2010 Advance Guest Deposits | Merchandise (`accommodationSubtotal`) |
| CR | 2030 Paystack Fee Escrow | Confirmed Paystack fee |

**Fee recognition (target — currently missing):** when fee is economically incurred / non-refundable path, or on settlement policy event:

| Leg | Account | Amount |
|:---|:---|:---|
| DR | 2030 Paystack Fee Escrow | Fee |
| CR | 1010 Paystack Clearing | Fee |

and/or expense recognition when Ilé absorbs fee (e.g. REF-B):

| Leg | Account | Amount |
|:---|:---|:---|
| DR | 5010 Payment Processing Expense | Absorbed fee |
| CR | 2030 Paystack Fee Escrow | Absorbed fee |

Exact trigger (payment settle vs refund absorb) is an implementation detail inside F1/F2 acceptance tests; **2030 must not remain permanently uncleared** for completed fee lifecycle.

### 5.6 Treatment of 2030 / 5010

| Account | Keep? | Clarification |
|:---|:---|:---|
| **2030** | Yes | Liability/escrow for customer-collected gateway fees until cleared or absorbed. |
| **5010** | Yes | Expense when Ilé bears non-recoverable Paystack fee (REF-B absorb, failed recovery, etc.). |
| Historical | New journals only | Do not rewrite old payment journals; clear forward via new events where ops requires. |

---

## 6. Target refund engine

### 6.1 Canonical money labels (use everywhere)

Using locked example **100k / 10k / 1775**:

| Label | Symbol | Example (₦) | Snapshot source |
|:---|:---|---:|:---|
| Accommodation | `A` | 100,000 | `hostNetAmount` (host base × nights) |
| Ilé fees | `I` | 10,000 | `hostCommissionAmount` |
| Merchandise | `M = A + I` | 110,000 | `accommodationSubtotal` |
| Paystack fee | `F` | 1,775 | Confirmed `paystackFeeAmount` / gateway fees (**note:** `calculatePaystackFee(110000)` currently yields **1,777**; use **confirmed** Paystack `fees` in production math; 1,775 is the stakeholder example figure) |
| Gross paid | `G = M + F` | 111,775 | Verified payment total / `totalAmount` after fee confirm |

### 6.2 Method selection rules

| Method | When to use |
|:---|:---|
| **REF-B (Full)** | Product/admin selects full goodwill or mandatory full return of guest payment; or policy says 100% of original charge including gateway fee. |
| **REF-C (Cancellation policy)** | Guest-initiated cancel under listing `cancellationPolicy`; percentage from policy table (§12 residual until Product locks %). |
| **REF-A (Normal partial)** | Admin/support partial refund that returns a % of merchandise (accommodation + Ilé fees), not gateway fee — default “normal partial” when not full and not pure policy-accommodation. |

Admin UI must require an explicit **method** (A/B/C) before amount finalize. Guest path opens `REQUESTED` with engine-proposed method + amount; admin may adjust within policy.

### 6.3 Formulas

Let `p` = refund percentage in `[0, 1]`.

```
REF-A:  refundAmount = round(p × (A + I)) = round(p × M)
        # excludes F

REF-B:  refundAmount = G
        # includes F; Ilé absorbs non-recoverable F (Paystack may not return fee)

REF-C:  refundAmount = round(p × A)
        # accommodation only; excludes I and F
```

**Examples (p = 1.0 unless noted):**

| Method | p | Amount |
|:---|---:|---:|
| A | 100% | 110,000 |
| A | 50% | 55,000 |
| B | — | 111,775 |
| C | 100% | 100,000 |
| C | 50% | 50,000 |

### 6.4 Inputs / outputs

**Inputs:** booking snapshots (`A`,`I`,`M`,`F`,`G`), selected method, `p` (A/C), prior consumed refunds, verified payments, payout status, freeze state, cancellation policy code.

**Outputs:**

- `refundableAmount`, `nonRefundableProcessingFee` (for A/C typically `F` retained; for B `0` retained from guest perspective — Ilé expense).
- `refundMethod` (`A`|`B`|`C`), `refundPercent`.
- Funding plan (Paystack refund request amount + host recovery + 1040 Ilé components).
- Freeze actions on host entitlements.

### 6.5 Cancellation policy → % mapping

Policy enum today: `FLEXIBLE_48H` | `MODERATE_5D` | `STRICT` in `ThingsToKnow` (`properties.service.ts`). **Not used in calc today.**

**Implementation must** load policy from property `things_to_know.cancellationPolicy` (snapshot onto booking at confirm recommended) and map to `p` for **REF-C**.

Exact % tables are **Product residual** (§12). Placeholder structure only:

| Policy | Window | Suggested structure (NOT locked) |
|:---|:---|:---|
| FLEXIBLE_48H | ≥48h before check-in / else | TBD % |
| MODERATE_5D | ≥5d / else | TBD % |
| STRICT | Always / none | TBD % |

Until Product locks tables, REF-C execution in F2 must fail closed or require admin override with audit — do not invent percentages in code.

### 6.6 Admin vs guest paths

| Path | Behaviour |
|:---|:---|
| **Guest cancel** (paid) | Keep “no direct Paystack refund by guest”. Create/keep `REQUESTED` with engine-proposed method/amount (policy → C, else product default). Booking stays settle-blocked / frozen per FREEZE-1. |
| **Admin approve/execute** | Selects or confirms method; runs funding waterfall; calls Paystack refund API for provider portion; posts journals; updates refund status to `SUCCESSFUL` / failure / recon. |
| **Late payment recon** | Still REQUESTED for admin; prefer REF-B (full paid amount) unless Product says otherwise — guest should not lose money on expired window captures. |

---

## 7. Funding & host recovery waterfall (HOST-1, FUND-1)

Ordered steps for executing a computed `refundAmount`:

### Step 0 — Preconditions

- Verified `payments.status = SUCCESS` exists.
- Idempotency key; no double-consume of prior `SUCCESSFUL`/`PROCESSED`/`PENDING`/`RECONCILIATION_REQUIRED` amounts beyond remaining refundable.
- FREEZE-1 already applied (or apply atomically at start).

### Step 1 — Paystack refund (provider)

- Request Paystack refund for `min(refundAmount, refundable_on_transaction)`.
- On REF-B, request full `G` where provider allows; if provider keeps fee, remaining fee → Ilé absorb (5010).
- Insufficient Paystack / provider reject → do not silently mark success; recon or partial path with audit.

### Step 2 — Host recovery (HOST-1)

Where contractually permitted and funds still unpaid to host, recover from host entitlement on **this booking’s** payout/earnings before using Ilé cash:

| Payout status | Recovery |
|:---|:---|
| **HELD** | Reduce/cancel entitlement for recovered portion; preferred. |
| **READY_FOR_PAYOUT** | Reduce/cancel before withdrawal; preferred. |
| **PROCESSING** | Block new recovery that races transfer; wait for terminal transfer state or admin recon. Do not double-pay host. |
| **PAID** | **Do not claw back** without explicit Product policy (§12). Treat as unrecovered → Ilé absorbs. |
| **CANCELLED** | Nothing left to recover. |

Never debit unrelated bookings’ host balances for this refund.

### Step 3 — Ilé absorbs remainder (FUND-1)

- Unrecovered balance after Steps 1–2 is Ilé’s cost.
- **1040 may fund only Ilé-funded components**, e.g.:
  - Platform commission portion being returned to guest (`I` share of refund).
  - Absorbed Paystack fee expense funding where cash must leave platform (REF-B fee).
  - Goodwill beyond recoverable host/Paystack amounts that Product classifies as Ilé-funded.
- **1040 must not** be the sole/automatic funder of **host accommodation (`A`)** when host recovery is available (HELD/READY).
- If 1040 insufficient for the *Ilé-only* slice → block that slice with clear shortfall (retain today’s safety posture for Ilé cash), without debiting host wallets beyond Step 2 rules.

### Step 4 — Protect host entitlements vs complete guest refunds

- Guest refund completion is gated on funding plan success (Paystack + recovery + Ilé slice).
- Do not mark refund `SUCCESSFUL` if guest was not credited by provider for the provider portion.
- Do not leave host `READY_FOR_PAYOUT` for amounts already promised back to guest.

### Double-pay prevention

- Idempotent refund execution (existing idempotency key pattern in `admin-refund.service.ts`).
- Row-lock booking + refund + payout (`FOR UPDATE`).
- Consuming statuses include both `SUCCESSFUL` and `PROCESSED`.
- Settlement eligibility must treat both as blocking (fix gap: add `SUCCESSFUL`).

---

## 8. Freeze rules (FREEZE-1, HOLD-1)

### 8.1 HOLD-1 (unchanged)

- Payout remains `HELD` until guest check-in confirmed **and** `scheduledFor` (check-in + `payoutHoldHours`, default **24**) elapsed.
- Do not shorten hold as part of fee/refund work.

### 8.2 Which states freeze unpaid host entitlements

Freeze when any **relevant** refund/cancel is open for the booking:

- `refunds.status ∈ { REQUESTED, APPROVED, PENDING, RECONCILIATION_REQUIRED }`
- Optionally keep freeze through provider in-flight until terminal success/fail.
- Guest paid cancel path that creates `REQUESTED` (today’s `cancelBooking`) **must** freeze.

**Frozen means:**

- `evaluateSettlementEligibility` → not eligible (extend status list to include **`SUCCESSFUL`** as terminal block for release-of-earnings where refund consumed stay value; see below).
- Payout must not transition `HELD` → `READY_FOR_PAYOUT` while freeze active.
- Host withdrawal must not pick frozen booking payouts.
- AUTOMATIC payout mode must respect freeze (no instant release around open refund).

### 8.3 Unblock conditions

| Condition | Action |
|:---|:---|
| Refund `REJECTED` / `FAILED` / `REVERSED` and no other open refund | Unfreeze; resume normal hold/settlement rules. |
| Refund `SUCCESSFUL` (or legacy `PROCESSED`) that cancels stay entitlement | Keep host entitlement cancelled/reduced; settlement remains blocked for that booking’s original earnings. |
| Partial refund with remaining host share | Unfreeze only the **remaining** host entitlement; keep reduced amount. |

### 8.4 Interaction with SUCCESSFUL + settlement eligibility

**Bug to fix in F2:** `evaluateSettlementEligibility` currently blocks `PROCESSED` but not `SUCCESSFUL`. After admin refund success, settlement could incorrectly proceed.

**Target:** block settlement when:

```
status IN (
  'REQUESTED','APPROVED','PENDING','RECONCILIATION_REQUIRED',
  'PROCESSED','SUCCESSFUL'
)
```

…or equivalent “consumes guest funds / cancels stay” flag. Product may allow settlement after *rejected* refunds only.

---

## 9. Ledger & COA changes

### 9.1 Accounts kept / clarified

| Code | Name | Notes |
|:---|:---|:---|
| 1010 | Paystack Clearing | Gross collections / refunds |
| 1020 | Operating Bank | Host payouts |
| **1040** | Platform Commission Funds | **Ilé-funded components only** (update description; remove “only account that may fund admin guest refund” as sole-source language) |
| 1050 | Commission Funds Reserved | Reserve Ilé slice in-flight |
| 2010 | Advance Guest Deposits | Merchandise escrow |
| 2020 | Host Settlement Payable | Host share after recognition |
| 2030 | Paystack Fee Escrow | Customer fee pass-through |
| 4010 | Platform Commission Revenue | Check-in recognition |
| 5010 | Payment Processing Expense | Ilé-absorbed gateway fees |
| 5020 | Payout Transfer Fee | Unchanged |
| 5030 | Guest Refunds From Commission | Ilé-funded refund expense |

**No per-host COA.**

### 9.2 Journals per event (target model)

1. **BOOKING_PAYMENT_RECEIVED** — DR 1010 / CR 2010 / CR 2030 (gross = M+F).  
2. **FEE_CLEARING or FEE_EXPENSE** — clear 2030 appropriately (§5.5).  
3. **CHECKIN_RECOGNITION** — DR 2010 / CR 2020 / CR 4010 (unchanged timing; HOLD-1).  
4. **COMMISSION_ALLOCATION** — DR 1040 / CR 1010 for commission cash (timing unchanged unless Product says otherwise).  
5. **HOST_RECOVERY_ON_REFUND** — reduce 2020 / earnings / payout; balanced legs TBD in F2 design (e.g. DR 2020 CR 2010 or CR 1010 depending on whether recognition occurred).  
6. **ADMIN_REFUND_RESERVED / SETTLED** — 1040/1050/5030 **only for Ilé slice**, not full accommodation.  
7. **BOOKING_REFUND_PROVIDER** — DR 2010 (or suitable) / CR 1010 for Paystack-returned merchandise portion.  
8. **PAYSTACK_FEE_ABSORBED** — DR 5010 / CR 2030 (REF-B).

### 9.3 Historical migration notes

- **New journals only** — do not rewrite historical payment journals.
- **Fee cutover:** apply merchandise-only initialize + fee persistence to **new bookings** after F1 flag/date.
- In-flight bookings created under gross-up remain on snapshot math; refund engine should use **snapshotted** `totalAmount` / fee fields for those rows.
- Optionally feature-flag `FEE_GROSSUP_DISABLED=true` post–F0.5.

---

## 10. Code touch map (plan only — no edits in this task)

| Area | Files / functions (expected) |
|:---|:---|
| **Pricing** | `backend/src/modules/pricing/pricing.service.ts` — stop adding fee into `totalGuestPayment` post-gate; keep `calculatePaystackFee` as estimate helper. Booking create in `bookings.service.ts` snapshot fields. |
| **Payments** | `payments.service.ts` — `initializeBookingPayment` amount; `verifyPayment` / `processSuccessfulPayment` persist `fees`; association tolerance; late payment refund proposal. Schema: `payments.ts` (+ migration) for `gateway_fees` if added. |
| **Bookings / cancel** | `bookings.service.ts` `cancelBooking` — method-aware REQUESTED amount; freeze trigger; stop naïve `paid − fee` as sole rule. |
| **Admin refund** | `admin-refund.service.ts`, `finance.service.ts` approve/process — method A/B/C, waterfall, 1040 Ilé-only slice, host recovery. |
| **Settlement / freeze** | `FinanceService.evaluateSettlementEligibility`, `tryReleaseSettlementForBooking`, `processDueSettlements`, `handlePostPaymentPayout` — include `SUCCESSFUL`; honour FREEZE-1; AUTOMATIC mode. |
| **Ledger** | `ledger.service.ts` — fee clear 2030→5010/1010; refund journals; update 1040 account description; host recovery journals. |
| **Properties / policy** | `properties.service.ts` ThingsToKnow; booking snapshot of policy; policy → % mapper module (new). |
| **UI estimates** | `src/lib/utils.ts`, `phase12-guest-estimate.ts`, `BookingPanel.tsx`, `BookingModal.tsx`, admin refund panels in `src/app/admin/page.tsx` — copy: 1040 not sole accommodation funder; method labels; estimate vs charged fee. |
| **Flutter / host** | Host wallet/payout UI if it assumes READY during open refunds — align with freeze. |
| **Tests** | `tests/phase1-financial-engine.test.ts`, `phase2-finance-rules.test.ts`, `phase4-remediation.test.ts`, `phase5-production-acceptance.test.ts`, `phase7-*`, new F1/F2 suites. |
| **Docs** | This spec; update `docs/finance/README.md` Phase 7; audits notes as needed. |

---

## 11. Phased implementation plan

### F0 — Decisions locked ✅

- **Goals:** Stakeholder lock FEE-1 … FREEZE-1.  
- **Deliverables:** This specification.  
- **Acceptance:** Spec reviewed; no runtime code required.  
- **Dependencies:** Re-audit complete.  
- **Rollback:** N/A.

### F0.5 — Sandbox gate

- **Goals:** Prove dashboard customer fee ON + app gross-up OFF.  
- **Deliverables:** Checklist artefacts (§4); go/no-go memo.  
- **Acceptance:** All S1–S8 pass; no double fee.  
- **Dependencies:** F0; Paystack test keys; Dashboard access.  
- **Rollback:** Keep gross-up ON; do not ship F1.

### F1 — Fee path

- **Goals:** Merchandise-only initialize; persist fees; association; ledger 2030/5010 path for new bookings.  
- **Deliverables:** Pricing/payment/ledger changes; feature flag; tests.  
- **Acceptance:** New booking: initialize amount = M; verify stores F; guest charge = M+F; journals balance; no double fee with dashboard ON.  
- **Dependencies:** F0.5 pass.  
- **Rollback:** Re-enable gross-up flag; Dashboard setting unchanged (still ON).

### F2 — Refund engine + freeze + host recovery

- **Goals:** REF-A/B/C; waterfall; FREEZE-1; settlement `SUCCESSFUL` fix; 1040 Ilé-only.  
- **Deliverables:** Engine module; admin/guest wiring; ledger events; tests.  
- **Acceptance:** §12 test matrix rows for refunds/freeze/funding pass.  
- **Dependencies:** F1 recommended for fee-inclusive REF-B accuracy; can stub F on legacy snapshots.  
- **Rollback:** Feature-flag old 1040-only executor for emergencies (document risk: violates FUND-1).

### F3 — Recon / reporting / docs

- **Goals:** Ops visibility: fee variance, absorbed fees, host recovery vs 1040 usage, open freezes.  
- **Deliverables:** Admin reports; runbooks; README Phase 7 rewrite.  
- **Acceptance:** Controllers can explain one booking’s fee + refund funding end-to-end.  
- **Dependencies:** F2.  
- **Rollback:** Reports-only; low risk.

### F4 — Hardening

- **Goals:** Race tests (PROCESSING payout vs refund), AUTOMATIC mode, idempotency under webhook retry, load on freeze checks.  
- **Deliverables:** Stress/unit tests; any remaining Product decisions from §12 implemented.  
- **Acceptance:** No double-pay; no settlement during freeze; PAID clawback policy enforced as locked.  
- **Dependencies:** F2–F3; Product answers.  
- **Rollback:** Tighten to MANUAL-only hosts if AUTOMATIC unsafe.

---

## 12. Test plan & acceptance criteria

Map each locked ID to tests:

| ID | Test focus |
|:---|:---|
| FEE-1 | Gross-up off + dashboard on: charge, fees persisted, init amount = M |
| REF-A | 50%/100% of M; F not included |
| REF-B | Amount = G; Ilé 5010 absorbs non-returned F |
| REF-C | % of A only; I and F excluded |
| HOST-1 | Recovery from HELD then READY; PROCESSING waits; PAID skipped |
| FUND-1 | 1040 used only for Ilé slice; accommodation from host recovery / provider first |
| HOLD-1 | READY only after check-in + 24h |
| FREEZE-1 | Open REQUESTED blocks settlement & withdrawal |

**Additional cases:**

1. Insufficient Paystack refundable balance → no false SUCCESSFUL; recon path.  
2. Refund after host **READY** → recovery reduces/cancels READY row.  
3. Refund after host **PAID** → no silent clawback; Ilé absorbs; audit.  
4. Double-pay prevention: duplicate execute + duplicate webhook.  
5. Settlement eligibility blocks **SUCCESSFUL** as well as **PROCESSED**.  
6. Guest cancel creates REQUESTED with correct engine proposal; freeze on.  
7. Legacy grossed-up booking still refunds using its snapshot G/F.  
8. Example numbers 100k/10k/1775 exercised in unit tests (allow 1775 vs 1777 estimate variance by injecting confirmed F).

---

## 13. Open risks / residual decisions (Product)

| # | Topic | Why open | Needed before coding |
|:---|:---|:---|:---|
| R1 | **PAID host clawback** | Locked text says recover where available; PAID is bank-disbursed. Spec defaults to **no clawback**. | Confirm never claw back PAID, or define legal/ops clawback. |
| R2 | **AUTOMATIC payout mode** | Can release before check-in today; conflicts with HOLD-1/FREEZE-1 intent. | Confirm AUTOMATIC still allowed; must obey freeze + hold. |
| R3 | **Cancellation % tables** | `FLEXIBLE_48H` / `MODERATE_5D` / `STRICT` have **no** % implementation. | Lock % by window for REF-C. |
| R4 | **Paystack `amount` vs `fees` shape** | Customer fee ON may change whether `amount` is gross or net. | F0.5 must record actual sandbox shape; association rule depends on it. |
| R5 | **Estimate 1775 vs formula 1777** | Stakeholder example vs `calculatePaystackFee(110000)`. | Always prefer gateway `fees`; treat 1775 as illustrative. |
| R6 | **Late payment method** | Spec suggests REF-B; not explicitly locked. | Confirm. |
| R7 | **Booking status on SUCCESSFUL refund** | Admin path today leaves booking status unchanged; legacy ledger path cancelled booking. | Product: cancel booking on full refund? keep CONFIRMED on partial? |
| R8 | **1040 real cash proof** | Prior audits blocked live refunds when 1040 unverified. | Still required for Ilé-slice live Paystack execution. |
| R9 | **Policy snapshot** | Policy only on property JSON today; host can change after book. | Snapshot policy onto booking at payment confirm. |

---

## 14. Explicit confirmation (this task)

- This document is a **specification only**.
- **No financial application runtime code** was modified to produce it (no pricing, Paystack, refund, ledger, wallet, payout, or schema implementation changes).
- Durable path: `docs/finance/FINANCIAL_IMPLEMENTATION_SPEC.md`.
- Architecture guide `docs/finance/README.md` remains historical/current-state description until F3 updates it to match this locked model.

---

*Maintained for implementation handoff. F0 locked 2026-11-29.*
