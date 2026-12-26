# Ilé Platform — F5 Staging Financial Acceptance & Release Gate

**Date:** 2026-11-29 (updated post-settlement follow-through)  
**Workspace:** `C:\Users\user\Desktop\NEXT_HOME`  
**Primary spec:** [`FINANCIAL_IMPLEMENTATION_SPEC.md`](./FINANCIAL_IMPLEMENTATION_SPEC.md)  
**Prior:** [`POST_IMPLEMENTATION_REMEDIATION_REPORT.md`](./POST_IMPLEMENTATION_REMEDIATION_REPORT.md), [`F0.5_F4_IMPLEMENTATION_REPORT.md`](./F0.5_F4_IMPLEMENTATION_REPORT.md)  
**Evidence:** [`evidence/f5/`](./evidence/f5/) · Settlement recon: [`evidence/f5/SETTLEMENT_RECON.md`](./evidence/f5/SETTLEMENT_RECON.md)  
**Production cutover (human-only):** [`PRODUCTION_CUTOVER_CHECKLIST.md`](./PRODUCTION_CUTOVER_CHECKLIST.md)  
**Sandbox credentials:** `.env.sandbox` (`sk_test` / `pk_test` only — live `.env` keys unused)

---

## A. Executive verdict

### **PASS — ready for production-readiness review**

Real Paystack **TEST** REF-A / REF-B / REF-C refunds reached terminal provider status **`processed`**, with deducted amounts matching locked calculations (₦0 variance). Concurrency both lock orders, provider failure/recovery mapping, immutable calculation snapshots, and focused financial + Flutter parity regressions passed. The prior CONDITIONAL PASS was lifted after settlement verification.

This is **not** production deploy authorization. Cutover remains a separate human-approved checklist ([`PRODUCTION_CUTOVER_CHECKLIST.md`](./PRODUCTION_CUTOVER_CHECKLIST.md)). Provider-in-DB-transaction risk is **formally accepted** as residual P1 (see §F) — not an unexplained money defect.

---

## B. Test evidence

| Suite / command | Environment | Count | Result | Notes |
|:---|:---|:---:|:---|:---|
| `npx tsx --test tests/f1-f2-finance-engine.test.ts` (+ post-impl in bundle) | local | 9 + 10 | **PASS** | Floor assertion included |
| `node scripts/f5-staging-refund-execute.mjs` | Paystack TEST `.env.sandbox` | 3 | **Provider accepted** | Then settled via poll |
| `node scripts/f5-poll-refund-settlement.mjs` | Paystack TEST | 3 | **All terminal processed** | `settlement-final-summary.json` |
| `npx tsx --test tests/f5-payout-refund-concurrency.test.ts` | PGlite | 4 | **4/4 PASS** | |
| `npx tsx --test tests/f5-provider-failure-recovery.test.ts` | PGlite | 4 | **4/4 PASS** | |
| `npx tsx --test tests/post-impl-remediation-finance.test.ts` | local | 10 | **10/10 PASS** | In focused bundle |
| `npx tsx --test tests/webhook-http-idempotency.test.ts` | PGlite + `EMAIL_PROVIDER=console` | 2 | **2/2 PASS** | Runner may hang after PASS (F5-D5); assertions green |
| `npx tsx --import ./tests/force-local-db.mjs --test tests/phase2-finance-gaps.test.ts` | PGlite | 10 | **10/10 PASS** | exit 0 |
| `npx tsx --import ./tests/force-phase4-db.mjs --test tests/phase4-remediation.test.ts` | PGlite (re-seeded) | 11 | **11/11 PASS** | Fixed stale DB missing `calculation_snapshot` via `initAndSeedDb` |
| `flutter test test/core/finance_parity_test.dart` | `apps/mobile` | 4 | **4/4 PASS** | |
| Host KYC / listings / full notifications | — | — | **NOT RUN** | Focused finance gate |

**Mocks vs live:** B/C use mocks. A + settlement poll use **real** `api.paystack.co` with `sk_test`.

---

## C. Transaction evidence (REF-A / REF-B / REF-C)

Staging charge/refund: `scripts/f5-staging-refund-execute.mjs`. Settlement: `scripts/f5-poll-refund-settlement.mjs` → provider `GET /refund/{id}`.

Merchandise init ₦110,000 (Acc ₦100,000 + Ilé ₦10,000). Guest charged 11,177,665 kobo. Refundable gross uses **floor** naira.

### Settlement (authoritative provider)

| Method | Refund id | Payment ref | Expected ₦ | Provider amount / deducted (kobo) | Status | refunded_at (UTC) |
|:---|:---|:---|---:|---:|:---|:---|
| **REF-A** | 19383910 | ile_f5_A_1795979342510_chg | 55,000 | 5,500,000 / 5,500,000 | **processed** | 2026-11-29T19:15:04Z |
| **REF-B** | 19383912 | ile_f5_B_1795979375576_chg | 111,776 | 11,177,600 / 11,177,600 | **processed** | 2026-11-29T19:15:04Z |
| **REF-C** | 19383920 | ile_f5_C_1795979408487_chg | 100,000 | 10,000,000 / 10,000,000 | **processed** | 2026-11-29T19:30:04Z |

### Funding / policy fields (from staging execute)

| Method | Acc / Ilé / Fee | Calculated | Host recovery (est.) | Ilé contribution | 1040 role |
|:---|:---|---:|---:|---:|:---|
| REF-A 50% | 100k / 10k / 1776 | 55,000 | 55,000 | 0 | ILE_SLICE_ONLY |
| REF-B full | 100k / 10k / 1776 | 111,776 | 100,000 | 11,776 | ILE_SLICE_ONLY |
| REF-C 100% Acc | 100k / 10k / 1776 | 100,000 | 100,000 | 0 | ILE_SLICE_ONLY |

**App path note:** These three provider refunds were executed via the Paystack TEST script using locked calculator amounts (not a durable app DB booking ledger for the same rows). `executeAdminRefund` journal/recovery/snapshot behaviour is proven in local suites. Optional `F5_LIVE_PAYSTACK=1` app smoke remains a hardening item (P2), not a settlement blocker.

Artefacts: `evidence/f5/settlement-*.json`, `settlement-final-summary.json`, `SETTLEMENT_RECON.md`, `ref-*-result.json`.

---

## D. Concurrency evidence

| Scenario | Result | Notes |
|:---|:---|:---|
| **1 — Refund first, concurrent withdrawal** | **PASS** | No duplicate PAID on same entitlement |
| **2 — Payout PROCESSING first, then refund** | **PASS** | `HOST_PAYOUT_PROCESSING`; amount unchanged |
| HELD / READY / PAID / frozen | **PASS** | No PAID clawback; frozen skips withdraw |
| Two concurrent refunds | **PASS** | Consuming totals ≤ gross |
| Process kill/restart | **PARTIAL** | Not simulated this session |

---

## E. Reconciliation evidence

Full table: [`evidence/f5/SETTLEMENT_RECON.md`](./evidence/f5/SETTLEMENT_RECON.md).

### Provider vs expected (final)

| Item | Expected | Provider | Diff | Resolution |
|:---|---:|---:|---:|:---|
| REF-A | 55,000 | 55,000 processed | **0** | **OK** |
| REF-B | 111,776 | 111,776 processed | **0** | **OK** |
| REF-C | 100,000 | 100,000 processed | **0** | **OK** |
| Fractional charge 11,177,665 kobo | floor persist | — | ₦0.65 design | Floor by F5-D1 fix |

### Expected app journals (template) vs suite proof

| Account | Expected treatment | Evidence |
|:---|:---|:---|
| 1010 | CR provider refund portion | Suite execute journals balance |
| 1040 | Ilé slice only (esp. REF-B residual) | Funding plan + phase4 |
| 2010 | DR provider portion | Suite |
| 2020 | Recovery when recognized; never claw PAID | Concurrency + recovery tests |
| 2030 / 5010 | Fee clear / REF-B absorb | post-impl + execute path |
| 4010 / 5020 | Check-in / payout fee | Unchanged |

**App ledger rows for refund ids 19383910/12/20:** absent by staging-script design — **not** an unexplained money variance. Provider settlement amounts match calculations with **₦0** diff.

**Unexplained variance:** **none**.

---

## F. Outstanding risk register

| ID | Sev | Issue | Disposition |
|:---|:---|:---|:---|
| F5-D1 | P0 | Kobo round-up blocked REF-B | **CLOSED — FIXED** (`koboToNairaFloor`) |
| F5-D2 | P1 | Provider call inside DB transaction | **FORMALLY ACCEPTED** (see below) |
| F5-D3 | P2 | Settlement latency pending→processed | **CLOSED** — all three now `processed` |
| F5-D4 | P2 | Live `executeAdminRefund` not chained to these three provider ids | **ACCEPTED residual** — optional smoke |
| F5-D5 | P2 | Test runner hang after PASS (email/open handles) | **MITIGATED** — prefer `EMAIL_PROVIDER=console`; abnormal exit codes after green assertions noted |

### F5-D2 — Formal acceptance (provider-in-DB-txn)

| Field | Statement |
|:---|:---|
| **Decision** | **Accept residual risk** for F5 gate; no broad outbox redesign in this phase |
| **Rationale** | Ambiguous/failed outcomes already map to `RECONCILIATION_REQUIRED` / `FAILED` with `restoreHostEntitlement`; advisory lock + status guards prevent double spend in tested paths; moving provider I/O fully out of the txn is a multi-step orchestration change beyond “minimal independently testable fix” without redesigning reservation/finalize boundaries |
| **Residual exposure** | Long-held DB locks during slow Paystack; process kill mid-call may leave PENDING/RECON until ops verifies provider ref and finalizes |
| **Mitigations** | (1) Never treat ambiguous as SUCCESSFUL; (2) reuse provider refs / idempotency keys; (3) RECON retains freeze/reservation; (4) restore on verified failed/reversed; (5) monitoring for stranded PROCESSING/RECON (cutover checklist §11) |
| **Owner** | Engineering lead (hardening backlog) + Finance ops (RECON runbook) |
| **Revisit when** | Production incident or scheduled hardening sprint — prefer minimal two-phase reserve→provider→finalize with tests, still without a full outbox platform |

No unresolved **P0**. Residual **P1** is accepted with owner/mitigations (not “unfixed silent”).

---

## G. Production gate (DO NOT EXECUTE)

Canonical human checklist: [`PRODUCTION_CUTOVER_CHECKLIST.md`](./PRODUCTION_CUTOVER_CHECKLIST.md).

Summary: migrations 0012/0013, env/`FEE_GROSSUP_DISABLED`, live Paystack keys/permissions, dashboard customer-fee confirm, webhooks, backup/rollback, initial recon, historical 2030, monitoring, support escalation, staging↔prod diffs — **each requires human approval**.

---

## H. Final recommendation

Ilé is **ready for a formal production-readiness review** on financial safety grounds evidenced here: terminal Paystack TEST settlement for REF-A/B/C with zero amount variance, concurrency and recovery proofs, immutable refund snapshots, and green focused regressions.

**Do not deploy to production from this session.** Execute only the human cutover checklist under explicit GO from Engineering + Finance (+ Product/exec as required).

---

### Code / docs in F5 + follow-through

- Floor fee/paid helpers; snapshot columns (`0013`); F5 concurrency/provider tests; staging + settlement scripts  
- `phase4-remediation.test.ts` — `initAndSeedDb` so disposable DB gets snapshot columns  
- `webhook-http-idempotency.test.ts` — force console email  
- Reports: this file, `evidence/f5/SETTLEMENT_RECON.md`, `PRODUCTION_CUTOVER_CHECKLIST.md`

---

*End of F5 staging acceptance report.*
