import type { ReactNode } from "react";

// Shared stroke and optical bounds for the six workspace navigation links.
function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      className="workspace-nav-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function OverviewIcon() {
  return (
    <Glyph>
      <rect x="2.5" y="2.5" width="7.5" height="7.5" rx="2" />
      <rect x="14" y="2.5" width="7.5" height="7.5" rx="2" />
      <rect x="2.5" y="14" width="7.5" height="7.5" rx="2" />
      <rect x="14" y="14" width="7.5" height="7.5" rx="2" />
    </Glyph>
  );
}

export function DiscoverIcon() {
  return (
    <Glyph>
      <circle cx="10.5" cy="10.5" r="8.5" />
      <path d="m16.5 16.5 5.25 5.25" />
      <circle cx="10.5" cy="8.5" r="2.25" />
      <path d="M6.25 15a4.75 4.75 0 0 1 8.5 0" />
    </Glyph>
  );
}

export function ImportsIcon() {
  return (
    <Glyph>
      <path d="M6 8V5a3 3 0 0 1 3-3h6l6 6v11a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-1" />
      <path d="M15 2v4a2 2 0 0 0 2 2h4M2 13h11m-3.5-3.5L13 13l-3.5 3.5" />
    </Glyph>
  );
}

export function TemplatesIcon() {
  return (
    <Glyph>
      <rect x="5" y="2" width="16" height="20" rx="3" />
      <path d="M2.5 7h5m-5 5h5m-5 5h5M11 8h6m-6 4h4" />
    </Glyph>
  );
}

export function SequencesIcon() {
  return (
    <Glyph>
      <path d="M6 8.5V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2" />
      <path d="m6.5 6 6.25 5a2 2 0 0 0 2.5 0l6.25-5M1.5 11.5H8m-5 3h4" />
    </Glyph>
  );
}

export function AnalysisIcon() {
  return (
    <Glyph>
      <rect x="2" y="13" width="4.5" height="8" rx="1.25" />
      <rect x="9.75" y="8" width="4.5" height="13" rx="1.25" />
      <rect x="17.5" y="3" width="4.5" height="18" rx="1.25" />
    </Glyph>
  );
}
