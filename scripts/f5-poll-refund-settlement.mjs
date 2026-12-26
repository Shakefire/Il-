/**
 * Poll F5 Paystack TEST refund IDs until terminal or max rounds.
 * Uses .env.sandbox only (sk_test).
 */
import fs from "node:fs"
import path from "node:path"

const ROOT = path.resolve(import.meta.dirname, "..")
const EVIDENCE = path.join(ROOT, "docs", "finance", "evidence", "f5")
const SANDBOX = path.join(ROOT, ".env.sandbox")

const loadSandbox = () => {
  const env = {}
  for (const line of fs.readFileSync(SANDBOX, "utf8").split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith("#")) continue
    const i = t.indexOf("=")
    if (i < 0) continue
    env[t.slice(0, i)] = t.slice(i + 1)
  }
  return env
}

const redact = (obj) =>
  JSON.stringify(obj ?? null, null, 2)
    .replace(/sk_(test|live)_[a-zA-Z0-9]+/g, "sk_$1_REDACTED")
    .replace(/pk_(test|live)_[a-zA-Z0-9]+/g, "pk_$1_REDACTED")

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const TERMINAL = new Set(["processed", "success", "failed", "reversed"])

const REFUNDS = [
  { id: "19383910", label: "REF-A", expectedNaira: 55000, paymentRef: "ile_f5_A_1795979342510_chg" },
  { id: "19383912", label: "REF-B", expectedNaira: 111776, paymentRef: "ile_f5_B_1795979375576_chg" },
  { id: "19383920", label: "REF-C", expectedNaira: 100000, paymentRef: "ile_f5_C_1795979408487_chg" },
]

const fetchRefund = async (secret, id) => {
  const res = await fetch(`https://api.paystack.co/refund/${id}`, {
    headers: { Authorization: `Bearer ${secret}` },
  })
  const json = await res.json().catch(() => ({}))
  return { httpStatus: res.status, json }
}

const main = async () => {
  fs.mkdirSync(EVIDENCE, { recursive: true })
  const env = loadSandbox()
  const secret = env.PAYSTACK_SECRET_KEY || ""
  if (!secret.startsWith("sk_test_")) {
    console.error("ABORT: sk_test required in .env.sandbox")
    process.exit(1)
  }

  const history = []
  let last = []
  for (let round = 1; round <= 18; round++) {
    last = []
    for (const r of REFUNDS) {
      const { httpStatus, json } = await fetchRefund(secret, r.id)
      const d = json?.data || {}
      const status = String(d.status || "").toLowerCase()
      const row = {
        round,
        at: new Date().toISOString(),
        label: r.label,
        id: r.id,
        expectedNaira: r.expectedNaira,
        paymentRef: r.paymentRef,
        httpStatus,
        status,
        amountKobo: d.amount ?? null,
        deductedKobo: d.deducted_amount ?? null,
        currency: d.currency ?? null,
        refunded_at: d.refunded_at ?? null,
        transaction_reference: d.transaction_reference || r.paymentRef,
        reason: d.reason ?? null,
        fully_deducted: d.fully_deducted ?? null,
        refund_type: d.refund_type ?? null,
        message: json?.message ?? null,
        amountMatchesExpected:
          d.amount != null ? Number(d.amount) === r.expectedNaira * 100 : false,
      }
      last.push(row)
      console.log(`r${round} ${r.label} ${status} amt=${d.amount}`)
    }
    history.push(last)
    fs.writeFileSync(path.join(EVIDENCE, "settlement-poll-latest.json"), redact(last))
    if (last.every((x) => TERMINAL.has(x.status))) {
      console.log("ALL_TERMINAL")
      break
    }
    await sleep(5000)
  }

  fs.writeFileSync(path.join(EVIDENCE, "settlement-poll-history.json"), redact(history))

  const finals = []
  for (const r of REFUNDS) {
    const { httpStatus, json } = await fetchRefund(secret, r.id)
    const d = json?.data || {}
    const status = String(d.status || "").toLowerCase()
    const finalRow = {
      label: r.label,
      id: r.id,
      expectedNaira: r.expectedNaira,
      paymentRef: r.paymentRef,
      httpStatus,
      status,
      terminal: TERMINAL.has(status),
      amountKobo: d.amount ?? null,
      deductedKobo: d.deducted_amount ?? null,
      amountNaira: d.amount != null ? Math.floor(Number(d.amount) / 100) : null,
      currency: d.currency ?? null,
      refunded_at: d.refunded_at ?? null,
      transaction_reference: d.transaction_reference || r.paymentRef,
      reason: d.reason ?? null,
      fully_deducted: d.fully_deducted ?? null,
      amountMatchesExpected: d.amount != null ? Number(d.amount) === r.expectedNaira * 100 : false,
      providerBody: json,
    }
    finals.push(finalRow)
    fs.writeFileSync(path.join(EVIDENCE, `settlement-${r.label.toLowerCase()}.json`), redact(finalRow))
  }

  const summary = {
    polledAt: new Date().toISOString(),
    secretMode: "sk_test",
    allTerminal: finals.every((f) => f.terminal),
    allAmountMatch: finals.every((f) => f.amountMatchesExpected),
    refunds: finals.map(({ providerBody, ...rest }) => rest),
  }
  fs.writeFileSync(path.join(EVIDENCE, "settlement-final-summary.json"), redact(summary))
  console.log(JSON.stringify(summary, null, 2))
  if (!summary.allTerminal) process.exitCode = 2
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
