import crypto from "crypto";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "../../db/client";
import policiesBundle from "./policies.data.json";

export type PolicyId =
  | "terms"
  | "privacy"
  | "host-policy"
  | "guest-policy"
  | "refund-policy";

export type LegalBlock =
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] }
  | {
      type: "subsection";
      id: string;
      number: string;
      title: string;
      blocks: Array<{ type: "paragraph"; text: string } | { type: "list"; items: string[] }>;
    };

export interface LegalSection {
  id: string;
  number: string;
  displayNumber: string;
  title: string;
  group?: string;
  blocks: LegalBlock[];
}

export interface LegalDocument {
  id: PolicyId;
  slug: PolicyId;
  route: string;
  title: string;
  shortTitle: string;
  documentHeading: string;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  description: string;
  preamble: string[];
  sections: LegalSection[];
  closing: {
    heading: string | null;
    lines: string[];
    endMarker: string | null;
  } | null;
}

export interface LegalPolicySummary {
  id: PolicyId;
  slug: PolicyId;
  route: string;
  title: string;
  shortTitle: string;
  documentHeading: string;
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  description: string;
  sectionCount: number;
}

export interface PolicyAcceptanceInput {
  policyId: string;
  policyVersion?: string;
}

export interface LegalPolicyBundleSummary {
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  policies: LegalPolicySummary[];
}

export interface LegalPolicyBundleFull {
  version: string;
  effectiveDate: string;
  lastUpdated: string;
  policies: LegalDocument[];
}

const VALID_POLICY_IDS = new Set<PolicyId>([
  "terms",
  "privacy",
  "host-policy",
  "guest-policy",
  "refund-policy",
]);

const ALL_POLICIES: LegalDocument[] = policiesBundle.policies as LegalDocument[];

export function listPolicies(options: { includeContent: true }): LegalPolicyBundleFull;
export function listPolicies(options: { includeContent: false }): LegalPolicyBundleSummary;
export function listPolicies(options?: { includeContent?: boolean }): LegalPolicyBundleSummary | LegalPolicyBundleFull;
export function listPolicies(options?: { includeContent?: boolean }): LegalPolicyBundleSummary | LegalPolicyBundleFull {
  const includeContent = Boolean(options?.includeContent);
  const items = ALL_POLICIES.map((doc) => {
    if (includeContent) return doc;
    const summary: LegalPolicySummary = {
      id: doc.id,
      slug: doc.slug,
      route: doc.route,
      title: doc.title,
      shortTitle: doc.shortTitle,
      documentHeading: doc.documentHeading,
      version: doc.version,
      effectiveDate: doc.effectiveDate,
      lastUpdated: doc.lastUpdated,
      description: doc.description,
      sectionCount: doc.sections.length,
    };
    return summary;
  });

  if (includeContent) {
    return {
      version: policiesBundle.version,
      effectiveDate: policiesBundle.effectiveDate,
      lastUpdated: policiesBundle.lastUpdated,
      policies: items as LegalDocument[],
    };
  }

  return {
    version: policiesBundle.version,
    effectiveDate: policiesBundle.effectiveDate,
    lastUpdated: policiesBundle.lastUpdated,
    policies: items as LegalPolicySummary[],
  };
}

let tableEnsured = false;
async function ensureTable(db: ReturnType<typeof getDb>) {
  if (tableEnsured) return;
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS policy_acceptances (
      id VARCHAR(100) PRIMARY KEY,
      user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      policy_id VARCHAR(60) NOT NULL,
      policy_version VARCHAR(40) NOT NULL,
      accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      source VARCHAR(80) NOT NULL DEFAULT 'web',
      channel VARCHAR(30) NOT NULL DEFAULT 'web',
      ip_address VARCHAR(45),
      user_agent TEXT
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS policy_acceptances_user_policy_version_uidx
      ON policy_acceptances (user_id, policy_id, policy_version);
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS policy_acceptances_user_idx
      ON policy_acceptances (user_id);
  `);
  tableEnsured = true;
}

export const legalService = {
  isValidPolicyId(id: string): id is PolicyId {
    return VALID_POLICY_IDS.has(id as PolicyId);
  },

  listPolicies,

  getPolicy(slugOrId: string): LegalDocument | null {
    const normalized = String(slugOrId || "").trim().toLowerCase();
    return (
      ALL_POLICIES.find(
        (p) => p.id === normalized || p.slug === normalized
      ) || null
    );
  },

  getCurrentVersions(): Record<PolicyId, string> {
    const map = {} as Record<PolicyId, string>;
    for (const p of ALL_POLICIES) {
      map[p.id] = p.version;
    }
    return map;
  },

  validateAcceptanceInputs(inputs: PolicyAcceptanceInput[]): Array<{ policyId: PolicyId; policyVersion: string }> {
    if (!Array.isArray(inputs) || inputs.length === 0) {
      const err: any = new Error("At least one policy acceptance is required.");
      err.statusCode = 400;
      throw err;
    }

    const byId = new Map<PolicyId, { policyId: PolicyId; policyVersion: string }>();
    for (const item of inputs) {
      const idRaw = String(item?.policyId || "").trim().toLowerCase();
      if (!this.isValidPolicyId(idRaw)) {
        const err: any = new Error(`Unsupported policy identifier: ${item?.policyId}`);
        err.statusCode = 400;
        throw err;
      }
      const doc = this.getPolicy(idRaw)!;
      const version = item.policyVersion ? String(item.policyVersion).trim() : doc.version;
      if (version !== doc.version) {
        const err: any = new Error(
          `Policy version mismatch for ${doc.title}. Presented "${version}", current version is "${doc.version}".`
        );
        err.statusCode = 409;
        err.code = "POLICY_VERSION_MISMATCH";
        err.currentVersion = doc.version;
        throw err;
      }
      byId.set(idRaw, { policyId: idRaw, policyVersion: doc.version });
    }

    return Array.from(byId.values());
  },

  async recordAcceptances(params: {
    userId: string;
    acceptances: PolicyAcceptanceInput[];
    source?: string;
    channel?: string;
    ipAddress?: string | null;
    userAgent?: string | null;
  }) {
    const validated = this.validateAcceptanceInputs(params.acceptances);
    const db = getDb();
    await ensureTable(db);

    const cleanSource = String(params.source || "web").trim().slice(0, 80) || "web";
    const cleanChannel = String(params.channel || "web").trim().slice(0, 30) || "web";
    const cleanIp = params.ipAddress ? String(params.ipAddress).trim().slice(0, 45) : null;
    const cleanUa = params.userAgent ? String(params.userAgent).trim().slice(0, 500) : null;

    const insertedOrExisting = [];
    for (const item of validated) {
      const id = `acc_${crypto.randomUUID()}`;
      await db
        .insert(schema.policyAcceptances)
        .values({
          id,
          userId: params.userId,
          policyId: item.policyId,
          policyVersion: item.policyVersion,
          source: cleanSource,
          channel: cleanChannel,
          ipAddress: cleanIp,
          userAgent: cleanUa,
        })
        .onConflictDoNothing({
          target: [
            schema.policyAcceptances.userId,
            schema.policyAcceptances.policyId,
            schema.policyAcceptances.policyVersion,
          ],
        });

      const [row] = await db
        .select()
        .from(schema.policyAcceptances)
        .where(
          sql`${schema.policyAcceptances.userId} = ${params.userId} AND ${schema.policyAcceptances.policyId} = ${item.policyId} AND ${schema.policyAcceptances.policyVersion} = ${item.policyVersion}`
        )
        .limit(1);

      if (row) insertedOrExisting.push(row);
    }

    return insertedOrExisting;
  },

  async getUserAcceptances(userId: string) {
    const db = getDb();
    await ensureTable(db);

    const rows = await db
      .select()
      .from(schema.policyAcceptances)
      .where(eq(schema.policyAcceptances.userId, userId))
      .orderBy(desc(schema.policyAcceptances.acceptedAt));

    const currentVersions = this.getCurrentVersions();
    const latestByPolicy: Record<string, (typeof rows)[number]> = {};
    for (const row of rows) {
      if (!latestByPolicy[row.policyId]) {
        latestByPolicy[row.policyId] = row;
      }
    }

    // Identify policies where the user previously accepted an older version and now has a newer material version
    const pendingUpdates = ALL_POLICIES.filter((doc) => {
      const latest = latestByPolicy[doc.id];
      const hasCurrent = rows.some(
        (r) => r.policyId === doc.id && r.policyVersion === doc.version
      );
      return Boolean(latest) && !hasCurrent;
    }).map((doc) => ({
      policyId: doc.id,
      title: doc.title,
      route: doc.route,
      acceptedVersion: latestByPolicy[doc.id].policyVersion,
      currentVersion: doc.version,
      effectiveDate: doc.effectiveDate,
    }));

    return {
      acceptances: rows,
      latestByPolicy,
      currentVersions,
      pendingUpdates,
    };
  },
};
