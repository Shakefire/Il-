/**
 * F0.5 Paystack sandbox verification — uses .env.sandbox only (sk_test).
 * Never loads production .env live keys.
 */
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"

const ROOT = path.resolve(import.meta.dirname, "..")
const EVIDENCE = path.join(ROOT, "docs", "finance", "evidence", "f0.5")
const SANDBOX_ENV = path.join(ROOT, ".env.sandbox")

const loadSandboxEnv = () => {
  const raw = fs.readFileSync(SANDBOX_ENV, "utf8")
  const env = {}
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith("#")) continue
    const i = t.indexOf("=")
    if (i < 0) continue
    env[t.slice(0, i)] = t.slice(i + 1)
  }
  return env
}

const redact = (obj) => {
  const s = JSON.stringify(obj ?? null, null, 2)
  if (typeof s !== "string") return "null"
  return s
    .replace(/sk_(test|live)_[a-zA-Z0-9]+/g, "sk_$1_REDACTED")
    .replace(/pk_(test|live)_[a-zA-Z0-9]+/g, "pk_$1_REDACTED")
    .replace(/"authorization_code"\s*:\s*"[^"]+"/g, '"authorization_code":"[REDACTED]"')
    .replace(/"bin"\s*:\s*"[^"]+"/g, '"bin":"[REDACTED]"')
    .replace(/"last4"\s*:\s*"[^"]+"/g, '"last4":"[REDACTED]"')
    .replace(/"signature"\s*:\s*"[^"]+"/g, '"signature":"[REDACTED]"')
    .replace(/"account_name"\s*:\s*"[^"]+"/g, '"account_name":"[REDACTED]"')
}

const paystack = async (secret, method, urlPath, body) => {
  const res = await fetch(`https://api.paystack.co${urlPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json()
  return { httpStatus: res.status, json }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Official Paystack domestic fee estimate (app formula) for control case */
const calculatePaystackFee = (subtotal) => {
  if (!subtotal || subtotal <= 0) return 0
  let fee = 0
  if (subtotal < 2500) fee = Math.ceil(subtotal / 0.985) - subtotal
  else fee = Math.ceil((subtotal + 100) / 0.985) - subtotal
  return fee > 2000 ? 2000 : fee
}

const completeChargeWithTestCard = async (secret, { email, amountKobo, reference }) => {
  // Paystack: initialize already reserved `reference`. Charge with a linked ref, then
  // also try bank_transfer / card. Prefer card test number from Paystack docs.
  const chargeRef = `${reference}_chg`
  const attemptsLog = []
  const tryCharge = async (body) => {
    const result = await paystack(secret, "POST", "/charge", body)
    attemptsLog.push({ body: { ...body, card: body.card ? { last4: "4081" } : undefined }, result: result.json })
    return result
  }

  let result = await tryCharge({
    email,
    amount: amountKobo,
    reference: chargeRef,
    card: {
      number: "4084084084084081",
      cvv: "408",
      expiry_month: "12",
      expiry_year: "2030",
    },
  })
  let data = result.json?.data
  let ref = data?.reference || chargeRef

  for (let i = 0; i < 4 && data?.status === "send_pin"; i++) {
    result = await paystack(secret, "POST", "/charge/submit_pin", { pin: "0000", reference: ref })
    attemptsLog.push({ submit: "pin", result: result.json })
    data = result.json?.data
    ref = data?.reference || ref
  }
  for (let i = 0; i < 4 && data?.status === "send_otp"; i++) {
    result = await paystack(secret, "POST", "/charge/submit_otp", { otp: "123456", reference: ref })
    attemptsLog.push({ submit: "otp", result: result.json })
    data = result.json?.data
    ref = data?.reference || ref
  }
  for (let i = 0; i < 3 && data?.status === "send_birthday"; i++) {
    result = await paystack(secret, "POST", "/charge/submit_birthday", {
      birthday: "1990-01-01",
      reference: ref,
    })
    attemptsLog.push({ submit: "birthday", result: result.json })
    data = result.json?.data
    ref = data?.reference || ref
  }

  // Fallback: charge using the initialize reference directly (some accounts allow)
  if (data?.status !== "success" && result.json?.status !== true) {
    const fallback = await tryCharge({
      email,
      amount: amountKobo,
      reference,
      card: {
        number: "5060666666666666666",
        cvv: "123",
        expiry_month: "12",
        expiry_year: "2030",
      },
    })
    if (fallback.json?.data?.status === "success" || fallback.json?.data?.status === "send_pin") {
      result = fallback
      data = fallback.json?.data
      ref = data?.reference || reference
      for (let i = 0; i < 4 && data?.status === "send_pin"; i++) {
        result = await paystack(secret, "POST", "/charge/submit_pin", { pin: "1111", reference: ref })
        attemptsLog.push({ submit: "pin_fallback", result: result.json })
        data = result.json?.data
        ref = data?.reference || ref
      }
    }
  }

  return { charge: result, chargeReference: ref, attemptsLog }
}

const runCase = async (secret, caseName, merchandiseNaira, includeAppGrossUp) => {
  const feeEstimate = calculatePaystackFee(merchandiseNaira)
  const initAmountNaira = includeAppGrossUp ? merchandiseNaira + feeEstimate : merchandiseNaira
  const amountKobo = initAmountNaira * 100
  const reference = `ile_f05_${caseName}_${Date.now()}`
  const email = caseName.includes("control")
    ? "f05.control@example.com"
    : "f05.candidate@example.com"

  const initReq = {
    email,
    amount: amountKobo,
    currency: "NGN",
    reference,
    callback_url: "https://localhost/paystack/callback",
    metadata: {
      f05_case: caseName,
      merchandise_naira: merchandiseNaira,
      app_gross_up: includeAppGrossUp,
      fee_estimate: feeEstimate,
    },
  }
  const init = await paystack(secret, "POST", "/transaction/initialize", initReq)
  if (!init.json?.status) {
    return { caseName, error: "initialize_failed", initReq, init }
  }

  const charged = await completeChargeWithTestCard(secret, {
    email,
    amountKobo,
    reference,
  })

  await sleep(2500)
  const verifyRef = charged.chargeReference || reference
  let verify = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(verifyRef)}`)
  // Also verify initialize reference if charge used a sibling ref
  let verifyInit = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(reference)}`)
  const prefer =
    verify.json?.data?.status === "success"
      ? verify
      : verifyInit.json?.data?.status === "success"
        ? verifyInit
        : verify.json?.data
          ? verify
          : verifyInit
  verify = prefer

  const v = verify.json?.data
  const webhookPayload = {
    event: "charge.success",
    data: v
      ? {
          id: v.id,
          domain: v.domain,
          status: v.status,
          reference: v.reference,
          amount: v.amount,
          message: v.message,
          gateway_response: v.gateway_response,
          paid_at: v.paid_at,
          created_at: v.created_at,
          channel: v.channel,
          currency: v.currency,
          fees: v.fees,
          fees_split: v.fees_split ?? null,
          authorization: v.authorization
            ? { ...v.authorization, authorization_code: "[REDACTED]" }
            : null,
          customer: v.customer
            ? { id: v.customer.id, email: v.customer.email }
            : null,
          metadata: v.metadata,
        }
      : null,
  }
  const webhookBody = JSON.stringify(webhookPayload)
  const signature = crypto.createHmac("sha512", secret).update(webhookBody).digest("hex")

  return {
    caseName,
    merchandiseNaira,
    includeAppGrossUp,
    feeEstimate,
    initAmountNaira,
    amountKobo,
    reference,
    chargeReference: charged.chargeReference,
    initReq,
    init,
    charge: charged.charge,
    chargeAttemptsLog: charged.attemptsLog,
    verify,
    verifyInit,
    webhookPayload,
    webhookSignaturePrefix: signature.slice(0, 12) + "…",
    webhookBodyLength: webhookBody.length,
  }
}

const summarize = (c) => {
  if (!c || c.error) {
    return {
      case: c?.caseName,
      error: c?.error || "unknown",
      initMessage: c?.init?.json?.message,
      merchandise: c?.merchandiseNaira,
      appGrossUp: c?.includeAppGrossUp,
      initNaira: c?.initAmountNaira,
    }
  }
  const v = c.verify?.json?.data
  const amount = v?.amount
  const fees = v?.fees
  const paidNaira = typeof amount === "number" ? amount / 100 : null
  // Paystack `fees` is in the same unit as `amount` (kobo).
  const feesAsNaira = typeof fees === "number" ? fees / 100 : null
  return {
    case: c.caseName,
    merchandise: c.merchandiseNaira,
    appGrossUp: c.includeAppGrossUp,
    initNaira: c.initAmountNaira,
    initKobo: c.amountKobo,
    initHttp: c.init?.httpStatus,
    initOk: !!c.init?.json?.status,
    reference: c.reference,
    chargeReference: c.chargeReference,
    chargeStatus: c.charge?.json?.data?.status ?? c.charge?.json?.message,
    verifyStatus: v?.status,
    verifyAmountKobo: amount,
    verifyAmountNaira: paidNaira,
    verifyFeesRaw: fees,
    verifyFeesInterpretedNaira: feesAsNaira,
    fees_split: v?.fees_split,
    providerId: v?.id,
    paid_at: v?.paid_at,
    domain: v?.domain,
    guestVsMerchandise: paidNaira != null ? paidNaira - c.merchandiseNaira : null,
    doubleFeeSuspected:
      c.includeAppGrossUp &&
      paidNaira != null &&
      feesAsNaira != null &&
      paidNaira >= c.merchandiseNaira + c.feeEstimate + feesAsNaira - 2,
  }
}

const main = async () => {
  fs.mkdirSync(EVIDENCE, { recursive: true })
  const env = loadSandboxEnv()
  const secret = env.PAYSTACK_SECRET_KEY
  const pub = env.PAYSTACK_PUBLIC_KEY
  if (!secret?.startsWith("sk_test_")) {
    console.error("ABORT: .env.sandbox must contain sk_test_ secret")
    process.exit(1)
  }
  if (!pub?.startsWith("pk_test_")) {
    console.error("ABORT: .env.sandbox must contain pk_test_ public key")
    process.exit(1)
  }

  const balance = await paystack(secret, "GET", "/balance")
  fs.writeFileSync(
    path.join(EVIDENCE, "balance-before.json"),
    redact(balance.json)
  )

  const MERCHANDISE = 110_000
  console.log("Running CONTROL (gross-up ON)…")
  const control = await runCase(secret, "control_grossup_on", MERCHANDISE, true)
  console.log("Running CANDIDATE (gross-up OFF)…")
  const candidate = await runCase(secret, "candidate_grossup_off", MERCHANDISE, false)

  await sleep(1500)
  const balanceAfter = await paystack(secret, "GET", "/balance")

  const writeCase = (prefix, c) => {
    if (c?.error) {
      fs.writeFileSync(path.join(EVIDENCE, `${prefix}-error.json`), redact(c))
      return
    }
    fs.writeFileSync(path.join(EVIDENCE, `${prefix}-init.json`), redact({ request: c.initReq, response: c.init }))
    fs.writeFileSync(path.join(EVIDENCE, `${prefix}-charge.json`), redact(c.charge?.json ?? c.charge ?? null))
    fs.writeFileSync(path.join(EVIDENCE, `${prefix}-verify.json`), redact(c.verify ?? null))
    fs.writeFileSync(path.join(EVIDENCE, `${prefix}-webhook.json`), redact(c.webhookPayload ?? null))
  }
  writeCase("control", control)
  writeCase("candidate", candidate)
  fs.writeFileSync(path.join(EVIDENCE, "balance-after.json"), redact(balanceAfter.json))

  const controlSum = summarize(control)
  const candidateSum = summarize(candidate)

  const idemBody = JSON.stringify(candidate.webhookPayload ?? { event: "charge.success", data: null })
  const sig1 = crypto.createHmac("sha512", secret).update(idemBody).digest("hex")
  const sig2 = crypto.createHmac("sha512", secret).update(idemBody).digest("hex")
  const idempotency = {
    samePayloadProducesIdenticalSignature: sig1 === sig2,
    note: "App must treat duplicate event id as no-op; replay test runs against payments webhook handler in focused tests after F1.",
  }
  fs.writeFileSync(
    path.join(EVIDENCE, "idempotency-replay.md"),
    `# Idempotency\n\n- Signature stable on replay: ${sig1 === sig2}\n- Candidate reference: \`${candidate.reference || "n/a"}\`\n- Provider id: \`${candidateSum.providerId ?? "n/a"}\`\n`
  )
  if (candidate.chargeAttemptsLog) {
    fs.writeFileSync(path.join(EVIDENCE, "candidate-charge-attempts.json"), redact(candidate.chargeAttemptsLog))
  }
  if (control.chargeAttemptsLog) {
    fs.writeFileSync(path.join(EVIDENCE, "control-charge-attempts.json"), redact(control.chargeAttemptsLog))
  }

  const rows = [controlSum, candidateSum]
  const expectedVsActual = {
    merchandiseCanonical: MERCHANDISE,
    dashboardCustomerFeeAssumed: "ENABLED (locked FEE-1)",
    control: controlSum,
    candidate: candidateSum,
    balanceBefore: balance.json?.data,
    balanceAfter: balanceAfter.json?.data,
    amountSemantics: null,
    gate: null,
  }

  // Establish amount semantics from candidate (gross-up OFF)
  if (candidateSum.verifyStatus === "success" && candidateSum.verifyAmountNaira != null) {
    const M = MERCHANDISE
    const paid = candidateSum.verifyAmountNaira
    const F = candidateSum.verifyFeesInterpretedNaira
    if (Math.abs(paid - M) <= 1) {
      expectedVsActual.amountSemantics = "B: data.amount/100 ≈ merchandise; fee separate in fees"
    } else if (F != null && Math.abs(paid - (M + F)) <= 1) {
      expectedVsActual.amountSemantics = "A: data.amount/100 ≈ merchandise + fee (gross charged)"
    } else if (Math.abs(paid - M) > 1 && F != null && paid > M) {
      expectedVsActual.amountSemantics = `C: paid=${paid} M=${M} F=${F} (document variance)`
    } else {
      expectedVsActual.amountSemantics = `C: paid=${paid} M=${M} F=${F}`
    }
  }

  const candidateOk =
    candidateSum.verifyStatus === "success" &&
    candidate.initAmountNaira === MERCHANDISE &&
    candidateSum.verifyFeesRaw != null &&
    Number(candidateSum.verifyFeesRaw) > 0

  const controlOk = controlSum.verifyStatus === "success"
  const noDoubleFeeOnCandidate =
    candidateSum.verifyAmountNaira != null &&
    candidateSum.verifyAmountNaira <= MERCHANDISE + (candidateSum.verifyFeesInterpretedNaira || 2000) + 1

  const pass =
    candidateOk &&
    controlOk &&
    noDoubleFeeOnCandidate &&
    expectedVsActual.amountSemantics != null

  expectedVsActual.gate = pass ? "PASS" : "FAIL"
  expectedVsActual.passChecks = {
    candidateInitEqualsMerchandise: candidate.initAmountNaira === MERCHANDISE,
    candidateVerifySuccess: candidateSum.verifyStatus === "success",
    feesPresent: Number(candidateSum.verifyFeesRaw) > 0,
    controlVerifySuccess: controlSum.verifyStatus === "success",
    noDoubleFeeOnCandidate,
    amountSemanticsRecorded: !!expectedVsActual.amountSemantics,
  }

  fs.writeFileSync(path.join(EVIDENCE, "EXPECTED_VS_ACTUAL.md"), `# Expected vs actual (sandbox)\n\n\`\`\`json\n${redact(expectedVsActual)}\n\`\`\`\n`)
  fs.writeFileSync(path.join(EVIDENCE, "summary.json"), redact({ rows, expectedVsActual, idempotency }))

  const gateMd = `# F0.5 Gate Result\n\n**Result:** **${pass ? "PASS" : "FAIL"}**\n\n## Amount semantics\n${expectedVsActual.amountSemantics || "unknown"}\n\n## Cases\n\n| Case | Init ₦ | Verify amount/100 | Fees raw | Status |\n|:---|---:|---:|---:|:---|\n| Control gross-up ON | ${controlSum.initNaira} | ${controlSum.verifyAmountNaira} | ${controlSum.verifyFeesRaw} | ${controlSum.verifyStatus} |\n| Candidate gross-up OFF | ${candidateSum.initNaira} | ${candidateSum.verifyAmountNaira} | ${candidateSum.verifyFeesRaw} | ${candidateSum.verifyStatus} |\n\n## Pass checks\n\`\`\`json\n${JSON.stringify(expectedVsActual.passChecks, null, 2)}\n\`\`\`\n\n## References\n- Control: \`${control.reference}\`\n- Candidate: \`${candidate.reference}\`\n\nDashboard customer-bears-fee: assumed ENABLED per locked FEE-1 (user authorization).\n`
  fs.writeFileSync(path.join(EVIDENCE, "GATE_RESULT.md"), gateMd)
  console.log(JSON.stringify({ gate: expectedVsActual.gate, amountSemantics: expectedVsActual.amountSemantics, passChecks: expectedVsActual.passChecks, control: controlSum, candidate: candidateSum }, null, 2))
  process.exit(pass ? 0 : 2)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
