"use client";

import React from "react";

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  tone?: "light" | "dark";
  subtitle?: string;
  className?: string;
}

export default function BrandLogo({
  size = 40,
  showWordmark = true,
  tone = "dark",
  subtitle,
  className = "",
}: BrandLogoProps) {
  const textColor = tone === "light" ? "text-white" : "text-[#171717]";
  const subColor = tone === "light" ? "text-white/70 border-white/20" : "text-[#4B5563] border-[#E5E7EB]";

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/ile-logo.png"
        alt="Ilé"
        width={size}
        height={size}
        style={{ width: size, height: size }}
        className="rounded-lg object-contain bg-white p-0.5 shrink-0"
      />
      {showWordmark && (
        <span className={`font-display text-2xl sm:text-[26px] tracking-tight font-normal leading-none ${textColor}`}>
          Ilé
        </span>
      )}
      {subtitle && (
        <span className={`text-xs font-medium pl-2.5 border-l hidden sm:inline ${subColor}`}>
          {subtitle}
        </span>
      )}
    </span>
  );
}
