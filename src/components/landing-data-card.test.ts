import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { LandingDataCard } from "./landing-data-card";

function render(view: Parameters<typeof LandingDataCard>[0]["view"]) {
  return renderToStaticMarkup(createElement(LandingDataCard, { view }));
}

describe("landing Data previews", () => {
  it("keeps the four mapped CSV fields and completion count together", () => {
    const html = render("imports");
    for (const field of ["first_name", "last_name", "email", "company"]) {
      expect(html).toContain(`>${field}<`);
    }
    expect(html).not.toContain(">location<");
    expect(html).toContain("4 of 4 columns mapped");
    expect(html).toContain("Ready to import");
  });

  it("takes the selected Discover contacts into review and labels inferred addresses", () => {
    const discover = render("discover");
    const review = render("review");
    expect(discover.match(/aria-label="Selected"/g)).toHaveLength(3);
    expect(discover).toContain("Review 3 contacts");
    for (const name of ["Maya Chen", "Ethan Miller", "Priya Shah"]) {
      expect(discover).toContain(name);
      expect(review).toContain(name);
    }
    expect(discover).toContain("Jon Bell");
    expect(review).not.toContain("Jon Bell");
    expect(review).toContain("Emails are inferred");
    expect(review).toContain("1 still needs review");
    expect(review).toContain("Add 2 to list");
  });

  it.each(["imports", "discover", "review"] as const)(
    "renders %s without live controls or hidden content by default",
    (view) => {
      const html = render(view);
      expect(html).toContain(`data-story-card="${view}"`);
      expect(html).toContain("data-reveal");
      expect(html).not.toMatch(/<(button|input|select|form|a)\b/);
      expect(html).not.toContain("data-active");
    }
  );
});
