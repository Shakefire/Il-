import { notFound } from "next/navigation";
import {
  legalService,
  type LegalDocument,
  type LegalPolicySummary,
  type PolicyId,
} from "@/../backend/src/modules/legal/legal.service";

export function loadLegalDocumentData(policyId: PolicyId): {
  document: LegalDocument;
  allPolicies: LegalPolicySummary[];
} {
  const document = legalService.getPolicy(policyId);
  if (!document) {
    notFound();
  }
  const bundle = legalService.listPolicies({ includeContent: false });
  return {
    document,
    allPolicies: bundle.policies as LegalPolicySummary[],
  };
}
