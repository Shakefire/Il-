"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import BrandLogo from "@/components/BrandLogo";

interface AuthLayoutProps {
  children: React.ReactNode;
  heading: string;
  supportingText?: string;
  imageAlt?: string;
  imageSrc?: string;
}

export default function AuthLayout({
  children,
  heading,
  supportingText,
  imageAlt = "Curated Ilé Living Exhibition",
  imageSrc = "/images/auth-partner-showcase.png",
}: AuthLayoutProps) {
  return (
    <div className="min-h-screen ile-section-atmosphere text-[#111827] flex flex-col justify-between selection:bg-[#EDF5F2] selection:text-[#1C3D32]">
      <div className="w-full max-w-[1400px] mx-auto p-6 sm:p-10 md:p-12 lg:p-16 flex flex-col flex-1">
        <header className="w-full flex items-center justify-between pb-8 sm:pb-12">
          <Link href="/" className="inline-flex items-center gap-2.5 group min-h-[44px]" aria-label="Ilé home">
            <BrandLogo size={40} tone="dark" />
          </Link>

          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[14px] font-normal text-[#4B5563] hover:text-[#111827] transition-colors py-2 px-1 group min-h-[44px]"
          >
            <span className="text-base group-hover:-translate-x-0.5 transition-transform" aria-hidden="true">&larr;</span>
            <span>Back to home</span>
          </Link>
        </header>

        {/* Balanced Two-Column Split Layout on Large Screens: Left 45%, Right 55% */}
        <main className="flex-1 w-full flex items-center">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 xl:gap-16 items-center">
            {/* Left 45%: Form Actions and Branding Context */}
            <div className="lg:col-span-5 w-full max-w-[480px] mx-auto lg:mx-0">
              {/* Title & Subtitle */}
              <div className="mb-7 sm:mb-8">
                <h1 className="font-display text-[32px] sm:text-[38px] xl:text-[42px] font-normal tracking-tight text-[#111827] leading-[1.12]">
                  {heading}
                </h1>
                {supportingText && (
                  <p className="mt-2.5 text-[15px] sm:text-[16px] text-[#4B5563] font-normal leading-relaxed">
                    {supportingText}
                  </p>
                )}
              </div>

              {/* Form Inputs & Actions Slot */}
              {children}
            </div>

            {/* Right 55%: Immersive Rounded Gallery Exhibition Showcase Card */}
            <div className="hidden lg:block lg:col-span-7">
              <div className="relative w-full aspect-[16/12] xl:aspect-[16/11] rounded-[18px] overflow-hidden bg-[#171717] shadow-ile-md border border-border group">
                <Image
                  src={imageSrc}
                  alt={imageAlt}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 55vw"
                  className="object-cover object-center group-hover:scale-[1.02] transition-transform duration-700 ease-out"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
                <div className="absolute inset-x-0 bottom-0 p-8 xl:p-10 text-white">
                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/95 mb-3">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                    Your Home Away From Home
                  </span>
                  <h2 className="font-display text-2xl xl:text-[28px] font-normal leading-snug text-white max-w-md">
                    Carefully selected apartments in Abuja and Lagos.
                  </h2>
                  <p className="mt-2 text-sm text-white/85 font-normal">
                    Stay. Relax. Belong.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
