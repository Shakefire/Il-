import type { Metadata } from "next";
import LegalDocumentView from "@/components/legal/LegalDocumentView";
import { loadLegalDocumentData } from "@/components/legal/loadLegalPageProps";

export const metadata: Metadata = {
  title: "Terms of Service | Ilé",
  description:
    "Review the Ilé Terms of Service governing Guest bookings, Host listings, payments, cancellations, and platform rules.",
};

export default function LegalTermsPage() {
  const { document, allPolicies } = loadLegalDocumentData("terms");
  return <LegalDocumentView document={document} allPolicies={allPolicies} />;
}
