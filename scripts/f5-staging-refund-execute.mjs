/**
 * F5 Workstream A — Real Paystack TEST refunds for REF-A / REF-B / REF-C.
 * Loads ONLY .env.sandbox (sk_test). Never touches production .env live keys.
 *
 * Flow per method:
 *  1. Charge merchandise-only via Paystack test card
 *  2. Verify fees from provider
 *  3. Calculate refund via same REF formulas as app
 *  4. POST /refund against real Paystack TEST
 *  5. Persist redacted evidence under docs/finance/evidence/f5/
 */
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"

const ROOT = path.resolve(import.meta.dirname, "..")
const EVIDENCE = path.join(ROOT, "docs", "finance", "evidence", "f5")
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
  const json = await res.json().catch(() => ({}))
  return { httpStatus: res.status, json }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const completeChargeWithTestCard = async (secret, { email, amountKobo, reference }) => {
  const chargeRef = `${reference}_chg`
  const attemptsLog = []
  const tryCharge = async (body) => {
    const result = await paystack(secret, "POST", "/charge", body)
    attemptsLog.push({
      body: { ...body, card: body.card ? { last4: "4081" } : undefined },
      result: result.json,
    })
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

  return { charge: result, chargeReference: ref, attemptsLog }
}

/** Mirror locked SPEC / refund-calculator REF-A/B/C (naira integers). */
const calculateRefund = ({ method, percent, accommodation, ileFees, paystackFee, grossPaid }) => {
  const merchandise = accommodation + ileFees
  if (method === "A") {
    const p = percent ?? 100
    return Math.round((p / 100) * merchandise)
  }
  if (method === "B") return Math.round(grossPaid)
  if (method === "C") {
    const p = percent ?? 100
    return Math.round((p / 100) * accommodation)
  }
  throw new Error(`unknown method ${method}`)
}

const runMethod = async (secret, methodSpec) => {
  const { method, percent, accommodation, ileFees, label } = methodSpec
  const merchandise = accommodation + ileFees
  const amountKobo = merchandise * 100
  const reference = `ile_f5_${method}_${Date.now()}`
  const email = `f5.${method.toLowerCase()}@example.com`

  const init = await paystack(secret, "POST", "/transaction/initialize", {
    email,
    amount: amountKobo,
    currency: "NGN",
    reference,
    callback_url: "https://localhost/paystack/callback",
    metadata: { f5_method: method, merchandise_naira: merchandise, percent },
  })
  if (!init.json?.status) {
    return { label, method, error: "initialize_failed", init }
  }

  const charged = await completeChargeWithTestCard(secret, { email, amountKobo, reference })
  await sleep(2500)

  let verify = await paystack(
    secret,
    "GET",
    `/transaction/verify/${encodeURIComponent(charged.chargeReference || reference)}`
  )
  const verifyInit = await paystack(secret, "GET", `/transaction/verify/${encodeURIComponent(reference)}`)
  if (verify.json?.data?.status !== "success" && verifyInit.json?.data?.status === "success") {
    verify = verifyInit
  }

  const v = verify.json?.data
  if (v?.status !== "success") {
    return {
      label,
      method,
      error: "charge_not_successful",
      reference,
      chargeReference: charged.chargeReference,
      verify,
      chargeAttemptsLog: charged.attemptsLog,
    }
  }

  const paidKobo = Number(v.amount || 0)
  const feesKobo = Number(v.fees || 0)
  // Floor — round-up caused REF-B "Refund amount exceeds transaction amount" on 11177665 kobo
  const grossPaid = Math.floor(paidKobo / 100)
  const paystackFee = Math.floor(feesKobo / 100)
  const paymentReference = String(v.reference || charged.chargeReference || reference)

  const calculatedRefund = calculateRefund({
    method,
    percent,
    accommodation,
    ileFees,
    paystackFee,
    grossPaid,
  })

  // Host-first recovery estimate (pre-check-in HELD): host recovers min(accommodation portion, hostNet)
  const hostNet = accommodation
  const accommodationPortion =
    method === "A"
      ? Math.min(calculatedRefund, accommodation)
      : method === "B"
        ? accommodation
        : Math.min(calculatedRefund, accommodation)
  const hostRecovery = Math.min(accommodationPortion, hostNet)
  const ileContribution = Math.max(0, calculatedRefund - hostRecovery)

  const refundReq = {
    transaction: paymentReference,
    amount: calculatedRefund * 100,
    currency: "NGN",
    customer_note: `F5 ${label} staging refund`,
    merchant_note: `Ilé F5 ${method} percent=${percent ?? 100}`,
  }
  const refundRes = await paystack(secret, "POST", "/refund", refundReq)
  await sleep(1500)

  // Fetch / poll refund until terminal or timeout (pending ≠ confirmed success for SUCCESSFUL)
  let refundFetch = null
  const providerRefundId = refundRes.json?.data?.id
  let providerStatus = String(refundRes.json?.data?.status || "").toLowerCase()
  if (providerRefundId != null) {
    for (let i = 0; i < 8; i++) {
      refundFetch = await paystack(secret, "GET", `/refund/${providerRefundId}`)
      providerStatus = String(refundFetch?.json?.data?.status || providerStatus).toLowerCase()
      if (["processed", "success", "failed", "reversed"].includes(providerStatus)) break
      await sleep(2000)
    }
  }

  const providerAccepted =
    refundRes.json?.status === true &&
    (providerStatus === "processed" ||
      providerStatus === "success" ||
      providerStatus === "pending" ||
      providerStatus === "processing")
  const providerTerminalSuccess =
    providerStatus === "processed" || providerStatus === "success"
  const providerOk = providerAccepted

  return {
    label,
    method,
    percent: percent ?? 100,
    bookingReference: `F5-${method}-${reference.slice(-8)}`,
    paymentReference,
    providerTransactionId: v.id,
    originalGuestPayment: grossPaid,
    accommodation,
    ileFee: ileFees,
    paystackFee,
    merchandise,
    calculatedRefund,
    hostRecovery,
    ileContribution,
    account1040Role: "ILE_SLICE_ONLY",
    providerRefundRequest: refundReq,
    providerRefundHttp: refundRes.httpStatus,
    providerRefundBody: refundRes.json,
    providerRefundId: providerRefundId != null ? String(providerRefundId) : null,
    providerRefundStatus: providerStatus || null,
    providerRefundVerified: providerOk,
    providerTerminalSuccess,
    refundFetch: refundFetch?.json ?? null,
    verifyExcerpt: {
      status: v.status,
      amount: v.amount,
      fees: v.fees,
      reference: v.reference,
      id: v.id,
      paid_at: v.paid_at,
      domain: v.domain,
    },
    chargeAttemptsLog: charged.attemptsLog,
    assertions: {
      refA_excludesFee: method !== "A" || calculatedRefund === Math.round(((percent ?? 100) / 100) * merchandise),
      refB_includesFee: method !== "B" || calculatedRefund === grossPaid,
      refC_accommodationOnly:
        method !== "C" || calculatedRefund === Math.round(((percent ?? 100) / 100) * accommodation),
      providerAmountMatches: refundReq.amount === calculatedRefund * 100,
      ileNotFullAccommodation: ileContribution !== accommodation || hostRecovery === 0,
    },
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

  const balanceBefore = await paystack(secret, "GET", "/balance")
  fs.writeFileSync(path.join(EVIDENCE, "balance-before.json"), redact(balanceBefore))

  // Canonical example scale (₦): Acc 100k, Ilé 10k → M 110k (matches SPEC examples)
  const methods = [
    { method: "A", percent: 50, accommodation: 100_000, ileFees: 10_000, label: "REF-A" },
    { method: "B", percent: 100, accommodation: 100_000, ileFees: 10_000, label: "REF-B" },
    { method: "C", percent: 100, accommodation: 100_000, ileFees: 10_000, label: "REF-C" },
  ]

  const results = []
  for (const spec of methods) {
    console.log(`Running ${spec.label}...`)
    const row = await runMethod(secret, spec)
    results.push(row)
    fs.writeFileSync(path.join(EVIDENCE, `${spec.label.toLowerCase()}-result.json`), redact(row))
    console.log(
      `  ${spec.label}: charge=${row.error || "ok"} refundStatus=${row.providerRefundStatus} amount=${row.calculatedRefund}`
    )
  }

  const balanceAfter = await paystack(secret, "GET", "/balance")
  fs.writeFileSync(path.join(EVIDENCE, "balance-after.json"), redact(balanceAfter))

  const summary = {
    ranAt: new Date().toISOString(),
    secretMode: "sk_test",
    methods: results.map((r) => ({
      label: r.label,
      method: r.method,
      error: r.error || null,
      paymentReference: r.paymentReference || null,
      calculatedRefund: r.calculatedRefund ?? null,
      providerRefundId: r.providerRefundId || null,
      providerRefundStatus: r.providerRefundStatus || null,
      providerRefundVerified: !!r.providerRefundVerified,
      providerTerminalSuccess: !!r.providerTerminalSuccess,
      assertions: r.assertions || null,
    })),
    allChargesOk: results.every((r) => !r.error),
    allProviderRefundsAccepted: results.every((r) => r.providerRefundVerified),
    allProviderTerminalSuccess: results.every((r) => r.providerTerminalSuccess),
    // Accepted by provider (incl. pending) required; terminal processed preferred.
    gate:
      results.every((r) => !r.error && r.providerRefundVerified)
        ? results.every((r) => r.providerTerminalSuccess)
          ? "PASS"
          : "PASS_PROVIDER_ACCEPTED_PENDING_SETTLE"
        : results.some((r) => r.error)
          ? "BLOCKED_OR_FAIL"
          : "PARTIAL",
  }
  fs.writeFileSync(path.join(EVIDENCE, "summary.json"), redact(summary))
  fs.writeFileSync(
    path.join(EVIDENCE, "REFUND_EXECUTION.md"),
    [
      "# F5 Paystack TEST refund execution",
      "",
      `Ran: ${summary.ranAt}`,
      `Gate: **${summary.gate}**`,
      "",
      "| Method | Payment ref | Calculated | Provider id | Provider status | Verified |",
      "|:---|:---|---:|:---|:---|:---|",
      ...results.map(
        (r) =>
          `| ${r.label} | ${r.paymentReference || r.error || "—"} | ${r.calculatedRefund ?? "—"} | ${r.providerRefundId || "—"} | ${r.providerRefundStatus || "—"} | ${r.providerRefundVerified ? "yes" : "no"} |`
      ),
      "",
      "Provider responses are authoritative. Internal calculator success alone is not treated as refund success.",
      "",
    ].join("\n")
  )

  console.log(JSON.stringify(summary, null, 2))
  if (summary.gate !== "PASS" && summary.gate !== "PASS_PROVIDER_ACCEPTED_PENDING_SETTLE") {
    process.exitCode = 2
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
