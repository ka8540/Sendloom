import { readFileSync } from "node:fs";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() })
}));

import { CampaignSetupEditor, SetupSelect } from "@/components/campaign-setup-editor";
import { ErrorToastProvider } from "@/components/error-toast-provider";

const list = { id: "list", label: "sendloom-synechron-human-resources-2026-12-19.xlsx", description: "17 contacts · 6 mapped fields" };
const template = { id: "template", label: "HR Template", description: "Plain Text template" };
const sender = { id: "sender", label: "Example Sender", description: "long.sender.email.address@example.test" };
const disconnected = { id: "disconnected", label: "Disconnected Sender", description: "disconnected@example.test", disabled: true };

function props(): ComponentProps<typeof CampaignSetupEditor> {
  return {
    campaignId: "campaign",
    currentSenderNeedsReconnect: false,
    importOptions: [list],
    templateOptions: [template],
    senderOptions: [sender, disconnected],
    initialSetup: {
      name: "Synechron HR",
      importId: list.id,
      templateId: template.id,
      senderProfileId: sender.id,
      attachments: [{
        id: "attachment",
        fileName: "Example_Resume.pdf",
        contentType: "application/pdf",
        previewKind: "pdf",
        previewUrl: "/preview",
        downloadUrl: "/download",
        sourceIndex: 0
      }]
    },
    isLocked: false,
    scheduleLabel: "Sends immediately when launched"
  };
}

function renderEditor(fixture: ComponentProps<typeof CampaignSetupEditor>) {
  return renderToStaticMarkup(createElement(ErrorToastProvider, { children: createElement(CampaignSetupEditor, fixture) }));
}

describe("Sequence setup compact grid", () => {
  it("preserves all five configuration values and the read-only attachment actions", () => {
    const html = renderEditor(props());
    for (const value of ["Sequence setup", "Sequence name", "Synechron HR", list.label, list.description,
      template.label, template.description, sender.label, sender.description, "Send timing", "Sends immediately when launched",
      "Example_Resume.pdf", "1 file", "Edit setup", "Preview Example_Resume.pdf", "Download Example_Resume.pdf"]) {
      expect(html).toContain(value);
    }
    expect(html).not.toContain("Add attachment");
    expect(html).not.toContain("Save changes");
    expect(html).not.toContain("<select");
  });

  it("preserves locked editing, reconnect feedback, and the empty attachment state", () => {
    const fixture = props();
    fixture.isLocked = true;
    fixture.currentSenderNeedsReconnect = true;
    fixture.initialSetup.attachments = [];
    const html = renderEditor(fixture);
    expect(html).toContain("Editing locked while run is active");
    expect(html).toMatch(/aria-label="Editing locked while run is active" disabled=""/);
    expect(html).toContain("Setup is locked while the current run is processing.");
    expect(html).toContain("Reconnect required before the next send.");
    expect(html).toContain("No attachments added");
  });

  it("uses a real labelled native select and displays the complete selected label and metadata", () => {
    const html = renderToStaticMarkup(createElement(SetupSelect, {
      label: "Sender", options: [sender, disconnected], value: sender.id, onChange: vi.fn()
    }));
    expect(html).toContain("aria-hidden=\"true\"");
    expect(html).toContain(sender.label);
    expect(html).toContain(sender.description);
    expect(html).toContain('aria-label="Sender"');
    expect(html).toContain('<option value="sender" selected="">');
    expect(html).toContain('<option value="disconnected" disabled="">');
    expect(html).toContain('title="Example Sender — long.sender.email.address@example.test"');
    expect(html).not.toContain('role="listbox"');
  });

  it("moves contact metadata below the selection surface and handles unavailable IDs honestly", () => {
    const html = renderToStaticMarkup(createElement(SetupSelect, {
      label: "Contact list", options: [list], value: list.id, onChange: vi.fn(), descriptionBelow: true
    }));
    expect(html).toContain(list.label);
    expect(html.indexOf("</select>")).toBeLessThan(html.lastIndexOf(list.description));
    const missing = renderToStaticMarkup(createElement(SetupSelect, {
      label: "Contact list", options: [list], value: "missing", onChange: vi.fn()
    }));
    expect(missing).toContain('<option value="missing" disabled="" selected="">Not available</option>');
  });

  it("keeps a spaced two-column grid with full-width identity rows and timing, and stacks at narrow panel widths", () => {
    const css = readFileSync("src/components/campaign-setup-editor.module.css", "utf8");
    expect(css).toMatch(/\.configList\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)[^}]*gap:\s*1rem/);
    expect(css).toMatch(/\.configWide\s*\{[^}]*grid-column:\s*1 \/ -1/);
    expect(css).toMatch(/\.timingRow\s*\{[^}]*grid-column:\s*1 \/ -1/);
    expect(css).toMatch(/@container \(max-width: 360px\)\s*\{\s*\.configList\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(css).toContain(".selectControl:focus-within");
    expect(css).toContain("overflow-wrap: anywhere");
  });
});
