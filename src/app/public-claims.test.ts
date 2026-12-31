import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import LandingPage from "./page";
import ProductPage from "./product/page";
import FaqPage from "./faq/page";
import PrivacyPage from "./privacy/page";
import TermsPage from "./terms/page";
import AbusePage from "./abuse/page";

function publicText(page: () => React.JSX.Element) {
  return renderToStaticMarkup(createElement(page)).replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
}

it("shows the single follow-up and does not advertise unsupported sending controls", () => {
  const home = publicText(LandingPage);
  expect(home).toContain("one follow-up 1 to 10 days later");
  expect(home).not.toMatch(/follow-up 2|send window|clicks|google drive|google sheets/i);
  expect(publicText(ProductPage)).toContain("Add one follow-up 1 to 10 days later");
});

it("explains what users must do themselves and what engagement signals mean", () => {
  const faq = publicText(FaqPage);
  expect(faq).toContain("download a CSV or XLSX copy first");
  expect(faq).toContain("adds an unsubscribe link to sequence emails and follow-ups");
  expect(faq).toContain("does not automatically track clicks");
  expect(faq).toContain("Sequences list for reply counts");
});

it("keeps data access and enforcement claims consistent with the public summaries", () => {
  const privacy = publicText(PrivacyPage);
  expect(privacy).toContain("messages unrelated to Sendloom");
  expect(privacy).toContain("a short snippet");
  expect(privacy).toContain("tracking image");
  expect(privacy).toContain("before sign-in");
  expect(privacy).not.toContain("does not read, store, or index your other mailbox content");
  expect(publicText(TermsPage)).toContain("honor unsubscribe and opt-out requests");
  const abuse = publicText(AbusePage);
  expect(abuse).toContain("skips suppressed addresses");
  expect(abuse).not.toContain("actively monitors");
});
