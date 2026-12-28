import type { ProspectPerson } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { emptyPeopleFilters, type PeopleFilters, type PeopleSort } from "@/lib/discover-people-view";
import { applyPeopleView } from "./discover-people-view";

const people = [
  { id: "a", fullName: "Zoe Ray", currentTitle: "Analyst", city: "Boston", location: "West",
    inferredEmail: "z@example.com", emailStatus: "INFERRED_LOW", linkedinUrl: "https://www.linkedin.com/company/example" },
  { id: "b", fullName: "Ada Lee", currentTitle: "Writer", location: "Austin",
    inferredEmail: "Ada@example.com", emailStatus: "VERIFIED", linkedinUrl: "https://www.linkedin.com/in/ada-lee" },
  { id: "c", fullName: "", emailStatus: "UNAVAILABLE", linkedinUrl: "" }
] as ProspectPerson[];

describe("Discover People view", () => {
  it.each<[PeopleSort, string[], string[]]>([
    ["PERSON", ["b", "a", "c"], ["a", "b", "c"]],
    ["ROLE", ["a", "b", "c"], ["b", "a", "c"]],
    ["LOCATION", ["b", "a", "c"], ["a", "b", "c"]],
    ["EMAIL", ["b", "a", "c"], ["a", "b", "c"]],
    ["CONFIDENCE", ["b", "a", "c"], ["c", "a", "b"]],
    ["LINKEDIN", ["b", "a", "c"], ["a", "c", "b"]]
  ])("sorts %s both ways, preserving ties and keeping blank values last", (sort, forward, reverse) => {
    const ids = (descending: boolean) => applyPeopleView(people, new Map(), {
      filters: emptyPeopleFilters, sort, descending
    }).people.map((row) => row.id);
    expect(ids(false)).toEqual(forward);
    expect(ids(true)).toEqual(reverse);
  });

  it("distinguishes inferred addresses from blocked ones and uses the actual LinkedIn destination", () => {
    const reasons = new Map([["ada@example.com", "INVALID_EMAIL"]]);
    const ids = (filters: Partial<PeopleFilters>) => applyPeopleView(people, reasons, {
      filters: { ...emptyPeopleFilters, ...filters }
    }).people.map((row) => row.id);
    expect(ids({ emails: ["INFERRED"] })).toEqual(["a"]);
    expect(ids({ emails: ["HAS_EMAIL"], profiles: ["SEARCH"] })).toEqual(["a"]);
    expect(ids({ profiles: ["DIRECT"], statuses: ["INVALID"] })).toEqual(["b"]);
    expect(ids({ profiles: ["SEARCH"], statuses: ["UNAVAILABLE", "INVALID"] })).toEqual(["c"]);
  });

  it("uses live opt-outs and manual blocks without treating either as an invalid address", () => {
    const reasons = new Map([["ada@example.com", "UNSUBSCRIBED"], ["z@example.com", "MANUAL_BLOCK"]]);
    const view = applyPeopleView(people, reasons, { filters: { ...emptyPeopleFilters, statuses: ["INVALID"] } });
    expect(view.people).toEqual([]);
    expect(view.statusCounts).toEqual([
      { status: "SUPPRESSED", count: 1 }, { status: "UNSUBSCRIBED", count: 1 }, { status: "UNAVAILABLE", count: 1 }
    ]);
  });
});
