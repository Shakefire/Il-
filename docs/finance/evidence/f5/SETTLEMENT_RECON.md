# F5 Settlement & Reconciliation — REF-A / REF-B / REF-C

**Polled:** 2026-11-29 (Paystack TEST via `.env.sandbox` / `sk_test` only)  
**Source:** `GET https://api.paystack.co/refund/{id}` — provider-reported status is authoritative  
**Artefacts:** `settlement-final-summary.json`, `settlement-ref-a.json`, `settlement-ref-b.json`, `settlement-ref-c.json`

## Terminal settlement

| Method | Provider refund id | Payment reference | Expected ₦ | Provider amount (kobo) | Deducted (kobo) | Status | refunded_at (UTC) | Amount match |
|:---|:---|:---|---:|---:|---:|:---|:---|:---|
| REF-A | 19383910 | ile_f5_A_1795979342510_chg | 55,000 | 5,500,000 | 5,500,000 | **processed** | 2026-11-29T19:15:04Z | yes |
| REF-B | 19383912 | ile_f5_B_1795979375576_chg | 111,776 | 11,177,600 | 11,177,600 | **processed** | 2026-11-29T19:15:04Z | yes |
| REF-C | 19383920 | ile_f5_C_1795979408487_chg | 100,000 | 10,000,000 | 10,000,000 | **processed** | 2026-11-29T19:30:04Z | yes |

All three reached terminal **processed**. No failed/reversed outcomes. Diff expected vs provider amount = **₦0** for each.

## Provider vs expected (money)

| Item | Expected | Provider | Diff | Explanation | Resolution |
|:---|---:|---:|---:|:---|:---|
| REF-A guest credit | 55,000 | 55,000 | 0 | 50% × (Acc+Ilé)=50%×110,000 | **OK** |
| REF-B guest credit | 111,776 | 111,776 | 0 | Full floored gross (txn 11,177,665 kobo) | **OK** |
| REF-C guest credit | 100,000 | 100,000 | 0 | 100% × accommodation only | **OK** |
| REF-A fee excluded | fee not in base | amount excludes fee | 0 | SPEC REF-A | **OK** |
| REF-B includes fee slice | gross includes fee | full floored gross | 0 | SPEC REF-B | **OK** |
| REF-C Ilé/fee excluded | Acc only | 100,000 | 0 | SPEC REF-C | **OK** |

## Expected app ledger journals (if executeAdminRefund posted)

Staging Workstream A charged/refunded via Paystack TEST script using locked calculator amounts. These three provider refunds were **not** posted through a durable app DB ledger for the same booking rows. Expected journal shapes (from SPEC + `admin-refund.service.ts`) for an app execute:

| Method | Event | Legs (₦) | Balance |
|:---|:---|:---|:---|
| REF-A (host recovers 55k, Ilé slice 0) | BOOKING_REFUND_PROVIDER | DR 2010 55,000 / CR 1010 55,000 | balances |
| REF-B (host recovers Acc; Ilé slice ≈ Ile+fee residual) | ADMIN_REFUND_RESERVED → SETTLED (1040/1050/5030); BOOKING_REFUND_PROVIDER; PAYSTACK_FEE_ABSORBED (5010) | DR=CR per journal | balances |
| REF-C (host recovers 100k Acc) | BOOKING_REFUND_PROVIDER | DR 2010 100,000 / CR 1010 100,000 | balances |

Local suite evidence that execute path journals balance: `tests/f5-provider-failure-recovery.test.ts`, `tests/post-impl-remediation-finance.test.ts`, phase2/phase4 finance suites.

## Account inspection checklist

| Account | Staging provider run | Notes |
|:---|:---|:---|
| 1010 | Expected CR on provider portion | No app journal rows for these three provider ids (script path) |
| 1020 | Unused by refund | — |
| 1040 | Ilé slice only (REF-B residual) | Role unchanged |
| 2010 | Expected DR on provider portion | — |
| 2020 | Host recovery post-recognition | Pre-check-in staging estimate used host entitlement projection |
| 2030 / 5010 | REF-B fee absorb path | Proven in unit/execute mocks |
| 4010 | Check-in recognition only | Not required for these cancel-style refunds |

## Unexplained variance

**None** on provider settlement amounts vs locked calculations.  
**Scope note:** App ledger rows for these exact Paystack refund ids are absent by design of the F5 staging script path — not an unexplained money difference. Follow-up smoke (`F5_LIVE_PAYSTACK=1` + `executeAdminRefund`) remains optional hardening, not a settlement blocker.
