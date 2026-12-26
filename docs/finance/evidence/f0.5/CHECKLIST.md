# F0.5 Evidence Checklist (fill after sandbox credentials available)

Canonical merchandise: **Acc + Ilé = ₦110,000**  
Dashboard: **Customer bears fee = ENABLED** (must confirm on test account)  
Candidate: **app gross-up OFF** · Control: **app gross-up ON**

## Preconditions

- [ ] `PAYSTACK_SECRET_KEY` starts with `sk_test_`
- [ ] `PAYSTACK_PUBLIC_KEY` / `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` start with `pk_test_`
- [ ] Dashboard customer-bears-fee screenshot/note saved as `dashboard-customer-fee-on.md` (or image)
- [ ] Live keys isolated; sandbox env does not overwrite production deploy secrets

## Artefacts to capture (redact keys / PANs / auth codes)

| File | Contents |
|:---|:---|
| `control-init.json` | Gross-up ON: initialize request body + response (amount, reference, access_code) |
| `control-verify.json` | Verify: amount, fees, fees_split, id, status, paid_at, reference |
| `control-webhook.json` | charge.success excerpt for same reference |
| `candidate-init.json` | Gross-up OFF: initialize req/resp |
| `candidate-verify.json` | Verify fields as above |
| `candidate-webhook.json` | charge.success excerpt |
| `idempotency-replay.md` | Second webhook delivery → no duplicate payment/journal |
| `settlement-balance.md` | Sandbox balance/settlement effect before/after |
| `EXPECTED_VS_ACTUAL.md` | Spreadsheet-style expected vs actual (below) |
| `GATE_RESULT.md` | Final PASS/FAIL with relationship merchandise ↔ amount ↔ fees ↔ settlement |

## Expected vs actual table (template)

| Case | Merchandise M | Init amount (kobo) | Guest charged | Verify `amount` | Verify `fees` | `fees_split` | Settlement net (note) | Double fee? |
|:---|---:|---:|---:|---:|---:|:---|:---|:---|
| Control (gross-up ON) | 110000 | | | | | | | |
| Candidate (gross-up OFF) | 110000 | 11000000 | | | | | | |

## Pass criteria (all required)

- [ ] No double gateway fee on candidate
- [ ] App gross-up demonstrably unnecessary with dashboard fees ON
- [ ] Init / verify / webhook associate to same reference + provider id
- [ ] Provider fees reliably present and retrievable
- [ ] Booking confirmation would be correct under observed amount rule
- [ ] Ledger would reflect actual movements under observed rule
- [ ] Duplicate webhook does not duplicate postings

## Observed amount semantics (fill after verify)

Record which Paystack behaviour is true with customer fee ON:

- [ ] A: `data.amount/100` = merchandise + fee (gross charged)
- [ ] B: `data.amount/100` = merchandise only; fee separate in `fees`
- [ ] C: Other (document precisely)

This answer drives F1 association tolerance — do not guess.
