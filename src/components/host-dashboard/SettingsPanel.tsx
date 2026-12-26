"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { api } from "@/lib/api"
import {
  hostVerificationDetail,
  hostVerificationLabel,
  HostMessages,
} from "@/lib/host-messages"

type Props = {
  onboardingStatus?: {
    verificationStatus?: string
    completionPct?: number
    currentStep?: number
  } | null
  bankVerified?: boolean
  bankLabel?: string | null
  onOpenBank: () => void
}

const SettingsPanel = ({ onboardingStatus, bankVerified, bankLabel, onOpenBank }: Props) => {
  const status = onboardingStatus?.verificationStatus || ""
  const [firstName, setFirstName] = useState("")
  const [lastName, setLastName] = useState("")
  const [phone, setPhone] = useState("")
  const [bio, setBio] = useState("")
  const [responseTime, setResponseTime] = useState("")
  const [loadingProfile, setLoadingProfile] = useState(true)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileNotice, setProfileNotice] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    api
      .getHostProfile()
      .then((res) => {
        if (!active) return
        setFirstName(res?.user?.firstName || "")
        setLastName(res?.user?.lastName || "")
        setPhone(res?.user?.phone || "")
        setBio(res?.profile?.bio || "")
        setResponseTime(res?.profile?.responseTime || "")
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProfile(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingProfile(true)
    setProfileNotice(null)
    try {
      await api.updateHostProfile({
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        phone: phone.trim() || undefined,
        bio: bio.trim(),
        responseTime: responseTime.trim() || undefined,
      })
      setProfileNotice("Host profile saved.")
    } catch (err: any) {
      setProfileNotice(err?.message || "Could not update host profile.")
    } finally {
      setSavingProfile(false)
    }
  }

  return (
    <section className="space-y-8 max-w-xl" aria-label="Host settings">
      <div>
        <h2 className="text-lg font-semibold text-[#171717]">Account &amp; verification</h2>
        <p className="text-sm text-[#6B6B67]">
          Identity verification is required before publishing. A verified Nigerian bank account is required before withdrawals.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wide text-[#8B8B86]">{HostMessages.identityStatus}</p>
        <p className="text-base font-medium text-[#171717]">
          {hostVerificationLabel(status)}
        </p>
        <p className="text-sm text-[#6B6B67]">{hostVerificationDetail(status)}</p>
        <Link
          href="/host/onboarding/status"
          className="inline-flex min-h-[44px] items-center text-sm text-[#0B5D45] underline-offset-4 hover:underline"
        >
          Open identity verification
        </Link>
      </div>

      <div className="space-y-2">
        <p className="text-xs uppercase tracking-wide text-[#8B8B86]">Payout bank</p>
        <p className="text-sm text-[#3F3F3B]">
          {bankVerified
            ? bankLabel || "Verified Nigerian bank account on file"
            : HostMessages.bankRequiredBody}
        </p>
        <button
          type="button"
          onClick={onOpenBank}
          className="min-h-[44px] px-4 text-sm font-semibold bg-[#0B5D45] text-white rounded-lg cursor-pointer"
          aria-label="Manage payout bank account"
        >
          {bankVerified ? "Update bank account" : "Add bank account"}
        </button>
      </div>

      <form onSubmit={handleSaveProfile} className="space-y-4 pt-6 border-t border-[#E7E5E0]">
        <div>
          <h3 className="text-base font-semibold text-[#171717]">Public host profile</h3>
          <p className="text-xs text-[#6B6B67]">
            Shown to guests on your stay listings.
          </p>
        </div>
        {loadingProfile ? (
          <p className="text-sm text-[#6B6B67]">Loading host profile…</p>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-medium text-[#3F3F3B]">
                <span>First name</span>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#3F3F3B]">
                <span>Last name</span>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-medium text-[#3F3F3B]">
                <span>Phone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
                />
              </label>
              <label className="block space-y-1 text-xs font-medium text-[#3F3F3B]">
                <span>Typical response time</span>
                <input
                  type="text"
                  value={responseTime}
                  onChange={(e) => setResponseTime(e.target.value)}
                  placeholder="e.g. Within an hour"
                  className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-medium text-[#3F3F3B]">
              <span>Host bio</span>
              <textarea
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell guests about your hospitality and properties"
                className="w-full rounded-lg border border-[#E7E5E0] bg-white px-3 py-2 text-sm"
              />
            </label>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[44px] px-4 text-sm font-semibold bg-[#0B5D45] text-white rounded-lg disabled:opacity-60 cursor-pointer"
              >
                {savingProfile ? "Saving…" : "Save host profile"}
              </button>
              {profileNotice && (
                <span className="text-xs text-[#4A4A45]" role="status">
                  {profileNotice}
                </span>
              )}
            </div>
          </>
        )}
      </form>
    </section>
  )
}

export default SettingsPanel
