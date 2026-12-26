# Ilé Financial System — Production Cutover Checklist

**Status:** DOCUMENT ONLY — **do not execute** any item from an automated agent session.  
**Related:** [`F5_STAGING_ACCEPTANCE_REPORT.md`](./F5_STAGING_ACCEPTANCE_REPORT.md), [`FINANCIAL_IMPLEMENTATION_SPEC.md`](./FINANCIAL_IMPLEMENTATION_SPEC.md)  
**Rule:** Every row requires an **authorised human** to approve and perform (or explicitly supervise) the action. No production migrations, live key use, dashboard changes, or deploys from F5 automation.

---

## Approval banner

> **HUMAN APPROVAL REQUIRED BEFORE EACH STEP.**  
> Completing a checkbox without a named approver and timestamp is invalid.  
> Staging evidence (F0.5 / F5) does **not** authorise production cutover by itself.

| Field | Value |
|:---|:---|
| Cutover window (proposed) | _TBD by ops_ |
| Approver (Engineering) | _name / sign_ |
| Approver (Finance) | _name / sign_ |
| Approver (Product / exec) | _name / sign_ |
| Go / No-go decision | ☐ GO ☐ NO-GO |

---

## Checklist

| # | Action | Owner category | Prerequisites | Human approval | Done |
|:---|:---|:---|:---|:---|:---|
| 1 | **Apply migration `0012_f1_f2_finance.sql`** on production Neon (additive columns only) | DBA / Eng lead | Verified backup; staging apply smoke; rollback notes | ☐ Required | ☐ |
| 2 | **Apply migration `0013_f5_refund_calculation_snapshot.sql`** on production (JSONB snapshot columns) | DBA / Eng lead | 0012 applied; PGlite/staging verify | ☐ Required | ☐ |
| 3 | **Set production env vars** — `FEE_GROSSUP_DISABLED=true`, correct `DATABASE_URL`, session/auth secrets, no `PAYSTACK_MOCK_TRANSFERS=true`, no `F5_LIVE_PAYSTACK` | Platform eng | Staging parity matrix reviewed | ☐ Required | ☐ |
| 4 | **Confirm production Paystack credentials** are `sk_live` / `pk_live` only in production secret store; refund + transfer permissions present | Finance + Eng | Secrets rotation policy; never paste live keys into chat/docs | ☐ Required | ☐ |
| 5 | **Confirm Paystack Dashboard customer-fee = ON** (customer bears domestic fee). **Do not change** setting unless Product+Finance jointly authorise | Finance ops | Screenshot archived | ☐ Required (confirm) | ☐ |
| 6 | **Confirm application gross-up remains disabled** after deploy (`FEE_GROSSUP_DISABLED` / pricing path) | Eng | One merchandise-only initialize smoke on prod canary | ☐ Required | ☐ |
| 7 | **Webhook URL, HMAC secret, idempotency** — production endpoint reachable; signature verify; duplicate event id safe | Eng | Staging webhook proof retained | ☐ Required | ☐ |
| 8 | **Database backup + migration rollback plan** documented and restorable | DBA | Backup taken immediately before migrate | ☐ Required | ☐ |
| 9 | **Initial ledger ↔ Paystack provider reconciliation** for first cutover cohort (export vs journals) | Finance controller | OPS_RECONCILIATION runbook | ☐ Required | ☐ |
| 10 | **Historical 2030 fee-escrow** — recon; authorised backfill only if unexplained uncleared balances remain | Finance + Eng | Recon worksheet; no silent journal rewrites | ☐ Required | ☐ |
| 11 | **Refund / payout operational monitoring** — alerts for `RECONCILIATION_REQUIRED`, stranded `PROCESSING`, pending refunds, freeze anomalies | Ops / Eng | Alert channels live | ☐ Required | ☐ |
| 12 | **Support escalation + recon procedures** acknowledged (OPS_RECONCILIATION + this checklist) | Support lead | Training complete | ☐ Required | ☐ |
| 13 | **Staging-vs-production config diffs** recorded (keys mode, URLs, mock flags, fee flag, webhook hosts) | Eng | Diff sheet attached to change ticket | ☐ Required | ☐ |

---

## Explicit non-actions (agents / automation)

- Do **not** run production migrations from CI or agent sessions without human GO.
- Do **not** use `sk_live` in sandbox scripts or F5 runners.
- Do **not** claw back PAID host payouts.
- Do **not** alter historical ledger rows; additive journals only if Finance authorises backfill.
- Do **not** treat mocked provider tests as production proof.

---

## Post-cutover smoke (human-supervised)

1. New booking initialize amount = merchandise only.  
2. Verify persists gateway fees; guest charge ≈ M+F.  
3. Guest cancel freezes unpaid entitlement.  
4. Admin REF-A preview = execute calculator; one TEST-like canary on prod only if Product authorises.  
5. First-week recon sign-off by Finance.

---

*Created for F5 post-acceptance follow-through. Not an execution order.*
