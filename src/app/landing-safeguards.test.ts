import { existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import LandingPage from "./page";

it("shows both safeguards in every stage before JavaScript or scrolling", () => {
  const html = renderToStaticMarkup(createElement(LandingPage));
  const section = html.match(/<section[^>]*aria-labelledby="outreach-safeguards"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? "";
  expect(section).not.toMatch(/data-reveal|data-story|<button/);

  const stages = [...section.matchAll(/<h3[^>]*>(.*?)<\/h3>\s*<dl>(.*?)<\/dl>/g)];
  expect(stages.map(([, title]) => title)).toEqual(["Before launch", "During sending", "After sending"]);
  for (const [, , details] of stages) {
    expect(details.match(/<dt>/g)).toHaveLength(2);
    expect(details.match(/<dd>/g)).toHaveLength(2);
  }

  const artwork = [...section.matchAll(/<img [^>]*src="(\/img\/outreach\/[^"]+)"/g)];
  expect(artwork.map(([, path]) => path.split("/").pop())).toEqual(["checklist.webp", "plane.webp", "mailbox.webp"]);
  for (const [image, path] of artwork) {
    expect(image).toContain('alt=""');
    expect(existsSync("public" + path)).toBe(true);
  }
});
