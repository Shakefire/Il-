import Image from "next/image"
import Link from "next/link"
import { ArrowRight, ShieldCheck, Eye, Home } from "lucide-react"

export default function AboutPage() {
  const faqs = [
    {
      q: "How does booking work on Ilé?",
      a: "Choose your dates and submit a booking request. You only pay after the host accepts your request, and full arrival details are shared once payment is confirmed.",
    },
    {
      q: "Are properties reviewed before they appear on Ilé?",
      a: "Yes. We review property details, photos, and host information before listings go live so you can book with greater confidence.",
    },
    {
      q: "Where can I stay with Ilé?",
      a: "Ilé features carefully selected short-stay apartments across Abuja and Lagos, with clear neighborhood and property information upfront.",
    },
    {
      q: "Need help with a booking?",
      a: "Reach our support team anytime through the Help page or by emailing support@ilestays.ng.",
    },
  ]

  return (
    <div className="min-h-screen pb-20 sm:pb-28">
      {/* Brand-first full-bleed hero */}
      <section className="relative w-full min-h-[64vh] sm:min-h-[72vh] flex items-end">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <Image
            src="https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=2400&q=85"
            alt="Warm comfortable short-stay living space"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.48)_0%,rgba(0,0,0,0.22)_55%,transparent_80%)]" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/55 to-transparent" />
        </div>

        <div className="relative z-10 w-full max-w-4xl mx-auto px-6 sm:px-8 pb-14 sm:pb-20 pt-28 space-y-4">
          <p className="text-xs sm:text-sm uppercase tracking-[0.2em] text-white/90 font-medium [text-shadow:0_1px_6px_rgba(0,0,0,0.65)]">
            Stay. Relax. Belong.
          </p>
          <h1 className="font-display text-[32px] sm:text-[42px] lg:text-[48px] text-white font-normal leading-[1.12] tracking-tight max-w-2xl [text-shadow:0_2px_12px_rgba(0,0,0,0.65)]">
            Your Home Away From Home.
          </h1>
          <p className="text-[16px] sm:text-[18px] text-white/95 max-w-xl font-light leading-relaxed [text-shadow:0_1px_8px_rgba(0,0,0,0.6)]">
            Find quality short-stay apartments in Abuja and Lagos, selected to help
            you feel at home wherever you go.
          </p>
        </div>
      </section>

      <section
        id="standards"
        className="ile-section-atmosphere border-t border-border"
      >
        <div className="max-w-4xl mx-auto px-6 sm:px-8 py-16 sm:py-24 space-y-12">
          <div className="space-y-4">
            <span className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
              About Ilé
            </span>
            <h2 className="font-display text-3xl sm:text-4xl text-primary font-normal">
              Feel at home, wherever you go.
            </h2>
            <p className="text-[17px] text-primary-secondary leading-relaxed max-w-2xl">
              Whether you&apos;re travelling for work, visiting family or taking a
              break, Ilé helps you find comfortable apartments with clear photos,
              upfront details and straightforward booking.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-sage text-[#1C3D32] flex items-center justify-center">
                <Home size={20} aria-hidden="true" />
              </div>
              <h3 className="text-[18px] font-medium text-primary">
                Stays worth coming home to
              </h3>
              <p className="text-[14px] text-primary-secondary leading-relaxed">
                Explore selected apartments with clear photos and useful details
                before you book.
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-sage text-[#1C3D32] flex items-center justify-center">
                <Eye size={20} aria-hidden="true" />
              </div>
              <h3 className="text-[18px] font-medium text-primary">
                Know what to expect
              </h3>
              <p className="text-[14px] text-primary-secondary leading-relaxed">
                Photos, amenities, location details and house rules are available
                upfront before you commit.
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-10 h-10 rounded-lg bg-sage text-[#1C3D32] flex items-center justify-center">
                <ShieldCheck size={20} aria-hidden="true" />
              </div>
              <h3 className="text-[18px] font-medium text-primary">
                Property details reviewed
              </h3>
              <p className="text-[14px] text-primary-secondary leading-relaxed">
                We review properties before they join Ilé, helping you make a more
                informed choice.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="bg-white border-t border-border scroll-mt-20">
        <div className="max-w-4xl mx-auto px-6 sm:px-8 py-16 sm:py-20 space-y-8">
          <div className="space-y-2">
            <span className="text-xs uppercase tracking-wider text-primary-muted font-semibold">
              Frequently Asked Questions
            </span>
            <h2 className="font-display text-2xl sm:text-3xl text-primary font-normal">
              Common questions
            </h2>
          </div>
          <div className="divide-y divide-border">
            {faqs.map((item) => (
              <div key={item.q} className="py-5 space-y-1.5">
                <h3 className="text-[16px] font-semibold text-primary">{item.q}</h3>
                <p className="text-[14.5px] text-primary-secondary leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="ile-section-atmosphere border-t border-border">
        <div className="max-w-4xl mx-auto px-6 sm:px-8 py-14 sm:py-20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-2">
            <h2 className="font-display text-2xl sm:text-3xl text-primary font-normal">
              Have questions? We&apos;re here to help.
            </h2>
            <p className="text-[15px] text-primary-secondary">
              Reach out anytime for help with a stay or booking.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/support" className="ile-btn-primary">
              <span>Contact Us</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link href="/search" className="ile-btn-secondary">
              Find a Stay
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}
