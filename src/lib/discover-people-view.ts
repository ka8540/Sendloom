import type { EmailCandidateStatus, PositionCategory } from "@/lib/prospect-enums";

export const confidenceOrder: EmailCandidateStatus[] = [
  "VERIFIED", "INFERRED_HIGH", "INFERRED_MEDIUM", "INFERRED_LOW",
  "UNAVAILABLE", "INVALID", "SUPPRESSED", "UNSUBSCRIBED"
];

export type PeopleFilters = {
  roles: PositionCategory[];
  locations: string[];
  emails: ("HAS_EMAIL" | "NO_EMAIL" | "INFERRED")[];
  statuses: EmailCandidateStatus[];
  profiles: ("DIRECT" | "SEARCH")[];
};

export const emptyPeopleFilters: PeopleFilters = {
  roles: [], locations: [], emails: [], statuses: [], profiles: []
};

export const peopleColumns = {
  PERSON: "Person", ROLE: "Role", LOCATION: "Location",
  EMAIL: "Inferred email", CONFIDENCE: "Confidence", LINKEDIN: "LinkedIn"
};
export type PeopleSort = keyof typeof peopleColumns;
export type PeopleView = { filters: PeopleFilters; sort?: PeopleSort; descending?: boolean };

export const quickViews: { label: string; statuses: EmailCandidateStatus[] }[] = [
  { label: "All people", statuses: [] },
  { label: "Usable", statuses: ["VERIFIED", "INFERRED_HIGH", "INFERRED_MEDIUM", "INFERRED_LOW"] },
  { label: "Needs review", statuses: ["INFERRED_LOW"] },
  { label: "Invalid", statuses: ["INVALID"] }
];

export function sameValues(a: string[], b: string[]) {
  return a.length === b.length && a.every((value) => b.includes(value));
}

export function samePeopleFilters(a = emptyPeopleFilters, b = emptyPeopleFilters) {
  return (Object.keys(emptyPeopleFilters) as (keyof PeopleFilters)[]).every((key) => sameValues(a[key], b[key]));
}
