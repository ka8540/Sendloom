import { describe, it, expect } from "vitest";
import {
  limitNote,
  linkedInDestination,
  personalizeNote,
  starterNote,
  NOTE_LIMIT
} from "./linkedin-note-content";
describe("LinkedIn connection cards", () => {
  it("caps longer edits without leaving half an emoji", () => {
    expect(limitNote("x".repeat(313))).toHaveLength(300);
    expect(limitNote("x".repeat(299) + "👋")).toBe("x".repeat(299));
  });
  it("uses only canonical profile URLs and falls back to a person search", () => {
    expect(linkedInDestination("https://uk.linkedin.com/in/A-Smith?tracking=abc", "A Smith", "Acme")).toEqual(
      { label: "View profile", href: "https://www.linkedin.com/in/a-smith" }
    );
    for (const bad of [
      "",
      "https://evil.example/in/foo",
      "javascript:alert(1)",
      "https://linkedin.com/company/x"
    ]) {
      expect(linkedInDestination(bad, "A Smith", "R&D")).toEqual({
        label: "Find profile",
        href: "https://www.linkedin.com/search/results/people/?keywords=A%20Smith%20R%26D"
      });
    }
  });
  it("adds each greeting locally without carrying another person's name into a cached body", () => {
    const body = "Could we connect?";
    expect(personalizeNote("Maya", body)).toBe("Hi Maya! Could we connect?");
    expect(personalizeNote("Sam", body)).toBe("Hi Sam! Could we connect?");
    expect(personalizeNote("", body)).toBe("Hi! Could we connect?");
    expect(personalizeNote("A".repeat(45), "x".repeat(245)).length).toBeLessThanOrEqual(NOTE_LIMIT);
  });
  it.each([
    ["Technical Recruiter", "hiring"],
    ["HR Manager", "recruiting"],
    ["Engineering Manager", "teammates"],
    ["Software Engineer", "technical challenge"],
    ["", "experience"]
  ])("offers a short offline draft for %s", (role, phrase) => {
    const draft = personalizeNote("K".repeat(45), starterNote(role, "M".repeat(85)));
    expect(draft).toContain(phrase);
    expect(draft.length).toBeLessThanOrEqual(NOTE_LIMIT);
  });
});
