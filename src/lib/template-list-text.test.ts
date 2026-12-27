import { describe, expect, it } from "vitest";

import { listHtmlToText } from "@/lib/template-list-text";
import { convertTemplateBody, renderTemplateContent, renderTemplatePreview } from "@/lib/templates";

describe("rich lists in plain-text templates", () => {
  it("keeps clipboard paragraphs, merge fields, and both kinds of lists through preview and delivery", () => {
    const html = `<!--StartFragment--><p>Hi {{first_name}},</p>
      <p>My contributions include:</p>
      <ul>
        <li><p>Reduced work by <strong>40%</strong>.</p></li>
        <li><p>Built search at {{company}}.</p></li>
      </ul>
      <p>Skills</p>
      <ol><li>Java &amp; SQL</li><li>Python</li></ol>
      <p>Best,<br>Alex</p><!--EndFragment-->`;
    const text = listHtmlToText(html)!;
    expect(text).toBe(
      "Hi {{first_name}},\n\nMy contributions include:\n\n• Reduced work by 40%.\n• Built search at {{company}}." +
        "\n\nSkills\n\n1. Java & SQL\n2. Python\n\nBest,\nAlex"
    );
    expect(convertTemplateBody(html, "HTML", "PLAIN_TEXT")).toBe(text);
    const values = { first_name: "Sam", company: "Acme" };
    const expected =
      "<p>Hi Sam,</p><p>My contributions include:</p><ul><li>Reduced work by 40%.</li>" +
      "<li>Built search at Acme.</li></ul><p>Skills</p><ol><li>Java &amp; SQL</li><li>Python</li></ol>" +
      "<p>Best,<br />Alex</p>";
    expect(renderTemplatePreview("PLAIN_TEXT", text, values)).toBe(expected);
    expect(renderTemplateContent("PLAIN_TEXT", text, values)).toBe(expected);
  });

  it("round trips nested items, line breaks, and explicit numbering", () => {
    const html = '<ol start="3"><li>Third<ul><li>A<br />B</li><li>C</li></ul></li><li value="8">Eighth</li></ol>';
    const text = listHtmlToText(html)!;
    expect(text).toBe("3. Third\n  • A\n    B\n  • C\n8. Eighth");
    expect(convertTemplateBody(text, "PLAIN_TEXT", "HTML")).toBe(html);
    expect(renderTemplatePreview("PLAIN_TEXT", text)).toBe(html);
  });

  it("resumes the parent after a sublist and keeps the following paragraph separate", () => {
    const html = "<ul><li>Parent<ol><li>Child</li></ol>More details</li></ul><p>Thanks</p>";
    expect(renderTemplateContent("PLAIN_TEXT", listHtmlToText(html)!)).toBe(html);
  });

  it("keeps the sequence when the source counts down", () => {
    const text = listHtmlToText("<ol reversed><li>Two</li><li>One</li></ol>");
    expect(text).toBe("2. Two\n1. One");
  });

  it("does not copy active markup, attributes, or hidden content into a template", () => {
    const text = listHtmlToText(
      '<ul><li style="display:none">private</li><li onclick="x()">A<script>bad()</script><style>bad</style>' +
        '<span hidden>hidden</span><img src="tracking">&lt;tag&gt;</li></ul>'
    )!;
    expect(text).toBe("• A<tag>");
    expect(renderTemplateContent("PLAIN_TEXT", text)).toBe("<ul><li>A&lt;tag&gt;</li></ul>");
  });

  it.each(["", "<p>Some text</p>", "<ul></ul>", "<ol><li><br></li></ol>", "<!-- <li> -->"])(
    "leaves normal paste alone without usable list markup: %s",
    (html) => expect(listHtmlToText(html)).toBeNull()
  );

  it("preserves typed markers and nonconsecutive numbers after blank lines", () => {
    expect(renderTemplateContent("PLAIN_TEXT", "▪ Alpha\r\n• Beta\r\n\r\n2) Next\n\n3. Last")).toBe(
      '<ul><li>Alpha</li><li>Beta</li></ul><ol start="2"><li>Next</li></ol><ol start="3"><li>Last</li></ol>'
    );
  });
});
