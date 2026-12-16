"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import type {
  LegalBlock,
  LegalDocument,
  LegalPolicySummary,
} from "@/../backend/src/modules/legal/legal.service";

interface LegalDocumentViewProps {
  document: LegalDocument;
  allPolicies: LegalPolicySummary[];
}

function renderTextWithLinks(text: string) {
  // Turn explicit official email/URL references into clean accessible links without altering text
  const tokenRegex = /(info@ilestays\.ng|https:\/\/ilestays\.ng)/g;
  const parts = text.split(tokenRegex);
  if (parts.length === 1) return text;

  return parts.map((part, idx) => {
    if (part === "info@ilestays.ng") {
      return (
        <a
          key={idx}
          href="mailto:info@ilestays.ng"
          className="text-[#0B5D45] underline underline-offset-2 hover:text-[#084936]"
        >
          info@ilestays.ng
        </a>
      );
    }
    if (part === "https://ilestays.ng") {
      return (
        <Link
          key={idx}
          href="/"
          className="text-[#0B5D45] underline underline-offset-2 hover:text-[#084936]"
        >
          https://ilestays.ng
        </Link>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function BlockRenderer({ block }: { block: LegalBlock }) {
  if (block.type === "paragraph") {
    return (
      <p className="text-[15.5px] sm:text-[16px] text-[#333330] leading-[1.78] break-words">
        {renderTextWithLinks(block.text)}
      </p>
    );
  }

  if (block.type === "list") {
    return (
      <ul className="space-y-2.5 pl-5 list-disc marker:text-[#8B8B86] text-[15.5px] sm:text-[16px] text-[#333330] leading-[1.72]">
        {block.items.map((item, idx) => (
          <li key={idx} className="break-words">
            {renderTextWithLinks(item)}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div id={block.id} className="scroll-mt-28 pt-2 space-y-3">
      <h3 className="text-[16.5px] sm:text-[17.5px] font-semibold text-[#171717] tracking-[-0.01em] leading-snug">
        {block.number} {block.title}
      </h3>
      <div className="space-y-3.5">
        {block.blocks.map((child, idx) => (
          <BlockRenderer key={idx} block={child} />
        ))}
      </div>
    </div>
  );
}

export default function LegalDocumentView({
  document: doc,
  allPolicies,
}: LegalDocumentViewProps) {
  const [activeSectionId, setActiveSectionId] = useState<string>(
    doc.sections[0]?.id || ""
  );
  const [mobileTocOpen, setMobileTocOpen] = useState(false);

  const tocItems = useMemo(
    () =>
      doc.sections.map((s) => ({
        id: s.id,
        number: s.number,
        displayNumber: s.displayNumber,
        title: s.title,
      })),
    [doc.sections]
  );

  useEffect(() => {
    if (tocItems.length === 0) return;
    setActiveSectionId(tocItems[0].id);

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort(
            (a, b) =>
              a.boundingClientRect.top - b.boundingClientRect.top
          );
        if (visible.length > 0) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-112px 0px -60% 0px",
        threshold: [0, 0.2],
      }
    );

    for (const item of tocItems) {
      const el = window.document.getElementById(item.id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [tocItems]);

  const handleTocClick = (id: string) => {
    setActiveSectionId(id);
    setMobileTocOpen(false);
    const el = window.document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `#${id}`);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#171717]">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 lg:px-12 pt-10 sm:pt-14 lg:pt-16 pb-20 sm:pb-28">
        {/* Editorial Hero Header */}
        <header className="space-y-6 pb-8 sm:pb-10 border-b border-[#E7E5E0]">
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#6B6B67]">
              Legal
            </p>
            <h1 className="font-display text-[36px] sm:text-[48px] lg:text-[56px] font-normal tracking-[-0.02em] leading-[1.08] text-[#171717]">
              {doc.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[#6B6B67] pt-1">
              <span>Effective Date: {doc.effectiveDate}</span>
              <span aria-hidden="true">·</span>
              <span>Last Updated: {doc.lastUpdated}</span>
              <span aria-hidden="true">·</span>
              <span>Version {doc.version}</span>
            </div>
          </div>

          {/* Policy Navigation Panel */}
          <nav aria-label="Legal documents navigation">
            {/* Mobile: two-column rounded panel */}
            <div className="grid grid-cols-2 gap-1.5 p-2 rounded-2xl bg-[#F2F1ED] border border-[#E7E5E0] lg:hidden">
              {allPolicies.map((policy) => {
                const isActive = policy.id === doc.id;
                return (
                  <Link
                    key={policy.id}
                    href={policy.route}
                    aria-current={isActive ? "page" : undefined}
                    className={`px-3 py-2.5 rounded-xl text-[13.5px] leading-tight transition-colors min-h-[44px] flex items-center ${
                      isActive
                        ? "bg-white text-[#171717] font-semibold shadow-ile-xs"
                        : "text-[#5A5A56] hover:text-[#171717]"
                    }`}
                  >
                    {policy.shortTitle}
                  </Link>
                );
              })}
              <Link
                href="/legal"
                className="px-3 py-2.5 rounded-xl text-[13.5px] leading-tight text-[#5A5A56] hover:text-[#171717] transition-colors min-h-[44px] flex items-center"
              >
                All Policies
              </Link>
            </div>

            {/* Desktop: single horizontal rounded panel */}
            <div className="hidden lg:inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl bg-[#F2F1ED] border border-[#E7E5E0]">
              {allPolicies.map((policy) => {
                const isActive = policy.id === doc.id;
                return (
                  <Link
                    key={policy.id}
                    href={policy.route}
                    aria-current={isActive ? "page" : undefined}
                    className={`px-4 py-2 rounded-xl text-[14px] transition-colors min-h-[40px] inline-flex items-center whitespace-nowrap ${
                      isActive
                        ? "bg-white text-[#171717] font-semibold shadow-ile-xs"
                        : "text-[#5A5A56] hover:text-[#171717]"
                    }`}
                  >
                    {policy.shortTitle}
                  </Link>
                );
              })}
              <Link
                href="/legal"
                className="px-4 py-2 rounded-xl text-[14px] text-[#5A5A56] hover:text-[#171717] transition-colors min-h-[40px] inline-flex items-center whitespace-nowrap"
              >
                All Policies
              </Link>
            </div>
          </nav>
        </header>

        {/* Mobile Collapsible Table of Contents (collapsed by default) */}
        <div className="lg:hidden mt-6 mb-8">
          <div className="rounded-2xl border border-[#E7E5E0] bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setMobileTocOpen((v) => !v)}
              aria-expanded={mobileTocOpen}
              aria-controls="mobile-legal-toc"
              className="w-full px-4 py-3.5 flex items-center justify-between text-left min-h-[48px] cursor-pointer"
            >
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B6B67]">
                  On this page
                </p>
                <p className="text-[14px] font-medium text-[#171717] mt-0.5">
                  Jump to a section
                </p>
              </div>
              <ChevronDown
                size={18}
                className={`text-[#6B6B67] transition-transform duration-200 ${
                  mobileTocOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              />
            </button>

            {mobileTocOpen && (
              <nav
                id="mobile-legal-toc"
                aria-label="Table of contents"
                className="border-t border-[#F0EFEA] px-2 py-2 max-h-[60vh] overflow-y-auto"
              >
                <ol className="space-y-0.5">
                  {tocItems.map((item) => {
                    const isActive = activeSectionId === item.id;
                    return (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            handleTocClick(item.id);
                          }}
                          className={`flex items-baseline gap-3 px-3 py-2.5 rounded-xl text-[14px] transition-colors min-h-[44px] ${
                            isActive
                              ? "bg-[#F2F1ED] text-[#171717] font-semibold"
                              : "text-[#5A5A56] hover:text-[#171717] hover:bg-[#FAFAF8]"
                          }`}
                        >
                          <span className="text-[12px] tabular-nums text-[#8B8B86] font-medium shrink-0">
                            {item.displayNumber}
                          </span>
                          <span className="leading-snug">{item.title}</span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            )}
          </div>
        </div>

        {/* Main Content Grid: Desktop 2-column (Sticky TOC + Constrained Reading Column) */}
        <div className="lg:grid lg:grid-cols-12 lg:gap-14 xl:gap-16 lg:pt-12">
          {/* Desktop Persistent Left Table of Contents */}
          <aside className="hidden lg:block lg:col-span-4 xl:col-span-3">
            <div className="sticky top-28 max-h-[calc(100vh-8.5rem)] overflow-y-auto pr-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6B67] mb-4">
                On this page
              </p>
              <nav aria-label="Table of contents">
                <ol className="space-y-3 border-l border-[#E7E5E0] pl-4">
                  {tocItems.map((item) => {
                    const isActive = activeSectionId === item.id;
                    return (
                      <li key={item.id}>
                        <a
                          href={`#${item.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            handleTocClick(item.id);
                          }}
                          aria-current={isActive ? "location" : undefined}
                          className={`group block transition-colors py-0.5 ${
                            isActive
                              ? "text-[#171717]"
                              : "text-[#6B6B67] hover:text-[#171717]"
                          }`}
                        >
                          <span
                            className={`block text-[11px] tabular-nums font-medium mb-0.5 ${
                              isActive
                                ? "text-[#0B5D45]"
                                : "text-[#8B8B86] group-hover:text-[#6B6B67]"
                            }`}
                          >
                            {item.displayNumber}
                          </span>
                          <span
                            className={`block text-[13.5px] leading-snug ${
                              isActive ? "font-semibold" : "font-normal"
                            }`}
                          >
                            {item.title}
                          </span>
                        </a>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            </div>
          </aside>

          {/* Main Legal Reading Column */}
          <article className="lg:col-span-8 xl:col-span-9 min-w-0">
            <div className="max-w-[68ch] space-y-10">
              {/* Document Header Metadata Block */}
              <div className="space-y-2 text-[14px] text-[#5A5A56] pb-6 border-b border-[#E7E5E0]">
                <p className="font-semibold tracking-[0.04em] text-[#171717]">
                  {doc.documentHeading}
                </p>
                <p>Effective Date: {doc.effectiveDate}</p>
                <p>Last Updated: {doc.lastUpdated}</p>
              </div>

              {/* Preamble */}
              {doc.preamble.length > 0 && (
                <div className="space-y-4">
                  {doc.preamble.map((para, idx) => (
                    <p
                      key={idx}
                      className="text-[16px] sm:text-[16.5px] text-[#333330] leading-[1.78] break-words"
                    >
                      {renderTextWithLinks(para)}
                    </p>
                  ))}
                </div>
              )}

              {/* Sections */}
              <div className="space-y-12">
                {doc.sections.map((section) => (
                  <section
                    key={section.id}
                    id={section.id}
                    aria-labelledby={`${section.id}-heading`}
                    className="scroll-mt-28 space-y-5"
                  >
                    {section.group && (
                      <div className="pt-4 pb-2 border-b border-[#E7E5E0]">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#0B5D45]">
                          {section.group}
                        </p>
                      </div>
                    )}

                    <h2
                      id={`${section.id}-heading`}
                      className="font-display text-[24px] sm:text-[28px] lg:text-[31px] font-normal text-[#171717] leading-[1.2] tracking-[-0.015em]"
                    >
                      {section.number}. {section.title}
                    </h2>

                    <div className="space-y-4">
                      {section.blocks.map((block, bIdx) => (
                        <BlockRenderer key={bIdx} block={block} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              {/* Closing / Contact Block */}
              {doc.closing && (
                <footer className="pt-8 border-t border-[#E7E5E0] space-y-4">
                  {doc.closing.heading && (
                    <h2 className="font-display text-[22px] sm:text-[26px] font-normal text-[#171717]">
                      {doc.closing.heading}
                    </h2>
                  )}
                  <div className="space-y-3">
                    {doc.closing.lines.map((line, idx) => (
                      <p
                        key={idx}
                        className="text-[15.5px] sm:text-[16px] text-[#333330] leading-[1.75] break-words"
                      >
                        {renderTextWithLinks(line)}
                      </p>
                    ))}
                  </div>
                  {doc.closing.endMarker && (
                    <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#8B8B86] pt-2">
                      {doc.closing.endMarker}
                    </p>
                  )}
                </footer>
              )}
            </div>
          </article>
        </div>
      </div>
    </div>
  );
}
