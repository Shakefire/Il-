import type { Metadata } from "next";
import LegalDocumentView from "@/components/legal/LegalDocumentView";
import { loadLegalDocumentData } from "@/components/legal/loadLegalPageProps";

export const metadata: Metadata = {
  title: "Host Policy | Ilé",
  description:
    "Review Ilé's Host Policy covering wallet earnings, withdrawals, cancellations, listing standards, fees, and compliance.",
};

export default function LegalHostPolicyPage() {
  const { document, allPolicies } = loadLegalDocumentData("host-policy");
  return <LegalDocumentView document={document} allPolicies={allPolicies} />;
}
