/**
 * Android FCM notification channel IDs.
 * Must match channels created in MainActivity.kt.
 * OS locks channel sound/importance after first create — migration = new channel id.
 */

export const ANDROID_CHANNELS = {
  booking: "ile_booking",
  payment: "ile_payment",
  messages: "ile_messages",
  reminders: "ile_reminders",
  promotions: "ile_promotions",
  general: "ile_general",
} as const

export type AndroidChannelId = (typeof ANDROID_CHANNELS)[keyof typeof ANDROID_CHANNELS]

export const resolveAndroidChannel = (category: string): AndroidChannelId => {
  const c = (category || "").toLowerCase()
  if (c === "booking") return ANDROID_CHANNELS.booking
  if (c === "payment" || c === "payout" || c === "refund") return ANDROID_CHANNELS.payment
  if (c === "message" || c === "support") return ANDROID_CHANNELS.messages
  if (c === "reminder") return ANDROID_CHANNELS.reminders
  if (c === "marketing" || c === "recommendation" || c === "announcement") {
    return ANDROID_CHANNELS.promotions
  }
  return ANDROID_CHANNELS.general
}

export const resolveIosSound = (category: string): string => {
  const channel = resolveAndroidChannel(category)
  if (channel === ANDROID_CHANNELS.booking) return "booking_chime.mp3"
  return "default"
}
