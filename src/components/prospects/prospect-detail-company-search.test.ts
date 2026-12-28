// Source-level assertions for the same-company "Search this company" section
// and the role/location People filters on the Discover detail page. The
// project's node-only vitest setup cannot mount React, so (matching
// prospect-detail-redesign.test.ts) these tests pin the wiring that the pure
// helpers cannot see: which components render, which mutation/query the page
// calls, and which safety gates the JSX keeps.

import { readFileSync } from "node:fs";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { emptyPeopleFilters } from "@/lib/discover-people-view";
import { PeopleViewControls } from "./people-view-controls";
import { CompanySearchMissCard } from "./prospect-detail-view";

import {
  COMPANY_ROLE_SEARCH_MESSAGES
} from "@/services/prospects/discover-company-role-search";
import {
  COMPANY_SEARCH_BUTTON_LABEL,
  COMPANY_SEARCH_HELPER,
  COMPANY_SEARCH_LOCATION_PLACEHOLDER,
  COMPANY_SEARCH_ROLE_PLACEHOLDER,
  COMPANY_SEARCH_SUBTITLE,
  COMPANY_SEARCH_TITLE,
  FILTERED_PEOPLE_EMPTY_TITLE,
  companySearchNoResultsMessage
} from "@/components/prospects/prospect-view";
import { PEOPLE_QUERY, SEARCH_COMPANY_ROLE_MUTATION } from "@/components/prospects/prospect-graphql";

const DETAIL_SOURCE = readFileSync("src/components/prospects/prospect-detail-view.tsx", "utf8");
const CSS = readFileSync("src/components/prospects/prospects-dashboard.module.css", "utf8");
const SCHEMA = readFileSync("src/graphql/schema.ts", "utf8");

describe("Search this company section (detail page) (#16-#18)", () => {
  it("renders the compact same-company search card with both fields and the submit", () => {
    expect(DETAIL_SOURCE).toContain('data-discover-tour="company-search"');
    expect(DETAIL_SOURCE).toContain("SearchCompanyCard");
    expect(DETAIL_SOURCE).toContain("COMPANY_SEARCH_ROLE_PLACEHOLDER");
    expect(DETAIL_SOURCE).toContain("COMPANY_SEARCH_LOCATION_PLACEHOLDER");
    expect(DETAIL_SOURCE).toContain("COMPANY_SEARCH_BUTTON_LABEL");
    expect(DETAIL_SOURCE).toContain("COMPANY_SEARCH_HELPER");
  });

  it("keeps the product copy compact, premium, and free of internals", () => {
    expect(COMPANY_SEARCH_TITLE).toBe("Search this company");
    expect(COMPANY_SEARCH_SUBTITLE).toBe("Add another role or location without leaving this company.");
    expect(COMPANY_SEARCH_ROLE_PLACEHOLDER).toBe("Software Engineer");
    expect(COMPANY_SEARCH_LOCATION_PLACEHOLDER).toBe("United States");
    expect(COMPANY_SEARCH_BUTTON_LABEL).toBe("Search this company");
    expect(COMPANY_SEARCH_HELPER).toMatch(/Add 10 more/);
  });

  it("submits through the dedicated mutation with an idempotency key (#20)", () => {
    expect(DETAIL_SOURCE).toContain("SEARCH_COMPANY_ROLE_MUTATION");
    expect(SEARCH_COMPANY_ROLE_MUTATION).toContain("searchCompanyRole(");
    expect(SEARCH_COMPANY_ROLE_MUTATION).toContain("$idempotencyKey");
    expect(SEARCH_COMPANY_ROLE_MUTATION).toContain("peopleCount");
    expect(DETAIL_SOURCE).toMatch(/handleSearchCompany/);
  });

  it("keeps a zero-result attempt neutral, editable, and out of the success path", () => {
    expect(DETAIL_SOURCE).toContain("isNoResultsSearch(created)");
    expect(DETAIL_SOURCE).toContain("companySearchNoResultsMessage(validated.jobTitle, validated.location)");
    expect(companySearchNoResultsMessage("Human Resource", "United States")).toBe(
      "No new people were found for Human Resource · United States. Nothing was added."
    );
    // The no-results return occurs before the success-only panel close/field
    // reset. The earlier processing branch may close the panel while durable
    // background work runs, so locate the close after the no-results branch.
    const noResultsAt = DETAIL_SOURCE.indexOf("if (isNoResultsSearch(created))");
    expect(noResultsAt).toBeLessThan(DETAIL_SOURCE.indexOf("setCompanySearchOpen(false)", noResultsAt));
  });

  it("names the attempted role and location above the saved results and offers another search", () => {
    const html = renderToStaticMarkup(createElement(CompanySearchMissCard, {
      attempt: { requestedTitles: ["Recruiter"], requestedLocations: ["United States"] },
      onSearch: () => {}
    }));
    expect(html).toContain("Can’t find people");
    expect(html).toContain("Recruiter · United States");
    expect(html).toContain("Try another search");
    expect(html).toContain('role="status"');
    expect(DETAIL_SOURCE.indexOf("<CompanySearchMissCard")).toBeLessThan(DETAIL_SOURCE.indexOf("<ResultsQualityCard"));
  });

  it("gives a short alternative for a failed duplicate without the old alert banner", () => {
    expect(COMPANY_ROLE_SEARCH_MESSAGES.duplicateFailed).toBe("Can’t find people. Try a different job title or location.");
    const dialog = DETAIL_SOURCE.slice(DETAIL_SOURCE.indexOf("function SearchCompanyCard"), DETAIL_SOURCE.indexOf("function StatusCard"));
    expect(dialog).toContain("styles.companySearchNote");
    expect(dialog).not.toContain("styles.inlineAlert");
  });

  it("pre-checks duplicates client-side with the SAME shared resolver the server uses (#19)", () => {
    expect(DETAIL_SOURCE).toContain("resolveCompanyRoleSearchAction");
    expect(DETAIL_SOURCE).toContain("validateCompanyRoleSearchInput");
    // The duplicate answer explicitly directs the user to Add 10 more.
    expect(COMPANY_ROLE_SEARCH_MESSAGES.duplicateReady).toBe(
      "This role and location already exist. Use Add 10 more to extend this group."
    );
    expect(COMPANY_ROLE_SEARCH_MESSAGES.duplicateRunning).toMatch(/already running/);
  });

  it("treats a server DUPLICATE_ROLE_LOCATION answer as guidance, not an error banner", () => {
    expect(DETAIL_SOURCE).toContain('result.errorCode === "DUPLICATE_ROLE_LOCATION" ? "info" : "error"');
  });

  it("the schema exposes the mutation and rejects nothing silently (safe 409-style code)", () => {
    expect(SCHEMA).toContain("searchCompanyRole(companyId: ID!, jobTitle: String!, location: String");
    expect(SCHEMA).toContain("DUPLICATE_ROLE_LOCATION");
  });

  it("stacks the form fields on mobile (#30)", () => {
    expect(CSS).toContain(".companySearchForm");
    // The narrow-viewport override collapses the 3-column form to one column.
    expect(CSS).toMatch(/@media \(max-width: 640px\) \{[^}]*\n\s*\.companySearchForm \{\s*\n\s*grid-template-columns: 1fr;/);
  });
});

describe("Discover People quick views", () => {
  it("renders scoped counts, overlapping low-confidence results and a selected Invalid view", () => {
    const html = renderToStaticMarkup(createElement(PeopleViewControls, {
      view: { filters: { ...emptyPeopleFilters, statuses: ["INVALID"] }, sort: "LINKEDIN" },
      onChange: () => {}, roles: [], locations: [], loading: false,
      counts: [{ status: "INVALID", count: 3 }, { status: "INFERRED_LOW", count: 1 }, { status: "VERIFIED", count: 6 }]
    }));
    expect(DETAIL_SOURCE).toContain('data-discover-tour="role-filters"');
    expect(html).toContain('data-discover-tour="location-filters"');
    expect(html.replace(/<[^>]*>/g, "")).toContain("All people10Usable7Needs review1Invalid3");
    expect(html).toMatch(/aria-pressed="true"><i[^>]*><\/i>Invalid/);
    expect(html).toContain("LinkedIn");
    expect(html).not.toContain("Clear filters");
  });

  it("groups multiple values in a removable chip and preserves the blank location group", () => {
    const html = renderToStaticMarkup(createElement(PeopleViewControls, {
      view: { filters: { ...emptyPeopleFilters, locations: [""], statuses: ["INVALID", "UNAVAILABLE"] } },
      onChange: () => {}, roles: [], locations: [{ key: "", label: "Any location" }], loading: false, counts: []
    }));
    expect(html).toContain("Clear Location filter, Any location");
    expect(html).toContain("Clear Confidence filter, Confidence · 2");
    expect(html).toContain("Clear filters");
  });

  it("uses the full query scope with existing roles, locations, search and filtered empty state", () => {
    expect(DETAIL_SOURCE).toContain("roles={visibleCategories}");
    expect(DETAIL_SOURCE).toContain("locations={locationOptions}");
    expect(DETAIL_SOURCE).toContain("view: peopleViewRef.current");
    expect(PEOPLE_QUERY).toContain("view: $view");
    expect(DETAIL_SOURCE).toContain("FILTERED_PEOPLE_EMPTY_TITLE");
    expect(FILTERED_PEOPLE_EMPTY_TITLE).toBe("No people match these filters.");
  });

  it("Add 10 more targets the active role/location group (#28)", () => {
    expect(DETAIL_SOURCE).toMatch(/activeLocationKey: activeLocation/);
  });

  it("bulk select-all remains available for the current role, location, and text-search scope", () => {
    expect(DETAIL_SOURCE).toMatch(
      /buildProspectSelectionScope\(\{[\s\S]*?positionCategory: activeCategory,[\s\S]*?location: activeLocation,[\s\S]*?search: peopleQuery/
    );
    expect(DETAIL_SOURCE).toContain("peopleTotal > selectedPageCount");
    expect(DETAIL_SOURCE).not.toMatch(/activeLocation === null &&\s*\n\s*!peopleSearchActive/);
    expect(DETAIL_SOURCE).toContain("selectAllTotal={canSelectAllMatching ? peopleTotal : null}");
  });

  it("clears an ALL_MATCHING selection when role, location, or normalized search scope changes", () => {
    expect(DETAIL_SOURCE).toMatch(
      /selection\.mode !== "allMatching" \|\| scopeMatchesSelection\(selection, selectionScope\)/
    );
    expect(DETAIL_SOURCE).toMatch(
      /setSelection\(createEmptyProspectSelection\(\)\);\s*\n\s*setReview\(null\);\s*\n\s*setReviewError\(null\);/
    );
  });
});

describe("Detail page regressions (#31-#35)", () => {
  it("keeps the existing sections untouched around the new card", () => {
    // Quality summary, email format, add-more, and delete all still render.
    expect(DETAIL_SOURCE).toContain('data-discover-tour="quality-summary"');
    expect(DETAIL_SOURCE).toContain('data-discover-tour="company-details"');
    expect(DETAIL_SOURCE).toContain('data-discover-tour="add-more-people"');
    expect(DETAIL_SOURCE).toContain('data-discover-tour="delete-search"');
    expect(DETAIL_SOURCE).toContain("EmailFormatPanel");
    expect(DETAIL_SOURCE).toContain("AddMorePeopleDialog");
  });

  it("keeps Add 10 more and searches People before pagination (#12, #13)", () => {
    expect(DETAIL_SOURCE).toContain("ADD_MORE_PEOPLE_LABEL");
    expect(DETAIL_SOURCE).toContain('data-discover-tour="add-more-people"');
    expect(DETAIL_SOURCE).toContain('aria-label="Search all people"');
    expect(DETAIL_SOURCE).toContain("handlePeopleSearchChange");
    expect(PEOPLE_QUERY).toContain("search: $search");
    expect(DETAIL_SOURCE).toContain("search: peopleQuery || null");
    expect(DETAIL_SOURCE).not.toContain("filterPeopleByText");
  });
});

describe("Compact expanding people search control", () => {
  it("places the only search control in the People header beside Add", () => {
    expect(DETAIL_SOURCE).not.toContain("styles.filterField");
    expect(CSS).not.toContain(".filterField");
    expect(DETAIL_SOURCE).not.toContain("styles.peopleToolbar");
    expect(DETAIL_SOURCE).not.toContain("styles.peopleSearchBubble");
    expect(DETAIL_SOURCE).toContain("styles.peopleHeaderActions");
    expect(DETAIL_SOURCE).toContain("styles.peopleSearchDock");
    expect(DETAIL_SOURCE).toContain('data-discover-tour="people-filter"');

    const headerIndex = DETAIL_SOURCE.indexOf("styles.peopleHeaderActions");
    const searchIndex = DETAIL_SOURCE.indexOf("styles.peopleSearchDock", headerIndex);
    const addIndex = DETAIL_SOURCE.indexOf("styles.addMoreButtonWrap", headerIndex);
    const warningIndex = DETAIL_SOURCE.indexOf('data-discover-tour="inferred-warning"');
    expect(searchIndex).toBeGreaterThan(headerIndex);
    expect(addIndex).toBeGreaterThan(searchIndex);
    expect(searchIndex).toBeLessThan(warningIndex);
  });

  it("renders a 44px circle when closed and one 320px pill when open", () => {
    expect(DETAIL_SOURCE).toContain("className={styles.peopleSearchTrigger}");
    expect(DETAIL_SOURCE).toContain("className={styles.peopleSearchPill}");
    expect(DETAIL_SOURCE).toContain("className={styles.peopleSearchIcon}");
    expect(DETAIL_SOURCE).toContain("className={styles.peopleSearchClose}");
    expect(CSS).toMatch(/\.peopleSearchDock \{[^}]*width: 2\.75rem/);
    expect(CSS).toMatch(/\.peopleSearchExpanded \{[^}]*width: 20rem/);
    expect(CSS).toMatch(/\.peopleSearchTrigger \{[^}]*width: 2\.75rem[^}]*height: 2\.75rem/);
    expect(CSS).toMatch(/\.peopleSearchPill \{[^}]*height: 2\.75rem/);
  });

  it("keeps every bit of the existing search wiring", () => {
    expect(DETAIL_SOURCE).toContain("handlePeopleSearchChange(event.target.value)");
    expect(DETAIL_SOURCE).toContain('type="search"');
    expect(DETAIL_SOURCE).toContain('aria-label="Search all people"');
    expect(DETAIL_SOURCE).toContain("maxLength={200}");
    expect(DETAIL_SOURCE).toContain(
      '"Search name, title, email, or location"'
    );
  });

  it("expands from the trigger, autofocuses, and stays open for an active query", () => {
    expect(DETAIL_SOURCE).toMatch(
      /const peopleSearchExpanded = peopleSearchOpen \|\| peopleFilter\.length > 0;/
    );
    expect(DETAIL_SOURCE).toContain("onClick={() => setPeopleSearchOpen(true)}");
    expect(DETAIL_SOURCE).toContain("autoFocus");
  });

  it("keeps the search icon, loading state, input, and X inside one pill", () => {
    const pillIndex = DETAIL_SOURCE.indexOf("styles.peopleSearchPill");
    const iconIndex = DETAIL_SOURCE.indexOf("styles.peopleSearchIcon", pillIndex);
    const inputIndex = DETAIL_SOURCE.indexOf("styles.peopleSearchInput", pillIndex);
    const closeIndex = DETAIL_SOURCE.indexOf("styles.peopleSearchClose", pillIndex);
    expect(iconIndex).toBeGreaterThan(pillIndex);
    expect(inputIndex).toBeGreaterThan(iconIndex);
    expect(closeIndex).toBeGreaterThan(inputIndex);
    expect(DETAIL_SOURCE).toMatch(
      /\{peopleSearchPending \? \(\s*\n\s*<LoaderCircle className=\{styles\.spin\} \/>/
    );
  });

  it("X and Escape clear through the existing handler and collapse", () => {
    expect(DETAIL_SOURCE).toContain('aria-label="Clear and close people search"');
    expect(DETAIL_SOURCE).toMatch(
      /if \(peopleFilter\) \{\s*\n\s*handleClearPeopleSearch\(\);\s*\n\s*\}\s*\n\s*setPeopleSearchOpen\(false\);/
    );
    expect(DETAIL_SOURCE).toMatch(
      /if \(event\.key !== "Escape"\) \{[\s\S]*?handleClearPeopleSearch\(\);[\s\S]*?setPeopleSearchOpen\(false\);/
    );
  });

  it("animates softly and honors prefers-reduced-motion", () => {
    expect(CSS).toMatch(/\.peopleSearchDock \{[^}]*width 260ms var\(--ease-emphasis\)/);
    expect(CSS).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\.peopleSearchDock,[\s\S]*?\.peopleSearchTrigger,[\s\S]*?\.peopleSearchPill,[\s\S]*?transition: none;/
    );
  });
});
