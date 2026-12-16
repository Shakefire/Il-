"use client"

import { FormEvent, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  Mail,
  LogOut,
  ChevronRight,
  ShieldCheck,
  Calendar,
  Building2,
  Bell,
  Heart,
} from "lucide-react"
import { useAuth } from "@/context/AuthContext"
import { authApi } from "@/lib/auth"
import PageHeader from "@/components/ui/PageHeader"
import StatusChip from "@/components/ui/StatusChip"
import Button from "@/components/ui/Button"

export default function ProfilePage() {
  const router = useRouter()
  const { user, isAuthenticated, isLoading, authError, logout, refreshUser } = useAuth()
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [phone, setPhone] = useState("")
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState("")
  const [otpBusy, setOtpBusy] = useState(false)
  const [otpNotice, setOtpNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !authError) {
      router.push("/login?next=/profile")
    }
  }, [isLoading, isAuthenticated, authError, router])

  useEffect(() => {
    if (!user) return
    setFirstName(user.firstName || "")
    setLastName(user.lastName || "")
    setPhone(user.phone || "")
  }, [user])

  if (isLoading || !user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center ile-section-atmosphere">
        <div
          className="w-8 h-8 rounded-lg border-2 border-emerald border-t-transparent animate-spin"
          aria-label="Loading profile"
        />
      </div>
    )
  }

  const isHost = user.role === "host"
  const isAdmin = user.role === "admin"
  const canEditGuestFields = !isAdmin

  const handleLogout = async () => {
    await logout()
    router.push("/")
  }

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setMessage(null)
    setError(null)
    try {
      await authApi.updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
      })
      await refreshUser()
      setMessage("Profile updated.")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Could not save profile.")
    } finally {
      setSaving(false)
    }
  }

  const links = [
    {
      href: "/trips",
      icon: Calendar,
      title: "My trips",
      body: "Upcoming stays, arrival details, and history.",
    },
    {
      href: "/saved",
      icon: Heart,
      title: "Saved stays",
      body: "Homes you saved while browsing.",
    },
    {
      href: "/notifications",
      icon: Bell,
      title: "Notifications",
      body: "Booking and account updates.",
    },
    {
      href: isHost ? "/host/dashboard" : "/become-a-host",
      icon: Building2,
      title: isHost ? "Host dashboard" : "Become a host",
      body: isHost
        ? "Manage listings, bookings, and earnings."
        : "List a verified stay for travelers.",
    },
  ]

  return (
    <div className="min-h-screen ile-section-atmosphere py-10 sm:py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="ile-panel p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="flex items-center gap-5 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-[10px] bg-emerald text-white flex items-center justify-center font-display text-3xl font-normal shrink-0">
              {user.firstName?.[0]?.toUpperCase() || user.email[0].toUpperCase()}
            </div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-display font-normal text-primary tracking-tight">
                  {user.firstName
                    ? `${user.firstName} ${user.lastName || ""}`.trim()
                    : "Your account"}
                </h1>
                <StatusChip
                  label={(user.role || "guest").toString()}
                  tone="success"
                />
              </div>
              <p className="text-sm text-primary-secondary flex items-center gap-1.5 truncate">
                <Mail size={14} className="text-primary-muted shrink-0" aria-hidden="true" />
                <span className="truncate">{user.email}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-[var(--status-critical-border)] text-[var(--status-critical-text)] hover:bg-[var(--status-critical-bg)] text-sm font-medium transition-colors cursor-pointer"
          >
            <LogOut size={16} aria-hidden="true" />
            Log out
          </button>
        </div>

        <PageHeader
          eyebrow="Account"
          title="Shortcuts"
          description="Trips, saved stays, and hosting tools."
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {links.map((item) => {
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className="ile-panel p-5 sm:p-6 transition-colors hover:border-emerald group block min-h-[44px]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="w-11 h-11 rounded-lg bg-sage text-emerald flex items-center justify-center mb-3">
                    <Icon size={20} aria-hidden="true" />
                  </div>
                  <ChevronRight
                    size={18}
                    className="text-primary-muted group-hover:text-emerald transition-colors mt-2"
                    aria-hidden="true"
                  />
                </div>
                <h2 className="text-lg font-semibold text-primary group-hover:text-emerald transition-colors">
                  {item.title}
                </h2>
                <p className="text-sm text-primary-secondary mt-1.5 leading-relaxed">
                  {item.body}
                </p>
              </Link>
            )
          })}

          {isAdmin && (
            <Link
              href="/admin"
              className="ile-panel p-5 sm:p-6 border-amber-200 bg-amber-50/40 hover:border-amber-400 group block md:col-span-2"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="w-11 h-11 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center mb-3">
                  <ShieldCheck size={20} aria-hidden="true" />
                </div>
                <ChevronRight
                  size={18}
                  className="text-amber-600 mt-2"
                  aria-hidden="true"
                />
              </div>
              <h2 className="text-lg font-semibold text-amber-950">Admin portal</h2>
              <p className="text-sm text-amber-800/80 mt-1.5 leading-relaxed">
                Review hosts, listings, bookings, and financial ops.
              </p>
            </Link>
          )}
        </div>

        <form onSubmit={handleSave} className="ile-panel p-6 sm:p-8 space-y-6">
          <div className="border-b border-border-subtle pb-4">
            <h2 className="text-lg font-semibold text-primary">Account details</h2>
            <p className="text-sm text-primary-secondary mt-0.5">
              Name and phone used for booking communication. Email cannot be
              changed here.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-muted">
                First name
              </span>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="ile-input"
                autoComplete="given-name"
                required
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-muted">
                Last name
              </span>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="ile-input"
                autoComplete="family-name"
                required
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-muted">
                Email
              </span>
              <input
                type="email"
                value={user.email}
                disabled
                className="ile-input"
                aria-readonly="true"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-primary-muted">
                Phone
              </span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="ile-input"
                autoComplete="tel"
                placeholder="0803…"
              />
            </label>
          </div>

          {message && (
            <p className="text-sm text-emerald" role="status">
              {message}
            </p>
          )}
          {error && (
            <p className="text-sm text-[var(--status-critical-text)]" role="alert">
              {error}
            </p>
          )}

          {canEditGuestFields && (
            <Button type="submit" isLoading={saving} loadingText="Saving…">
              Save profile
            </Button>
          )}
        </form>

        <section className="ile-panel p-6 sm:p-8 space-y-4">
          <div className="border-b border-border-subtle pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-primary">Phone verification</h2>
              <p className="text-sm text-primary-secondary mt-0.5">
                Verify your phone number via SMS OTP for booking and security alerts.
              </p>
            </div>
            {(user as any).phoneVerified && (
              <StatusChip tone="success" label="Verified" />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={otpBusy || !phone.trim()}
              onClick={async () => {
                setOtpBusy(true)
                setOtpNotice(null)
                try {
                  await authApi.sendPhoneOtp(phone.trim())
                  setOtpSent(true)
                  setOtpNotice("A 6-digit SMS code has been sent to your phone.")
                } catch (err: any) {
                  setOtpNotice(err?.message || "Could not send verification code.")
                } finally {
                  setOtpBusy(false)
                }
              }}
              className="px-4 py-2.5 rounded-lg border border-border bg-white text-sm font-medium text-primary hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
            >
              {otpBusy ? "Sending…" : otpSent ? "Resend SMS code" : "Send SMS code"}
            </button>
            {otpSent && (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit code"
                  className="ile-input !w-36"
                  aria-label="Phone verification code"
                />
                <button
                  type="button"
                  disabled={otpBusy || otpCode.length < 6}
                  onClick={async () => {
                    setOtpBusy(true)
                    setOtpNotice(null)
                    try {
                      await authApi.verifyPhone(otpCode)
                      setOtpNotice("Phone number verified.")
                      setOtpSent(false)
                      setOtpCode("")
                      await refreshUser()
                    } catch (err: any) {
                      setOtpNotice(err?.message || "Invalid or expired code.")
                    } finally {
                      setOtpBusy(false)
                    }
                  }}
                  className="px-4 py-2.5 rounded-lg bg-[#0B5D45] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Verify
                </button>
              </>
            )}
          </div>
          {otpNotice && (
            <p className="text-sm text-primary-secondary" role="status">
              {otpNotice}
            </p>
          )}
        </section>

        <section className="ile-panel p-6 sm:p-8 space-y-4" aria-label="Legal and policies">
          <div className="border-b border-border-subtle pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-primary">Legal &amp; policies</h2>
              <p className="text-sm text-primary-secondary mt-0.5">
                Review the agreements and rules governing stays, payments, privacy, and hosting.
              </p>
            </div>
            <Link
              href="/legal"
              className="text-sm font-medium text-[#0B5D45] hover:underline shrink-0"
            >
              All Policies
            </Link>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link href="/legal/terms" className="text-primary hover:text-[#0B5D45] underline underline-offset-2">
              Terms of Service
            </Link>
            <Link href="/legal/privacy" className="text-primary hover:text-[#0B5D45] underline underline-offset-2">
              Privacy Policy
            </Link>
            <Link href="/legal/guest-policy" className="text-primary hover:text-[#0B5D45] underline underline-offset-2">
              Guest Policy
            </Link>
            <Link href="/legal/refund-policy" className="text-primary hover:text-[#0B5D45] underline underline-offset-2">
              Refund Policy
            </Link>
            {isHost && (
              <Link href="/legal/host-policy" className="text-primary hover:text-[#0B5D45] underline underline-offset-2">
                Host Policy
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
