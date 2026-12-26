/**
 * Probes FCM Admin HTTP v1 acceptance with an intentionally invalid token.
 * Distinguishes: credentials usable (provider returns structured error)
 * vs true device delivery (requires registered physical-device token).
 */
import path from "path"
import dotenv from "dotenv"
import { sendFcmPush } from "../backend/src/modules/notifications/fcm.service"

dotenv.config({ path: path.resolve(process.cwd(), ".env") })
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") })

async function main(): Promise<void> {
  const result = await sendFcmPush({
    token: "ile_fcm_probe_invalid_token_not_a_device",
    title: "Ilé FCM probe",
    body: "Credential acceptance check only — not device delivery.",
    data: { type: "probe", deepLink: "/notifications" },
    category: "product",
  })
  console.log(
    JSON.stringify(
      {
        ok: result.ok,
        mock: result.mock,
        skipped: result.skipped,
        notConfigured: result.notConfigured,
        accepted: result.accepted,
        error: result.error ? String(result.error).slice(0, 200) : null,
        providerMessageId: result.providerMessageId || null,
      },
      null,
      2
    )
  )
  if (result.mock || result.notConfigured) {
    console.log("FCM_PROBE_STATUS=NOT_CONFIGURED_OR_MOCK")
    process.exitCode = 2
    return
  }
  // Invalid token should fail with a Firebase/FCM error — that proves credentials work.
  if (!result.ok && result.error) {
    console.log("FCM_PROBE_STATUS=CREDENTIALS_ACCEPTED_TOKEN_REJECTED")
    return
  }
  if (result.ok) {
    console.log("FCM_PROBE_STATUS=UNEXPECTED_OK_WITH_FAKE_TOKEN")
    process.exitCode = 3
    return
  }
  console.log("FCM_PROBE_STATUS=UNKNOWN")
  process.exitCode = 4
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
