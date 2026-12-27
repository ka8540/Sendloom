"use client";

import { Popover } from "@base-ui/react/popover";
import { ArrowUpRight, Check, Copy, ExternalLink, Link2Off, RotateCcw, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  limitNote,
  linkedInDestination,
  NOTE_LIMIT,
  personalizeNote,
  starterNote
} from "./linkedin-note-content";
import type { PersonNode } from "./prospect-graphql";
import { EXTERNAL_LINK_REL, EXTERNAL_LINK_TARGET } from "./prospect-view";
import styles from "./linkedin-note.module.css";
import dashboard from "./prospects-dashboard.module.css";

type Props = {
  person: PersonNode;
  company: string;
  "aria-label": string;
  "data-discover-tour": string;
};

export function LinkedInNote({ person, company, ...trigger }: Props) {
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState("");
  const [edited, setEdited] = useState<string | null>(null);
  const [fallback, setFallback] = useState(false);
  const [copyState, setCopyState] = useState<"Copy" | "Copied" | "Text selected">("Copy");
  const field = useRef<HTMLTextAreaElement>(null);
  const role = person.currentTitle?.trim() || person.normalizedTitle?.trim() || "";
  const target = linkedInDestination(person.linkedinUrl, person.fullName, company);
  const note = edited ?? original;

  useEffect(() => {
    if (!open || original || edited !== null) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    let active = true;
    async function load() {
      let body = "";
      try {
        const response = await fetch("/api/prospects/" + encodeURIComponent(person.id) + "/linkedin-note", {
          method: "POST",
          signal: controller.signal
        });
        if (response.ok) {
          const data = await response.json();
          if (typeof data.body === "string" && data.body.length <= 245) body = data.body.trim();
        }
      } catch {
        // Profile access and a local draft stay available during an outage.
      } finally {
        clearTimeout(timer);
      }
      if (!active) return;
      setFallback(!body);
      setOriginal(personalizeNote(person.firstName, body || starterNote(role, company)));
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, original, edited, person.id, person.firstName, role, company]);

  useEffect(() => {
    if (copyState === "Copy") return;
    const timer = setTimeout(() => setCopyState("Copy"), 1800);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(note);
      setCopyState("Copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setCopyState("Text selected");
    }
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setCopyState("Copy");
        if (!next && fallback && edited === null) setOriginal("");
      }}
    >
      <Popover.Trigger type="button" {...trigger} className={dashboard.linkButton}>
        <ExternalLink aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className={styles.position} align="end" sideOffset={12} collisionPadding={12}>
          <Popover.Arrow className={styles.arrow} />
          <Popover.Popup className={styles.popup} aria-label="LinkedIn connection note">
            <header className={styles.heading}>
              <span className={styles.logo} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <path d="M5.3 7.6H1v14h4.3zM3.15 1A2.5 2.5 0 1 0 3.2 6a2.5 2.5 0 0 0-.05-5zM8 7.6v14h4.35v-7.1c0-1.97.38-3.88 2.84-3.88 2.42 0 2.46 2.26 2.46 4v6.98H22v-7.87c0-3.87-.83-6.85-5.35-6.85-2.17 0-3.63 1.19-4.23 2.32h-.07V7.6z" />
                </svg>
              </span>
              <div>
                <Popover.Title className={styles.title}>
                  {person.fullName.trim() ? "Connect with " + person.fullName.trim() : "Connect on LinkedIn"}
                </Popover.Title>
                <Popover.Description className={styles.subtitle}>
                  {[role, company].filter(Boolean).join(" · ")}
                </Popover.Description>
              </div>
              <Popover.Close className={styles.close} aria-label="Close">
                <X size={17} />
              </Popover.Close>
            </header>
            {target.label === "Find profile" && (
              <p className={styles.hint}>
                <Link2Off size={16} />
                No direct profile link. Search LinkedIn by name and company.
              </p>
            )}
            <div className={styles.field}>
              <div className={styles.meta}>
                <span>
                  <Sparkles size={15} />
                  {fallback ? "Starter note" : "Connection note"}
                </span>
                <button
                  type="button"
                  className={styles.copy}
                  disabled={!note.trim()}
                  onClick={copy}
                  aria-live="polite"
                >
                  {copyState === "Copied" ? <Check size={15} /> : <Copy size={15} />}
                  {copyState}
                </button>
              </div>
              {original ? (
                <textarea
                  aria-label="Connection note"
                  rows={5}
                  ref={field}
                  maxLength={NOTE_LIMIT}
                  value={note}
                  onChange={(e) => {
                    setEdited(limitNote(e.target.value));
                    setCopyState("Copy");
                  }}
                />
              ) : (
                <p className={styles.loading} role="status">
                  Writing a note…
                </p>
              )}
              <div className={styles.meta}>
                {edited !== null && edited !== original && (
                  <button
                    type="button"
                    onClick={() => {
                      setEdited(null);
                      setCopyState("Copy");
                    }}
                  >
                    <RotateCcw size={13} />
                    Reset note
                  </button>
                )}
                <span className={styles.count}>
                  {note.length} / {NOTE_LIMIT}
                </span>
              </div>
            </div>
            <div className={styles.actions}>
              <Popover.Close className={styles.cancel}>Cancel</Popover.Close>
              <a href={target.href} target={EXTERNAL_LINK_TARGET} rel={EXTERNAL_LINK_REL}>
                {target.label}
                <ArrowUpRight size={17} />
              </a>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
