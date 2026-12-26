# Expected vs actual (sandbox)

```json
{
  "merchandiseCanonical": 110000,
  "dashboardCustomerFeeAssumed": "ENABLED (locked FEE-1)",
  "control": {
    "case": "control_grossup_on",
    "merchandise": 110000,
    "appGrossUp": true,
    "initNaira": 111777,
    "initKobo": 11177700,
    "initHttp": 200,
    "initOk": true,
    "reference": "ile_f05_control_grossup_on_1795974276483",
    "chargeReference": "ile_f05_control_grossup_on_1795974276483_chg",
    "chargeStatus": "success",
    "verifyStatus": "success",
    "verifyAmountKobo": 11358072,
    "verifyAmountNaira": 113580.72,
    "verifyFeesRaw": 180372,
    "verifyFeesInterpretedNaira": 1803.72,
    "fees_split": null,
    "providerId": 6812346809,
    "paid_at": "2026-11-29T17:44:39.000Z",
    "domain": "test",
    "guestVsMerchandise": 3580.720000000001,
    "doubleFeeSuspected": true
  },
  "candidate": {
    "case": "candidate_grossup_off",
    "merchandise": 110000,
    "appGrossUp": false,
    "initNaira": 110000,
    "initKobo": 11000000,
    "initHttp": 200,
    "initOk": true,
    "reference": "ile_f05_candidate_grossup_off_1795974281193",
    "chargeReference": "ile_f05_candidate_grossup_off_1795974281193_chg",
    "chargeStatus": "success",
    "verifyStatus": "success",
    "verifyAmountKobo": 11177665,
    "verifyAmountNaira": 111776.65,
    "verifyFeesRaw": 177665,
    "verifyFeesInterpretedNaira": 1776.65,
    "fees_split": null,
    "providerId": 6812347007,
    "paid_at": "2026-11-29T17:44:43.000Z",
    "domain": "test",
    "guestVsMerchandise": 1776.6499999999942,
    "doubleFeeSuspected": false
  },
  "balanceBefore": [
    {
      "currency": "NGN",
      "balance": 0
    }
  ],
  "balanceAfter": [
    {
      "currency": "NGN",
      "balance": 22535737
    }
  ],
  "amountSemantics": "A: data.amount/100 ≈ merchandise + fee (gross charged)",
  "gate": "PASS",
  "passChecks": {
    "candidateInitEqualsMerchandise": true,
    "candidateVerifySuccess": true,
    "feesPresent": true,
    "controlVerifySuccess": true,
    "noDoubleFeeOnCandidate": true,
    "amountSemanticsRecorded": true
  }
}
```
