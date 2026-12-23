"use client"

let sharedAudioEl: HTMLAudioElement | null = null
let sharedAudioCtx: AudioContext | null = null
let audioUnlocked = false
let lastPlayedAt = 0

function getAudioElement(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null
  if (!sharedAudioEl) {
    try {
      sharedAudioEl = new Audio("/sounds/booking_chime.mp3")
      sharedAudioEl.preload = "auto"
      sharedAudioEl.volume = 0.85
    } catch {
      return null
    }
  }
  return sharedAudioEl
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null
  if (!sharedAudioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Ctor) {
      try {
        sharedAudioCtx = new Ctor()
      } catch {
        return null
      }
    }
  }
  return sharedAudioCtx
}

function playFallbackTone(): boolean {
  const ctx = getAudioContext()
  if (!ctx) return false
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {})
    }
    const now = ctx.currentTime
    // Warm two-note hospitality chime (E5 -> B5)
    const freqs = [659.25, 987.77]
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(freq, now + i * 0.14)
      gain.gain.setValueAtTime(0.0001, now + i * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.16, now + i * 0.14 + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.55)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.14)
      osc.stop(now + i * 0.14 + 0.6)
    })
    return true
  } catch {
    return false
  }
}

export async function unlockWebBookingAudio(): Promise<boolean> {
  if (typeof window === "undefined") return false
  try {
    const ctx = getAudioContext()
    if (ctx && ctx.state === "suspended") {
      await ctx.resume().catch(() => {})
    }
    const el = getAudioElement()
    if (el && !audioUnlocked) {
      const prevVol = el.volume
      el.volume = 0
      await el.play().then(() => {
        el.pause()
        el.currentTime = 0
        el.volume = prevVol
        audioUnlocked = true
      }).catch(() => {
        el.volume = prevVol
      })
    } else if (ctx && ctx.state === "running") {
      audioUnlocked = true
    }
    return audioUnlocked
  } catch {
    return false
  }
}

export async function playBookingAlertSound(options?: { force?: boolean }): Promise<boolean> {
  if (typeof window === "undefined") return false
  const now = Date.now()
  if (!options?.force && now - lastPlayedAt < 1500) {
    return false
  }
  lastPlayedAt = now

  const el = getAudioElement()
  if (el) {
    try {
      el.currentTime = 0
      el.volume = 0.85
      await el.play()
      audioUnlocked = true
      return true
    } catch {
      // Autoplay blocked or file unavailable -> try Web Audio chime
    }
  }

  return playFallbackTone()
}

export function isBookingChimeEvent(_category?: string | null, eventType?: string | null): boolean {
  const evt = String(eventType || "").toUpperCase()
  if (!evt) return false
  // Only chime for: incoming booking requests, customer payments/confirmations,
  // successful withdrawals/payouts, and declined/cancelled/expired requests.
  return (
    evt === "HOST_REQUEST_RECEIVED" ||
    evt === "GUEST_REQUEST_SUBMITTED" ||
    evt === "GUEST_BOOKING_CONFIRMED" ||
    evt === "HOST_BOOKING_CONFIRMED" ||
    evt === "HOST_PAYOUT_DISBURSED" ||
    evt === "GUEST_HOST_DECLINED" ||
    evt === "HOST_DECLINED" ||
    evt === "BOOKING_CANCELLED" ||
    evt === "HOST_BOOKING_CANCELLED" ||
    evt === "GUEST_CANCELLED_PAID" ||
    evt === "HOST_CANCELLED_PAID" ||
    evt === "HOST_REQUEST_EXPIRED" ||
    evt === "GUEST_HOST_WINDOW_EXPIRED" ||
    evt === "PAYMENT_WINDOW_EXPIRED" ||
    evt.includes("PAYMENT_SUCCESS") ||
    evt.includes("PAYOUT_DISBURSED") ||
    evt.includes("WITHDRAWAL_SUCCESS") ||
    evt.includes("DECLINED") ||
    evt.includes("CANCELLED")
  )
}
