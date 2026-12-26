# Finance operations & reconciliation (F3)

**Status:** Active after F1/F2 cutover + post-implementation remediation  
**Related:** [`FINANCIAL_IMPLEMENTATION_SPEC.md`](./FINANCIAL_IMPLEMENTATION_SPEC.md), [`README.md`](./README.md), [`POST_IMPLEMENTATION_REMEDIATION_REPORT.md`](./POST_IMPLEMENTATION_REMEDIATION_REPORT.md)

## Fee clearing (2030)

| Event | Journal | Effect |
|:---|:---|:---|
| Payment success (customer-borne fee) | `BOOKING_PAYMENT_RECEIVED` then `FEE_CLEARING` | CR 2030 on receive; DR 2030 / CR 1010 clears escrow so 2030 does not accumulate |
| REF-B Ilé absorbs fee | `PAYSTACK_FEE_ABSORBED` | DR 5010 / CR 2030 (or CR 1010 if already cleared) |
| 1040 | Never | Customer-borne fees are not Ilé commission |

## What to reconcile

| Domain | Sources | Look for |
|:---|:---|:---|
| Paystack collections | Paystack txn export, `payments` | Missing refs, amount ≠ merchandise+fees, zero `gateway_fees` after success |
| Fees | verify/webhook `fees` (kobo) → `payments.gateway_fees` / `bookings.paystack_fee_amount` | Estimate left as actual; double-fee (gross-up + dashboard); missing `FEE_CLEARING` after success |
| Refunds | `refunds`, Paystack refund API | `SUCCESSFUL` without provider id; open `RECONCILIATION_REQUIRED`; duplicate consuming rows; preview amount ≠ executed without manualAdjustment audit |
| Host earnings | `payouts`, `host_earnings` | READY while frozen; frozen shown as available; PAID clawback attempts; PROCESSING vs refund race; failed refund that left recovery applied |
| Ledger | journals/entries 1010/1040/2010/2020/2030/5010 | Unbalanced journals (engine blocks); uncleared 2030; 1040 used for full accommodation |

## Exception procedures (safe)

1. **Never silently rewrite historical journals.** Post a new balanced adjustment journal with audit + approval.
2. **Ambiguous Paystack refund** → leave `RECONCILIATION_REQUIRED`; do not mark SUCCESSFUL.
3. **PROCESSING payout + refund** → wait for transfer terminal state; do not double-pay or claw PAID.
4. **Fee variance (1775 vs 1777)** → always prefer gateway `fees`; document delta in recon notes.

## Historical vs new bookings

- New bookings (`fee_grossup_disabled=1`): initialize = merchandise; fees from Paystack.
- Legacy grossed-up snapshots: refunds use snapshotted `totalAmount` / fee fields; do not retro-alter guest charges.

## Controllers checklist (one booking)

1. Merchandise A+I, confirmed F, gross G  
2. Payment reference + provider id + gateway_fees  
3. Ledger BOOKING_PAYMENT_RECEIVED balanced  
4. Any refund method A/B/C + host recovery + ile slice  
5. Payout freeze / status for that booking only  
