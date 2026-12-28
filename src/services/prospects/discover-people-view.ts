import type { ProspectCompany, ProspectPerson } from "@prisma/client";

import { confidenceOrder, type PeopleView } from "@/lib/discover-people-view";
import { env } from "@/lib/env";
import { overlayEmailCandidateStatus, type EmailCandidateStatus } from "@/lib/prospect-enums";
import { normalizeDiscoverPersonNames } from "./discover-person-name-normalization";
import { canonicalizeLinkedInProfileUrl } from "./linkedin-profile-url";
import { OpenAiProspectClient } from "./prospect-ai";
import { resolveProspectPersonEmail } from "./prospect-person-email";

// Reuse saved identities and deterministic fallbacks. Sorting a company must
// never trigger fresh AI calls for every contact on every page.
export async function deriveViewPeople(people: ProspectPerson[], company: ProspectCompany) {
  const names = await normalizeDiscoverPersonNames(people, {
    companyName: company.officialName ?? company.name,
    client: new OpenAiProspectClient({ enabled: false })
  });
  return names.map((person) => ({
    ...person,
    ...resolveProspectPersonEmail(person, company, { allowLowConfidence: env.PROSPECT_ALLOW_LOW_CONFIDENCE_EMAILS })
  }));
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

// Role groups, requested locations and text search are already applied by
// buildProspectPeopleWhere. The remaining fields depend on the displayed address.
export function applyPeopleView(
  people: ProspectPerson[],
  reasons: ReadonlyMap<string, string | null>,
  { filters, sort, descending }: PeopleView
) {
  const counts = new Map<EmailCandidateStatus, number>();
  const matches = [];
  for (const person of people) {
    const address = person.inferredEmail?.trim().toLowerCase() || "";
    const status = overlayEmailCandidateStatus(person.emailStatus, reasons.get(address) ?? null);
    if (filters.emails.length && !filters.emails.some((key) =>
      key === "INFERRED" ? status.startsWith("INFERRED_") : key === "HAS_EMAIL" ? !!address : !address
    )) continue;
    const direct = (filters.profiles.length || sort === "LINKEDIN") && canonicalizeLinkedInProfileUrl(person.linkedinUrl);
    if (filters.profiles.length && !filters.profiles.includes(direct ? "DIRECT" : "SEARCH")) continue;

    // Count before applying confidence so sibling quick views remain useful.
    counts.set(status, (counts.get(status) ?? 0) + 1);
    if (filters.statuses.length && !filters.statuses.includes(status)) continue;
    let key: string | number | null = null;
    switch (sort) {
      case "PERSON": key = person.fullName.trim(); break;
      case "ROLE": key = person.currentTitle?.trim() ?? null; break;
      case "LOCATION":
        key = [person.city, person.state, person.country].filter((part) => part?.trim()).join(", ") || person.location?.trim() || null;
        break;
      case "EMAIL": key = address; break;
      case "CONFIDENCE": key = confidenceOrder.indexOf(status); break;
      case "LINKEDIN": key = direct ? 0 : 1; break;
    }
    matches.push({ person, key: key === "" ? null : key });
  }

  // Preserve the stable newest-first database order for ties and keep missing values last.
  if (sort) matches.sort(({ key: a }, { key: b }) => {
    if (a === null || b === null) return Number(a === null) - Number(b === null);
    const difference = typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b));
    return descending ? -difference : difference;
  });

  return {
    people: matches.map(({ person }) => person),
    statusCounts: Array.from(counts, ([status, count]) => ({ status, count }))
  };
}
