import { getAuthHeaders } from "./auth-headers";

export interface PolicySummaryClient {
  id: "terms" | "privacy" | "host-policy" | "guest-policy" | "refund-policy";
  slug: string;
  route: string;
  title: string;
  shortTitle: string;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  description: string;
  sectionCount: number;
}

export interface PolicyAcceptanceRecord {
  id: string;
  userId: string;
  policyId: string;
  policyVersion: string;
  acceptedAt: string;
  source: string;
  channel: string;
}

export interface PendingPolicyUpdate {
  policyId: string;
  title: string;
  route: string;
  acceptedVersion: string;
  currentVersion: string;
  effectiveDate: string;
}

export interface UserLegalStatusResponse {
  acceptances: PolicyAcceptanceRecord[];
  latestByPolicy: Record<string, PolicyAcceptanceRecord>;
  currentVersions: Record<string, string>;
  pendingUpdates: PendingPolicyUpdate[];
}

export const CURRENT_POLICY_VERSION = "2026-12-15";

export const legalApi = {
  async listPolicies(): Promise<{
    version: string;
    effectiveDate: string;
    lastUpdated: string;
    policies: PolicySummaryClient[];
  }> {
    const res = await fetch("/api/legal/policies", { cache: "no-store" });
    if (!res.ok) throw new Error("Failed to load legal policies");
    return res.json();
  },

  async getAcceptances(): Promise<UserLegalStatusResponse> {
    const res = await fetch("/api/legal/acceptances", {
      headers: getAuthHeaders(),
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error("Could not load policy acceptance status");
    }
    return res.json();
  },

  async acceptPolicies(params: {
    acceptances: Array<{ policyId: string; policyVersion?: string }>;
    source: string;
    channel?: "web" | "mobile";
  }) {
    const res = await fetch("/api/legal/accept", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      credentials: "include",
      body: JSON.stringify({
        acceptances: params.acceptances,
        source: params.source,
        channel: params.channel || "web",
      }),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(body.error || "Could not record policy acceptance");
    }
    return body;
  },
};
