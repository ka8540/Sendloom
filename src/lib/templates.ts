import sanitizeHtml from "sanitize-html";

import { buildTemplateFieldLookup, normalizeTemplateFieldName } from "@/lib/template-fields";
import { listHtmlToText } from "@/lib/template-list-text";
import type { MergeVariables } from "@/lib/types";

export const TEMPLATE_FORMATS = ["PLAIN_TEXT", "HTML", "JSON"] as const;

export type TemplateFormat = (typeof TEMPLATE_FORMATS)[number];

const VARIABLE_PATTERN = /{{\s*([a-zA-Z0-9_]+)\s*}}/g;
const UNORDERED_LIST_ITEM_PATTERN = /^[-*•◦▪‣●·]\s+(.+)$/;
const ORDERED_LIST_ITEM_PATTERN = /^(-?\d{1,9})[.)-]\s+(.+)$/;
const TEMPLATE_PREVIEW_SAMPLE_VALUES: Record<string, string> = {
  company: "Acme",
  email: "alex@example.com",
  first_name: "Alex",
  firstname: "Alex",
  firstName: "Alex",
  job_title: "Software Engineer",
  jobtitle: "Software Engineer",
  jobTitle: "Software Engineer",
  last_name: "Morgan",
  lastname: "Morgan",
  lastName: "Morgan",
  name: "Alex",
  role: "Software Engineer",
  title: "Software Engineer"
};
const DEFAULT_JSON_TEMPLATE = {
  greeting: "Hi {{name}},",
  intro: "I noticed {{company}} and wanted to reach out.",
  body: "I help teams tighten their outreach workflow without losing a personal tone.",
  cta: "Would it make sense to connect for a quick chat?",
  signoff: "Best,\n{{name}}"
};

type TextList = {
  type: "ul" | "ol";
  items: { number?: number; content: (string | TextList)[] }[];
};

type PlainTextBlock = { type: "paragraph"; lines: string[] } | TextList;

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeVariableName(input: string) {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

function titleCaseVariable(input: string) {
  return input
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function getTemplatePreviewFallback(variable: string) {
  return (
    TEMPLATE_PREVIEW_SAMPLE_VALUES[variable] ??
    TEMPLATE_PREVIEW_SAMPLE_VALUES[normalizeVariableName(variable)] ??
    titleCaseVariable(variable) ??
    variable
  );
}

function hasPreviewValue(value: MergeVariables[string] | undefined) {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function stripHtml(input: string) {
  return input
    .replace(/<a\b[^>]*>/gi, " ")
    .replace(/<\/a>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[^\S\n]{2,}/g, " ")
    .trim();
}

function splitParagraphs(input: string) {
  return input
    .trim()
    .split(/\n\s*\n/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function normalizeLineEndings(input: string) {
  return input.replace(/\r\n?/g, "\n");
}

function parseJsonTemplate(input: string) {
  try {
    return JSON.parse(input) as unknown;
  } catch {
    return null;
  }
}

function renderPlainTextParagraph(paragraph: string) {
  return `<p>${escapeHtml(paragraph).replace(/\n/g, "<br />")}</p>`;
}

function renderPlainTextLines(lines: string[]) {
  return escapeHtml(lines.join("\n")).replace(/\n/g, "<br />");
}

function parseListItem(line: string) {
  const unorderedMatch = line.match(UNORDERED_LIST_ITEM_PATTERN);
  if (unorderedMatch) {
    return {
      type: "ul" as const,
      content: unorderedMatch[1].trim()
    };
  }

  const orderedMatch = line.match(ORDERED_LIST_ITEM_PATTERN);
  if (orderedMatch) {
    return {
      type: "ol" as const,
      number: Number(orderedMatch[1]),
      content: orderedMatch[2].trim()
    };
  }

  return null;
}

function parsePlainTextBlocks(input: string): PlainTextBlock[] {
  const blocks: PlainTextBlock[] = [];
  const stack: { indent: number; list: TextList }[] = [];
  let paragraph: string[] | undefined;

  for (const line of normalizeLineEndings(input).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      stack.length = 0;
      paragraph = undefined;
      continue;
    }

    const indent = line.slice(0, line.search(/\S/)).replace(/\t/g, "  ").length;
    const item = parseListItem(trimmed);
    if (item) {
      paragraph = undefined;
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
      const current = stack.at(-1);
      if (current?.indent === indent && current.list.type !== item.type) stack.pop();

      // Bound nesting even for arbitrary text from merge fields.
      const level = stack.at(-1);
      let list = level?.list;
      if (!list || (level?.indent !== indent && stack.length < 32)) {
        const parent = list?.items.at(-1);
        list = { type: item.type, items: [] };
        if (parent) parent.content.push(list);
        else blocks.push(list);
        stack.push({ indent, list });
      }
      list.items.push({ number: item.number, content: [item.content] });
      continue;
    }

    // A continuation can belong to a parent after an indented child list.
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack.at(-1)?.list.items.at(-1);
    if (parent) {
      parent.content.push(trimmed);
      continue;
    }

    if (!paragraph) {
      paragraph = [];
      blocks.push({ type: "paragraph", lines: paragraph });
    }
    paragraph.push(trimmed);
  }

  return blocks;
}

function renderList(list: TextList): string {
  const start = list.items[0].number ?? 1;
  const startAttr = start === 1 ? "" : ` start="${start}"`;
  const items = list.items.map((item, index) => {
    const previous = list.items[index - 1]?.number;
    const jumped = item.number !== undefined && previous !== undefined && item.number !== previous + 1;
    const value = jumped ? ` value="${item.number}"` : "";
    const content = item.content.map((part, i) => {
      if (typeof part !== "string") return renderList(part);
      const separator = typeof item.content[i - 1] === "string" ? "<br />" : "";
      return separator + escapeHtml(part);
    });
    return `<li${value}>${content.join("")}</li>`;
  });
  return `<${list.type}${startAttr}>${items.join("")}</${list.type}>`;
}

function renderPlainTextContent(input: string) {
  return parsePlainTextBlocks(input)
    .map((block) => block.type === "paragraph" ? `<p>${renderPlainTextLines(block.lines)}</p>` : renderList(block))
    .join("");
}

function collectJsonText(input: unknown, output: string[] = []) {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed) {
      output.push(trimmed);
    }
    return output;
  }

  if (typeof input === "number" || typeof input === "boolean") {
    output.push(String(input));
    return output;
  }

  if (Array.isArray(input)) {
    input.forEach((item) => collectJsonText(item, output));
    return output;
  }

  if (input && typeof input === "object") {
    Object.values(input).forEach((value) => collectJsonText(value, output));
  }

  return output;
}

function renderJsonValue(value: unknown): string {
  if (typeof value === "string") {
    return renderPlainTextParagraph(value);
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return renderPlainTextParagraph(String(value));
  }

  if (Array.isArray(value)) {
    const items = value
      .map((item) => {
        if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
          return `<li>${escapeHtml(String(item))}</li>`;
        }

        const nested = renderJsonValue(item);
        return nested ? `<li>${nested}</li>` : "";
      })
      .filter(Boolean)
      .join("");

    return items ? `<ul>${items}</ul>` : "";
  }

  if (value && typeof value === "object") {
    return Object.values(value)
      .map((nestedValue) => renderJsonValue(nestedValue))
      .filter(Boolean)
      .join("");
  }

  return "";
}

function applyMergeVariablesToJson(value: unknown, payload: MergeVariables): unknown {
  if (typeof value === "string") {
    return renderTemplate(value, payload);
  }

  if (Array.isArray(value)) {
    return value.map((item) => applyMergeVariablesToJson(item, payload));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [key, applyMergeVariablesToJson(nestedValue, payload)])
    );
  }

  return value;
}

function buildJsonTemplateFromText(input: string) {
  const paragraphs = splitParagraphs(input);

  if (!paragraphs.length) {
    return DEFAULT_JSON_TEMPLATE;
  }

  if (paragraphs.length === 1) {
    return {
      message: paragraphs[0]
    };
  }

  if (paragraphs.length === 2) {
    return {
      intro: paragraphs[0],
      body: paragraphs[1]
    };
  }

  return {
    greeting: paragraphs[0],
    body: paragraphs.slice(1, -1).join("\n\n"),
    cta: paragraphs[paragraphs.length - 1]
  };
}

export function getTemplateFormatLabel(format: TemplateFormat) {
  if (format === "PLAIN_TEXT") {
    return "Plain text";
  }

  if (format === "JSON") {
    return "Structured JSON";
  }

  return "HTML";
}

export function getDefaultTemplateBody(format: TemplateFormat) {
  if (format === "PLAIN_TEXT") {
    return "Hi {{name}},\n\nI noticed {{company}} and wanted to reach out.";
  }

  if (format === "JSON") {
    return JSON.stringify(DEFAULT_JSON_TEMPLATE, null, 2);
  }

  return `<p>Hi {{name}},</p>\n<p>I noticed {{company}} and wanted to reach out.</p>`;
}

export function getTemplateBodyLabel(format: TemplateFormat) {
  if (format === "PLAIN_TEXT") {
    return "Email body";
  }

  if (format === "JSON") {
    return "Structured email JSON";
  }

  return "HTML body";
}

export function getTemplateBodyHint(format: TemplateFormat) {
  if (format === "PLAIN_TEXT") {
    return "Write it like a real email. Paragraph breaks, bullets, numbered lists, and merge fields will carry through to the preview.";
  }

  if (format === "JSON") {
    return "Use JSON to describe the message sections. Sendloom will render it into the email preview and delivery output.";
  }

  return "Use valid HTML fragments only. Paragraphs, lists, links, and merge fields all render in the preview.";
}

export function getTemplateBodyPlaceholder(format: TemplateFormat) {
  if (format === "PLAIN_TEXT") {
    return "Hi {{name}},\n\nI noticed {{company}} and wanted to reach out.";
  }

  if (format === "JSON") {
    return JSON.stringify(DEFAULT_JSON_TEMPLATE, null, 2);
  }

  return "<p>Hi {{name}},</p>\n<p>I noticed {{company}} and wanted to reach out.</p>";
}

export function extractTemplateVariables(input: string) {
  const matches = new Set<string>();
  for (const match of input.matchAll(VARIABLE_PATTERN)) {
    matches.add(match[1]);
  }
  return Array.from(matches);
}

export function buildTemplatePreviewPayload(variables: string[], payload: MergeVariables = {}) {
  const previewPayload: MergeVariables = { ...payload };
  const providedValues = buildTemplateFieldLookup(payload);
  const payloadKeys = buildTemplateFieldLookup(Object.fromEntries(Object.keys(payload).map((key) => [key, key])));

  for (const variable of variables) {
    const normalized = normalizeTemplateFieldName(variable);
    if (!hasPreviewValue(providedValues.get(normalized))) {
      const fallback = getTemplatePreviewFallback(variable);
      const key = payloadKeys.get(normalized) ?? variable;
      previewPayload[key] = fallback;
      payloadKeys.set(normalized, key);
      providedValues.set(normalized, fallback);
    }
  }

  return previewPayload;
}

export function renderTemplate(input: string, payload: MergeVariables) {
  const values = buildTemplateFieldLookup(payload);
  return input.replace(VARIABLE_PATTERN, (_, key) => {
    const value = values.get(normalizeTemplateFieldName(key));
    return value === undefined || value === null ? "" : String(value);
  });
}

export function renderTemplateSubjectPreview(input: string, payload: MergeVariables = {}) {
  const previewPayload = buildTemplatePreviewPayload(extractTemplateVariables(input), payload);
  return renderTemplate(input, previewPayload);
}

export function templateContentToPlainText(format: TemplateFormat, input: string) {
  if (!input.trim()) {
    return "";
  }

  if (format === "HTML") {
    return listHtmlToText(input) ?? stripHtml(input);
  }

  if (format === "JSON") {
    const parsed = parseJsonTemplate(input);
    if (!parsed) {
      return input.trim();
    }

    return collectJsonText(parsed).join("\n\n").trim();
  }

  return input.trim();
}

export function convertTemplateBody(input: string, fromFormat: TemplateFormat, toFormat: TemplateFormat) {
  if (fromFormat === toFormat) {
    return input;
  }

  const plainText = templateContentToPlainText(fromFormat, input);
  if (!plainText) {
    return getDefaultTemplateBody(toFormat);
  }

  if (toFormat === "PLAIN_TEXT") {
    return plainText;
  }

  if (toFormat === "JSON") {
    return JSON.stringify(buildJsonTemplateFromText(plainText), null, 2);
  }

  return renderPlainTextContent(plainText);
}

export function validateTemplateBody(format: TemplateFormat, input: string) {
  if (!input.trim()) {
    return "Add body content before saving.";
  }

  if (format === "JSON" && !parseJsonTemplate(input)) {
    return "JSON format needs valid JSON before it can be saved or sent.";
  }

  return null;
}

export function renderTemplateContent(format: TemplateFormat, input: string, payload: MergeVariables = {}) {
  if (!input.trim()) {
    return "<p>Add body content to preview it here.</p>";
  }

  if (format === "PLAIN_TEXT") {
    const renderedText = renderTemplate(input, payload);
    return renderPlainTextContent(renderedText);
  }

  if (format === "JSON") {
    const parsed = parseJsonTemplate(input);
    if (!parsed) {
      return `<p>${escapeHtml(input)}</p>`;
    }

    const mergedJson = applyMergeVariablesToJson(parsed, payload);
    const rendered = renderJsonValue(mergedJson);
    return rendered || "<p>Add body content to preview it here.</p>";
  }

  return renderTemplate(input, payload);
}

export function sanitizeTemplatePreview(html: string) {
  return sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img"]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      ol: ["start", "reversed"],
      li: ["value"],
      a: ["href", "target", "rel"],
      img: ["src", "alt", "width", "height"]
    }
  });
}

export function renderTemplatePreview(format: TemplateFormat, input: string, payload: MergeVariables = {}) {
  const previewPayload = buildTemplatePreviewPayload(extractTemplateVariables(input), payload);
  return sanitizeTemplatePreview(renderTemplateContent(format, input, previewPayload));
}
