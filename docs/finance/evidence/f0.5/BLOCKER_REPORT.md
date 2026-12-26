# F0.5 Sandbox Gate — BLOCKER REPORT

**Status:** **BLOCKED — GATE NOT PASSED**  
**Date:** 2026-11-29  
**Workspace:** `C:\Users\user\Desktop\NEXT_HOME`  
**Authority:** `docs/finance/FINANCIAL_IMPLEMENTATION_SPEC.md` §4 + task mandate  
**Runtime financial code modified:** **No** (gate rule enforced)

---

## Verdict

**Do not proceed to F1–F4.**  
`PAYSTACK_SECRET_KEY` in the workspace is a **live** key (`sk_live_…`), not a Paystack **test/sandbox** key (`sk_test_…`). The F0.5 mandate requires actual sandbox transactions. Using live keys would charge real money and is forbidden for this gate.

No sandbox initialize / verify / webhook / settlement evidence was collected. Results were **not** fabricated.

---

## What was attempted

| Step | Result |
|:---|:---|
| Read `FINANCIAL_IMPLEMENTATION_SPEC.md` + `docs/finance/README.md` | Done |
| Locate Paystack credentials in workspace env files | Done — `.env`, `.env.local` |
| Classify secret key mode (`sk_test_` vs `sk_live_`) | **LIVE** (`sk_live_…`, length 48) |
| Classify public key mode | **LIVE** (`pk_live_…`) in `.env` and `.env.local` |
| Search for alternate `sk_test_` credentials | **None found** in `.env`, `.env.local`, or `.env.example` |
| Call Paystack sandbox initialize / charge / verify / webhook | **Not executed** (would hit live API) |
| Capture dashboard customer-bears-fee evidence | **Not available** (no dashboard access provided) |
| Modify pricing/payment/refund/ledger runtime | **Not done** (blocked by gate) |

---

## Exact missing items (unblock list)

Provide **all** of the following before F0.5 can resume:

1. **Paystack TEST secret key** — `PAYSTACK_SECRET_KEY=sk_test_…` (sandbox only; never paste live into this gate workflow).
2. **Paystack TEST public key** — `PAYSTACK_PUBLIC_KEY` / `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY=pk_test_…`.
3. **Dashboard confirmation** that **Customer bears fee / fee bearer = ENABLED** on the **test** business (screenshot or written confirmation with business name redacted as needed).
4. Ability to complete **two** Paystack test checkouts (test card) for merchandise **₦110,000** (Acc+Ilé):
   - Control: app gross-up **ON** (current behaviour)
   - Candidate: app gross-up **OFF** (temporary non-prod branch/build only)
5. Access to capture / export for the same references:
   - Initialize request/response (`amount` in kobo)
   - Verify response (`amount`, `fees`, `fees_split`, `id`, `paid_at`, `status`)
   - `charge.success` webhook payload (or dashboard event log)
   - Sandbox balance / settlement note after both txns
6. Confirmation that webhook delivery can reach a local/staging URL (or accept manual re-post of signed webhook for idempotency proof).
7. Explicit go-ahead to place test keys in a **local-only** env (e.g. `.env.sandbox` / override) without overwriting production live keys.

---

## Environment evidence (redacted)

| Variable | Location | Observed |
|:---|:---|:---|
| `PAYSTACK_SECRET_KEY` | `.env` | `sk_live_…` (LIVE) — **blocks F0.5** |
| `PAYSTACK_PUBLIC_KEY` | `.env` | `pk_live_…` (LIVE) |
| `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | `.env` + `.env.local` | `pk_live_…` (LIVE) |
| `PAYSTACK_MOCK_TRANSFERS` | `.env` | `false` |
| Test keys | repo | **Absent** |

Audits (`docs/audits/PHASE1_IMPLEMENTATION_REPORT.md`) also note production was previously transitioned from test to live keys — consistent with this finding.

---

## Pre-gate code ground truth (non-runtime analysis only)

Re-verified against current code; matches locked spec claims where noted:

| Area | Current behaviour | Path |
|:---|:---|:---|
| App gross-up | `totalGuestPayment = accommodationSubtotal + calculatePaystackFee(...)` | `backend/src/modules/pricing/pricing.service.ts` |
| Initialize amount | `amountKobo = booking.totalAmount * 100` (includes app fee today) | `backend/src/modules/payments/payments.service.ts` |
| Persist Paystack `fees` | **No** `gateway_fees` column; schema has `amount`, `rawPayload` only | `backend/src/db/schema/payments.ts` |
| Admin refunds | Fund from **1040** only; host payable not recovered | `backend/src/modules/finance/admin-refund.service.ts` |
| Settlement eligibility | Blocks `PROCESSED` but **omits `SUCCESSFUL`** | `FinanceService.evaluateSettlementEligibility` ≈ L1099 |
| 2030 → 5010 clear | Defined; not systematically cleared on fee lifecycle | `ledger.service.ts` / COA |

---

## Gate checklist status (S1–S8)

| # | Item | Status |
|:---|:---|:---|
| S1 | Gross-up OFF merchandise booking | **NOT RUN** |
| S2 | Initialize amount = M × 100 | **NOT RUN** |
| S3 | Guest charge (no double fee) | **NOT RUN** |
| S4 | Verify `amount` / `fees` / `fees_split` | **NOT RUN** |
| S5 | Webhook association + idempotency | **NOT RUN** |
| S6 | Booking ↔ payment ↔ ledger association | **NOT RUN** |
| S7 | Sandbox balance / settlement | **NOT RUN** |
| S8 | Negative control (gross-up ON double fee) | **NOT RUN** |

**Pass criteria met:** none.  
**Fail criteria triggered:** credential mode = live / sandbox unavailable.

---

## Ready-to-resume plan (after credentials)

1. Install test keys in a **sandbox-only** env file (do not commit; keep live keys separate).
2. Confirm Dashboard **customer-bears-fee = ON** on the test account; store redacted screenshot under `docs/finance/evidence/f0.5/`.
3. Run **control** txn (gross-up ON) for M=₦110,000; save redacted init/verify/webhook + guest charge note.
4. On a **non-production** branch only, temporarily disable app gross-up for candidate path (or use a feature-flagged local override) — still do not merge F1 until gate passes.
5. Run **candidate** txn (gross-up OFF); capture same artefacts; fill `EXPECTED_VS_ACTUAL.md`.
6. Replay duplicate `charge.success` webhook; confirm single payment/journal.
7. Write `GATE_RESULT.md` with PASS/FAIL; only then authorize F1→F4.

See also: `CHECKLIST.md`, `RESUME_PLAN.md` in this folder.

---

## Explicit non-claims

- F0.5 did **not** pass.
- F1–F4 were **not** implemented.
- No production financial runtime behaviour was changed.
- No live Paystack charges were initiated for this gate.
- Automated unit tests alone cannot satisfy F0.5.
