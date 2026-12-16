import type { Metadata } from "next";
import Link from "next/link";
import { legalService } from "@/../backend/src/modules/legal/legal.service";
import LegalAcceptanceStatusStrip from "@/components/legal/LegalAcceptanceStatusStrip";

export const metadata: Metadata = {
  title: "Legal & Policies | Ilé",
  description:
    "Review Ilé's Terms of Service, Privacy Policy, Host Policy, Guest Policy, and Refund Policy.",
};

export default function LegalIndexPage() {
  const bundle = legalService.listPolicies({ includeContent: false });

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#171717]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 lg:px-12 pt-10 sm:pt-14 lg:pt-16 pb-20 sm:pb-28 space-y-12">
        <header className="space-y-6 pb-8 sm:pb-10 border-b border-[#E7E5E0]">
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6B6B67]">
              Legal
            </p>
            <h1 className="font-display text-[36px] sm:text-[48px] lg:text-[56px] font-normal tracking-[-0.02em] leading-[1.08] text-[#171717]">
              All Policies
            </h1>
            <p className="text-[16px] sm:text-[17px] text-[#5A5A56] leading-relaxed max-w-2xl">
              The complete legal agreements, privacy commitments, hosting standards, guest obligations, and refund rules governing the Ilé platform.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#6B6B67] pt-1">
              <span>Effective Date: {bundle.effectiveDate}</span>
              <span aria-hidden="true">·</span>
              <span>Last Updated: {bundle.lastUpdated}</span>
              <span aria-hidden="true">·</span>
              <span>Version {bundle.version}</span>
            </div>
          </div>

          <nav aria-label="Legal documents navigation">
            <div className="grid grid-cols-2 gap-1.5 p-2 rounded-2xl bg-[#F2F1ED] border border-[#E7E5E0] lg:hidden">
              {bundle.policies.map((policy) => (
                <Link
                  key={policy.id}
                  href={policy.route}
                  className="px-3 py-2.5 rounded-xl text-[13.5px] leading-tight text-[#5A5A56] hover:text-[#171717] transition-colors min-h-[44px] flex items-center"
                >
                  {policy.shortTitle}
                </Link>
              ))}
              <Link
                href="/legal"
                aria-current="page"
                className="px-3 py-2.5 rounded-xl text-[13.5px] leading-tight bg-white text-[#171717] font-semibold shadow-ile-xs min-h-[44px] flex items-center"
              >
                All Policies
              </Link>
            </div>

            <div className="hidden lg:inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-[#F2F1ED] border border-[#E7E5E0]">
              {bundle.policies.map((policy) => (
                <Link
                  key={policy.id}
                  href={policy.route}
                  className="px-4 py-2 rounded-xl text-[14px] text-[#5A5A56] hover:text-[#171717] transition-colors min-h-[40px] inline-flex items-center whitespace-nowrap"
                >
                  {policy.shortTitle}
                </Link>
              ))}
              <Link
                href="/legal"
                aria-current="page"
                className="px-4 py-2 rounded-xl text-[14px] bg-white text-[#171717] font-semibold shadow-ile-xs min-h-[40px] inline-flex items-center whitespace-nowrap"
              >
                All Policies
              </Link>
            </div>
          </nav>
        </header>

        <section aria-label="Policy directory" className="divide-y divide-[#E7E5E0] border-b border-[#E7E5E0]">
          {bundle.policies.map((policy) => (
            <Link
              key={policy.id}
              href={policy.route}
              className="group block py-7 sm:py-8 transition-colors"
            >
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
                <div className="space-y-2 max-w-2xl">
                  <h2 className="font-display text-[26px] sm:text-[30px] font-normal text-[#171717] group-hover:text-[#0B5D45] transition-colors">
                    {policy.title}
                  </h2>
                  <p className="text-[15px] text-[#5A5A56] leading-relaxed">
                    {policy.description}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-[13px] text-[#6B6B67] shrink-0">
                  <span>{policy.sectionCount} sections</span>
                  <span aria-hidden="true">·</span>
                  <span>Effective {policy.effectiveDate}</span>
                  <span className="text-[#0B5D45] font-medium group-hover:underline">
                    Read →
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </section>

        <LegalAcceptanceStatusStrip />

        <section className="text-[14px] text-[#5A5A56] space-y-1.5">
          <p className="font-semibold text-[#171717]">Legal &amp; Compliance Contact</p>
          <p>
            Email:{" "}
            <a
              href="mailto:info@ilestays.ng"
              className="text-[#0B5D45] underline underline-offset-2"
            >
              info@ilestays.ng
            </a>{" "}
            · Phone: 0912 202 904 · Website:{" "}
            <Link href="/" className="text-[#0B5D45] underline underline-offset-2">
              https://ilestays.ng
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
