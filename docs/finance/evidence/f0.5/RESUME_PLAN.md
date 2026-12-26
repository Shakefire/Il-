# Ready-to-resume plan after F0.5 unblocks

**Trigger:** Parent supplies `sk_test_` / `pk_test_` credentials + dashboard customer-fee confirmation, then re-runs this task from F0.5.

## Phase order (unchanged)

1. Complete F0.5 sandbox txns → write `GATE_RESULT.md`  
2. Only on **PASS** → F1 → F2 → F3 → F4  

## F0.5 execution steps (when unblocked)

1. Load sandbox env (local override; do not commit secrets).
2. Smoke: `GET https://api.paystack.co/balance` with test key → confirm test mode.
3. Control booking path (current gross-up ON): merchandise ₦110,000 → init → pay with Paystack test card → verify → capture webhook.
4. Candidate path: temporary local disable of `calculatePaystackFee` addition into `totalGuestPayment` / initialize amount only (non-prod). Init amount must be `11000000` kobo.
5. Compare guest charge vs double-fee; document amount vs fees semantics.
6. Replay webhook twice; assert single SUCCESS payment + single journal.
7. Fill checklist; set gate PASS or FAIL.

## F1 touch map (post-pass only)

| Change | Location |
|:---|:---|
| Remove app gross-up from charge authority | `pricing.service.ts`; booking snapshot; keep estimate helper labelled |
| Initialize = merchandise only | `payments.service.ts` `amountKobo` |
| Persist gateway fees | migration + `payments` schema (`gateway_fees` etc.); verify/webhook extract |
| Association rule | Use observed F0.5 amount semantics |
| Ledger | DR 1010 gross; CR 2010 M; CR 2030 F; clear 2030 appropriately |
| Feature flag | e.g. `FEE_GROSSUP_DISABLED` for cutover; legacy snapshots untouched |
| Client estimates | `src/lib/utils.ts`, `phase12-guest-estimate.ts`, BookingPanel/Modal — estimate only |

## F2 touch map

| Change | Location |
|:---|:---|
| Single refund calculator REF-A/B/C | New server module; wire admin + guest cancel |
| Policy windows (per authorized task) | FLEXIBLE / MODERATE / STRICT; snapshot on booking at confirm |
| Freeze unpaid entitlements | Settlement eligibility + payout transitions |
| Fix SUCCESSFUL settlement gap | `evaluateSettlementEligibility` include `SUCCESSFUL` |
| Host recovery waterfall | HELD → READY; skip PAID clawback; Ilé absorb remainder; 1040 Ilé-slice only |
| Late payment | Default REF-B; no revive expired booking |
| Admin / guest / host UI | Existing pages improved |

## F3 / F4

- Recon reports + ops docs sync (`README.md` Phase 7 rewrite to locked model)
- Hardening: idempotency, concurrency, RBAC, integer Naira, monitoring tests

## Explicit residuals already decided by this task authorization

Where task text locks values that SPEC §13 left open:

| Residual | Decision for implementation |
|:---|:---|
| R1 PAID clawback | **No** automatic clawback |
| R3 Cancellation % | FLEXIBLE / MODERATE / STRICT tables as in task |
| R6 Late payment | **REF-B** |
| R7 Booking status | Full cancel refund → CANCELLED; partial → CONFIRMED; refund status separate |

R4 (amount vs fees shape) still requires F0.5 evidence before coding association.

## Tests to run after each phase (focused)

- Pricing / fee path unit tests
- Refund A/B/C boundary matrix
- Freeze + settlement SUCCESSFUL
- Host recovery waterfall
- Ledger balance + 2030/5010
- Avoid full unrelated flaky suites while building
