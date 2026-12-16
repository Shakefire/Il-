import assert from "node:assert/strict";
import { test } from "node:test";
import {
  legalService,
  type LegalDocument,
  type LegalPolicySummary,
} from "../backend/src/modules/legal/legal.service";

test("all five legal policies are published with complete live content", () => {
  const bundle = legalService.listPolicies({ includeContent: true });
  assert.deepEqual(
    bundle.policies.map((policy) => policy.id),
    ["terms", "privacy", "host-policy", "guest-policy", "refund-policy"]
  );

  const expectedSectionCounts: Record<string, number> = {
    terms: 75,
    privacy: 16,
    "host-policy": 44,
    "guest-policy": 48,
    "refund-policy": 26,
  };

  for (const policy of bundle.policies as LegalDocument[]) {
    assert.ok(policy.sections.length > 0, `${policy.id} must not be empty`);
    const subsectionCount = policy.sections.reduce(
      (count, section) =>
        count +
        section.blocks.filter((block) => block.type === "subsection").length,
      0
    );
    assert.equal(
      subsectionCount,
      expectedSectionCounts[policy.id],
      `${policy.id} must preserve its supplied subsection count`
    );
  }
});

test("summary bundle exposes sectionCount for the web legal index", () => {
  const bundle = legalService.listPolicies({ includeContent: false });
  const summary = bundle.policies[0] as LegalPolicySummary;
  assert.equal(typeof summary.sectionCount, "number");
});

test("policy acceptance validates only supported policy ids and versions", () => {
  const accepted = legalService.validateAcceptanceInputs([
    { policyId: "terms" },
    { policyId: "privacy", policyVersion: "2026-12-15" },
  ]);
  assert.equal(accepted.length, 2);
  assert.throws(
    () => legalService.validateAcceptanceInputs([{ policyId: "unknown-policy" }]),
    /Unsupported policy identifier/
  );
});
