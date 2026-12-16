import type { Metadata } from "next";
import LegalDocumentView from "@/components/legal/LegalDocumentView";
import { loadLegalDocumentData } from "@/components/legal/loadLegalPageProps";

export const metadata: Metadata = {
  title: "Privacy Policy | Ilé",
  description:
    "Learn how Ilé collects, uses, stores, protects, and retains personal data under the Nigeria Data Protection Act 2023.",
};

export default function LegalPrivacyPage() {
  const { document, allPolicies } = loadLegalDocumentData("privacy");
  return <LegalDocumentView document={document} allPolicies={allPolicies} />;
}
