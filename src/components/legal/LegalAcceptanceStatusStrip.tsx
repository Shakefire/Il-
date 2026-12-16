"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { legalApi, type UserLegalStatusResponse } from "@/lib/legal";

export default function LegalAcceptanceStatusStrip() {
  const { isAuthenticated, isLoading } = useAuth();
  const [status, setStatus] = useState<UserLegalStatusResponse | null>(null);

  useEffect(() => {
    if (isLoading || !isAuthenticated) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    legalApi
      .getAcceptances()
      .then((res) => {
        if (!cancelled) setStatus(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isLoading]);

  if (!isAuthenticated || !status || status.acceptances.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Your recorded policy acceptances"
      className="pt-8 border-t border-[#E7E5E0] space-y-3"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#6B6B67]">
        Your recorded acceptances
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Object.values(status.latestByPolicy).map((record) => (
          <div
            key={record.id}
            className="rounded-xl border border-[#E7E5E0] bg-white px-4 py-3 text-[13px] space-y-1"
          >
            <p className="font-semibold text-[#171717] capitalize">
              {record.policyId.replace(/-/g, " ")}
            </p>
            <p className="text-[#5A5A56]">
              Version {record.policyVersion} ·{" "}
              {new Date(record.acceptedAt).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
