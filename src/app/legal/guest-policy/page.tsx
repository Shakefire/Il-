import type { Metadata } from "next";
import LegalDocumentView from "@/components/legal/LegalDocumentView";
import { loadLegalDocumentData } from "@/components/legal/loadLegalPageProps";

export const metadata: Metadata = {
  title: "Guest Policy | Ilé",
  description:
    "Review Ilé's Guest Policy covering bookings, payments, check-in/check-out, house rules, damage, and conduct.",
};

export default function LegalGuestPolicyPage() {
  const { document, allPolicies } = loadLegalDocumentData("guest-policy");
  return <LegalDocumentView document={document} allPolicies={allPolicies} />;
}
