import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { SendloomLogo, SendloomMark } from "./sendloom-logo";

it("keeps each inline logo's gradients local to its own SVG", () => {
  const page = createElement("div", null, createElement(SendloomLogo), createElement(SendloomLogo));
  const html = renderToStaticMarkup(page);
  const ids = Array.from(html.matchAll(/id="([^"]+)"/g), match => match[1]);
  expect(new Set(ids).size).toBe(4);
  for (const id of ids) expect(html).toContain(`fill="url(#${id})"`);
  expect(html.match(/role="img" aria-label="Sendloom"/g)).toHaveLength(2);
});

it("keeps the browser artwork in sync with the shared mark", () => {
  const expected = renderToStaticMarkup(createElement(SendloomMark, { idPrefix: "sendloom", size: 512 }));
  expect(readFileSync("src/app/icon.svg", "utf8").trim()).toBe(expected);
});
