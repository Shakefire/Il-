import type { Metadata } from "next";
import LegalDocumentView from "@/components/legal/LegalDocumentView";
import { loadLegalDocumentData } from "@/components/legal/loadLegalPageProps";

export const metadata: Metadata = {
  title: "Refund Policy | Ilé",
  description:
    "Review Ilé's Refund Policy covering card refunds, partial and full refund calculations, processing timeframes, and support.",
};

export default function LegalRefundPolicyPage() {
  const { document, allPolicies } = loadLegalDocumentData("refund-policy");
  return <LegalDocumentView document={document} allPolicies={allPolicies} />;
}
