# F0.5 Gate Result

**Result:** **PASS**

## Amount semantics
A: data.amount/100 ≈ merchandise + fee (gross charged)

## Cases

| Case | Init ₦ | Verify amount/100 | Fees raw | Status |
|:---|---:|---:|---:|:---|
| Control gross-up ON | 111777 | 113580.72 | 180372 | success |
| Candidate gross-up OFF | 110000 | 111776.65 | 177665 | success |

## Pass checks
```json
{
  "candidateInitEqualsMerchandise": true,
  "candidateVerifySuccess": true,
  "feesPresent": true,
  "controlVerifySuccess": true,
  "noDoubleFeeOnCandidate": true,
  "amountSemanticsRecorded": true
}
```

## References
- Control: `ile_f05_control_grossup_on_1795974276483`
- Candidate: `ile_f05_candidate_grossup_off_1795974281193`

Dashboard customer-bears-fee: assumed ENABLED per locked FEE-1 (user authorization).
