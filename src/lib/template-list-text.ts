import { parseDocument } from "htmlparser2";

type HtmlNode = ReturnType<typeof parseDocument>["children"][number];

function isHidden(attributes: Record<string, string>) {
  return "hidden" in attributes || /(?:^|;)\s*display\s*:\s*none\b/i.test(attributes.style ?? "");
}

function ordinal(value: string | undefined, fallback: number) {
  return value && /^-?\d{1,9}$/.test(value.trim()) ? Number(value) : fallback;
}

// A clipboard's text/plain version often omits the markers entirely. Read only
// text and structure from the inert HTML tree, never paste markup or styles.
export function listHtmlToText(html: string): string | null {
  if (!/<li[\s>]/i.test(html)) return null;

  let foundItem = false;
  function read(nodes: HtmlNode[], depth: number): string {
    if (depth > 100) throw new RangeError("List markup is too deeply nested");

    return nodes
      .map((node) => {
        if (node.type === "text") return node.data.replace(/\s+/g, " ");
        if (node.type !== "tag" || ["head", "template", "noscript"].includes(node.name)) return "";
        if (isHidden(node.attribs)) return "";
        if (node.name === "br") return "\n";

        if (node.name === "ul" || node.name === "ol") {
          const reversed = "reversed" in node.attribs;
          const start = reversed
            ? node.children.filter((child) => child.type === "tag" && child.name === "li").length
            : 1;
          let number = ordinal(node.attribs.start, start);
          const items: string[] = [];
          for (const child of node.children) {
            if (child.type !== "tag" || isHidden(child.attribs)) continue;
            if (child.name === "ul" || child.name === "ol") {
              // Some editors put nested lists beside the preceding li.
              items.push(
                read([child], depth + 1)
                  .trim()
                  .replace(/^/gm, "  ")
              );
              continue;
            }
            if (child.name !== "li") continue;
            number = ordinal(child.attribs.value, number);
            const marker = node.name === "ol" ? number + "." : "•";
            number += reversed ? -1 : 1;
            const content = read(child.children, depth + 1)
              .trim()
              .replace(/\n(?: *\n)*/g, "\n  ");
            if (!content) continue;
            foundItem = true;
            items.push(marker + " " + content);
          }
          return "\n\n" + items.join("\n") + "\n\n";
        }

        const content = read(node.children, depth + 1);
        if (/^(p|h[1-6]|blockquote|pre)$/.test(node.name)) return "\n\n" + content.trim() + "\n\n";
        if (/^(div|section|article|tr)$/.test(node.name)) return "\n" + content.trim() + "\n";
        if (node.name === "td" || node.name === "th") return content + " ";
        return content;
      })
      .join("");
  }

  try {
    const text = read(parseDocument(html).children, 0);
    return foundItem
      ? text
          .replace(/ +\n/g, "\n")
          .replace(/\n{2,} */g, "\n\n")
          .trim()
      : null;
  } catch {
    // Leave normal paste available for malformed or excessively deep fragments.
    return null;
  }
}
