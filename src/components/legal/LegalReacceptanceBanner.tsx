"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { legalApi, type PendingPolicyUpdate } from "@/lib/legal";

/**
 * Only renders when an authenticated user previously accepted an older policy
 * version and a newer material version is now active. Never prompts repeatedly
 * during ordinary navigation once accepted, and never bothers unauthenticated visitors.
 */
export default function LegalReacceptanceBanner() {
  const { isAuthenticated, isLoading } = useAuth();
  const [pendingUpdates, setPendingUpdates] = useState<PendingPolicyUpdate[]>([]);
  const [checked, setChecked] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading || !isAuthenticated) {
      setPendingUpdates([]);
      setChecked(false);
      return;
    }

    let cancelled = false;
    legalApi
      .getAcceptances()
      .then((res) => {
        if (!cancelled) {
          setPendingUpdates(res.pendingUpdates || []);
          setChecked(true);
        }
      })
      .catch(() => {
        if (!cancelled) setChecked(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, isLoading]);

  if (!isAuthenticated || !checked || pendingUpdates.length === 0) {
    return null;
  }

  const handleAcceptUpdates = async () => {
    if (!confirmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await legalApi.acceptPolicies({
        acceptances: pendingUpdates.map((u) => ({
          policyId: u.policyId,
          policyVersion: u.currentVersion,
        })),
        source: "web_reaccept",
        channel: "web",
      });
      setPendingUpdates([]);
    } catch (err: any) {
      setError(err?.message || "Could not record acceptance. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Updated legal policy notice"
      className="bg-[#FAF8F2] border-b border-[#E7E5E0] text-[#171717]"
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8 lg:px-12 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 text-[13.5px] leading-relaxed">
          <p className="font-semibold text-[#171717]">
            Updated Ilé legal terms require your confirmation
          </p>
          <p className="text-[#5A5A56]">
            The following agreements have been updated since your prior acceptance:{" "}
            {pendingUpdates.map((u, idx) => (
              <span key={u.policyId}>
                {idx > 0 ? ", " : ""}
                <Link
                  href={u.route}
                  className="text-[#0B5D45] font-medium underline underline-offset-2"
                >
                  {u.title} (v{u.currentVersion})
                </Link>
              </span>
            ))}
            .
          </p>
          <label className="inline-flex items-start gap-2.5 pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => {
                setConfirmed(e.target.checked);
                if (error) setError(null);
              }}
              className="mt-1 h-4 w-4 rounded border-[#D1D5DB] text-[#0B5D45] accent-[#0B5D45] cursor-pointer"
            />
            <span className="text-[13px] text-[#333330]">
              I have reviewed and accept the updated agreement{pendingUpdates.length > 1 ? "s" : ""} listed above.
            </span>
          </label>
          {error && (
            <p className="text-xs text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={!confirmed || submitting}
            onClick={handleAcceptUpdates}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0B5D45] hover:bg-[#084936] text-white text-[13px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            {submitting ? "Recording…" : "Confirm acceptance"}
          </button>
        </div>
      </div>
    </div>
  );
}
