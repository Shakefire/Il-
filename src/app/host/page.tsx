"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { formatNaira } from "@/lib/utils"
import { Home, Users, CalendarCheck, HelpCircle, ArrowRight } from "lucide-react"

export default function HostPage() {
  const [city, setCity] = useState<"Abuja" | "Lagos">("Abuja")
  const [bedrooms, setBedrooms] = useState<number>(2)

  const baseRate = city === "Abuja" ? 75000 : 95000
  const estimatedMonthly = baseRate * bedrooms * 0.75 * 20

  return (
    <div className="min-h-screen pb-20 sm:pb-28">
      <section className="relative w-full min-h-[64vh] sm:min-h-[72vh] flex items-end">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <Image
            src="https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=2400&q=85"
            alt="Bright contemporary apartment living room"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.52)_0%,rgba(0,0,0,0.24)_55%,transparent_80%)]" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/55 to-transparent" />
        </div>
        <div className="relative z-10 w-full max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 pb-14 sm:pb-20 pt-28 space-y-4">
          <p className="text-xs sm:text-sm uppercase tracking-[0.2em] text-white/90 font-medium [text-shadow:0_1px_6px_rgba(0,0,0,0.65)]">
            Hosting with Ilé
          </p>
          <h1 className="font-display text-[32px] sm:text-[42px] lg:text-[48px] text-white font-normal leading-[1.12] max-w-2xl [text-shadow:0_2px_12px_rgba(0,0,0,0.65)]">
            Your property deserves the right guests.
          </h1>
          <p className="text-[16px] sm:text-[18px] text-white/95 max-w-xl font-light leading-relaxed [text-shadow:0_1px_8px_rgba(0,0,0,0.55)]">
            Have an apartment you&apos;d love to share with guests? List your property
            with Ilé and reach people looking for a comfortable place to stay.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-4">
            <Link href="/signup" className="ile-btn-primary">
              <span>List Your Property</span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link
              href="/support"
              className="text-sm text-white/90 hover:text-white underline underline-offset-4"
            >
              Have questions? We&apos;re here to help.
            </Link>
          </div>
        </div>
      </section>

      <section className="bg-white border-t border-border">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-16 sm:py-20 space-y-10">
          <div className="space-y-2 max-w-2xl">
            <span className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
              Simple hosting
            </span>
            <h2 className="font-display text-3xl text-primary font-normal">
              Everything you need to welcome guests
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              {
                icon: Home,
                title: "List your property",
                body: "Share your apartment photos, details and nightly rate in a few clear steps.",
              },
              {
                icon: Users,
                title: "Reach more guests",
                body: "Connect with travellers looking for comfortable short-stay apartments in Abuja and Lagos.",
              },
              {
                icon: CalendarCheck,
                title: "Manage your bookings",
                body: "Review guest requests, keep your calendar up to date and track payouts in one place.",
              },
              {
                icon: HelpCircle,
                title: "Get help when you need it",
                body: "Our team is available whenever you have a question about hosting or a reservation.",
              },
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="space-y-3">
                  <div className="w-10 h-10 rounded-lg bg-sage text-[#1C3D32] flex items-center justify-center">
                    <Icon size={20} aria-hidden="true" />
                  </div>
                  <h3 className="text-lg font-medium text-primary">{item.title}</h3>
                  <p className="text-sm text-primary-secondary leading-relaxed">
                    {item.body}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      <section className="ile-section-atmosphere border-t border-border">
        <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12 py-16 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <div className="lg:col-span-5 space-y-4">
            <span className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
              Earnings estimate
            </span>
            <h2 className="font-display text-3xl text-primary font-normal">
              See what your apartment could earn
            </h2>
            <p className="text-sm text-primary-secondary leading-relaxed">
              Illustrative estimate based on typical nightly rates and 15 booked
              nights per month. Actual earnings vary by season and location.
            </p>
          </div>
          <div className="lg:col-span-7 ile-panel p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap gap-2">
              {(["Abuja", "Lagos"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCity(c)}
                  className={`px-4 py-2.5 min-h-[44px] rounded-lg text-sm font-medium cursor-pointer transition-colors ${
                    city === c
                      ? "bg-emerald text-white"
                      : "bg-surface-muted text-primary-secondary hover:text-primary"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBedrooms(b)}
                  className={`px-4 py-2.5 min-h-[44px] rounded-lg text-sm font-medium cursor-pointer transition-colors ${
                    bedrooms === b
                      ? "bg-charcoal text-white"
                      : "bg-surface-muted text-primary-secondary hover:text-primary"
                  }`}
                >
                  {b} bedroom{b === 1 ? "" : "s"}
                </button>
              ))}
            </div>
            <p className="text-3xl font-semibold text-emerald tabular-nums">
              {formatNaira(estimatedMonthly)}
              <span className="text-base font-normal text-primary-secondary">
                {" "}
                / month est.
              </span>
            </p>
            <div>
              <Link href="/signup" className="ile-btn-primary">
                <span>List Your Property</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
