# Webhook HTTP idempotency evidence (post-impl)

**Date:** 2026-11-29  
**Mode:** Local PGlite + `sk_test_webhook_http_local_only_not_live` (not live)  
**Command:**

```
npx tsx --test --test-concurrency=1 --test-force-exit tests/webhook-http-idempotency.test.ts
```

**Result:** 2/2 PASS

| Case | Assertion | Result |
|:---|:---|:---|
| Invalid signature via Next `POST /api/payments/webhook` | HTTP 400 | PASS |
| Same `charge.success` event id twice | Second → already PROCESSED; ≤1 `BOOKING_PAYMENT_RECEIVED` journal for reference | PASS |

Also covered by `tests/phase2-finance-gaps.test.ts` duplicate charge/transfer/refund webhook service-level replay (10/10 PASS on PGlite).
