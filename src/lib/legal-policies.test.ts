import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

import { computeLegalPolicyContentHash } from "@/lib/legal-policy-fingerprint";
import {
  LEGAL_POLICIES,
  LEGAL_POLICY_LIST,
  validateLegalPolicyRegistry,
  type LegalPolicy
} from "@/lib/legal-policies";

describe("legal policy registry", () => {
  it("contains the three canonical policies and routes", () => {
    expect(Object.keys(LEGAL_POLICIES)).toEqual(["terms", "privacy", "abuse"]);
    expect(LEGAL_POLICIES.terms).toMatchObject({ title: "Terms of Service", path: "/terms" });
    expect(LEGAL_POLICIES.privacy).toMatchObject({ title: "Privacy Policy", path: "/privacy" });
    expect(LEGAL_POLICIES.abuse).toMatchObject({ title: "Anti-Abuse Policy", path: "/abuse" });
  });

  it("releases the changed policies together with new content fingerprints", () => {
    const previousReleaseHashes = {
      terms: "4872d0ea671e71f9aeeaeaae848e9fc9808822e4b217b64bede6c9eda4a44a7d",
      privacy: "dd11ca1e935364ab4c9150f8c35c3f5f63df59845cc52cae650409a10003562f",
      abuse: "a177069f1a5ced41b914a69315b6ad63e28af758e098f1738a97bc129b5015fe"
    } as const;

    expect(validateLegalPolicyRegistry()).toEqual([]);
    expect(new Set(LEGAL_POLICY_LIST.map((policy) => policy.releaseGroup))).toEqual(
      new Set(["2026-12-28-outreach-disclosures"])
    );
    for (const policy of LEGAL_POLICY_LIST) {
      expect(policy.version).toBe("2026-12-28");
      expect(policy.releaseGroup).toBe("2026-12-28-outreach-disclosures");
      expect(policy.lastUpdated).toBe("December 28, 2026");
      expect(policy.changeSummary.length).toBeGreaterThan(0);
      expect(policy.sections.length).toBeGreaterThan(0);
      expect(computeLegalPolicyContentHash(policy)).toMatch(/^[a-f0-9]{64}$/);
      expect(computeLegalPolicyContentHash(policy)).not.toBe(previousReleaseHashes[policy.id]);
    }
  });

  it("renders the deletion policy sections through the existing public Terms and Privacy pages", () => {
    const termsPage = readFileSync("src/app/terms/page.tsx", "utf8");
    const privacyPage = readFileSync("src/app/privacy/page.tsx", "utf8");
    expect(termsPage).toContain("sections={policy.sections}");
    expect(privacyPage).toContain("sections={policy.sections}");
    const terms = LEGAL_POLICIES.terms.sections.find((section) => section.id === "account-deletion");
    const privacy = LEGAL_POLICIES.privacy.sections.find((section) => section.id === "account-and-data-deletion");
    expect(terms?.paragraphs?.join(" ")).toContain("Delete my account and outreach data");
    expect(privacy?.paragraphs?.join(" ")).toContain("eligible user-owned private records");
    expect(LEGAL_POLICIES.privacy.sections.find((section) => section.id === "records-that-remain")?.paragraphs?.join(" ")).toContain("audit and security event history");
    expect(LEGAL_POLICIES.abuse.sections.find((section) => section.id === "enforcement")?.paragraphs?.join(" ")).toContain("Deleting an account");
    expect(JSON.stringify(LEGAL_POLICIES.privacy.sections)).not.toContain("within 30 days");
  });

  it("leaves the existing eligibility acceptance gate tied to timestamps", () => {
    const layout = readFileSync("src/app/(app)/layout.tsx", "utf8");
    const eligibilityRoute = readFileSync("src/app/api/auth/verify-eligibility/route.ts", "utf8");
    expect(layout).toContain("!user.termsAcceptedAt || !user.privacyAcceptedAt || !user.antiAbuseAcceptedAt");
    expect(layout).not.toContain("LEGAL_POLICIES");
    expect(eligibilityRoute).toContain('const POLICY_VERSION = "1.0"');
  });

  it("changes the fingerprint for policy text or meaningful metadata edits", () => {
    const original = LEGAL_POLICIES.privacy;
    const changedContent: LegalPolicy = {
      ...original,
      sections: [
        ...original.sections,
        { id: "new-section", title: "New section", paragraphs: ["New policy text."] }
      ]
    };
    const changedDate: LegalPolicy = { ...original, lastUpdated: "August 2, 2026" };
    const changedReleaseGroup: LegalPolicy = { ...original, releaseGroup: "different-delivery-group" };

    expect(computeLegalPolicyContentHash(changedContent)).not.toBe(computeLegalPolicyContentHash(original));
    expect(computeLegalPolicyContentHash(changedDate)).not.toBe(computeLegalPolicyContentHash(original));
    expect(computeLegalPolicyContentHash(changedReleaseGroup)).toBe(computeLegalPolicyContentHash(original));
  });

  it("rejects impossible release dates", () => {
    expect(validateLegalPolicyRegistry([{ ...LEGAL_POLICIES.privacy, version: "2026-02-30" }])).toContain(
      "Invalid version for privacy: 2026-02-30"
    );
  });

  it("requires an explicit non-empty releaseGroup", () => {
    expect(validateLegalPolicyRegistry([{ ...LEGAL_POLICIES.privacy, releaseGroup: "" }])).toContain(
      "Missing releaseGroup for privacy"
    );
  });
});
