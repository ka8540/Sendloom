# Sendloom Production Documentation

## Documentation Status

The current Finder/Discover product-surface status in this document was checked against `2fd4b8cb8aaa73a7b5d6b75c068e76531b8fb562` on `chore/hide-hunter-finder-ui` on 2026-10-01. The public Product Tour and landing integration notes below were checked against `f686c29` on `feature/product-tour-landing-section`. Historical implementation notes elsewhere in this long-form reference retain their original context; the table below records the earlier email-OTP verification snapshot.

| Field | Value |
| --- | --- |
| Verified on | 2026-08-23 |
| Branch | `feature/email-otp-verification` |
| Feature commit | `8df4224` — *Add secure email OTP verification* |
| Feature base | `ca87c3c` — `origin/master` at branch creation |
| Range audited | `ca87c3c..8df4224` — email OTP implementation across auth/account routes, shared libraries, UI, configuration, and tests |

For that 2026-08-23 snapshot, behavior was verified by reading source, Prisma schema, migrations, and Vitest suites. Commit messages were used only to locate changes. The Finder/Discover status above is a later update based on the current branch's source and tests; historical version rows below describe when features were introduced, not which UI entries remain live.

The earlier feature verification recorded `npm test` (157 files, 2,422 tests), `npm run typecheck`, `npx prisma validate`, `npx prisma generate`, and a migration-free `npx next build`. The Finder UI hold was separately verified before this documentation update with 214 passing Vitest files (3,174 tests), typecheck, and a production build. These counts are historical check results, not a claim that every part of this document was re-audited for this edit.

The October 8, 2026 dependency-security release and a later alert snapshot are recorded separately in [Dependabot Remediation](./DEPENDABOT_REMEDIATION.md). Its dated counts are not a claim that the repository is currently free of alerts or that a merge reached production.

## Table Of Contents

- [1. Executive Summary](#1-executive-summary)
- [2. Product Purpose](#2-product-purpose)
- [3. Version History](#3-version-history)
- [4. Current Product Surface](#4-current-product-surface)
- [5. User Journey](#5-user-journey)
- [6. Admin Journey](#6-admin-journey)
- [7. Architecture Overview](#7-architecture-overview)
- [8. Route Map](#8-route-map)
- [9. Data Model Documentation](#9-data-model-documentation)
- [10. Gmail Sending System](#10-gmail-sending-system)
- [11. Gmail Safety Controls](#11-gmail-safety-controls)
- [12. Sequence Scheduling](#12-sequence-scheduling)
- [13. Storage System](#13-storage-system)
- [14. Compliance, Eligibility, And Anti-Abuse](#14-compliance-eligibility-and-anti-abuse)
- [15. Security Controls](#15-security-controls)
- [16. UI/UX Documentation](#16-uiux-documentation)
- [17. Environment Variables](#17-environment-variables)
- [18. Local Development](#18-local-development)
- [19. Deployment Notes](#19-deployment-notes)
- [20. Operational Runbook](#20-operational-runbook)
- [21. Known Limitations](#21-known-limitations)
- [22. Roadmap / Future Improvements](#22-roadmap--future-improvements)
- [23. Prospect Graph Backend (Local GraphQL Prototype)](#23-prospect-graph-backend-local-graphql-prototype)
- [24. Dashboard Help System (in-app guided tours)](#24-dashboard-help-system-in-app-guided-tours)
- [25. Error Recovery and Incident Reporting](#25-error-recovery-and-incident-reporting)
- [26. Automatic Delivery-Failure Detection (Gmail Bounce Monitoring)](#26-automatic-delivery-failure-detection-gmail-bounce-monitoring)
- [27. Analysis Workspace](#27-analysis-workspace)
- [28. Account Workspace And Sender Management](#28-account-workspace-and-sender-management)
- [29. Attachment Lifecycle](#29-attachment-lifecycle)
- [30. Sequences Workspace](#30-sequences-workspace)
- [31. Navigation And Shared Page Shell](#31-navigation-and-shared-page-shell)
- [32. Account deletion and admin review](#32-account-deletion-and-admin-review)
- [33. Dependency Security Remediation](#33-dependency-security-remediation)

## 1. Executive Summary

Sendloom is a full-stack outreach operations platform where users import contacts, write templates, connect Gmail, build sequences, schedule sends, track recipient activity, and manage controlled business outreach.

In production terms, Sendloom is the system of record for a user's outbound run. A sequence is assembled from an import, a mapping, a template, a connected Gmail sender, optional attachments, and a schedule. The platform validates that configuration, creates recipient-level jobs, sends through the user's OAuth-connected Gmail account, records delivery state, applies retry and pacing rules, and surfaces open signals, matched replies, failures, and safety pauses back into the dashboard.

The current codebase is a Next.js App Router application with React, TypeScript, Prisma, PostgreSQL, Redis, BullMQ-compatible queues, Gmail OAuth, a retained Hunter integration, Discover prospect discovery, optional OpenAI assistance, Recharts visualizations, and local or Cloudflare R2 object storage. The active operator product surface includes Overview, Discover, Imports, Templates, Sequences, Analysis, and Account. Finder/Hunter.io is on hold in the user interface; its implementation and data remain available for a future decision.

The npm package name remains `mergepilot`, but the product, UI, routes, and documentation identify the application as Sendloom.

## 2. Product Purpose

Sendloom exists to reduce the operational mess around personalized outreach. Users can import a spreadsheet or use Discover to find relevant people, review inferred work contacts, draft messages, send through their own Gmail account, and track replies in one workspace. The older Hunter-backed Finder was once part of this flow and is now held outside the visible product.

Target users include founders, students, recruiters, small teams, agencies, and operators who need structured, low-volume to moderate-volume business outreach from their own Gmail account.

The main workflow is:

1. Create an account and complete eligibility confirmation.
2. Upload a CSV/XLS/XLSX contact list or use Discover to find people by company, role, and location.
3. Map imported columns or review Discover's inferred work contacts and add selected people to an outreach list.
4. Review the resulting contact list before sending.
5. Create a template in plain text, HTML, or JSON.
6. Connect a Gmail sender through Google OAuth.
7. Create, validate, launch, schedule, or retry a sequence.
8. Monitor progress, replies, open signals, failures, and safety pauses.

Sendloom is not:

- An email warming tool.
- A spam, blast, or anonymous mail relay.
- A product for minors. Current onboarding requires 18+ confirmation.
- A prepackaged lead database. It stores user-provided imports, Discover's durable public-people knowledge and private allocations, and retained historical Hunter search data.
- A guarantee of deliverability. Gmail, recipient servers, recipient behavior, and email clients can still reject, throttle, or hide activity.

## 3. Version History

The repository contains formal tags `V1.0`, `V1.1`, and `V1.2`. No formal `V2` git tag was found. This document therefore treats `V2/current` as an inferred production-hardening era reconstructed from commit order, tag ranges, and the current codebase state.

Required history inspection was performed with:

```bash
git tag --list --sort=creatordate
git log --reverse --oneline
git log --reverse --stat
git log --decorate --oneline --all --graph --max-count=100
git show --stat 59c71c6
git show --stat V1.0
git show --stat V1.1
git show --stat V1.2
git show --stat 99e1bae
git show --stat afaf337
```

### Formal Tags

| Tag | Tag / Commit Date | Commit | Commit Subject | Notes |
| --- | --- | --- | --- | --- |
| `V1.0` | 2026-04-20 10:46:56 -0400 | `6432744` | Reset template assist state when switching templates | Lightweight tag on a template-assist fix. The broader V1 product is reconstructed from earlier commits. |
| `V1.1` | 2026-05-01 19:59:04 -0400 | `455cc35` | Fix manual help tooltip tail | Lightweight tag near the workflow manual/onboarding period. |
| `V1.2` | 2026-05-21 11:16:24 -0700 | `e84bacb` | Fix Mermaid parse error in sequence diagram | Lightweight tag immediately after Cloudflare R2, security, admin, route, and README diagram work. |
| Feature base (`origin/master`) | 2026-08-22 14:58:18 -0700 | `ca87c3c` | Merge pull request #63 from `fix/discover-people-search-ui` | Master state from which this feature branch was created. |
| Current feature | 2026-08-23 | `8df4224` | Add secure email OTP verification | Adds the Redis/HMAC/Resend verification boundary documented here. |

### Timeline

| Version / Commit Range | Area | What Changed | Production Impact |
| --- | --- | --- | --- |
| `59c71c6` initial project, 2026-03-25 | Foundation | Created the core Sendloom app with imports, mappings, templates, campaigns, sender profiles, tracking routes, suppressions, PostgreSQL/Prisma, Redis/BullMQ helpers, services, workers, and upload support. | Established the first usable product: upload contacts, map fields, create templates, connect senders, build campaigns, send, track, and suppress recipients. |
| `60ce739` through `8536588` | Vercel processing | Fixed deployment/storage issues, Redis client usage, and refactored campaign processing for Vercel/serverless execution with `/api/cron/campaigns`. | Made campaign processing viable outside a single long-running local worker. |
| `52476d4` through `c65ccd9` | Landing and theme | Added a Three.js marketing landing page, dark/system theme behavior, theme switcher movement, and landing navbar theme toggle. | Shifted the product from bare app screens toward a public branded site. |
| `37b47a8` and `d62def8` | Auth/legal | Added signup, auth-safe 404, privacy page, and terms page. | Created a public account flow and baseline legal surface. |
| `a6e6368` through `8bdf11a` | Sequence detail and attachments | Redesigned campaign detail and added attachment preview/download route with back buttons. | Improved sequence monitoring and allowed attached files in outreach. |
| Pre-`V1.0` through `6432744` | Templates, UI, scheduling, AI, imports | Added saved template editing, sequence builder polish, timezone selection, inline AI template enhancement, inline spam checks, template pagination, template format modes, import management polish, recipient activity pagination, and Gmail reply metrics. | V1.0 represents the first broad, usable Sendloom product: imports, templates, sequences, scheduling, AI copy help, and operator dashboards. |
| `V1.0..V1.1` | Per-user send limits, replies, dashboard, manual | Expanded README, scoped send windows per user, hid active suppression UI, improved reply sync and reply matching, refreshed overview analytics, and added a workflow manual/onboarding system. | Made the app more coherent for real operators and reduced cross-user send-window leakage. |
| `V1.1..V1.2` | Admin, scheduling, security, R2, diagrams | Improved admin scalability, added schedule editing, fixed server-side scheduled processing, supported external cron on Hobby deployments, supported multiple weekdays for recurring schedules, added CSRF/rate limits, added Cloudflare R2 storage, bumped Node runtime to 22.x, and added sequence diagrams. | Turned V1 into a more production-oriented system with safer API boundaries, object storage, route docs, and better scheduled sends. |
| `0714f10` through `0963316` | Landing/admin redesign | Redesigned landing page, moved admin sections into sidebar navigation, added system health recheck, and updated README for admin routes. | Clarified product positioning and improved admin workflows. |
| `99e1bae` through `6688f29` | Gmail daily safety cap | Added `SendLedger`, rolling 24-hour Gmail send safety limit, backfills, missing-table tolerance, safety-pause UI, fixed window counting, and confirmed send-time counting. | Prevented runaway Gmail sends and paused runs before daily sender caps are exceeded. |
| `377b738` and `7053605` | Large-sequence reliability | Added Gmail error diagnostics, retryable throttle/temporary classification, safer pacing, bounded sender concurrency, and recipient activity states for retrying/paused sends. | Reduced mass permanent failures on 100+ recipient sequences when Gmail throttles mid-run. |
| `031bc2e` and `0a04145` | Retry failed recipients | Added a manual retry action that requeues only eligible failed recipients through the same safe send pipeline. | Operators can recover transient failures without duplicating successful sends. |
| `c98fa9f` through `c2a5b0d` | Per-sender Gmail pacing | Added `GMAIL_SENDS_PER_MINUTE` default 3/minute per sender, atomic Redis per-minute windows, fair sharing across parallel sequences for one sender, and waiting-not-failing behavior. | Large sequences now wait for sender capacity instead of burning retry budget or marking paced recipients permanent. |
| `3b705d0` and PR #5 | Admin activity log | Added `AuditLog` expansion, admin activity workspace, user search, user summaries, and audit logging across auth/import/template/sequence/finder/admin actions. | Admins gained operational visibility and per-user audit trails. |
| `3b86e52` and PR #6 | Dependency security | Upgraded dependencies to resolve Dependabot alerts, including Next.js, Nodemailer, SheetJS, Vitest, Vite, Prisma, BullMQ, sanitize-html, and PostCSS override. | Reduced known dependency risk. |
| `bc43aef`, `cde970b`, `8f4b1b4`, `d3b7f17` | Eligibility and anti-abuse | Added 18+ verification, policy acceptance, ineligible-account blocking, `/abuse`, updated `/terms` and `/privacy`, API enforcement, and admin restriction/unrestriction flows. | Made responsible-use controls part of the access path, not only public copy. |
| `179d654` and PR #8 | Auth redesign | Redesigned auth pages, added pointer effects/video preview, and added password visibility toggles. | Improved onboarding presentation without changing core auth rules. |
| `6d227d0` through `4e129e0` | Footer/legal presentation | Replaced inline marketing/legal footers with a reusable animated glass `MarketingFooter`, full-width behavior, and theme-aware styling. | Unified public/legal navigation and presentation. |
| `d97c3b4`, `0ce62cf`, `cad7688`, `afaf337` | Past schedule relaunch and overview filters | Added confirmation for relaunching past one-time schedules, conversion to immediate on opt-in, launch tests, schedule-type filter for Recent Sequences, and dropdown layout fixes. | Prevented stale past schedules from blocking relaunch and improved recent-sequence scanning. |
| `de665f08..b7e2237` (2026-07-04 → 2026-08-04) | Documentation refresh era — see the table below | Overview redesign, Analysis workspace, Sequences dashboard redesign, Account workspace, attachment dedupe, automatic bounce monitoring, Discover refinements. | Documented in this revision. |

### 2026-07 / 2026-08 Documentation Refresh

The 227 commits between the previous documentation baseline and the 2026-08-04 documentation revision group into the following areas. This lists shipped, user-visible or operator-visible behavior, not every commit.

| Area | What changed |
| --- | --- |
| Product navigation | Analysis added to the operator sidebar with a nested, expandable six-item submenu; Account added as a footer utility item below the theme control; Discover split into a list route and a detail route; a shared `WorkspacePageHeader` now provides the title/subtitle/actions block on list and dashboard pages. |
| Overview | `/workspace` was rebuilt around a compact page header, a four-cell operational summary strip, quick actions, a four-row recent-sequence preview with client-side search, a Gmail send-window card, and a derived recent-activity feed. The previous analytics-pulse and overview-summary modules were removed. Summary metrics now link into the Sequences dashboard with a preselected status filter. |
| Analysis | Six-tab reporting workspace (`/analysis`, `/analysis/engagement`, `/analysis/sequences`, `/analysis/reliability`, `/analysis/senders`, `/analysis/opt-outs`) with a shared shell, 7/30-day presets, prior-period comparisons, per-metric information tooltips, Recharts visualizations, a `GET /api/analysis/[page]` aggregation endpoint, a client-side CSV export, and a six-step guided tour. |
| Sequences | `/campaigns` was rebuilt as a dashboard-only surface: four summary cards, a health panel, a control bar with search plus Status and Email-account dropdowns, 5-row pagination, and full URL state. `/campaigns/new` became a dedicated creation route. Sequence detail gained a **Check bounces** action and reworked delivery metrics. |
| Account | `/account` provides profile details, email-verified password set/change (session-rotating only after OTP verification), and connected-sender management, backed by `GET /api/account`, the password start/verify/resend routes, and `DELETE /api/account/senders/[id]`. |
| Imports | The imports route now hosts both a searchable library and an explicit, URL-identifiable Upload → Map fields → Review workflow, with a unified per-import editor and a custom import picker for template fields. |
| Discover | Per-search person allocations became the ownership boundary against the shared cache; company-level grouping, canonical role-group keys with duplicate collapse, role-label normalization, inline same-company search with role/location filters, autocomplete with conservative typo correction, derived email-confidence display, and a typed email-format discovery status. |
| Help system | The premium help button, guide menu, and coachmark engine were extended to Analysis; a manual **Report issue** dialog was added to the guide menu on every dashboard route. |
| Attachments | Attachment uploads became content-addressed and deduplicated per user through the new `AttachmentAsset` model, with campaign snapshots unchanged for backward compatibility. |
| Sending reliability | Automatic per-sequence bounce monitoring now runs on every cron/scheduler tick; send-time invalid-recipient rejections are classified as skipped rather than failed; open/click tracking can no longer resurrect terminal recipient outcomes. |
| Infrastructure | The boot splash was replaced with a readiness-driven overlay; `.env.example` was added to the repository; the scheduler and cron route gained isolated error handling for monitoring work. |
| Security and legal | Signed-in visitors are redirected away from the public landing and auth pages; the incident-report path gained a user-initiated entry point; legal, privacy, and FAQ copy was updated. |

### 2026-08-23 Email OTP Verification

Feature commit `8df4224` adds purpose-bound, one-time email OTP challenges for email/password signup and account password set/change. Resend delivers the codes; user/password writes and session issuance/rotation happen only after successful verification (start and failed attempts are still audit logged). Google login, normal login, Gmail OAuth, and the Prisma schema are unchanged.

### Inferred Version Summary

| Inferred Version | Meaning | Representative State |
| --- | --- | --- |
| V1 | Initial usable Sendloom product | Import files, map fields, create templates, connect Gmail, build sequences, track opens and replies, and monitor dashboards. |
| V1.x | Workflow expansion | Finder/Hunter, saved templates, template formats, AI/spam assistance, admin controls, manual onboarding, schedule editing, R2, CSRF/rate limiting, and improved dashboards. |
| V2/current | Production hardening | Gmail daily cap, per-sender pacing, large-sequence resilience, retry failed recipients, audit log, eligibility/anti-abuse controls, secure email OTP for signup/password writes, redesigned auth/landing/legal surfaces, and admin health/activity. |

## 4. Current Product Surface

### Product Navigation Map

```mermaid
flowchart TD
    Public["Public: / · /product · /login · /signup · /faq · /privacy · /terms · /abuse"] --> Gate["/verify-eligibility"]
    Gate --> Shell["Authenticated app shell"]
    Shell --> OV["Overview /workspace"]
    Shell --> DI["Discover /prospects"]
    DI --> DID["Discover search detail"]
    Shell --> IM["Imports /imports"]
    Shell --> TE["Templates /templates"]
    Shell --> SE["Sequences /campaigns"]
    SE --> SEN["New sequence"]
    SE --> SED["Sequence detail"]
    Shell --> AN["Analysis /analysis"]
    AN --> AN1["Engagement"]
    AN --> AN2["Sequences"]
    AN --> AN3["Reliability"]
    AN --> AN4["Senders"]
    Shell --> AC["Account /account"]
    Shell --> AD["Admin /admin ..."]
```

Six items appear in the operator product nav (Overview, Discover, Imports, Templates, Sequences, Analysis). Account sits in the sidebar footer as a utility item rather than in the product nav. Admin accounts see the admin nav instead of the operator nav. Public and legal pages are outside the shell and carry the marketing navigation. The retained `/finder` URL redirects to `/prospects` and is not a navigation destination.

### Sendloom logo

The Lift envelope and arrow share one SVG in `src/components/sendloom-logo.tsx`. Use `SendloomLogo` for inline copies so each instance has unique gradient IDs. The Apple touch icon renders the same artwork at 180px. The web manifest references the SVG and 192px and 512px PNGs. System notices, policy notices and product updates also load `/icon-192.png`, so keep that public URL stable when [regenerating the icons](../README.md#brand-icons).

### Public Product Tour

The landing page's numbered story runs Data → Sequences → Control → Product. The Product chapter appears immediately after Control and before the Safety/final-CTA content. It uses the existing chapter typography, primary button, theme tokens, and `LandingMotion` scroll reveals. Its **See product tour** link navigates to `/product`; the public navbar itself has no Product link. The chapter shows only one Sequence preview, not the full four-video tour. `src/components/landing-product-preview.tsx` keeps this muted, inline, looping video paused outside the viewport, supplies a play/pause button, and avoids automatic playback when reduced motion is preferred.

`/product` is a public marketing route implemented in `src/app/product/page.tsx`. It reuses `LandingNav`, `MarketingFooter`, and landing motion, and has route-specific title, description, and canonical metadata. The page presents a muted Sequence hero preview; anchor navigation for Discover, Import, Templates, and Sequences; four alternating feature sections with the corresponding real demos; a workflow summary; and `/signup` CTAs. The feature videos use native controls and `preload="metadata"` without autoplay. All four MP4s are loaded directly from the public `pub-9400568eaa014d6cbfd93f37668641cd.r2.dev/auth/ProductPage/` path via `ProductDemoVideo`; no MP4s are committed locally. The tour and teaser use the existing light/dark/system theme tokens, and the feature layout stacks on smaller screens.

### Overview

The operator overview lives at `/workspace` and is rendered by the `OverviewCommandCenter` server component (`src/components/dashboard/overview-command-center.tsx`).

Layout, top to bottom:

1. **Page header** — title "Overview", subtitle "Here's what's happening with your outreach.", and two actions: **Discover People** (`/prospects`) and **View Analytics** (`/analysis`).
2. **Summary strip** — four cells split by hairlines, each a link:

   | Cell | Value | Meaning | Links to |
   | --- | --- | --- | --- |
   | Active sequences | Campaigns whose status is `RUNNING`, or that own a `QUEUED`/`RUNNING` run holding an `executionSlotClaimedAt` | "Running or queued" | `/campaigns?status=active` |
   | Sent (24h) | Confirmed sends in the rolling 24-hour window from `SendLedger`, with a trend label against the preceding 24 hours | Confirmed Gmail sends, not delivered mail | `/campaigns?status=sent` |
   | Needs attention | Sequences with a failed run, failed sends, or invalid recipients | "Action required" / "All clear" | `/campaigns?status=needs-attention` |
   | Lists ready | Processed imports that already carry a field mapping | "Ready to launch" | `/imports` |

3. **Quick actions** — Create sequence, Import list, Create template.
4. **Recent sequences** — the four most recently updated sequences with a client-side search over name and summary, per-row status/progress/metrics, row actions (view, pause/resume, relaunch, delete), and a "View all sequences" link. Refresh polls every 4 seconds while a run is live, pauses while the tab is hidden, and resumes shortly after the tab becomes visible again.
5. **Gmail send window card** — rolling 24-hour quota usage for the selected connected sender, with a tone of Healthy / Near limit / Blocked / Unavailable. Each sender has its own limit; "Near limit" starts at 80% of that sender's cap. The compact split meter displays used/limit and remaining capacity side by side, with 38 proportional segments (including partial fills) and a next-slot/reset footer. Click the account row to open a keyboard-accessible, portalled capacity-first selector with names, full emails, remaining slots, used/limit and a selection circle. The menu does not participate in the dashboard grid sizing and uses the existing light/dark theme tokens. Selection uses the sender profile ID and is persisted in browser local storage under the authenticated Sendloom user ID; the server still provides only that user's individual windows. The view survives dashboard refreshes, falls back when the selected sender disconnects or is deleted, and never changes sequence senders or sending configuration. One connected sender needs no dropdown; zero connected senders shows Connect Gmail. An unavailable submission ledger displays unavailable tracking instead of zero usage.
6. **Recent activity** — derived from domain tables (runs, imports, templates, Discover searches and expansions, historical Hunter domain searches, prepared Discover exports, and confirmed permanent delivery failures). It is not the admin audit console; only two audit actions (`hunter.email_search`, `discover.results_exported`) are read, because those activities have no durable domain row. Historical lookup rows are presented with neutral contact-lookup wording and link to `/prospects`, never the retired Finder page. Each sequence run counts sent, opened and clicked recipients once each. Pending recipients do not count as sent. The feed uses live recipient status counts for each run and falls back to saved run totals when no recipient rows remain.

Empty states: each section renders its own empty copy rather than hiding; the send-window card renders an unavailable state when the send ledger table cannot be read. Both themes are supported through the shared token layer; no Overview surface is light- or dark-only.

Guided help auto-opens a contextual onboarding phase at most once per visit, chosen from a state snapshot built entirely from data already loaded on the page — the tour never issues its own backend requests.

#### Metric-to-filter navigation

```mermaid
sequenceDiagram
    actor User
    participant OV as Overview
    participant URL as sequence-dashboard-url
    participant R as Next.js router
    participant SP as /campaigns (server)
    participant SD as SequenceDashboard (client)
    User->>OV: Click "Active sequences" / "Sent (24h)" / "Needs attention"
    OV->>URL: buildSequenceDashboardFilterHref(filter)
    URL-->>OV: /campaigns?status=active, sent, or needs-attention
    OV->>R: Link navigation
    R->>SP: Render with the status param only
    SP->>SD: items + confirmed-send flags
    SD->>URL: readSequenceDashboardUrlState(searchParams, senderEmails)
    URL-->>SD: { filter, sender: "", query: "", page: 1 }
    SD-->>User: Filtered list, Status dropdown preselected
```

Because the generated href carries only `status`, the search box starts empty and pagination starts at page 1. The dashboard then normalizes the URL with `history.replaceState`, so the filtered view is deep-linkable and reload-safe while browser Back still returns to Overview. Unknown or malformed `status` values fall back to `all`. The parameter `sent-24h` is accepted as an alias of `sent`.

The "Sent (24h)" metric and the `sent` filter read the same confirmed-send source (`listCampaignIdsWithConfirmedSendsSince`, backed by `SendLedger`), so the number and the filtered list cannot disagree. Confirmed sends recorded before campaign attribution existed carry no campaign id and therefore appear in the count but in no sequence row.

Important routes:

- UI: `/workspace`
- API: `/api/send-window`, `/api/campaigns/[id]/status`
- Data: `Campaign`, `CampaignRun`, `RecipientJob`, `SendLedger`, `SenderProfile`, `Import`, `Template`, `Suppression`, `ProspectSearch`, `HunterDomainSearch`

Production notes:

- Rendering `/workspace` calls `resumeCampaignRunsBlockedByDailyLimit` and schedules pending campaign work, so an active workspace tab advances runs even without cron.
- Send-window status is per connected Gmail sender plus a user rollup.
- Schedule type is normalized to `immediate`, `once`, or `recurring`; legacy null values fall back to immediate in dashboard display.

### Analysis

The reporting workspace lives at `/analysis` with five sibling routes. All six render the same client shell (`AnalysisWorkspace`) with a different `page` prop. Full detail is in [§27](#27-analysis-workspace).

Important routes:

- UI: `/analysis`, `/analysis/engagement`, `/analysis/sequences`, `/analysis/reliability`, `/analysis/senders`, `/analysis/opt-outs`
- API: `GET /api/analysis/[page]`
- Data: `Suppression`, `FollowUpDelivery`, `SendLedger`, `RecipientJob`, `CampaignRun`, `Campaign`, `Template`, `InboundReply`, `ProviderEvent`, `SenderProfile`, `AuditLog`

### Account

The account workspace lives at `/account`: profile summary, email-verified password set/change, and connected Gmail sender management. A password write is deferred until the authenticated user enters the six-digit code sent to the account email. Full detail is in [§28](#28-account-workspace-and-sender-management).

Important routes:

- UI: `/account`
- API: `GET /api/account`, `POST /api/account/password`, `POST /api/account/password/verify`, `POST /api/account/password/resend`, `DELETE /api/account/senders/[id]`, `GET /api/auth/google/connect`
- Data: `User`, `SenderProfile`, `Campaign`, `AuditLog`

### Finder on hold: implementation notes

**Product decision.** Finder was the Hunter.io-backed path for a single email lookup by name/domain and for company-domain search. Discover now owns the visible prospect-discovery workflow. A user can start from an import or search Discover by company, role, and location, review inferred work contacts, add selected people to an import/list, create a sequence, send with Gmail, and inspect results. Finder and Hunter key setup are deliberately absent from the normal sidebar, landing page, FAQ, and route-specific help.

**Routing.** The route file `src/app/(app)/finder/page.tsx` remains. It calls Next.js `redirect("/prospects")` on the server and does not render `HunterDashboard`. Old bookmarks and links therefore reach Discover without a Finder screen flash. `src/manuals/index.ts` no longer maps `/finder` to a user guide; `finderManual.ts` remains as legacy source.

**What was retained.** This is a UI hold, not a backend removal:

| Retained part | Source and purpose |
| --- | --- |
| Hunter client and key encryption | `src/lib/hunter.ts`, `src/lib/hunter-crypto.ts`, `src/services/hunter-keys.ts`; per-user API keys remain encrypted. |
| Saved domain searches | `src/services/hunter-domain-searches.ts`, `HunterDomainSearch`, existing results/history, and additive migrations remain. The service tolerates a missing history table during partial rollout. |
| API handlers | `POST /api/save-api-key`, `POST /api/email-finder`, `POST /api/domain-search`, `GET /api/domain-search/[id]` remain implemented with their existing auth and rate limits. Searches still require a saved user key. These routes were **not disabled**, so the UI hold must not be treated as an API security boundary. |
| Dormant presentation | `src/components/hunter-dashboard.tsx` and its CSS, plus `src/manuals/finderManual.ts`, remain for possible reuse but are no longer reachable through `/finder` or normal help navigation. |
| History and audit | `User.hunterApiKeyEncrypted`/`hunterApiKeyLast4`/`hunterApiKeyUpdatedAt`, `HunterDomainSearch`, `hunter.*` audit action names, and admin audit records remain intact. Overview can still read old lookup rows; their displayed titles are neutral and their links point to `/prospects`. |

**Discover boundary.** Discover does not use the old Finder UI or a user's Hunter API key to provide its normal workflow. Its provider search, durable Postgres knowledge, Redis acceleration, quotas, Add More behavior, candidate validation, and email inference were not changed for this hold. Public Hunter.io pages can still appear as evidence for a company's email format; that evidence path is separate from the retained Hunter API. When historical Hunter evidence is shown in the Discover detail view, its display label is neutral, while the underlying source and provenance remain available to the inference code.

**Reactivation.** Bringing Finder back should be a separate, reviewed product change: decide whether it adds value alongside Discover, review whether retained endpoints should remain callable during the hold, verify stored-key and migration compatibility, update the UI and help content, and exercise authenticated route/API tests. Do not remove old keys, searches, audit records, or internal Discover evidence just to make source-code searches for “Hunter” return zero.

### Imports

Imports are the contact-ingestion module. Users upload CSV/XLS/XLSX files, preview rows, inspect columns, choose template fields, and save field mappings.

The route hosts two modes behind one URL:

- **Library** — the default. A searchable list of finalized imports, each with row count, linked-sequence count, selected template fields, preview rows, a single pencil-icon editor (rename plus template fields in one dialog), and a delete action.
- **Workflow** — a three-step flow: **Upload** → **Map fields** → **Review**. The step strip is clickable, but step 2 requires an import and step 3 requires a saved mapping.

The active mode is derived from the URL, not from component state alone: an import context id (including Discover's `pendingImportId`) or `step=upload` opens the workflow, and a context id that cannot be resolved still opens it so the "import not found" state is shown instead of silently falling back. Leaving the workflow uses `router.replace`, so a subsequent browser Back press does not re-enter it.

Discover can stage a **pending import** — an `Import` row created with status `UPLOADING` and an empty mapping — which is finalized to `PROCESSED` when template fields are saved.

Important routes:

- UI: `/imports`
- API: `/api/imports`, `/api/imports/[id]`, `/api/imports/[id]/columns`, `/api/imports/[id]/mapping`, `/api/imports/[id]/template-fields`
- Data: `Import`, `ImportColumn`, `ImportRow`, `Mapping`

Production notes:

- Uploads are limited to 25 MB.
- Allowed extensions are `.csv`, `.xlsx`, and `.xls`.
- Import object keys are scoped as `users/<userId>/imports/<importId>/<filename>`.
- Import deletion removes dependent mappings/campaigns and best-effort deletes the stored import object.

### Templates

Templates live at `/templates`. Users can create or edit saved templates with subject, body, merge variables, preview payload, and body format.

Current formats:

- `PLAIN_TEXT`
- `HTML`
- `JSON`

Important routes:

- UI: `/templates`
- API: `/api/templates`, `/api/templates/enhance`
- Data: `Template`

Production notes:

- Paste a formatted list into the plain-text email body using normal paste. Sendloom reads the clipboard's HTML list structure and inserts editable bullets and numbers. The preview and outgoing email preserve nested lists, starting numbers and numbering gaps. Switching from HTML to plain text also keeps those markers.
- Plain-text paste works with explicit markers such as `• `, `- `, `* ` and `1. `. Source fonts, colors and custom bullet artwork do not transfer to a plain-text template. If a saved draft has already lost its markers, paste the original list again or add the markers manually and check Preview before saving.
- JSON templates are validated as JSON and rendered into email HTML from structured values.
- Preview HTML is sanitized with `sanitize-html`.
- AI enhancement uses OpenAI Responses API when `OPENAI_API_KEY` is configured.
- Spam-risk scoring is local heuristic analysis; AI fix-spam uses the latest spam signals as prompt context.

### Sequences

The active sequence workspace is `/campaigns`, with a dedicated creation route at `/campaigns/new` and a detail route at `/campaigns/[id]`. `/sequences`, `/sequences/new`, and `/sequences/[id]` are aliases — the index redirects (preserving query parameters) and the other two re-export the campaign pages. Full detail is in [§30](#30-sequences-workspace).

A sequence is built from:

- Import
- Mapping
- Template
- Sender profile
- Schedule rule
- Optional attachments

Important routes:

- UI: `/campaigns`, `/campaigns/[id]`, `/sequences`, `/sequences/[id]`
- API: `/api/campaigns`, `/api/campaigns/[id]`, `/api/campaigns/[id]/validate`, `/api/campaigns/[id]/launch`, `/api/campaigns/[id]/wait-for-slot`, `/api/campaigns/[id]/pause`, `/api/campaigns/[id]/resume`, `/api/campaigns/[id]/retry-failed`, `/api/campaigns/[id]/sync-bounces`, `/api/campaigns/[id]/status`, `/api/campaigns/[id]/recipient-activity`, `/api/campaigns/[id]/attachments/[attachmentIndex]`
- Data: `Campaign`, `CampaignRun`, `RecipientJob`, `InboundReply`, `ProviderEvent`, `Suppression`, `SendLedger`

Production notes:

- Attachments are limited to 10 MB each and are deduplicated per user by content ([§29](#29-attachment-lifecycle)).
- Setup editing is blocked while a run is actively sending.
- Validation checks system health, sender connection, mapping, template variables, invalid recipients, suppressions, schedule validity, and attachment readability.
- Relaunching a past one-time schedule returns `PAST_SCHEDULE_CONFIRMATION_REQUIRED` until the user confirms conversion to immediate send.
- Sequence detail exposes a **Check bounces** action that reads the connected sender's Gmail delivery-status notifications on demand ([§26](#26-automatic-delivery-failure-detection-gmail-bounce-monitoring)).

### Eligibility Verification

Non-admin users must complete `/verify-eligibility` before using the app shell. The page requires 18+ confirmation, Terms/Privacy acceptance, and Anti-Abuse acceptance. Users can self-report ineligibility, which blocks the account and clears the session.

Important routes:

- UI: `/verify-eligibility`
- API: `/api/auth/eligibility-status`, `/api/auth/verify-eligibility`, `/api/auth/report-ineligible`
- Data: `User.adultVerifiedAt`, `termsAcceptedAt`, `privacyAcceptedAt`, `antiAbuseAcceptedAt`, `policyVersion`, `ageGateVersion`, `eligibilityBlockedAt`, `restrictedAt`

Production notes:

- `requireApiUser()` blocks unverified, blocked, restricted, or capability-disabled users from protected API routes.
- Admin users are not redirected to eligibility verification.

### Legal / Anti-Abuse

Public legal pages live at `/terms`, `/privacy`, and `/abuse`. These pages include 18+ requirements, lawful-use language, recipient-data expectations, Google data boundaries, anti-abuse rules, and legal review notices.

The December 28, 2026 policy edits share release group `2026-12-28-outreach-disclosures`. Review the three summaries in `src/lib/legal-policies.ts` before merging. The production policy processor can send one combined account notice when enabled. See [Updating a legal policy](../README.md#updating-a-legal-policy).

This document describes product behavior and repository contents. It is not legal advice.

### Admin

`User.isAdmin` remains the only runtime admin authority. The sidebar has six top-level workspaces: Overview, Users, Analytics, Operations, Communications, and Audit & Security. Workspace tabs hold Platform/Sending/Discover/Incidents and Overview/Product Updates/System Notices/Legal Releases. The shared Admin V2 shell supplies headers, metrics, tabs, tables, badges, and empty/error states using the existing light/dark tokens.

Overview (`/admin`) answers platform health, use, and attention with counts from persisted data. Confirmed sends come from `SendLedger`; health reuses `getSystemHealth()`; attention items come from failed runs/broadcasts, high-severity open incidents, and unhealthy checks. The compact attention row collapses when clear; product pulse charts seven zero-filled UTC days. Analytics (`/admin/analytics`) uses 7/30/90-day daily series for growth, outreach, and Discover, plus persisted milestone and adoption bars. Activation milestones are independently measured current/historical signals; their percentages use all product users as denominator and do not claim sequential drop-off. Its total is explicitly **product users**, excluding admins. Admin Users' total includes admins; “active product users” counts non-admin accounts whose latest `lastSeenAt` falls within the stated period. The chart labels that last-seen signal directly instead of implying complete daily active-user history. Users (`/admin/users`) uses server search, status filters, and 20-row URL-backed pagination, clamping out-of-range requests. Each detail (`/admin/users/[id]`) has Overview, Usage, Access, and Activity tabs, including a 30-day usage series. The Access tab uses the existing guarded API and service for capability changes, session revocation, and restriction. Account and private-data deletion uses the separate review queue.

Operations (`/admin/operations`) contains Platform health, Sending run/job/sender state, Discover search/allocation/provider state, and privacy-preserving incident triage. Sending and Discover plot seven-day grouped records and paginate failed rows at 10 per page; incidents use 20-row server pages with URL filters. Communications (`/admin/communications`) contains a recent combined view plus independent Product Update and System Notice composers and delivery ledgers. Each queue and history is server-paginated at 20 rows without changing preview, snapshot, schedule, or delivery processors. Legal Releases (`/admin/communications/legal`) is a read-only 20-row delivery monitor; legal text is not edited in admin. Audit & Security (`/admin/audit`) offers 25-row server pages with search and expandable category, severity, user, action, and UTC date filters. Metadata is not rendered in the global table; user activity includes legacy email-only rows.

Legacy URLs redirect: `/admin/restrictions` to restricted Users or a specified user's Access tab; `/admin/system-health` to Platform; `/admin/activity` to Audit or a specified user's Activity tab; `/admin/incidents` to Operations/Incidents; `/admin/system-notices` and `/admin/product-updates` to their Communications tabs. Admin APIs retain their original routes and guards. The app's compact touch device gate remains in the shared layout.

## 5. User Journey

```mermaid
flowchart TD
    A["Sign up or sign in"] --> V{"Email/password signup?"}
    V -->|Yes| W["Verify the six-digit email code"]
    V -->|Google or existing account| B{"Admin?"}
    W --> B
    B -->|Yes| C["Admin dashboard"]
    B -->|No| D{"Eligibility complete?"}
    D -->|No| E["Confirm 18+, Terms, Privacy, Anti-Abuse"]
    E --> F["Workspace overview"]
    D -->|Yes| F
    F --> G["Import a list or search Discover"]
    G --> H["Map columns or review inferred work contacts"]
    H --> I["Add selected people to an outreach list"]
    I --> J["Create or edit template"]
    J --> K["Connect Gmail sender"]
    K --> L["Create sequence with schedule and attachments"]
    L --> M["Validate sequence"]
    M --> N{"Blocking issues?"}
    N -->|Yes| O["Fix mapping/template/sender/schedule/storage"]
    O --> M
    N -->|No| P["Launch now, schedule once, or set recurring"]
    P --> Q["Background processing and cron advance work"]
    Q --> R["Gmail send with daily cap and per-sender pacing"]
    R --> S["Monitor recipients, opens, replies, retries"]
    S --> T["Pause/resume/retry failed recipients if needed"]
```

Normal user flow:

1. The user signs up with email/password or Google, or logs in. Email/password signup creates a pending Redis challenge and creates the `User` only after the emailed six-digit code is verified; the Google path is unchanged.
2. Non-admin users are redirected to `/verify-eligibility` until they confirm adult eligibility and accept policies.
3. The user uploads a CSV/XLS/XLSX import at `/imports` or searches Discover at `/prospects`.
4. For imports, Sendloom parses columns and sample rows; for Discover, the user reviews relevant people and inferred work contacts.
5. The user maps imported fields or adds selected Discover people to an import/list, then reviews the resulting contacts.
6. The legacy Finder/Hunter setup is not part of this normal workflow.
7. The user creates a template in `/templates`, optionally using spam analysis and AI enhancement.
8. The user connects Gmail through `/api/auth/google/connect`.
9. The user creates a sequence in `/campaigns`.
10. Sendloom validates sender, import, mapping, template, schedule, suppression, storage, and system health.
11. The user launches immediately, schedules once, or configures recurring sends.
12. `processPendingCampaignWork()` creates recipient jobs, sends due jobs, handles pacing/caps, retries transient errors, and finalizes runs.
13. The user monitors Overview and sequence detail pages.
14. Reply sync checks connected Gmail inboxes and matches replies back to recipient jobs.
15. If a finished run has eligible failures, the user can retry failed recipients without resending successful recipients.

## 6. Admin Journey

```mermaid
flowchart TD
    A["Admin sign in"] --> B["Overview: health, use, attention"]
    B --> C["Users: find account"]
    C --> D["User detail: Overview / Usage / Access / Activity"]
    D --> E["Access mutation via guarded admin API"]
    E --> F["AuditLog"]
    B --> G["Analytics: adoption and outreach"]
    B --> H["Operations: Platform / Sending / Discover / Incidents"]
    B --> I["Communications: Updates / Notices / Legal"]
    B --> J["Audit & Security"]
```

The admin first checks Overview for service state and actionable items. Users combines the former Restrictions workflow with account inspection. Access mutations keep existing self/admin protection, rate limits, and audit logging. Operations reuses the existing health and incident implementations; incident DTOs continue to omit reporter identity. Communications changes navigation only: Product Update and System Notice delivery semantics, exact previews, and processor gates remain separate. Legal Releases is read-only.

Admin page access uses `requireAdminUser()`; API access uses `requireAdminApiUser()`. Non-admin attempts remain denied and audited. AuditLog metadata stays sanitized; user activity matches both current `actorUserId` and legacy `actorEmail` rows.

## 7. Architecture Overview

```mermaid
flowchart TD
    UI["Next.js App Router UI"] --> API["Route handlers in src/app/api"]
    UI --> SSR["Server components / app pages"]
    API --> Auth["Auth and API guards"]
    API --> Services["src/services business logic"]
    SSR --> Services
    Services --> Prisma["Prisma ORM"]
    Prisma --> Postgres["PostgreSQL"]
    Services --> Redis["Redis"]
    Redis --> Locks["OTP challenges, locks, rate windows, reservations"]
    Redis --> BullMQ["BullMQ queues"]
    BullMQ --> Workers["src/workers/worker.ts"]
    Cron["/api/cron/campaigns or external cron"] --> Services
    Services --> Storage["src/lib/storage.ts"]
    Storage --> Local["Local uploads"]
    Storage --> R2["Cloudflare R2"]
    Services --> Gmail["Google OAuth and Gmail API"]
    API --> Resend["Resend auth verification email"]
    Services --> Hunter["Hunter API (retained legacy path)"]
    Services --> OpenAI["OpenAI Responses API"]
    Gmail --> Replies["Reply sync"]
    Gmail --> Sends["Message send"]
```

Runtime shape:

| Layer | Current Technology | Notes |
| --- | --- | --- |
| Web app | Next.js 15 App Router, React 19 | Server and client components under `src/app` and `src/components`. |
| Language | TypeScript | Shared route, service, lib, and UI types. |
| Database | PostgreSQL with Prisma | `prisma/schema.prisma` and migrations under `prisma/migrations`. |
| Redis | ioredis | Expiring OTP challenges, locks, rate limits, daily reservations, and BullMQ connection. |
| Queues | BullMQ | `validation`, `launch`, `send`, and `webhook` queues exist; serverless path also processes inline/cron. |
| Email sending | Gmail API via OAuth2 and Nodemailer `MailComposer` | Current production sending path is Gmail-centered. |
| Authentication email | Resend | Sendloom-owned signup and password-change OTP messages; separate from connected Gmail senders. |
| Reply sync | Gmail readonly API | Lists inbox messages and matches replies by references/thread fallback. |
| Discover | Firecrawl, Tavily, Bright Data, Apify, Postgres, Redis | Current company/role/location search, durable public knowledge, and user-scoped allocations. |
| Retained Finder | Hunter API | Legacy endpoints and encrypted user keys remain; the UI is on hold. |
| AI assistance | OpenAI Responses API | Optional subject/body enhancement and spam copy cleanup. |
| Storage | Local filesystem or Cloudflare R2 | Separate buckets/key namespaces for imports and attachments. |
| Security | JWT sessions, CSRF, Redis rate limits, CSP/security headers | Details in [Security Controls](#15-security-controls). |

## 8. Route Map

### Public Routes

| Route | Purpose | Auth | Notes |
| --- | --- | --- | --- |
| `/` | Marketing landing page | Public; redirects signed-in visitors to `/workspace` | Data, Sequences, Control, and Product chapters; the Product teaser links to `/product`. |
| `/product` | Product Tour | Public | Four R2 demo videos, workflow overview, signup CTAs; reached from the landing Product chapter, not the navbar. |
| `/signup` | Account creation | Public; redirects if already signed in | Email/password signup is credentials → six-digit email OTP → account/session. Google path is unchanged. |
| `/login` | Account sign-in | Public; redirects if already signed in | Email/password and Google sign-in. |
| `/faq` | Frequently asked questions | Public | Uses marketing/legal nav and footer. |
| `/privacy` | Privacy Policy | Public | Includes Google data, account and private-data deletion, retained records, minimization, legal review notice. |
| `/terms` | Terms of Service | Public | Includes lawful use, sender responsibility, age requirement, and deletion choices. |
| `/abuse` | Anti-Abuse Policy | Public | Prohibited uses, enforcement, reporting, minors prohibition, and retained sanitized abuse history. |
| `/verify-eligibility` | Eligibility confirmation | Signed-in user expected | Redirects unauthenticated users to login through API status check. |
| `/track/open/[token]` | Open pixel | Public signed token | Invalid tokens still return a pixel without DB update. Advances only `SENT` recipients. |
| `/track/click/[token]` | Click redirect | Public signed token | Redirect is constrained to same-origin URL. Advances only `SENT`/`OPENED` recipients. |
| `/unsubscribe/[token]` | Sequence opt-out | Public recipient token | GET asks for confirmation. POST records the opt-out. |

### Authenticated Operator Routes

| Route | Purpose | Auth | Notes |
| --- | --- | --- | --- |
| `/workspace` | Overview dashboard | Verified non-admin user | Admin users redirect to admin surface. |
| `/finder` | Legacy compatibility URL | Verified user | Server redirects to `/prospects`; no Finder UI is rendered. |
| `/prospects` | Discover — Search History | Verified user | One row per company, grouped from that company's searches. Feature-flagged by `PROSPECT_GRAPH_ENABLED`; consumes `POST /api/graphql`; server-paginated at 10/page. |
| `/prospects/[searchId]` | Discover — search detail | Verified owner | Company summary, email-format editor, role groups, people table, inline same-company search, Add 10 more, XLSX export. |
| `/imports` | Import library and workflow | Verified user | CSV/XLS/XLSX upload, mapping, and template fields; mode is URL-identifiable. |
| `/templates` | Template workspace | Verified user | Plain text, HTML, JSON, AI/spam assistance. |
| `/campaigns` | Sequences dashboard | Verified user | Summary cards, health panel, filterable/paginated list. |
| `/campaigns/new` | Sequence creation wizard | Verified user | Import + mapping + template + sender + schedule + attachments. |
| `/campaigns/[id]` | Sequence detail | Verified owner | Setup editor, schedule editor, launch controls, bounce check, activity, replies. |
| `/analysis` | Analysis — Summary | Verified user | Shared Analysis shell; see [§27](#27-analysis-workspace). |
| `/analysis/engagement` | Analysis — Engagement | Verified user | Opens, unopened, replies, timing heatmap, schedule mix. |
| `/analysis/sequences` | Analysis — Sequences | Verified user | Sequence and template comparison. |
| `/analysis/reliability` | Analysis — Reliability | Verified user | Failure categories, run states, operational events, pacing, attention rules. |
| `/analysis/senders` | Analysis — Senders | Verified user | Per-sender capacity, volume, reply rate, health, recent changes. |
| `/analysis/opt-outs` | Analysis — Opt-outs | Verified user | Aggregate opt-outs and skipped follow-ups. |
| `/account` | Account workspace | Verified user | Profile, password, connected senders; see [§28](#28-account-workspace-and-sender-management). |
| `/sequences` | Alias to campaigns | Verified user | Server redirect that preserves query parameters. |
| `/sequences/new` | Alias to campaign creation | Verified user | Re-exports `/campaigns/new`. |
| `/sequences/[id]` | Alias to campaign detail | Verified owner | Re-exports `/campaigns/[id]`. |
| `/suppressions` | Hidden/internal suppression UI | Verified user | Redirects to `/workspace`; backend APIs remain. |

The app shell also blocks compact touch devices for the dashboard with a desktop-only guidance screen.

### Admin Routes

| Route | Purpose |
| --- | --- |
| `/admin` | Command center: health, attention, product pulse, running work, recent admin actions. |
| `/admin/users`, `/admin/users/[id]` | Paginated account list and Overview/Usage/Access/Activity detail. |
| `/admin/analytics` | 7/30/90-day product adoption and outreach aggregates. |
| `/admin/operations` | Platform checks from `getSystemHealth()`. |
| `/admin/operations/sending` | Global sending run, recipient-job, and sender signals. |
| `/admin/operations/discover` | Search, allocation, expansion, and provider signals. |
| `/admin/operations/incidents` | Existing privacy-preserving incident triage. |
| `/admin/communications` | Cross-system communication summary. |
| `/admin/communications/product-updates`, `/[id]` | Existing Product Update composer/history plus detail. |
| `/admin/communications/system-notices`, `/[id]` | Existing System Notice composer/history plus detail. |
| `/admin/communications/legal` | Read-only legal release delivery monitoring. |
| `/admin/audit` | Global filtered audit/security event table. |

All pages require admin authority. Old standalone routes redirect to their new workspace as described in §4.

### API Routes

| Route | Purpose | Auth Requirement | Notes |
| --- | --- | --- | --- |
| `POST /api/auth/signup` | Start email/password signup | Public + CSRF + rate limits | Validates credentials, rejects existing accounts, hashes the password, stores a 10-minute Redis challenge, and sends the OTP. Does not create a user or session. Limits: 5/hour per IP and 5/15min per HMAC-obscured email. |
| `POST /api/auth/signup/verify` | Finish email/password signup | Public + CSRF + rate limits | Atomically claims a purpose-bound challenge, rechecks uniqueness, creates the user, and issues the session. Limits: 30/15min per IP and 10/15min per challenge, plus the hard five-failure challenge cap. |
| `POST /api/auth/signup/resend` | Replace a signup OTP | Public + CSRF + rate limits | Rotates the code atomically and starts a fresh 10-minute validity window without resetting failed attempts. Limits: 10/15min per IP, 5/15min per challenge, 5/15min per HMAC-obscured email, a 60-second cooldown, and five total emails per challenge. |
| `POST /api/auth/login` | Email/password login | Public + CSRF + rate limit | 10/min IP and 5/min email. |
| `POST /api/auth/logout` | Logout and session revocation | Session best effort + CSRF | 30/min IP. |
| `GET /api/auth/google/login` | Start Google sign-in | Public | Uses state cookie. |
| `GET /api/auth/google/login/callback` | Finish Google sign-in | Public with state | Rejects unverified Google email and password-account merge. |
| `GET /api/auth/google/connect` | Start Gmail sender connect | Signed-in user | Same-origin navigation defense plus state cookie. |
| `GET /api/auth/google/callback` | Store connected Gmail sender | Signed-in user with state | Upserts `SenderProfile`. |
| `GET /api/auth/eligibility-status` | Read eligibility state | Signed-in user | Used by verification page. |
| `POST /api/auth/verify-eligibility` | Accept 18+/policies | Signed-in user + CSRF | Writes compliance timestamps. |
| `POST /api/auth/report-ineligible` | Self-report under 18 | Signed-in user + CSRF | Blocks user and clears session. |
| `GET /api/account` | Account profile + connected senders | Verified user | Returns `hasPassword` only — never a hash; never an OAuth token. |
| `POST /api/account/password` | Start password set/change | Verified user + CSRF | Validates the current password when one exists, hashes the proposed password, stores a user-bound 10-minute challenge, and sends the OTP. Does not update the user. Limits: 10/15min per IP, 5/15min per user, and 5/15min per HMAC-obscured email. Errors are generic. |
| `POST /api/account/password/verify` | Finish password set/change | Verified user + CSRF | Atomically claims a purpose- and user-bound challenge, writes the pending hash, and rotates the session. Limits: 30/15min per IP, 15/15min per user, and 10/15min per challenge, plus the hard five-failure challenge cap. |
| `POST /api/account/password/resend` | Replace a password OTP | Verified user + CSRF | Rotates the code atomically and starts a fresh 10-minute validity window without resetting failed attempts. Limits: 10/15min per IP, 5/15min per user, 5/15min per challenge, a 60-second cooldown, and five total emails per challenge. |
| `DELETE /api/account/senders/[id]` | Remove a connected sender | Verified owner + CSRF | 404 not found; 409 when it is the only sender or active/scheduled sequences reference it. Deletes when unreferenced, otherwise detaches and revokes send access. Audit logged. |
| `POST /api/imports` | Upload import | Verified user + `importsWrite` | 25 MB, CSV/XLS/XLSX, 10/min user. |
| `PATCH /api/imports/[id]` | Rename import | Verified owner + `importsWrite` | Audit logged. |
| `DELETE /api/imports/[id]` | Delete import | Verified owner + `importsWrite` | Deletes dependent sequences and object. |
| `GET /api/imports/[id]/columns` | Inspect import columns | Verified owner | Returns sample rows/columns. |
| `POST /api/imports/[id]/mapping` | Save mapping | Verified owner + `importsWrite` | Audit logged. |
| `POST /api/imports/[id]/template-fields` | Save template fields | Verified owner + `importsWrite` | Up to 10 selected columns. |
| `GET /api/templates` | List templates | Verified user | User-scoped. |
| `POST /api/templates` | Create/update template | Verified user + `templatesWrite` | 30/min user. |
| `POST /api/templates/enhance` | AI enhance/fix spam | Verified user + `aiEnhance` | 20/min user; requires `OPENAI_API_KEY`. |
| `POST /api/campaigns` | Create sequence | Verified user | Upload attachments, optionally auto-launch/schedule. |
| `PATCH /api/campaigns/[id]` | Update setup or schedule | Verified owner | Schedule updates require launch permission. |
| `DELETE /api/campaigns/[id]` | Delete sequence | Verified owner | Audit logged. |
| `POST /api/campaigns/[id]/validate` | Validate sequence | Verified owner | Stores validation snapshot. |
| `POST /api/campaigns/[id]/launch` | Launch/relaunch | Verified owner + `campaignLaunch` | Handles past once-schedule confirmation. |
| `POST /api/campaigns/[id]/pause` | Pause run | Verified owner | Audit logged. |
| `POST /api/campaigns/[id]/resume` | Resume run | Verified owner | Schedule-aware resume behavior. |
| `POST /api/campaigns/[id]/retry-failed` | Retry eligible failed recipients | Verified owner + `campaignLaunch` | Does not duplicate successful recipients. |
| `GET /api/campaigns/[id]/follow-up?runId=…`, `POST`, `DELETE` | Preview or inspect, schedule, cancel pending replies | Owner, plus `campaignLaunch` for POST | DELETE takes the same query as GET. POST takes `runId`, `body` and `scheduledFor` (UTC ISO timestamp or `null` for earliest allowed). |
| `GET /api/campaigns/[id]/status` | Read/advance status | Verified owner | Ownership checked before background work. |
| `GET /api/campaigns/[id]/recipient-activity` | Paginated recipient activity | Verified owner | Requires run id. |
| `POST /api/campaigns/[id]/wait-for-slot` | Enter the execution waiting queue | Verified owner + `campaignLaunch` | Used when concurrency capacity is full. |
| `POST /api/campaigns/[id]/sync-bounces` | Manual delivery-status check | Verified owner + CSRF | 6/min per user, `maxDuration` 60s. Returns counts only — never Gmail message content. 409 for non-Gmail or disconnected senders, 503 for a transient Gmail failure. Audit logged. |
| `GET /api/campaigns/[id]/attachments/[attachmentIndex]` | Authenticated attachment download | Verified owner | Private/no-store, safe content disposition, inline only for image/audio/video, PDF, and plain text. |
| `GET /api/analysis/[page]` | Aggregated Analysis payload | Verified user | `page` ∈ `overview`, `engagement`, `sequences`, `reliability`, `senders`, `opt-outs`; unknown values 404. `from`/`to` are UTC date keys; unsupported ranges normalize to the last 7 days rather than erroring. `Cache-Control: private, no-store`. Aggregation failure returns a generic 500. |
| `POST /api/senders/[id]/sync-bounces` | Per-sender delivery-status sync | Verified owner + CSRF | Bounded, incremental Gmail history read. |
| `POST /api/incidents` | File an incident report | Verified user + CSRF | Used by the automatic error recovery flow and the manual Report issue dialog. Idempotency key per open. |
| `POST /api/incidents/events` | Record incident lifecycle events | Verified user + CSRF | Supporting telemetry for the recovery flow. |
| `GET /api/prospects/exports/[id]` | Download a prepared prospect export | Verified owner | XLSX; 404 when `PROSPECT_GRAPH_ENABLED` is false. Row count capped by `PROSPECT_EXPORT_MAX_ROWS`. |
| `DELETE /api/prospects/exports/[id]` | Discard a prepared export | Verified owner | Same feature gate. |
| `POST /api/graphql` | Discover graph | Verified user | Gated by `PROSPECT_GRAPH_ENABLED`; see [§23](#23-prospect-graph-backend-local-graphql-prototype). |
| `GET /api/send-window` | Gmail daily send windows | Verified user | Per sender plus user rollup. |
| `POST /api/send` | Test email to own account | Verified user | Locked to authenticated user's email, not a relay. |
| `POST /api/save-api-key` | Retained Hunter key setup API | Verified user | Legacy route remains callable; 10/min user, encrypted at rest. No normal UI entry point. |
| `POST /api/email-finder` | Retained Hunter single-email lookup API | Verified user | Legacy route remains callable; 60/min user and requires a saved key. |
| `POST /api/domain-search` | Retained Hunter domain-search API | Verified user | Legacy route remains callable; 30/min user, requires a saved key, saves history. |
| `GET /api/domain-search/[id]` | Load retained saved domain search | Verified owner | User-scoped legacy history route; no normal UI entry point. |
| `GET /api/suppressions` | List suppressions | Verified user | Backend remains although UI is hidden. |
| `POST /api/suppressions` | Add suppression | Verified user | Manual/internal use. |
| `DELETE /api/suppressions/[id]` | Delete suppression | Verified owner | Manual/internal use. |
| `GET /api/admin/users` | List users | Admin API | Admin only. |
| `PATCH /api/admin/users/[id]` | Update controls/restrict/unrestrict | Admin API | Rate limited and audit logged. |
| `POST /api/admin/deletion-requests/[id]/approve` | Review and process a requested full deletion | Admin API | Idempotent claim; audit history retained. |
| `GET /api/admin/users/search` | Search users for activity | Admin API | 60/min admin. |
| `GET /api/admin/users/[id]/summary` | User activity summary | Admin API | Audit logs view action. |
| `GET /api/admin/users/[id]/activity` | Paginated activity events | Admin API | Filters category/severity/type/search/date. |
| `GET /api/admin/incidents` | List incident reports | Admin API | Triage queue for automatic and manual reports. |
| `PATCH /api/admin/incidents/[id]` | Update incident state | Admin API | Triage status changes. |
| `GET /api/admin/system-health` | Detailed health report | Admin API | Detailed checks hidden from public health. |
| `GET /api/health` | Public health | Public | Returns only `{ status: "ok" }`. |
| `GET /api/csrf` | Issue CSRF cookie/token | Public | Used by fetch patch and verification page. |

### Cron, Webhook, Tracking

| Route | Purpose | Auth Requirement | Notes |
| --- | --- | --- | --- |
| `GET /api/cron/campaigns` | Campaign work, reply sync, watch renewal, bounce sync, disposition repair, automatic bounce monitoring | `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret` | Fails closed in production when the secret is missing. Each stage is individually guarded and reports into the response; due follow-ups run after monitoring when time remains. |
| `POST /api/cron/campaigns` | Same as GET | Same | Useful for external cron services. |
| `POST /api/webhooks/gmail-pubsub` | Gmail mailbox watch push | Shared-secret query token or Pub/Sub OIDC token | Rejects everything unless `GMAIL_PUBSUB_VERIFICATION_TOKEN` or `GMAIL_PUBSUB_AUDIENCE` is configured. |
| `POST /api/webhooks/resend` | Normalize Resend events | HMAC signature with `RESEND_WEBHOOK_SECRET` | Present even though current send path is Gmail-centered. |
| `GET /track/open/[token]` | Open tracking pixel | Signed tracking token | Conditional write: advances `SENT` → `OPENED` only. Terminal outcomes are never resurrected. |
| `GET /track/click/[token]` | Click tracking redirect | Signed tracking token | Conditional write: advances `SENT`/`OPENED` → `CLICKED` only; same-origin redirect. The redirect still happens even when the status is not advanced. |
| `GET /unsubscribe/[token]` | Confirm opt-out | Recipient token | No changes on GET or HEAD. |
| `POST /unsubscribe/[token]` | Unsubscribe | Recipient token and form body | Records workspace suppression and skips pending follow-ups. |

## 9. Data Model Documentation

| Model | Purpose | Key Relationships | Production Notes |
| --- | --- | --- | --- |
| `User` | Account, auth state, admin flag, Hunter key metadata, restrictions, eligibility/policy timestamps. | Owns senders, imports, mappings, templates, campaigns, suppressions, Hunter searches. | Admin authority is `isAdmin`. Eligibility fields gate app/API access for non-admins. Hunter key is encrypted in `hunterApiKeyEncrypted`. |
| `SenderProfile` | Connected Gmail sender identity. | Belongs to `User`; used by `Campaign`; has `InboundReply` records. | `fromEmail` is unique. `oauthRefreshToken` null means reconnect required. Stores reply sync timestamps/errors. |
| `Import` | Uploaded spreadsheet metadata and storage pointer. | Belongs to `User`; has `ImportColumn`, `ImportRow`, `Mapping`, `Campaign`. | `storagePath` points to local/R2 key. `status` is `UPLOADING`, `PROCESSED`, or `FAILED`. |
| `ImportColumn` | Column metadata from uploaded file. | Belongs to `Import`. | Stores original source name, normalized name, sample type, sample value. |
| `ImportRow` | Row-level audience data. | Belongs to `Import`; referenced by recipient jobs via `importRowId`. | Stores raw payload and normalized JSON. Indexed by import/row and import/email. |
| `Mapping` | Field mapping between import columns and template variables. | Belongs to `User` and `Import`; used by `Campaign`. | Contains `reservedFieldMap` and `variableMap`; latest mapping is used in setup edits. |
| `Template` | Saved subject/body template. | Belongs to `User`; used by `Campaign`. | Supports `format` text values: `PLAIN_TEXT`, `HTML`, `JSON`. `version` increments on edit. |
| `Campaign` | Sequence definition. | Belongs to `User`; references `Import`, `Mapping`, `Template`, `SenderProfile`; has `CampaignRun`. | Stores snapshots of template/mapping/sender at creation/update so runs are stable. `scheduleType` and `scheduleConfig` drive scheduling. |
| `CampaignRun` | One execution of a sequence. | Belongs to `Campaign`; has many `RecipientJob`. | Tracks status, scheduled time, counts, `progressSnapshot`, and replied count. Safety pauses are stored in `progressSnapshot`. |
| `RecipientJob` | Per-recipient delivery unit. | Belongs to `CampaignRun`; can have `InboundReply`. | Stores rendered subject/body, unique dedupe key, status, retry count, next retry, provider id, reply count, and diagnostics metadata. |
| `InboundReply` | Gmail reply matched back to a sent recipient job. | Belongs to `SenderProfile`; optionally belongs to `RecipientJob`. | `gmailMessageId` unique prevents duplicate reply records. |
| `ProviderEvent` | Normalized provider webhook events. | Matched to `RecipientJob` by provider message id. | Deduped by provider/message/event type. Used mostly for Resend webhook compatibility and tracking states. |
| `Suppression` | Suppressed recipient email per user. | Belongs to `User`. | Unique per `(userId, email)`. UI hidden but backend used for unsubscribe, hard bounce, complaint, invalid/manual block. |
| `RateLimitWindow` | Legacy/model support for rate windows. | No direct current service dependency for Redis-backed limits. | Present in schema; Redis is the active rate-limit backend. |
| `SendLedger` | Source of truth for Gmail-accepted sends and Sent analytics. | Stores optional user/sender/campaign/run/recipient references. | Kept separate from the submission safety budget; existing rows provide an accepted-send fallback during reconciliation. |
| `GmailSubmission` | Durable safety-budget attempt ledger. | One idempotent RFC Message-ID per Gmail request, sender scope, original submission time, outcome, and chargeable flag. | Counts accepted, rejected, and uncertain attempts without reading mutable recipient status. Indexed by sender/time and user/time. |
| `AuditLog` | Admin-grade operational and security audit trail. | References actors by `actorUserId` and/or `actorEmail`. | Metadata is sanitized; older rows may only have legacy fields. |
| `HunterDomainSearch` | Saved Hunter domain search history. | Belongs to `User`. | Unique by `(userId, domain)` and stores result JSON. Code handles missing table gracefully. |
| `AttachmentAsset` | One row per unique attachment file a user has uploaded. | Belongs to `User` (`onDelete: Cascade`). | Unique on `(userId, sha256, sizeBytes, contentType)`; indexed on `(userId, createdAt)`. `storageKey` is content-addressed. Dedupe is per user and never cross-user. Campaign snapshots reference `storageKey`, so many sequences can share one object. |
| `IncidentReport` | Privacy-preserving error and manual issue reports. | Referenced by admin triage. | Reporter identity is stored as an HMAC pseudonym plus an encrypted internal reference; diagnostics are allow-listed and redacted. See [§25](#25-error-recovery-and-incident-reporting). |
| `ProspectSearchPerson` | The per-search allocation grant: one row per person granted to one user-owned search action. | Belongs to `ProspectSearch` and `ProspectPerson`. | Unique on `(searchId, personId)`. This is the ownership boundary between shared public knowledge and what a user actually receives. |
| `DiscoverPublicPerson` | Permanent sanitized public professional knowledge. | Linked to provider batches. | Strong company/profile and normalized-LinkedIn uniqueness; no user, email, or expiry fields. |
| `DiscoverProviderBatch` / `DiscoverProviderBatchPerson` | Permanent provider intent/run provenance and ordered membership. | Company + normalized role/location intent. | Exact intent is authoritative; continuation metadata is durable, not cache freshness. |
| `DiscoverSearchCache*` | Deprecated rollout tables. | No production runtime dependency. | Migrated to durable public models; Redis is the only cache. |
| `DiscoverSearchExpansion` | One "Add 10 more" request against a READY search. | Belongs to `ProspectSearch` and `User`. | Idempotent per client-supplied key, so a retry never charges the same person twice. |

Notable field-level changes in this revision:

| Model | Field | Meaning |
| --- | --- | --- |
| `User` | `attachmentAssets` | Relation to the new dedupe rows. |
| `ProspectCompany` | `canonicalKey` | Tenant-local canonical identity. Resolved official domains are authoritative; trusted LinkedIn company slugs are the fallback when no domain exists, followed by normalized name. Replaces `(userId, normalizedName)` as the unique key; `normalizedName` remains indexed. |
| `ProspectCompany` | `emailFormatAuthority` | `MANUAL`, `SOURCE`, `AI`, `SHARED_CACHE`, or `UNRESOLVED`. Prevents a lower-authority update from erasing stronger evidence. |
| `ProspectCompany` | `emailFormatDiscoveryStatus` / `...Reason` / `...At` | Typed outcome of the most recent discovery attempt, so provider, config, and parser failures stay distinct from genuine no-evidence. |
| `ProspectCompany` | `emailFormatDiscoveryStatus` / `...Reason` / `...At` | Email-format freshness is separate from permanent public people. |
| `ProspectPerson` | `allocations` | Relation to `ProspectSearchPerson`. |
| `CampaignRun` | `progressSnapshot.bounceMonitor` | Automatic bounce-monitoring cadence checkpoint. Schema-free JSON slot shared with the daily-limit pause info; every writer spread-merges so the keys coexist. |

### Important Migrations

| Migration | What It Adds | Operational Importance |
| --- | --- | --- |
| `20260324154336_init` | Core enums and tables: users, senders, imports, mappings, templates, campaigns, runs, jobs, provider events, suppressions, audit log. | First database foundation. |
| `20260324200000_google_oauth_senders` | Sender `userId`, OAuth refresh token/scope, sender user index. | Connected Gmail sender ownership and sending. |
| `20260324213000_user_scoped_data` | `userId` on imports, mappings, templates, campaigns, suppressions; scoped suppression uniqueness. | Multi-user ownership boundaries. |
| `20260327143000_template_format_modes` | `Template.format`. | Plain text / HTML / JSON template modes. |
| `20260328193000_admin_dashboard_controls` | Admin flag, restriction flags, session timestamps. | Admin controls and session visibility. |
| `20260330173000_gmail_reply_sync` | Reply sync columns and `InboundReply`. | Gmail reply matching and reply metrics. |
| `20260404132000_user_hunter_api_keys` | Encrypted Hunter key columns. | Per-user Hunter integration. |
| `20260419140500_hunter_domain_search_history` | `HunterDomainSearch`. | Saved domain search history. |
| `20260524090000_send_ledger` | `SendLedger`. | Rolling Gmail daily safety cap. |
| `20260524113500_backfill_send_ledger` | Legacy ledger backfill from sent recipient jobs. | Makes safety windows aware of older successful sends. |
| `20260525013000_repair_send_ledger_timestamps` | Repairs legacy ledger sent times from recipient metadata. | Improves accuracy of rolling 24-hour window. |
| `20261219050000_gmail_submission_quota` | Creates `GmailSubmission` and backfills accepted ledger rows with reliable original timestamps. | Deploy before new send code; leaves historical rows without trustworthy submission times untouched. |
| `20260609170000_audit_event_log` | Admin-grade audit fields, indexes, backfill/categorization. | User activity logs and admin audit UI. |
| `20260612235800_user_compliance_fields` | Eligibility, policy, block, and restriction columns. | 18+ gate, policy acceptance, anti-abuse enforcement. |
| `20260627120000_add_incident_reporting` | Incident report storage. | Privacy-preserving error and issue reports. |
| `20260701120000_gmail_bounce_monitoring` | Gmail watch/history/bounce-sync columns on `SenderProfile`. | Delivery-status notification pipeline. |
| `20260704090000_free_sequence_limits` | Execution slot claim and waiting-queue columns. | Retained-sequence and concurrency limits. |
| `20260704120000_discover_search_person_allocations` | `ProspectSearchPerson` plus backfill. | Caps each Discover search at its granted people and hides the shared pool. |
| `20260704200000_canonical_company_email_format` | `ProspectCompany.canonicalKey`, `emailFormatAuthority`, new unique key. | Collapses duplicate company rows and protects email-format evidence. |
| `20260706003000_fresh_discover_email_format_status` | Typed email-format discovery status/reason/timestamps on company and cache. | Stops empty discoveries from being stamped as fresh, which previously produced "Ready but unavailable" formats. |
| `20260707120000_attachment_assets` | `AttachmentAsset` table, unique dedupe index, user index, cascade FK. | Per-user content-addressed attachment deduplication. |
| `20260920173000_discover_durable_public_knowledge` | `DiscoverPublicPerson`, `DiscoverProviderBatch`, `DiscoverProviderBatchPerson`, durable search provenance columns, indexes, foreign keys, and legacy/provider-history backfill. | Makes Postgres permanent Discover knowledge, makes Redis the only cache, and stops public people from expiring because of cache age. |

## 10. Gmail Sending System

### Connected Sender Profiles

Users connect Gmail through Google OAuth:

- Login scopes: `openid`, `email`, `profile`.
- Gmail connect scopes: login scopes plus `https://www.googleapis.com/auth/gmail.send` and `https://www.googleapis.com/auth/gmail.readonly`.
- Connect route: `/api/auth/google/connect`.
- Connect callback: `/api/auth/google/callback`.

The connect callback verifies the OAuth state cookie, exchanges the code, reads Google user info, and upserts a `SenderProfile` with `provider = "google_oauth"`, `providerRef`, `fromEmail`, `name`, `oauthRefreshToken`, `oauthScope`, and profile metadata.

### Gmail Send Path

The main send path is:

1. `launchCampaign()` creates or resumes a `CampaignRun`.
2. `ensureRecipientJobs()` creates one `RecipientJob` per eligible import row.
3. Templates are rendered with the mapping payload.
4. An open-tracking pixel is appended to rendered HTML.
5. `processPendingCampaignWork()` or the BullMQ send worker picks due jobs.
6. Daily capacity is reserved with `reserveSendCapacity()`.
7. Per-sender send window is consumed with `consumeSendWindow()`.
8. `claimRecipientSubmission()` stores a unique RFC Message-ID and an uncertain job claim before calling the provider; a stale worker cannot claim the same job twice.
9. `sendEmail()` refreshes a Google access token, loads attachments from R2/local storage if present, and builds raw MIME with Nodemailer `MailComposer`.
10. Immediately before Gmail API `users/me/messages/send`, `startGmailSubmission()` durably records the attempt with the original time and atomically hands the Redis reservation to a committed marker. A crash after this point leaves an `UNCERTAIN` chargeable row.
11. Gmail API `users/me/messages/send` sends the base64url raw message. A response settles the attempt as accepted, rejected, or a proven pre-submission refusal; an ambiguous timeout remains conservatively chargeable.
12. On Gmail acceptance, the recipient job is marked `SENT` and `recordSendOnLedger()` writes the confirmed send with a deterministic attempt ID. Confirmed-send analytics never count rejected attempts.

### Attachment Handling

Attachments can be uploaded with sequences and stored as object keys in the `templateSnapshot.attachments` array. At send time, `src/lib/provider.ts` resolves each attachment either from `contentBase64` or from object storage using `getObjectBuffer("attachments", storagePath)`.

Authenticated downloads use `/api/campaigns/[id]/attachments/[attachmentIndex]`. The route verifies campaign ownership, reads the stored object, derives a conservative content type, sets `Cache-Control: private, no-store`, sets `X-Content-Type-Options: nosniff`, and forces download for unsafe MIME types.

### Reply Sync

Reply sync runs through `src/services/replies.ts`:

- Candidate senders are Gmail OAuth senders with refresh tokens and prior sends.
- Sync is throttled per sender with Redis locks and minimum intervals.
- Gmail inbox messages are fetched after the last sync time, with overlap.
- Metadata headers are read for `From`, `Subject`, `Date`, `In-Reply-To`, and `References`.
- Replies are matched first by referenced message ids and then by Gmail thread fallback.
- Matched replies create `InboundReply` records and increment `RecipientJob.replyCount`.
- Touched run counts are resynced.

The cron route also calls `syncConnectedSenderReplies()` after campaign processing.

### Threaded follow-ups

Apply `20261225150000_threaded_sequence_follow_ups`, `20261226140000_automatic_follow_ups` and `20261227010000_follow_up_clock` in order. Deploy the updated worker and app together after migration. The clock migration adds a nullable pair of columns to `SequenceFollowUp` and a constraint that requires both values together. No backfill or new cron is required. Existing manual plans and sent rows stay intact. No previous audience is enrolled retroactively.

1. **Choose a template.** The optional Message picker uses the same saved templates as the original. The server checks ownership and Gmail read access and saves a copy of the reply body and format. The original subject is retained. Missing merge fields skip the affected reply.
2. **Set the delay.** In Timing, turn on the follow-up and use **−** or **+** to choose 1 to 10 days (default 3). Leave **Original time** selected or choose a time with seconds and AM/PM. **Now** fills in the current time in the displayed zone. **OK** applies it, **Clear** restores the elapsed delay and Escape discards unconfirmed edits. Review shows the template and timing. Switching off the follow-up omits all follow-up fields.
3. **Dispatch.** Confirming an original Gmail message and recording its recipient deadline happen in one transaction. Each run has one plan and each normalized recipient address can have only one delivery in that run. Only confirmed originals are eligible, including the successful portion of a failed run. Invalid, suppressed, replied and uncertain originals are excluded. Paused runs cannot dispatch.
4. **Check the conversation.** Sendloom reads the original Gmail thread, looking up the thread ID from the original message for older sends. Only a single matching sent message with the expected sender, recipient and RFC Message-ID qualifies. Another message, including an archived reply or draft, blocks sending. If the lookup fails, Sendloom never falls back to a fresh email. The reply uses the original subject, Gmail thread ID, In-Reply-To and References headers. A reply arriving between the last check and Gmail accepting the send can still cross in transit.
5. **Track.** Follow-ups share Gmail pacing and rolling capacity with original sends. Successful follow-ups get separate ledger entries. Explicit rate limits defer delivery. Interrupted or ambiguous submissions become unconfirmed and are never automatically resent. Inspect Gmail Sent before taking any further action.

**How the deadline is calculated**

- The builder submits an optional `followUpSendTime` as `HH:mm:ss` on a 24-hour clock. Immediate sends use the displayed `scheduleTimeZone` (initially the browser zone). Scheduled and recurring sends use the schedule rule’s zone. The server validates and saves this time and zone with the template and each run.
- With a clock, count local calendar dates from each recipient’s confirmed original send. One day after Monday at 4 PM with 9 AM selected means Tuesday at 9 AM. A spring-forward gap shifts the time forward by the size of the gap. A repeated time uses its first occurrence. Replies expire at local midnight starting day 11.
- With no clock, each day is 24 elapsed hours and replies expire after 11 full days. The direct scheduling endpoint still takes an integer `delayDays`. Old automatic delays outside the allowed choices are skipped.
- The worker rechecks the original ledger timestamp before reserving quota. The selected time is the earliest eligible instant. The server enforces `FOLLOW_UP_MIN_DELAY_MINUTES` (default 0) on new plans and defers a chosen time if it falls inside that minimum. Worker wake-ups, pauses and Gmail limits can delay dispatch or cause expiry.

**Background delivery on Vercel**

Preview and production publish a run ID to `sendloom-follow-ups`. Verify the Vercel Queues trigger for `/api/webhooks/follow-up-queue` on the deployment and the project's queue permissions. The callback advances only the due sequence through the existing execution slot and send locks. It processes up to 30 due replies per pass and schedules another check for pending work. Long waits are split into intervals of up to six days. No browser tab or manual delivery control is required.

Run the authenticated `/api/cron/campaigns` regularly or keep `npm run scheduler` active for reconciliation, legacy plans and queue outages. A failed publish is logged after a retry with the same key. Workers share database claims. A lost response after the Gmail submission begins cannot trigger an automatic second send. The sequence card reads delivery status without starting a send.

**Staging check.** Preview sends real mail. Use an isolated database and mailboxes you control. Select a one-day delay, close the tab, reply to one original and archive that thread. Check that only the other recipient receives a same-thread reply. Verify counts, sender capacity and the queue invocation logs. With a shared database, either deployment's workers may claim pending work.

### Tracking

Open tracking:

- `appendTrackingMarkup()` adds a 1x1 pixel URL.
- `/track/open/[token]` verifies the signed token and updates the recipient job to `OPENED`.
- Invalid open tokens return a transparent pixel without mutating state.

Click tracking:

- `/track/click/[token]` verifies the signed token and updates status to `CLICKED`.
- Redirect destinations must resolve to the same origin as `APP_BASE_URL`, preventing open redirects.

### Sequence unsubscribe

Initial sequence emails from both send workers and threaded follow-ups use the same final MIME composer. It adds a visible footer after personalization, outside ordinary link tracking. Saved templates, the self-test route and account notices are unchanged.

- `List-Unsubscribe: <https://your-host/unsubscribe/u1_…>` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` point to the same recipient action as the footer.
- A GET opens a confirmation form to protect against link scanners. The form and browser receipt use a static Sendloom illustration and logo from the same origin with no referrer. Mailbox one-click requests still receive a plain-text response. A POST accepts `confirm=unsubscribe` or the mailbox payload `List-Unsubscribe=One-Click` as URL-encoded or multipart form data. No cookie, account, redirect or JavaScript is required. Malformed tokens and invalid forms return 400.
- The encrypted, authenticated token binds the workspace, normalized address, sequence and message kind. Treat the URL as a bearer secret. Anyone holding a forwarded copy can opt out the original address. Keep tokens out of logs. The link survives sequence deletion while the workspace and key exist. Unexpired legacy links must match their recipient job and use the Unknown source.
- The first confirmed request records the time and attribution on the unique workspace suppression. The same transaction marks matching pending follow-ups across all connected senders as skipped. Retries preserve attribution. New sequences, retries and follow-ups check suppressions before sending. Mail already submitted to Gmail cannot be recalled. No other workspace is affected.
- Apply `20261230140000_sequence_opt_outs` before updating web and worker processes. Existing suppressions stay in force without fabricated timestamps. Keep `TRACKING_SECRET` stable. Set `APP_BASE_URL` to the canonical HTTPS origin with directly reachable POSTs. No new cron is required.
- In Vercel Preview, the composer uses `VERCEL_BRANCH_URL` first and `VERCEL_URL` second. If neither is exposed, use a dedicated HTTPS preview `APP_BASE_URL`. A preview cannot fall back to the Sendloom production domain. External workers must use the same preview configuration and database. In production, Sendloom's apex URL is normalized to `https://www.sendloom.net` for unsubscribe links to avoid a 307 redirect. Other configured hosts are preserved.
- Test with a fresh sequence sent to a controlled address. Check that both the footer and the list header use the same preview URL. Confirming the form or posting the mailbox request creates a real suppression in the connected database. Never paste a recipient token into a PR or support ticket.
- Before rollout, confirm the footer and both headers in a controlled delivered message, then inspect the DKIM signature's signed header list for both header names. Gmail controls signing and presentation. See [Google sender guidelines](https://support.google.com/a/answer/81126) and [RFC 8058](https://www.rfc-editor.org/rfc/rfc8058). Header generation alone cannot ensure a mailbox button or Google approval.
- Review the Terms and Privacy summaries in `src/lib/legal-policies.ts` before merge. The existing production legal notice processor groups both under `2026-12-30-sequence-opt-outs` for one notice per eligible account when enabled. Anti-Abuse stays on its previous release. Honor opt-out requests received outside the link separately.

### Error Classification And Diagnostics

Gmail errors are classified by `src/lib/retry-policy.ts` and `src/lib/gmail-errors.ts`.

Retryable categories include:

- `GMAIL_RATE_LIMITED`
- `GMAIL_TEMPORARY_FAILURE`
- queue/database/reply/tracking transient failures

Reconnect categories include:

- expired/revoked token
- invalid grant
- refresh-token failure
- missing required Gmail send permission

Permanent/rejected categories include true recipient rejections or non-retryable Gmail send rejection.

Provider diagnostics are written to `RecipientJob.metadata` with redaction for token/secret-shaped strings. The system intentionally stores provider status/code/reason/message, retryability, attempt timestamps, and next retry data, but not OAuth tokens or raw message bodies in audit logs.

## 11. Gmail Safety Controls

Sendloom has two separate Gmail protections:

1. Rolling 24-hour daily safety cap.
2. Per-minute per-sender pacing.

They are independent and both are enforced.

### Daily Rolling 24-Hour Cap

| Setting | Value |
| --- | --- |
| Env var | `GMAIL_DAILY_SEND_SAFETY_LIMIT` |
| Default | `450` |
| Scope | Per connected `SenderProfile`; user aggregate is for display |
| Window | Rolling 24 hours from now, not midnight reset |
| Source of truth | `GmailSubmission` plus unmatched historical accepted `SendLedger` evidence |

Before every Gmail call, `reserveSendCapacity()` checks the submission-backed rolling count and atomically reserves one Redis slot. A committed Redis marker remains until a later database snapshot sees its attempt, preventing a concurrent worker from using stale DB data during handoff. If Redis or the quota table is unavailable, reservation fails closed. If no capacity remains, the run is paused with `progressSnapshot.pauseReason = "DAILY_SEND_LIMIT"`, the in-flight recipient stays `PENDING`, and the UI can display an automatic resume time.

This same reservation and durable-record path covers the synchronous campaign processor, BullMQ send worker, and `/api/send` test message. A missing or expired Redis reservation refuses the Gmail POST after an outage, even if an earlier database read allowed it.

`/api/send-window` returns each sender's authoritative window and an informational `user` aggregate that sums their independent limits and remaining slots. Only a sender's own window is used to authorize its Gmail POST.

What counts:

- Every distinct Gmail request attempt with durable evidence: accepted messages, direct recipient rejections, and ambiguous submission timeouts.
- Accepted messages even after a later bounce, complaint, reply, or `Invalid` status change; externally rejected deliveries already accepted by Gmail remain counted.
- A retry that actually makes a new Gmail request gets its own attempt ID and slot.

What does not count:

- Suppressed, queued, or invalid recipients skipped before Gmail submission; local preparation/storage failures before the Gmail POST.
- Explicitly confirmed authorization or rate-limit refusals before submission (401, 429, or classified 403). Other uncertain responses stay chargeable.
- Duplicate processing of one attempt ID; the unique `GmailSubmission.attemptId` and deterministic accepted `SendLedger.id` prevent another charge or confirmed-send row.

The quota card says **quota used**, while Sent and Analysis continue to describe Gmail-accepted messages. For example, 400 accepted + 50 Gmail-rejected submissions + 20 pre-submission invalid/skipped recipients yields 450 quota used, zero remaining, and 400 confirmed sends. `resetAt` is the oldest chargeable attempt time plus 24 hours; it is not a midnight reset. Sendloom cannot read Google's exact internal quota.

**Historical reconciliation and deployment.** Apply `20261219050000_gmail_submission_quota` before deploying code that sends through the new table. Its additive, idempotent accepted-send backfill uses `SendLedger.sentAt`, except `legacy_` rows require an explicit `resolvedAt` or `sentAt` in recipient metadata. It does not re-age rows from mutable `updatedAt`, invent missing attempts, or resend anything. Run `npx tsx scripts/reconcile-gmail-submissions.ts` against an authorized, explicitly selected database for a dry-run count of older rejected/uncertain attempts with an RFC Message-ID, structured Gmail response or uncertain-submission code, and an original attempt time. After review, run with `--apply`; reruns skip duplicates. `--rollback` removes only this tool's reconciliation rows after they leave the active 24-hour window. The schema's guarded rollback SQL only permits dropping the new table before live attempts exist. Once live attempts exist, keep the table during code rollback so its quota evidence is not lost. Never point these commands at production without authorization and a backup.

**Limitations and troubleshooting.** Older generic rejections with no request ID or trustworthy attempt timestamp cannot be reconstructed safely and are deliberately excluded. The same applies to legacy accepted rows with neither a reliable original send time nor sender attribution. A temporarily unavailable Redis or quota table pauses sends; restore the dependency and inspect `/api/send-window` rather than clearing evidence or manually changing recipient statuses. An uncertain attempt may consume a conservative slot until its original timestamp ages out. Gmail may enforce a different internal quota.

If either send ledger table is missing during partial deployment, the code reports quota tracking unavailable rather than silently over-sending.

### Per-Minute Gmail Pacing

| Setting | Value |
| --- | --- |
| Env var | `GMAIL_SENDS_PER_MINUTE` |
| Default | `3` |
| Scope | Per connected sender (`SenderProfile`) |
| Redis key | `gmail-send-rate:sender:<id>` |
| Concurrency env | `GMAIL_SENDER_CONCURRENCY` |
| Concurrency default | `2` |

The pacing window is an atomic Redis per-minute counter. When the sender window is full:

- Gmail is not called.
- Daily send reservation is released.
- Recipient job stays `PENDING`.
- `retryCount` is not incremented.
- `nextRetryAt` is set to the next send window.
- Metadata includes `blockedBy: "GMAIL_SENDER_PACING"`.
- UI can show the recipient as queued/waiting, not failed/permanent.

Fairness:

- Parallel sequences using the same sender share the sender's minute window.
- Processing groups due runs by sender and splits the sender's capacity across competing runs.
- A sender that fills its window does not block other senders.

Throttle handling:

- Gmail may still return 429, quota, backend, or temporary errors.
- Retryable throttles are retried with backoff or cause a sender-limit pause.
- The documentation must not be read as a guarantee that Gmail errors can never happen.

## 12. Sequence Scheduling

Supported schedule types:

| Schedule Type | Stored Value | Behavior |
| --- | --- | --- |
| Send immediately | `immediate` | Launch queues a run for immediate processing. |
| Schedule once | `once` | Requires future `scheduledFor`; creates one due run. |
| Repeat schedule | `recurring` | Supports daily or weekly schedules, time, timezone, and multiple weekdays for weekly schedules. |

Scheduling implementation:

- `src/lib/schedule.ts` converts local date/time and timezone into UTC run dates.
- Recurring weekly schedules normalize `daysOfWeek`.
- `src/lib/campaign-scheduling.ts` decides whether a scheduled campaign needs a run.
- `queueScheduledRuns()` scans schedulable campaigns and creates due runs under a Redis lock.
- `processPendingCampaignWork()` processes due queued/running runs.

Validation before launch checks:

- Sender ownership and reconnect state.
- Import existence and row count.
- Mapping ownership and missing mapped columns.
- Template subject/body and unmapped variables.
- Unresolved variables per row.
- Invalid, duplicate, suppressed, and unsubscribed recipients.
- Schedule validity and future one-time schedules.
- Attachment metadata, readability, and 10 MB limit.
- System health for database, Redis, app base URL, session secret, cron, and Google OAuth.

Relaunch behavior:

- If a paused run exists, launch resumes it.
- If a one-time schedule is in the past, launch returns `PAST_SCHEDULE_CONFIRMATION_REQUIRED`.
- If the user confirms, the route converts the schedule to immediate and launches.
- Completed sequences can have their schedule edited; new scheduled runs can be created when the latest run is terminal.

Pause/resume:

- Manual pause sets active run and campaign status to `PAUSED`.
- Resume is schedule-aware:
  - immediate queues now
  - one-time uses original future time if still future, otherwise queues now
  - recurring advances to next occurrence instead of sending immediately

Background processing:

- The current code supports serverless-style processing through `after()` callbacks and `/api/cron/campaigns`.
- `npm run scheduler` runs a 60-second local loop for long-running environments.
- `npm run worker` starts BullMQ workers for launch/send/webhook queues.

## 13. Storage System

Sendloom supports two object storage modes:

| Mode | Env | Behavior |
| --- | --- | --- |
| Local | `OBJECT_STORAGE_MODE=local` | Writes under `LOCAL_UPLOAD_DIR`; on Vercel local path resolves under `/tmp`. |
| Cloudflare R2 | `OBJECT_STORAGE_MODE=r2` | Uses S3-compatible Cloudflare endpoint and separate imports/attachments buckets. |

Important functions:

- `buildImportKey(userId, importId, fileName)`
- `buildAttachmentKey(userId, fileName)`
- `uploadObject()`
- `getObjectBuffer()`
- `deleteObject()`
- `assertSafeStorageKey()`

Storage keys are sanitized and scoped. Absolute paths, drive-letter paths, traversal segments, empty path segments, and unsafe local resolved paths are rejected.

R2 buckets:

- Imports bucket: `CLOUDFLARE_R2_IMPORTS_BUCKET`
- Attachments bucket: `CLOUDFLARE_R2_ATTACHMENTS_BUCKET`

Authenticated downloads:

- Attachments are not served directly from R2 by default.
- The app downloads attachment bytes server-side after ownership checks.
- `CLOUDFLARE_R2_PUBLIC_BASE_URL` is optional and only used by `getObjectUrl()`, not as the primary secure download path.

Production recommendation:

- Use R2 for production and Vercel-style deployments because local filesystem storage is ephemeral.
- Keep imports and attachments in separate R2 buckets as required by current env validation.

## 14. Compliance, Eligibility, And Anti-Abuse

This section documents implemented product controls. It is not legal advice.

Eligibility controls:

- Non-admin authenticated users without acceptance timestamps are redirected to `/verify-eligibility`.
- Users must confirm:
  - age 18+
  - Terms of Service acceptance
  - Privacy Policy acceptance
  - Anti-Abuse Policy acceptance
- The verification API writes timestamps and version fields to `User`.
- Users who select "I am not eligible" get `eligibilityBlockedAt` and `eligibilityBlockedReason = "self_reported_underage"`.
- Blocked users cannot sign in/use APIs and are shown access unavailable messaging.

Anti-abuse controls:

- `/abuse` lists prohibited uses, including spam, harassment, contacting minors, deception, phishing, credential theft, malware, hate/threat content, child-safety violations, unlawful scraping, suppression bypass, and Google policy violations.
- `requireApiUser()` blocks restricted or unverified users on protected APIs.
- Admins can restrict/unrestrict accounts with an audit trail.
- Admins can disable specific capabilities: API, imports, templates, launches, and AI enhancement.
- Suppression records are still applied in validation and job creation.

Data minimization and retention signals in code/content:

- The Privacy page states Sendloom does not collect exact date of birth, unnecessary location data, device fingerprints, or behavioral analytics from users who have not completed eligibility verification.
- The Privacy page makes no fixed-time onboarding or account-deletion purge promise; no automated 30-day onboarding purge worker was found in the inspected code.

## 15. Security Controls

### Authentication And Sessions

- Session cookie name: `mergepilot_session`.
- Session token: JWT signed with `SESSION_SECRET`.
- Audience: `sendloom-session`.
- Type claim: `session`.
- Duration: 30 days.
- Cookie: HTTP-only, SameSite Lax, Secure in production.
- DB session timestamps (`sessionIssuedAt`, `sessionExpiresAt`) allow revocation/freshness checks.
- Logout clears the cookie and advances `sessionIssuedAt` to invalidate older JWTs.

### Email OTP Verification

Email/password signup and account password set/change are deferred, two-stage operations. The start endpoint validates the request and bcrypt-hashes the proposed password, but it does not write that hash to PostgreSQL. It creates an expiring Redis challenge and sends a six-digit code through the Sendloom-owned Resend account. Only the matching verify endpoint can atomically claim the challenge and commit the pending operation.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Browser UI
    participant Start as Start route
    participant DB as Prisma and PostgreSQL
    participant OTP as auth-otp and Redis
    participant Mail as Resend
    participant Verify as Verify route
    participant Session as JWT session

    Note over User,Session: Email and password signup
    User->>UI: Submit email, password, confirmation
    UI->>Start: POST /api/auth/signup
    Start->>DB: Reject an existing password or Google account
    Start->>Start: bcrypt-hash proposed password
    Start->>OTP: SET SIGNUP challenge with 10-minute TTL
    Start->>Mail: Send six-digit verification code
    Start-->>UI: Challenge id, masked email, expiry, resend delay
    Note over Start,DB: No User row and no session exist yet
    User->>UI: Enter verification code
    UI->>Verify: POST /api/auth/signup/verify
    Verify->>OTP: Atomically validate and delete challenge
    OTP-->>Verify: Normalized email and pending password hash
    Verify->>DB: Recheck uniqueness and create User
    Verify->>Session: Issue signed session cookie
    Verify-->>UI: Signup complete

    Note over User,Session: Authenticated password set or change
    User->>UI: Submit current password if required and new password
    UI->>Start: POST /api/account/password
    Start->>Session: Require eligible authenticated user
    Start->>Start: Verify current hash and bcrypt-hash proposed password
    Start->>OTP: SET PASSWORD_CHANGE challenge bound to user id
    Start->>Mail: Send six-digit verification code
    Start-->>UI: Challenge id, masked email, expiry, resend delay
    Note over Start,DB: Stored password and current session are unchanged
    User->>UI: Enter verification code
    UI->>Verify: POST /api/account/password/verify
    Verify->>Session: Require the same authenticated user
    Verify->>OTP: Atomically validate purpose and user, then delete
    OTP-->>Verify: Pending new password hash
    Verify->>DB: Update User.passwordHash
    Verify->>Session: Advance sessionIssuedAt and issue fresh cookie
    Verify-->>UI: Password update complete
```

Challenge construction and storage:

- `randomInt(0, 1_000_000)` produces the zero-padded six-digit code; `randomBytes(32)` produces the base64url challenge id.
- Redis stores the normalized email, pending bcrypt hash, purpose, timestamps, counters, and an HMAC-SHA256 digest—not the plaintext OTP. The digest binds `challengeId`, purpose, and code using the server-only `AUTH_OTP_SECRET`.
- Signup challenges carry `purpose = SIGNUP`. Password challenges carry `purpose = PASSWORD_CHANGE` and the authenticated `userId`, preventing cross-purpose and cross-account use.
- The client receives only the opaque challenge id, masked email, seconds until expiry, and seconds until resend.
- The code is compared with `timingSafeEqual`; Redis Lua scripts make failure counting, successful claim/deletion, and resend rotation atomic under concurrent requests.

Lifecycle and failure behavior:

- A challenge has a 10-minute TTL and is one-time use. A successful claim deletes it before the database mutation; replay returns an expired/not-found response.
- Five incorrect submissions exhaust and delete the challenge. Endpoint rate limits are additional defenses and do not replace that hard per-challenge cap.
- Resend requires a 60-second cooldown, rotates the digest, starts a fresh 10-minute validity window, retains the existing failure count, and caps the challenge at five total emails including the first.
- If initial or replacement email delivery fails, the route deletes the challenge. The API never returns or logs the OTP, pending hash, full destination email, provider request body, or provider response message.
- The signup verifier rechecks email uniqueness after claiming the challenge. A race can therefore return `409` without creating a duplicate user.
- A consumed challenge cannot be restored if the subsequent database write fails; the user must restart the relevant flow.
- Email OTP is not required for normal password login, Google login, Gmail sender OAuth, or eligibility confirmation. Those existing paths are unchanged.
- Audit actions distinguish code delivery, failed verification, and completed mutations: `auth.signup_verification_sent`, `auth.signup_verification_failed`, `auth.signup_verified`, `auth.password_verification_sent`, `auth.password_verification_failed`, `auth.password_changed`, and `auth.password_set`. OTP values and pending hashes are never audit metadata.

Implementation map:

- Challenge core: `src/lib/auth-otp.ts`
- Transactional email: `src/lib/auth-email.ts`
- Shared UI: `src/components/otp-code-input.tsx`, `src/components/otp-verification-form.tsx`
- Signup routes: `src/app/api/auth/signup/{route.ts,verify/route.ts,resend/route.ts}`
- Password routes: `src/app/api/account/password/{route.ts,verify/route.ts,resend/route.ts}`
- Coverage: `src/lib/auth-otp.test.ts`, `src/lib/auth-email.test.ts`, both route suites, and signup/account UI source assertions. The feature added 56 focused passing tests and the full branch suite passed 2,422 tests.

### Admin Authority

- Admin status comes from `User.isAdmin`.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD` only bootstrap the first admin through `ensureBootstrapData()`.
- Signup never grants admin based on email.
- Runtime email equality to `ADMIN_EMAIL` does not grant admin.

### API Guards

- `requireApiUser()` requires a valid session and checks:
  - global API disabled
  - capability disabled
  - eligibility blocked
  - restricted account
  - missing eligibility/policy confirmation
- `requireAdminApiUser()` requires a valid admin user and logs denied admin attempts.
- Many service methods use `findFirstOrThrow` with `userId` filters for ownership.

### CSRF

- Middleware enforces CSRF on unsafe same-origin `/api/*` methods except `/api/cron` and `/api/webhooks`.
- Token cookie: `sendloom_csrf`, readable by client, SameSite Lax, Secure in production.
- Header: `x-csrf-token`.
- `CsrfFetchPatch` adds the token to same-origin unsafe fetches.

### Rate Limiting

Redis-backed rate limits protect:

| Area | Key Scope | Limit |
| --- | --- | --- |
| Signup start | IP / HMAC-obscured email | 5/hour / 5 per 15 min |
| Signup verify | IP / challenge | 30 / 10 per 15 min, plus 5 incorrect attempts per challenge |
| Signup resend | IP / challenge / HMAC-obscured email | 10 / 5 / 5 per 15 min, plus 60-second cooldown and 5 emails per challenge |
| Login | IP | 10/min |
| Login | email | 5/min |
| Logout | IP | 30/min |
| Password start | IP / user / HMAC-obscured email | 10 / 5 / 5 per 15 min |
| Password verify | IP / user / challenge | 30 / 15 / 10 per 15 min, plus 5 incorrect attempts per challenge |
| Password resend | IP / user / challenge | 10 / 5 / 5 per 15 min, plus 60-second cooldown and 5 emails per challenge |
| Imports create | user | 10/min |
| Templates write | user | 30/min |
| Template AI enhance | user | 20/min |
| Campaign create/update/delete/validate/pause/resume | user | route-specific 10 to 30/min |
| Campaign launch/retry failed | user | 10/min |
| Retained Finder email search API | user | 60/min |
| Retained domain search API | user | 30/min |
| Retained Hunter key API | user | 10/min |
| Admin user update/delete/search/activity | admin user | route-specific 10 to 120/min |

In production, Redis rate-limit failures throw instead of silently allowing. In development, the code may allow through if Redis is unavailable.

### OAuth State And Google Security

- Google login and Gmail connect both use random state cookies.
- Gmail connect callback requires a signed-in Sendloom user.
- Google login rejects unverified Google emails.
- Google login links a verified Google identity (by stable `sub`) to the existing account with the same verified email, so one account can sign in with password and Google; conflicting identities fail closed.
- Gmail connect prevents a Gmail account from being connected to a different Sendloom user if already owned.

### Secrets And Token Separation

- Session tokens use `SESSION_SECRET`.
- OTP digests and email rate-limit subject keys use `AUTH_OTP_SECRET`, which must be at least 32 bytes.
- Tracking tokens use `TRACKING_SECRET` in production.
- Hunter keys use `HUNTER_KEY_ENCRYPTION_SECRET` in production.
- Cron uses `CRON_SECRET`.
- Resend webhooks use `RESEND_WEBHOOK_SECRET`.

The code intentionally avoids reusing session secrets for OTP, tracking, and Hunter keys in production.

### Upload And Storage Protections

- Import file extension allowlist: CSV/XLS/XLSX.
- Import size limit: 25 MB.
- Attachment size limit: 10 MB.
- Storage key validation rejects traversal and absolute paths.
- Attachment downloads derive safe content types and force download for risky MIME types.

### Security Headers

`next.config.mjs` configures:

- Strict-Transport-Security
- X-Content-Type-Options: `nosniff`
- Referrer-Policy: `strict-origin-when-cross-origin`
- Permissions-Policy disabling camera, microphone, geolocation
- X-Frame-Options: `DENY`
- Content-Security-Policy with self defaults and specific external connect targets

## 16. UI/UX Documentation

### Landing Page

The landing page is a branded marketing page with:

- Animated email path background.
- Landing pointer effects.
- Glass/floating nav that changes on scroll.
- Product story around Imports, Discover, building an outreach list, Sequences, Gmail sending, and tracking.
- The Data chapter pairs a summary with field mappings, Discover results, or outreach selections. These light and dark previews use fictional contacts and identify inferred email addresses. No Hunter setup or Finder marketing appears.
- Desktop scrolling advances the three cards in either direction. Smaller screens stack the previews. With reduced motion or JavaScript disabled, visitors can read all three examples without animation.
- The Sequences chapter (`#workflow`) demonstrates a personalized draft, a Gmail sender, and follow-up timing. Visitors can scroll, choose a step, or play and pause the demo. Preview and Edit draft switch between sample values and template fields. All data is fictional and stays in the browser.
- **Built for deliberate outreach** groups six safeguards into Before launch, During sending and After sending. The section uses local illustrations in `public/img/outreach/` and stacks on small screens. It renders without JavaScript or scroll triggers.
- Theme switcher.

History shows multiple landing iterations, including Three.js marketing, later premium landing redesigns, and a major current landing update around "Cold outreach that feels crafted, not sprayed."

### Navbar And Footer

Marketing/legal navigation:

- `LandingNav` supports desktop links, mobile panel, theme switcher, Login and Try it CTAs.
- Legal pages pass specific nav items for Home, Privacy, Terms, Abuse, Contact.

Footer:

- `MarketingFooter` is a reusable public/legal footer.
- It includes Product, Company, Resources columns.
- It includes badges: 18+ only, Google OAuth, User-owned sender, Safe pacing, Anti-abuse controls.
- Motion is progressive enhancement and respects reduced motion.

### Auth Pages

Auth pages use `AuthPage` with:

- Back-to-home control.
- Animated email path.
- Auth pointer effects.
- Preview video panel.
- Google sign-in button.
- Email/password forms.
- Password visibility controls in form code.
- Legal links.

Email/password signup is now stateful within the signup form. After the start route succeeds, the credentials form is replaced by the shared `OtpVerificationForm`; no account or session exists yet. The verification state shows the masked destination, one accessible numeric input rendered as six visual slots, one-time-code autocomplete, digit-only paste/input handling, resend availability, inline errors, and a route-specific restart action. Google sign-in remains a direct, separate path and does not enter this OTP state.

The Account password card uses the same verification form after current/new password validation. It clears the plaintext password inputs before showing OTP verification. The user can cancel back to the password form; a successful verification refreshes the account overview because only then has the stored password changed.

### Dashboard Sidebar

Full behavior is documented in [§31](#31-navigation-and-shared-page-shell). In summary, the sidebar persists its collapsed state in both a cookie and `localStorage`, swaps the entire nav for admin accounts, and blocks compact touch layouts via `AppMobileGate`.

Operator nav:

- Overview (`/workspace`)
- Discover (`/prospects`)
- Imports (`/imports`)
- Templates (`/templates`)
- Sequences (`/campaigns`)
- Analysis (`/analysis`) — expandable to Summary, Engagement, Sequences, Reliability, Senders, Opt-outs

Sidebar footer (non-admin): theme control, **Account** (`/account`), logout.

Admin nav:

- Overview
- Users
- Analytics
- Operations
- Communications
- Audit & Security

The sidebar retains its theme and logout utilities. Operations and Communications child sections live in workspace tabs.

### Startup Overlay

A readiness-driven boot overlay covers the first paint. It is dismissed from wall-clock time plus an app-ready signal (`setTimeout` + `Date.now()`), never from animation callbacks, so a hidden or throttled tab cannot leave it stuck. A hard maximum-visible ceiling always removes it, and returning to a hidden tab reconciles the stage and dismisses immediately. It never re-mounts a second overlay.

### Shared Page Header

`WorkspacePageHeader` (`src/components/workspace-page-header.tsx`) renders the canonical title / subtitle / actions block. Its layout comes from the Sequences dashboard, so list and dashboard pages stay aligned without page-specific title systems. The Overview and Analysis pages render their own headers because they carry different controls.

### Sequence Detail UI

The sequence detail surface includes setup state, schedule labels, validation blockers, launch controls, pause/resume, retry failed, attachments, recipient activity, replies, and delivery metrics. Recent updates added:

- Past scheduled relaunch confirmation modal.
- Schedule editing for completed/eligible sequences.
- Locking setup while active runs are sending.
- Recipient activity pagination.
- Better action hierarchy and dropdown controls.
- A responsive four-column delivery strip with audience size, successful sends (provider acceptance, not inbox confirmation), skipped/invalid recipients, and needs attention. Percentages use the displayed run’s audience; pending recipients are not included in processed counts. All outcomes use the existing shared recipient classification.

### Light/Dark Theme

Theme support appears across landing, legal pages, dashboard, auth, footer, and loader surfaces through global CSS/theme scripts and `ThemeSwitcher`.

## 17. Environment Variables

| Variable | Required | Purpose | Default | Production Warning |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Yes | Prisma/PostgreSQL pooled/runtime connection. | None | Required for app startup and Prisma. |
| `DATABASE_URL_UNPOOLED` | Recommended/Prisma direct URL | Direct database connection used by Prisma schema `directUrl`. | None | Set for managed Postgres migrations when pooling is used. |
| `REDIS_URL` | Yes | Redis for rate limits, locks, reservations, BullMQ. | None | Production rate limits and pacing depend on Redis. |
| `SESSION_SECRET` | Yes | JWT session signing. | None | Must be high entropy and separate from tracking/Hunter secrets. |
| `AUTH_OTP_SECRET` | Required for email signup/password changes | HMAC-SHA256 key for OTP digests and opaque email rate-limit subjects. | None | Server-only, at least 32 bytes, and distinct from session/tracking/Hunter/report secrets. Without it the OTP start routes return a generic 503. |
| `TRACKING_SECRET` | Required in production | JWT tracking token signing. | Falls back to `SESSION_SECRET` only in dev | Set before sending production tracking links. |
| `MAIL_PROVIDER` | Optional | Outreach provider selector. Current campaign/test-send path is Gmail. | `gmail` | `resend` is not a complete path in `sendEmail()`; auth OTP mail uses Resend independently of this selector. |
| `GOOGLE_CLIENT_ID` | Required for Google login/Gmail | OAuth client id. | None | Configure both login and Gmail connect callbacks. |
| `GOOGLE_CLIENT_SECRET` | Required for Google login/Gmail | OAuth client secret. | None | Enable Gmail API in the Google Cloud project. |
| `OPENAI_API_KEY` | Optional | Template AI enhancement and spam fix. | None | AI endpoint fails with a user error if missing. |
| `HUNTER_KEY_ENCRYPTION_SECRET` | Required in production | Encrypts retained stored Hunter API keys, even while Finder UI is on hold. | Dev fallback to `SESSION_SECRET` derived key | Production env validation still requires this secret; rotation requires planning. |
| `CRON_SECRET` | Required in production | Protects `/api/cron/campaigns`. | Dev can run without it | Production cron route fails closed if missing. |
| `RESEND_API_KEY` | Required for email signup/password changes | Sends Sendloom-owned signup and password-change OTP messages. | None | Independent from connected Gmail senders. Without it the OTP start routes return a generic 503. |
| `RESEND_WEBHOOK_SECRET` | Required for Resend webhooks in production | HMAC verification for `/api/webhooks/resend`. | None | Webhook fails closed in production when missing. |
| `APP_BASE_URL` | Yes | Redirects, OAuth callback base, tracking links. | None | Must be exact deployed origin. |
| `OBJECT_STORAGE_MODE` | Optional | `local` or `r2`. | `local` | Use `r2` for production/serverless. |
| `LOCAL_UPLOAD_DIR` | Optional | Local upload root. | `./uploads` | Local storage is ephemeral on Vercel-style platforms. |
| `CLOUDFLARE_R2_ACCOUNT_ID` | Required when R2 | Cloudflare account id. | None | Required when `OBJECT_STORAGE_MODE=r2`. |
| `CLOUDFLARE_R2_IMPORTS_BUCKET` | Required when R2 | Imports bucket. | None | Keep imports separate from attachments. |
| `CLOUDFLARE_R2_ATTACHMENTS_BUCKET` | Required when R2 | Attachments bucket. | None | Keep attachments separate from imports. |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | Required when R2 | R2 access key id. | None | Server-side only. |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | Required when R2 | R2 secret key. | None | Server-side only. |
| `CLOUDFLARE_R2_PUBLIC_BASE_URL` | Optional | Public URL helper for object keys. | None | Not required for authenticated downloads. |
| `DEFAULT_FROM_EMAIL` | Required for email signup/password changes | Verified Resend sender address for OTP messages. | None | Must be authorized in Resend. Without it the OTP start routes return a generic 503. |
| `DEFAULT_FROM_NAME` | Optional | OTP sender display name and existing sender-metadata fallback. | `Sendloom` for OTP mail | Keep it recognizable to reduce verification-email confusion. |
| `ADMIN_EMAIL` | Optional | Bootstrap admin email. | None | Does not grant admin at request time. |
| `ADMIN_PASSWORD` | Optional | Bootstrap admin password. | None | Required with admin email for seed/upsert path. |
| `GMAIL_DAILY_SEND_SAFETY_LIMIT` | Optional | Rolling 24-hour chargeable Gmail submissions per sender. | `450` | Raising it can exceed Gmail limits. |
| `GMAIL_SENDS_PER_MINUTE` | Optional | Per-minute sends per connected sender. | `3` | Keep conservative. Higher values can mass-fail large sequences. |
| `GMAIL_SENDER_CONCURRENCY` | Optional | Simultaneous Gmail sends in worker. | `2` | Concurrency never bypasses per-minute pacing. |
| `GMAIL_PUBSUB_TOPIC` | For bounce monitoring | Cloud Pub/Sub topic the Gmail mailbox watch publishes to. | None | Without it, mailbox watches cannot be registered and bounce detection falls back to bounded polling. |
| `GMAIL_PUBSUB_VERIFICATION_TOKEN` | One of this or the audience | Shared secret appended to the push endpoint URL (`?token=…`). | None | The webhook rejects every request unless this or `GMAIL_PUBSUB_AUDIENCE` is configured. |
| `GMAIL_PUBSUB_AUDIENCE` | One of this or the token | Expected audience of the Pub/Sub OIDC push token, usually the webhook URL. | None | Preferred over the shared-secret form where OIDC push is available. |
| `GMAIL_PUBSUB_SERVICE_ACCOUNT` | Optional | Service-account email the OIDC push token must carry. | None | Tightens webhook acceptance to one publisher identity. |
| `REPORT_PSEUDONYM_SECRET` | Required in production | HMAC key for the anonymous incident-reporter pseudonym. | Falls back to `SESSION_SECRET` in development | Server-only. Never prefix with `NEXT_PUBLIC_`. Rotating it breaks continuity of existing pseudonyms. |
| `REPORT_IDENTITY_ENCRYPTION_KEY` | Required in production | AES-256-GCM key for the reversible internal reporter reference. | Falls back to `SESSION_SECRET` in development | Server-only. Use a 32-byte random value. Rotating it makes existing encrypted references unreadable. |
| `PROSPECT_EXPORT_MAX_ROWS` | Optional | Maximum rows in one prospect export. | `5000` | Exceeding it returns a forbidden error rather than a partial file. |

Discover and prospect-graph variables (`PROSPECT_GRAPH_ENABLED`, `GRAPHQL_GRAPHIQL_ENABLED`, `LOCAL_PROSPECT_MAX_RESULTS`, the `DISCOVER_*` family, the `PROSPECT_AI_*` family, `PROSPECT_EMAIL_*`, `WEB_SEARCH_PROVIDER`, `SERPER_API_KEY`, `BRAVE_SEARCH_API_KEY`, `APIFY_API_TOKEN`, `APIFY_PROSPECT_ACTOR_ID`) are documented with their defaults in [§23](#23-prospect-graph-backend-local-graphql-prototype) and in the README environment tables. `.env.example` at the repository root is the authoritative starting point; it contains placeholders only.

`GMAIL_USER` and `GMAIL_APP_PASSWORD` still appear in `.env.example` but are not read anywhere in the current source. Gmail sending uses OAuth exclusively.

## 18. Local Development

Prerequisites:

- Node.js 22.x (`.nvmrc` contains `22`; `package.json` requires Node `22.x` and npm `>=10.0.0`).
- PostgreSQL.
- Redis.
- Google OAuth credentials for Google login/Gmail sending.
- `AUTH_OTP_SECRET`, a Resend API key, and a verified `DEFAULT_FROM_EMAIL` to exercise email/password signup and account password changes.
- Optional OpenAI credentials. A Hunter user key is needed only to exercise the retained legacy API directly; it is not part of the normal local workflow.

Install and run:

```bash
npm install
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Useful scripts:

| Script | Command | Purpose |
| --- | --- | --- |
| Dev server | `npm run dev` | Start Next.js dev server. |
| Build | `npm run build` | Runs `prisma migrate deploy`, `prisma generate`, and `next build`. |
| Start | `npm run start` | Start production Next.js server. |
| Prisma generate | `npm run prisma:generate` | Generate Prisma client. |
| Prisma migrate | `npm run prisma:migrate` | Run development migrations. |
| Worker | `npm run worker` | Start BullMQ workers. |
| Scheduler | `npm run scheduler` | Run campaign/reply scheduler loop every 60 seconds. |
| Tests | `npm test` | Run Vitest once. |
| Test watch | `npm run test:watch` | Run Vitest watch mode. |

Development notes:

- The app can process campaign work inline during launches/status refreshes.
- A separate worker/scheduler is useful for long-running local testing. The standalone scheduler also runs automatic sequence bounce monitoring after send work, in its own error guard.
- Local uploads default to `./uploads`.
- Copy `.env.example` to `.env` and fill it in. Never commit `.env` files or real secrets.

> **Warning:** `npm run build` runs `prisma migrate deploy` before compiling, so it applies migrations to whatever `DATABASE_URL` points at. Use `npx next build` when you only want to verify that the app compiles.

## 19. Deployment Notes

Hosting assumptions:

- The codebase is compatible with Vercel-style serverless deployment and long-running Node deployment patterns.
- `npm run build` deploys migrations before build through `prisma migrate deploy`.
- No `vercel.json` is present in the current repository, so cron scheduling must be configured in the host dashboard or with an external cron service.

Deployment order:

1. Provision PostgreSQL.
2. Provision Redis.
3. Configure environment variables, including a distinct `AUTH_OTP_SECRET` of at least 32 bytes.
4. Configure Resend and verify the domain/address used by `DEFAULT_FROM_EMAIL`; confirm both signup and password-change messages arrive.
5. Configure Cloudflare R2 if using production object storage.
6. Configure Google OAuth callbacks:
   - `<APP_BASE_URL>/api/auth/google/login/callback`
   - `<APP_BASE_URL>/api/auth/google/callback`
7. Enable Gmail API for the Google Cloud project.
8. Deploy migrations.
9. Deploy app.
10. Configure cron/external scheduler to call `/api/cron/campaigns` with `CRON_SECRET`.
11. Create/bootstrap admin with `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then verify `User.isAdmin`.

Cron:

- Call `GET` or `POST /api/cron/campaigns`.
- Send either `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret: <CRON_SECRET>`.
- The route advances scheduled campaigns, processes recipient jobs, auto-resumes safety pauses, and syncs replies.

R2:

- Set `OBJECT_STORAGE_MODE=r2`.
- Create imports and attachments buckets.
- Use an R2 API token with object read/write permissions for both buckets.
- Do not rely on local uploads in production serverless deployments.

Secrets rotation:

- Rotate `SESSION_SECRET` carefully because it invalidates sessions.
- Rotate `AUTH_OTP_SECRET` to invalidate every pending OTP challenge; no database re-encryption is required because challenges expire in Redis.
- Rotate `TRACKING_SECRET` carefully because old email tracking/unsubscribe links become invalid.
- Rotate `HUNTER_KEY_ENCRYPTION_SECRET` only with a plan to re-encrypt or invalidate stored Hunter keys.
- Rotate Google OAuth client secret in both app environment and Google Cloud console.

## 20. Operational Runbook

| Issue | Symptom | Likely Cause | Where To Inspect | Safe Remediation |
| --- | --- | --- | --- | --- |
| Sequence stuck queued | Run stays `QUEUED`; no recipient progress. | Cron not running, Redis lock stuck briefly, scheduled time not due, sender disconnected, import not processed. | `/admin/operations`, `/api/cron/campaigns` response, `CampaignRun.scheduledFor`, `SenderProfile.oauthRefreshToken`. | Trigger cron manually with secret, verify Redis, reconnect sender, confirm schedule is due. |
| Gmail daily cap reached | Sequence shows paused by Gmail safety limit. | Rolling 24-hour `GmailSubmission` chargeable count plus unmatched historical accepted evidence reached `GMAIL_DAILY_SEND_SAFETY_LIMIT`. | `/api/send-window`, `CampaignRun.progressSnapshot.pauseReason`, `GmailSubmission`. | Wait for `pauseResumesAt`; do not manually mark recipients failed. Lower send volume or use another sender. |
| Per-minute pacing waits | Recipient activity says queued/waiting for send window. | `GMAIL_SENDS_PER_MINUTE` window is full for that sender. | `RecipientJob.nextRetryAt`, metadata `blockedBy`, Redis key `gmail-send-rate:sender:<id>`. | Wait. Pacing is not failure. Increase env only after testing mailbox tolerance. |
| Gmail rate limit despite pacing | Run pauses or recipients retry with Gmail rate-limit metadata. | Gmail returned throttle/quota/temporary error anyway. | `RecipientJob.metadata.lastInternalError`, logs `[campaign-send] Gmail send failed`. | Let backoff/auto-resume run. Consider lower `GMAIL_SENDS_PER_MINUTE`. |
| Sender disconnected | Launch fails or queued jobs fail with reconnect message. | Google refresh token revoked/expired or missing scopes. | `SenderProfile.oauthRefreshToken`, `lastError`, user-facing Gmail reconnect errors. | User reconnects Gmail through `/api/auth/google/connect`. |
| Redis down | OTP start/verify/resend fails; rate limits fail in production; scheduler locks/reservations fail. | Redis outage or bad `REDIS_URL`. | `/admin/operations`, generic auth error plus server log prefix `[auth-otp]`, Redis provider status. | Restore Redis. Pending verification cannot safely fall back to process memory or PostgreSQL. |
| Discover Redis result miss/outage | Discover result-cache events show misses or Redis errors, but durable people still return. First-time concurrent requests may lose coalescing while Redis is unavailable. | Result key expired/flushed, malformed cached JSON, network timeout, or Redis outage. | `DISCOVER_REDIS_MISS`, `DISCOVER_DATABASE_HIT`/`ZERO`, Postgres durable batch/person counts, Redis provider status. | Restore Redis for acceleration. Do not rebuild public people or call Apify merely to warm Redis; Postgres fallback is the correctness path and repopulates result payloads when Redis recovers. |
| Discover unexpectedly calls Apify | A normal search records provider discovery despite expected reusable data. | Permanent Postgres lookup returned zero because canonical identity or strict non-exact role/location evidence did not match; migration may not have run. Redis alone is never sufficient evidence. | `DISCOVER_DATABASE_ZERO`, canonical company key/domain/LinkedIn slug, normalized intent, durable batch membership, migration status. | Verify `20260920173000_discover_durable_public_knowledge` ran, compare strong identity and normalized intent, and inspect aggregate diagnostics. Never weaken tenant isolation or merge conflicting domains. |
| Verification code never arrives | Signup/password form stays at OTP entry, while resend may also fail. | Missing/invalid `RESEND_API_KEY`, unverified `DEFAULT_FROM_EMAIL`, provider rejection, or recipient filtering. | Resend delivery dashboard and safe `[auth-email]` server logs; never log the code or full provider response. | Correct Resend credentials/sender verification, then restart the flow. A delivery failure deletes the challenge. |
| Verification code rejected or expired | Verify returns incorrect, exhausted, or expired copy. | Wrong code, old code after resend, 10-minute TTL elapsed, five failed attempts, wrong purpose/user, or already-consumed challenge. | Route status (`400`, `410`, or `429`), Redis challenge existence/TTL, audit action without OTP contents. | Use the newest code; resend after cooldown when allowed, otherwise restart. Never recover or reveal the stored digest. |
| R2 upload failure | Import or attachment upload fails. | Missing R2 env, bad bucket/token, storage outage. | `/admin/operations`, storage env vars, R2 dashboard, route response. | Fix R2 credentials/buckets; retry upload. Local mode can be used only where filesystem persistence is acceptable. |
| Cron not running | Scheduled sequences do not start; replies not syncing. | External cron/Vercel cron not configured or wrong secret. | `/admin/operations` cron check, host cron logs, `/api/cron/campaigns` status. | Configure cron with correct `CRON_SECRET`; test GET/POST manually. |
| OpenAI unavailable | AI enhance/fix-spam returns error. | Missing/invalid `OPENAI_API_KEY` or API outage. | `/api/templates/enhance` response, logs. | Save template manually; retry later; verify key. |
| Retained Hunter API unavailable | A direct call to a legacy lookup API returns an error; the Discover UI is unaffected by this old API path. | Missing key, invalid key, Hunter 429/5xx, malformed domain. | `/api/email-finder` or `/api/domain-search` response and server logs. | For approved legacy maintenance, verify the stored key, rate limit, and normalized domain. Do not direct normal users to the dormant Finder UI. |
| Admin restriction issue | User cannot call APIs or launch sequences. | Admin toggled restriction/capability or `restrictedAt` set. | `/admin/users`, `/admin/users?status=restricted`, `User` flags, `AuditLog`. | Admin unrestricts or re-enables specific capability. |
| Eligibility gate issue | User loops to `/verify-eligibility` or API returns forbidden. | Missing acceptance timestamps, self-reported ineligible, or restricted. | `User` compliance fields, `/api/auth/eligibility-status`, audit logs. | If eligible, complete gate; if incorrectly restricted, admin reviews and unrestricts. Blocked under-18 self-report should not be bypassed casually. |
| Tracking not updating | Open signals or signed click events do not appear. | Email client blocks images, token expired/invalid, tracking secret rotated, click target rejected. Ordinary sequence links are not automatically tracked. | Tracking route logs, `RecipientJob.status`, `TRACKING_SECRET`, recipient email client behavior. | Do not rely on tracking as definitive; verify secret rotation impact. |
| Replies not syncing | Reply count remains zero. | Gmail readonly scope missing/revoked, sync interval, Gmail API issue, reply lacks reference headers/thread match. | `SenderProfile.lastReplySyncAt`, `lastReplySyncError`, `InboundReply`, cron response `replySync`. | Reconnect sender with readonly scope, run cron, inspect sync error. |
| Retry failed unavailable | Retry button returns no failures/run active/sender disconnected. | Latest run active/paused, no eligible failed jobs, sender disconnected, daily cap active. | `/api/campaigns/[id]/retry-failed` response, latest `CampaignRun`, `RecipientJob.metadata`. | Wait for active run, resume paused sequence, reconnect sender, or wait for daily cap reset. |
| Validation blocks launch | Launch returns 409 with validation report. | Missing sender/import/mapping/template/schedule/storage/system config. | Validation UI, `validationSnapshot`, `/api/campaigns/[id]/validate`. | Fix primary blocker and revalidate. |
| Attachment download 404 | User cannot preview/download attachment. | Wrong owner, missing object, unsafe key, attachment index changed. | Campaign `templateSnapshot.attachments`, storage bucket, route response. | Re-upload attachment through sequence setup. |
| Analysis page shows a different range than requested | The date range snaps back to the last 7 days. | Only the 7-day and 30-day presets are queryable; anything else normalizes. | `normalizeAnalysisDateRange` in `src/lib/analysis.ts`, the `from`/`to` query parameters. | Use one of the two presets. This is intended behavior, not a failure. |
| Analysis shows fewer sequences than expected | A sequence is missing from a ranked list or template comparison. | Rankings require at least 20 confirmed sends in the period. | `ANALYSIS_MIN_RANKING_SENDS`, the sequence's confirmed sends in `SendLedger`. | None needed. Low-volume sequences are excluded to avoid misleading rates. |
| Analysis fails to load | The workspace shows "Analysis couldn't load." with a retry button. | Aggregation error or an interrupted request. | `[analysis] Failed to aggregate page.` in server logs, `GET /api/analysis/[page]` response. | Retry from the inline button. Investigate the logged aggregation error; the endpoint never returns internals to the browser. |
| Bounce check reports a Gmail failure | **Check bounces** returns "Couldn't check bounces. Please try again." | Transient Gmail outage, rate limit, or stale authorization for that sender. | `POST /api/campaigns/[id]/sync-bounces` response code, `SenderProfile.oauthRefreshToken`, `bounceLastSyncedAt`. | Retry later, or reconnect Gmail if the response code is `SENDER_DISCONNECTED`. The check never sends email and is safe to repeat. |
| Automatic bounce monitoring appears idle | A sequence's invalid recipients are not being reclassified. | The run is not `RUNNING` or recently completed, the per-run cadence has not elapsed, or the completion checks are already consumed. | `CampaignRun.progressSnapshot.bounceMonitor`, cron response `bounceMonitor`. | Use the manual **Check bounces** button. Automatic checks stop by design once a run has been completed for more than 24 hours. |
| Sender cannot be removed | `/account` refuses removal with a 409. | It is the user's only connected sender, or active/scheduled sequences reference it. | `SenderProfile` count for the user, `Campaign.status` and run statuses for that sender. | Connect another Gmail account first, or pause/repoint the referencing sequences. Both checks are enforced server-side regardless of the button state. |
| Attachment appears reused unexpectedly | Two sequences point at the same stored object. | Intended: attachments are deduplicated per user by content hash. | `AttachmentAsset` row, campaign `templateSnapshot.attachments[].assetId`. | No action. Display name and content type are preserved per upload, so recipients see what was uploaded. |

## 21. Known Limitations

- No formal `V2` git tag exists. Current V2/current history is inferred from commits after `V1.2`.
- Gmail can still throttle, reject, or delay messages even with daily caps and per-minute pacing.
- Sendloom cannot guarantee deliverability, inbox placement, opens, clicks, or replies.
- Reply sync depends on Gmail access, Gmail API availability, message headers, and thread matching.
- Open tracking depends on the recipient's email client loading images.
- Click tracking depends on links being generated through same-origin tracking URLs; current code mainly shows the route and token support.
- Finder is on hold in the normal UI. Its authenticated APIs remain callable, and any direct legacy use still depends on a saved user Hunter key and Hunter's limits/data; the UI hold itself is not an API disablement.
- Suppression backend exists, but the operator suppression UI is hidden and `/suppressions` redirects to `/workspace`.
- Public legal pages avoid a fixed onboarding purge promise because no automated 30-day cleanup worker was found in the current code.
- Old historical audit logs may not include newer actor/category/severity/IP/user-agent fields.
- Local filesystem uploads are not suitable for durable production storage on ephemeral hosts.
- The app workspace is intentionally blocked on compact touch/mobile layouts.
- `MAIL_PROVIDER` includes `resend`, and a Resend webhook exists, but current campaign/test `sendEmail()` throws for `MAIL_PROVIDER=resend`; Gmail is the active outreach path. The separate auth-email helper does use Resend for OTP delivery.
- Email OTP protects email/password signup and account password set/change only. It is not login MFA, TOTP, recovery-code support, or a forgot-password flow.
- Pending OTP operations depend on Redis and Resend availability. Challenges are intentionally ephemeral and a successfully claimed challenge cannot be replayed if the following database mutation fails.
- `RateLimitWindow` remains in the schema, while active rate limiting uses Redis.
- Admin activity logs sanitize metadata, but audit completeness begins only when events were actually recorded by the code at that time.
- Analysis supports only 7-day and 30-day presets. There is no custom range and no 90-day option; anything else normalizes to the last 7 days.
- Analysis is computed in UTC from stored data. It is not real-time: sender capacity is a current rolling value, but every other number reflects what has already been persisted.
- Analysis "Sent" counts confirmed sends, "Opened" counts tracked opens, and "Replied" counts matched replies. None of the three proves inbox delivery, human reading, or complete reply capture.
- Analysis click metrics only appear when at least one click was recorded in the period; otherwise the click series is suppressed rather than shown as zero.
- Analysis export is generated in the browser from the payload already on screen. There is no server-side export endpoint and no cross-page or multi-range export.
- Automatic bounce monitoring is bounded per tick (at most 3 sequences, ~25 s budget) and stops for runs completed more than 24 hours ago; the manual button owns those.
- Attachment deduplication is scoped per user. Identical files uploaded by different users are stored separately, by design.
- Removing a sender that historical sequences reference detaches and revokes it rather than deleting the row, because the campaign foreign key is `Restrict`.
- The account page shows no display name because `User` has no name column; it is surfaced as null rather than invented.

## 22. Roadmap / Future Improvements

Grounded future work that is not currently claimed as done:

- Add a stronger audit-log export and retention UI for admins.
- Re-introduce a polished suppression/unsubscribe management workspace if compliance workflows need an operator-facing surface.
- Extend Analysis beyond the 7/30-day presets (custom ranges, longer periods) and add recipient-domain performance, which the current six tabs do not cover.
- Add a server-side Analysis export so exports are not limited to the payload already rendered in the browser.
- Add sender reputation guidance and pre-launch capacity recommendations based on historical Gmail throttling.
- Add better retry controls, including retry-by-failure-category and retry preview before action.
- Add team/workspace support if multi-seat collaboration becomes a goal.
- Define and implement an onboarding-record cleanup schedule before publishing any fixed purge timeframe.
- Add R2 object lifecycle policies and admin storage diagnostics.
- Add production smoke tests for cron, Gmail OAuth, R2, Redis, and database after deployment.
- Add legal review and counsel-approved policy text before relying on policy pages in regulated contexts.
- Add SOC 2/security readiness work: access reviews, secret rotation playbooks, backup/restore drills, incident response, logging retention, and vendor inventory.

## 23. Prospect Graph Backend (Local GraphQL Prototype)

> **Phase status: feature-flagged, disabled by default (and in production).**
> The surface is now split into a Search History list at `/prospects` and a
> per-search detail workspace at `/prospects/[searchId]` (see 23.8). It supports
> reviewing results, editing the company email format, adding people to an
> import, and exporting to XLSX. It still creates no sequences and sends no
> outreach automatically. It is exercised through the dashboard, GraphiQL,
> Vitest, and a local CLI script. Environment variables are listed in the
> [README](../README.md#discover-and-prospect-graph).

### 23.1 Purpose

Given a company name, job titles, and locations, the backend discovers
professional profiles and exposes them as a graph:

```text
Company → Position category → People (with an inferred, never verified, business email)
```

GraphQL is the Sendloom backend API layer; it **calls** Apify and OpenAI rather
than replacing them. The `/prospects` frontend consumes it for local review and
company graph cleanup (see 23.8).

### 23.2 Pipeline

`createProspectSearch` → resolve the domain-first company identity → normalize
role/location intent → read a sanitized exact-intent Redis payload → on miss,
query permanent `DiscoverPublicPerson`/provider-batch knowledge → reuse exact
provider intent directly or apply strict role/location guards to non-exact
company-pool candidates → materialize up to 10 matches. Any Postgres result
(including 1–9 people) returns immediately and is cached in Redis; Apify is not
used to top it up. Only a Redis miss plus **zero** compatible permanent people
automatically runs Apify once, durably ingests the returned public people and
provider provenance, advances the Redis company version, and materializes the
requesting user's private allocation. A zero-result provider run becomes
`NO_RESULTS` without a retry loop. Email-format discovery remains an independent
company-scoped lifecycle.
Ownership/not-found errors throw;
provider/AI failures are persisted as a structured `FAILED` search (with
`errorCode`) rather than crashing the request. A timeout bounds the synchronous
run.

### 23.2.2 Add 10 more (search expansion)

`addMoreDiscoverPeople(searchId, idempotencyKey)` explicitly extends an existing
**READY** or **NO_RESULTS** search with up to `DISCOVER_EXPANSION_BATCH_SIZE` (10)
**new unique** people.
`DiscoverExpansionService` runs the workflow (the resolver stays thin): load +
own the search → confirm READY/NO_RESULTS with canonical company/roles/locations → create an
idempotent `DiscoverSearchExpansion` record → check people capacity → read Redis/permanent Postgres → exclude people
already granted to this search. If any unused DB people exist, return up to the
batch size and end the action—even when only one or four remain. Only when the
unused durable count is zero may Add More fetch one Apify continuation page,
dedupe against all permanent people and this user's grants, persist net-new
people/provenance, invalidate Redis by company-version bump, and allocate them.
Order, idempotency, and concurrency guarantees:

- **No new history row.** It extends the selected search; existing people,
  selections, and pagination (10/page) are untouched — new people land on later
  pages.
- **Quota.** Add More shares the rolling people allowance. Only new people
  actually granted consume capacity, including partial batches; zero-result
  attempts consume none. Retries reuse the expansion id and never charge the
  same grant twice. The internal/unlimited exemption is unchanged.
- **Provider continuation.** Normal search is also a provider entry point, but
  only after true permanent-DB zero. Add More resumes the durable
  `DiscoverProviderBatch.providerNextPage` (or page 1 without prior provenance)
  only after unused DB zero and fetches at most one page per action. It never
  loops to force 10 results. A duplicate-only page returns “No more people were
  found.”
- **Identity / dedupe.** Stable identity is the normalized provider profile id,
  then the normalized LinkedIn URL (never the name), enforced server-side by the
  `ProspectPerson (userId, sourceProfileId)` unique key.
- **Concurrency.** A per-search lock (`discover:expansion:{searchId}`) allows one
  active expansion per search. A short Redis distributed provider lock
  coalesces identical unseen intents for both normal search and Add More; after
  acquiring it, the service rechecks Redis/Postgres. Lock/Redis failure is not a
  permanent correctness dependency.
- **Exhaustion.** When the provider confirms no further pages/unique results,
  `providerExhausted` is persisted; the search reports `exhausted: true` and the
  UI hides Add 10 more. New people use the existing role classification and the
  company-level email format (no email-format AI re-run); emails stay inferred.

### 23.2.1 Email-format discovery (GPT-5.5 web search)

The primary email-format discovery path is **AI web search**. When
`PROSPECT_EMAIL_DISCOVERY_PROVIDER=openai_web_search` (default),
`PROSPECT_EMAIL_FORMAT_WEB_SEARCH_ENABLED=true`, `PROSPECT_AI_ENABLED=true`, and
`OPENAI_API_KEY` is set, `OpenAIEmailFormatDiscoveryService` calls **GPT-5.5 via
the OpenAI Responses API with the built-in `web_search` tool** (model overridable
with `PROSPECT_AI_MODEL`; defaults to `gpt-5.5`). The request sets
`tool_choice: "required"`, and diagnostics verify that a `web_search_call`
output item actually occurred. Ambiguous stored/source-URL
claims may instead use the compact structured resolver. Neither path uses Chat
Completions, and no Serper/Brave/Google CSE is added to the primary path.

The pipeline is deterministic first. Existing/public-source evidence is reduced
to structured claims (company, website domain, claimed email domain, supported
normalized pattern, percentage, one example when available, source URL, and
label), deduplicated, and ranked in normal TypeScript. Clear consensus, a strong
dominant source, or a matching example is resolved without an AI call. Raw HTML,
page boilerplate, navigation, employee lists, and previously generated prose are
never included in the resolver payload.

AI is used only when structured evidence is unavailable or genuinely ambiguous.
The web-search response and ambiguity resolver both use strict JSON schemas with
supported pattern enums, confidence enums, source counts, and a decision code;
they do not request or store a `reasonSummary`, narrative, quote, rationale, or
chain-of-thought. Resolver input is capped at five unique structured sources,
web-search output is capped at 1,600 tokens (enough for the evidence schema
without truncating JSON), and ambiguity-resolution output at 300 tokens. Invalid
structured output receives at most one JSON-only correction
attempt using the same compact payload; transport failures are not retried as
validation failures. Provider/configuration/auth/rate-limit/network/response/
parser outcomes remain typed and are never collapsed into an empty object.

`validateDiscoveryResult` rejects unsupported patterns, personal/aggregator
domains (gmail, yahoo, outlook, icloud, rocketreach.co, hunter.io, linkedin.com,
…), extra narrative fields, and any selection absent from its source claims.
Conflicting evidence lowers confidence. Website and employee email domains stay
separate, so Applied Materials can resolve to website `appliedmaterials.com`,
email domain `amat.com`, and pattern `first_last`. Inferred addresses are never
marked verified.

High-confidence structured results are cached for 30 days using normalized
company/domain identity plus a discovery version. Browser refreshes, navigation,
people selection, export, and Imports reuse the stored result. Explicit **Refresh
with AI** is coalesced per company and reuses fresh stored source claims when
available; stale/missing evidence may run one new web search. Safe logs include
only operation, model, actual token counts when supplied by the SDK, source count,
cache hit/miss, whether AI ran, and decision code — never prompts, source-page
content, private people data, generated email lists, or credentials. Per-user
hour/day limits remain (`PROSPECT_EMAIL_FORMAT_AI_HOURLY_LIMIT` /
`PROSPECT_EMAIL_FORMAT_AI_DAILY_LIMIT`, default 5/20).

People-search storage and email-format caching are independent. Durable shared
people may be reused without Apify, but a missing, stale, or
transiently-failed format still runs format discovery before user records are
materialized. `FOUND` is cached for 30 days, genuine `NO_EVIDENCE` for one day,
and configuration/auth/rate-limit/network/provider/parser failures are not
reusable negative cache hits. Retrying format discovery neither starts Apify nor
consumes another Discover quota slot.

**Fallbacks.** Pasting a specific public **source URL** routes to the deterministic
`EmailFormatDiscoveryService` parser (no web search runs); a **manual override**
sets the format by hand; and the legacy `WEB_SEARCH_PROVIDER=serper|brave`
scraper can still supply evidence if configured. The legacy/source-URL fetcher is
conservative: only `http`/`https`, no localhost, loopback, private/metadata IPs,
credentials, cookies, JavaScript, browser automation, or Google HTML scraping;
redirects are capped, responses time out after ~9 seconds, and only small
text/HTML responses are parsed. If AI discovery is unavailable (no key or the
flag is off), the UI surfaces a clear message and the manual/source-URL paths
still work.

**Canonical ownership and regeneration.** The authoritative employee email
domain/pattern belongs to the user's canonical company (`ProspectCompany`), not
to an individual role search. `canonicalKey` prefers the normalized resolved
domain and falls back to normalized identity only while no domain is known, so
Walmart / Walmart Inc. searches on `walmart.com` share one format while similar
names on different domains stay isolated. Update precedence is manual correction
→ trusted parsed source → AI/public evidence → existing valid format → unresolved;
null, stale shared-cache, and lower-confidence role-search snapshots cannot erase
a valid company format. Source, manual, and AI mutations regenerate all eligible
people for that canonical company and the detail UI refetches the company plus
the active role page immediately.

AI resolves a company format at most once when genuinely needed. Individual
addresses are generated deterministically from structured first/last name,
supported pattern, and current company domain; no per-person AI call occurs.
GraphQL people reads, export, and Add to Imports use this same derivation, so a
stale persisted `UNAVAILABLE` value cannot outrank a currently valid company
format. Verified/non-pattern-source addresses and invalid, suppressed,
unsubscribed, or hard-bounced candidates are preserved. The shared cross-user
cache is intentionally not rewritten by a private correction; materialization
always overlays the user's canonical company format, which makes stale cache
snapshots harmless. Migration `20260704200000_canonical_company_email_format`
repairs true same-user/same-domain duplicate companies by repointing searches and
people before removing duplicate company/position rows; it never deletes people
or searches and does not merge different domains.

**Failed / empty discovery must never poison the company (freshness invariant).**
A `Find with AI`, `Use source URL`, or initial-search email-format resolution
that finds no usable evidence must NOT look like a completed result.
`applyCanonicalCompanyEmailFormat` is the single choke point for all three write
paths, and it only advances `emailFormatDiscoveredAt` (the "last checked"
freshness marker) when the *resolved* format is genuinely usable
(`hasUsableCompanyEmailFormat`). An empty result therefore: preserves any
existing valid format, leaves `emailFormatDiscoveredAt` untouched (null for a
never-resolved company, so the UI never shows a bogus "last checked" date on an
`Unavailable` format), never blocks a later retry, and never marks people as a
completed `UNAVAILABLE` state. Each correction emits one privacy-safe
`[discover-email-format]` log line (action, `providerConfigured`,
the typed `resultStatus`, and safe booleans — never emails, names,
model output, page contents, or keys); a `NO_EVIDENCE` outcome that leaves the
company without a format is logged as a warning so it is diagnosable. AI that is
not configured (no `OPENAI_API_KEY`, provider `none`, or the web-search flag
off) returns `NOT_CONFIGURED` in-app rather than silently persisting
`Unavailable`; `Use source URL` and manual override never depend on AI.
The company GraphQL surface exposes the typed discovery status/reason so the UI
distinguishes genuine no-evidence from provider/configuration/parser failures.

**Source-URL parser.** `Use source URL` fetches the page server-side (the same
conservative SSRF-guarded fetcher) and first parses explicit bracket-style
format tables (RocketReach/Hunter style). When a page has no such table, it
falls back to inferring the domain + pattern from two or more consistent public
work-email examples drawn from visible text and `mailto:` hrefs — separator-based
structures only (`first.last`, `first_last`, `f.last`, `f_last`, `first.l`; the
ambiguous separatorless `flast`/`firstlast` are never inferred), personal
mailboxes and role accounts (`info@`, `careers@`, …) excluded, at MEDIUM
confidence (HIGH with three or more agreeing examples). If nothing usable is
found it reports "No supported email format was found on that page" and persists
nothing.

**Repairing already-poisoned companies.** `scripts/repair-email-format-freshness.ts`
(`--scan` bounded to the newest 100, or explicit `--companies <ids>`; dry-run by
default, `--apply` to write) clears only the false-positive
`emailFormatDiscoveredAt`/authority markers on companies that have people but no
usable format. It never invents a domain/pattern, never reruns Apify, never
consumes Discover quota, never touches people rows, and is idempotent.

### 23.2.2 Rolling people allowance (Discover quota)

Discover enforces a fixed, server-side product quota that is independent of (and
runs alongside) normal API rate limiting:

- **Result allocation is fixed.** Each processed search grants up to
  `DISCOVER_RESULTS_PER_SEARCH` people (default 10). The user can never choose
  the count: the modal has no "Max results" field and `createProspectSearch`
  discards any supplied `maxResults` (validation + `createSearch` force the
  value, persisting `10`). Ordinary processing grants at most 10 matching stored
  people and may return fewer; it never calls Apify to fill the gap. A
  hand-crafted GraphQL request with `maxResults: 1000` therefore cannot raise the
  user-visible ceiling.
- **People in a rolling 24 hours.** Ordinary users can receive up to
  `DISCOVER_PEOPLE_LIMIT_24H` actual new people (default 40) across any number
  of searches and Add More actions. A search returning 2 consumes 2; one
  returning zero consumes none. The 10-person per-search cap remains.
- **Allocation boundary.** Drafts and candidate lookup are free. Once valid
  candidates are known, one Redis Lua operation atomically holds available
  capacity by canonical person identity. Only held candidates may receive a
  new `ProspectSearchPerson` grant. Finalization commits exactly the successful
  new grants and releases unused holds. Retry and duplicate grants are not
  charged twice.
- **Rolling expiry.** `discover:people:usage:{userId}` is a sorted set scored
  by grant timestamp. Each person leaves the window individually after 24 hours.
  Active holds live in `discover:people:holds:{userId}` and expire after a
  bounded worker timeout. Durable allocation rows reconcile usage after a
  worker crash. Old `discover:quota:*` keys expire naturally.
- **Limit error.** No remaining capacity yields structured
  `DISCOVER_PEOPLE_LIMIT_REACHED` without exposing Redis keys or provider data.
  Pagination, export, Add to Imports, and email-format refresh use no quota.
- **Status query.** Authenticated `discoverQuota` returns
  `{ resultsPerSearch, peopleLimit, peopleUsed, peopleRemaining, windowHours,
  nextAvailabilityAt, unlimited }`. The timestamp is the next individual
  grant expiry, or null when unused or exempt.

- **Owner exemption (people allowance only).** Accounts whose authenticated session email
  is in the **server-only** `DISCOVER_QUOTA_EXEMPT_EMAILS` allowlist
  (comma-separated, compared after trim + lowercase) bypass the rolling people limit only.
  The email is resolved from the session/user record — never from a request
  body, GraphQL input, or local storage — so a request cannot claim the
  exemption. The allowlist is never sent to the client (no `NEXT_PUBLIC_`
  prefix). Exempt accounts still use the fixed per-search count and remain
  subject to authentication, ownership, CSRF, suppression, and normal rate
  limiting. `kush.ahir2024@gmail.com` is the configured owner account.

### 23.2.3 Durable shared people knowledge

Postgres/Neon is permanent Discover knowledge; Redis is the only cache.
`DiscoverPublicPerson` stores sanitized public professional facts,
`DiscoverProviderBatch` stores provider intent/run/continuation provenance, and
`DiscoverProviderBatchPerson` preserves exact membership and provider ordering.
None has `expiresAt`, `staleAt`, a 30-day people TTL, or age-based cleanup.

This is a storage responsibility boundary, not merely a lookup preference:

| Concern | Owner | May expire? | Used for correctness? |
| --- | --- | --- | --- |
| Sanitized public professional identity/title/location | Postgres `DiscoverPublicPerson` | No | Yes |
| Exact provider intent, run/dataset ids, continuation and ordering | Postgres `DiscoverProviderBatch*` | No | Yes |
| Which people a user/search received | Private Postgres `ProspectSearchPerson` | No, except normal owner-driven deletion | Yes |
| Exact-intent reusable result payload | Redis | Yes | No; Postgres rebuilds it |
| Company invalidation generation | Redis | Yes | No; a missing generation starts at `0` and Postgres remains authoritative |
| Provider request coalescing | Short Redis lock | Yes | No; it reduces duplicate paid calls but never replaces durable checks |
| Email-domain/pattern freshness | `ProspectCompany` email-format lifecycle | Yes, under its own policy | Separate from people durability |

The durable schemas intentionally keep public and private data apart:

- `DiscoverPublicPerson` is keyed by strong provider identity within a canonical
  company (`companyCanonicalKey + sourceProfileId`) and also dedupes normalized
  LinkedIn profile URLs within that company. It records first/last seen time for
  provenance and maintenance, not expiry. Public name/title/location fields are
  allowed; inferred email and tenant state are structurally absent.
- `DiscoverProviderBatch.intentHash` identifies the canonical company plus the
  normalized role/location/result-limit/schema-version request. The batch keeps
  provider/run/dataset references, next-page state, pages fetched, exhaustion,
  and last provider-fetch time. Those timestamps describe provenance; they do
  not make people stale.
- `DiscoverProviderBatchPerson` is unique on `(batchId, publicPersonId)` and
  stores `providerSortIndex`, preserving stable provider order without copying
  the same public person into every intent.
- `ProspectSearch.publicProviderBatchId` and `publicIntentHash` link a private
  search to reusable provenance without exposing the batch or another user's
  history through GraphQL.

- **Company identity.** Official domain → trusted LinkedIn company slug only
  without a domain → normalized-name fallback. Matching trusted domains prove
  equivalence between a historical `linkedin:*` identity and a new `domain:*`
  identity. Conflicting domains never merge, and display-name similarity is not
  evidence.
- **Exact provider intent.** Normalized provider roles/locations are durable
  provenance. An identical company/role/location request may reuse every linked
  person directly, including a person whose returned title is a provider-valid
  variant or whose individual location metadata is incomplete. It does not rerun
  role AI, embeddings, semantic classification, or strict per-person geography.
  A different role or geography uses the existing strict filters.
- **Provider order.** Permanent Postgres → Firecrawl → Tavily → Bright Data → Apify. Redis optionally accelerates reads. External discovery starts only after durable knowledge returns zero matching people. Firecrawl contributes candidates; Sendloom authorizes them using the existing URL, current-employment, role, location, and identity policies. Provider switching follows exhaustion or availability failure rather than result counts. Successful positive exhausted batches are consumed before a later explicit downstream opportunity.
- **Firecrawl contract and continuation.** Metadata-only `POST /v2/search`, default 50 raw results, web source only, no result-page scraping. Each existing authorized title-plan entry becomes a bounded query. `firecrawlNextQueryIndex`, `firecrawlQueriesFetched`, and `firecrawlExhausted` live permanently on `DiscoverProviderBatch`. Action caps and deadlines preserve continuation. Initial background work resumes partial successful Firecrawl/Tavily actions within the parent deadline; Add More executes one bounded action and resumes on a later explicit click. All valid people are persisted before allocation. See [the detailed reference](DISCOVER_FIRECRAWL.md).
- **Firecrawl rollout.** Migration `20260929010000_discover_firecrawl_provider_chain` marks existing batches as chain version 1, skipping Firecrawl without setting its exhaustion flag. New batches default to version 2. This extra durable version distinguishes legacy downstream progress from a new batch that temporarily fell back after Firecrawl failure.
- **Location evidence.** Bright location/city/state/country fields come only
  from sanitized public SERP title/snippet/display/rich metadata. Missing
  evidence may use the requested geography only when it is exactly one country;
  requested cities/states are never fabricated. Enrichment uses bounded public
  Google queries and never fetches authenticated LinkedIn pages.
- **Central ingestion.** Every runtime Firecrawl, Tavily, Bright Data, or Apify result passes through
  `DiscoverPublicKnowledgeService.appendProviderPeople`: sanitize → canonical
  company attach → stable-id/LinkedIn dedupe → public-person upsert → provider
  batch upsert → provider-labelled membership link → Redis company-version increment. All providers’ continuation cursors/exhaustion are stored independently. New provider
  people therefore cannot exist only in one user's `ProspectPerson` rows.
- **Redis keys.** Logical result keys are
  `discover:people:<schema-version>:<company-hash>:<company-version>:<intent-hash>`.
  The intent hash covers canonical company, normalized roles, normalized
  locations, result limit, and semantic version. New durable writes increment
  `discover:company-version:<canonical-company-key>`; old result keys become
  unreachable and expire naturally without `SCAN`/wildcard deletion. Malformed,
  missing, timed-out, or flushed Redis data falls through to Postgres.
- **Privacy / tenancy.** Shared durable rows contain public profile identity,
  public title/location, and provider provenance only—never user id, inferred
  email, selections, exports, suppression, manual edits, notes, or another
  user's search history. Results are materialized into the requesting user's own
  company/person/allocation rows. `ProspectSearch.publicProviderBatchId` and
  `publicIntentHash` record internal durable provenance.
- **Observability.** Safe events distinguish `DISCOVER_REDIS_HIT`,
  `DISCOVER_REDIS_MISS`, `DISCOVER_DATABASE_HIT`, `DISCOVER_DATABASE_ZERO`,
  `DISCOVER_FIRECRAWL_STARTED`, `FIRECRAWL_REQUEST_COMPLETED`, Firecrawl query/results counts and fallback-to-Tavily, Tavily events,
  `DISCOVER_BRIGHTDATA_STARTED`, Bright results/location enrichment,
  Bright-to-Apify fallback or Bright sufficiency, Apify fallback results,
  Add More DB hit/exhaustion, and public-person upsert. Bright outcome counters
  explicitly distinguish zero raw results, rejected results, configuration,
  timeout, and provider failures (including safe handling of authentication,
  rate-limit, and malformed-response failures). Fields are
  canonical identity, normalized intent, aggregate candidate counts, and
  provider-called/new-unique counts—never emails, tokens, private payloads, or
  another user's state.
- **Legacy rollout.** `DiscoverSearchCache*` remains temporarily for rollback
  but production service composition performs no reads or writes against it.
  Migration `20260920173000_discover_durable_public_knowledge` promotes those
  rows and provider-backed historical allocations into the durable models. Email
  format freshness remains separate on company/email-format state.

#### Redis payload and invalidation contract

The Redis exact-result payload is deliberately self-contained and sanitized: it
contains matched public people, matched canonical company evidence, source
normalized roles/locations, the durable batch id when present, and whether a
provider-backed empty result is definitive. It contains no generated email,
requester id, selection/export state, raw provider response, or token. Payloads
are schema-checked on read; malformed JSON or an invalid person shape is treated
as a miss.

The key is logically:

```text
discover:people:<DISCOVER_SHARED_CACHE_VERSION>:<company-key-hash>:<company-version>:<intent-fingerprint>
```

The fingerprint is deterministic over canonical company key, normalized/sorted
roles, normalized/sorted locations, fixed result limit, and semantic cache
version. Redis stores the raw canonical company key only in the separate version
key:

```text
discover:company-version:<canonical-company-key>
```

After a durable provider write, `INCR` advances that company generation. Old
keys are not synchronously deleted; they become unreachable and expire under
`DISCOVER_REDIS_RESULT_TTL_SECONDS` (default 900 seconds). This avoids `KEYS`,
`SCAN`, wildcard deletion, and company-wide N+1 invalidation on request paths.
If Redis is unavailable during a durable write, Postgres is still authoritative;
the next Redis miss reads the new Postgres state.

#### Central provider-ingestion contract

Every normal-search or Add More Firecrawl/Tavily/Bright Data/Apify result enters through
`DiscoverPublicKnowledgeService.appendProviderPeople`. The required ordering is:

1. Normalize provider profiles and discard unsupported private/raw fields.
2. Attach the already-resolved canonical company identity.
3. Dedupe the incoming page by stable source profile id and normalized LinkedIn
   URL.
4. Upsert permanent public people, updating `lastSeenAt` without replacing
   `firstSeenAt`.
5. Upsert the provider batch with exact normalized intent, run/dataset ids,
   continuation state, and exhaustion state.
6. Insert missing ordered batch/person links without duplicating existing
   membership.
7. Advance the Redis company generation and write a sanitized reusable exact
   result when Redis is available.
8. Materialize only the selected results into the requesting user's own
   `ProspectCompany`, `ProspectPerson`, and `ProspectSearchPerson` rows.

No production Apify caller may bypass this path. This prevents a provider result
from surviving only inside one tenant's `ProspectPerson` records and makes later
cross-user reuse independent of the original requester.

### 23.2.3.1 Database-first reuse ladder

Every normal request applies this ladder:

1. **Redis exact intent.** Use a valid sanitized payload and materialize private
   allocation; Apify = 0.
2. **Postgres exact provider intent.** Reuse durable batch membership directly;
   age is irrelevant; Apify = 0.
3. **Postgres compatible company pool.** Strong company identity plus strict
   role/location compatibility; return any non-zero count as-is; Apify = 0.
4. **Permanent DB zero.** Acquire the short intent lock, recheck Redis/Postgres,
   then call Apify exactly once if still zero. Persist before allocating. Return
   whatever unique usable count the provider produced, including zero.

Add More uses the same first three rungs after excluding current-search grants.
Any non-zero unused DB count ends that action. Only a later action at unused DB
zero reaches one provider page. This order survives Redis flush/unavailability.

Concrete outcomes:

| Request state | Result | Provider calls |
| --- | --- | --- |
| Valid exact Redis payload with 10 people | Materialize up to 10; no public-person Postgres query | 0 |
| Redis miss, Postgres has 10 compatible people | Return 10 and repopulate Redis | 0 |
| Redis miss, Postgres has 3 compatible people | Return 3; do not top up | 0 |
| Redis miss, Postgres has a 365-day-old compatible person | Return it; age is irrelevant | 0 |
| Redis miss/unavailable, Postgres zero | Acquire intent lock, recheck, then run Apify once if still zero | 1 maximum |
| Apify returns 4 usable people | Persist 4, allocate 4, cache 4 | 1 |
| Apify returns zero | Persist provider-backed exhaustion/empty provenance and return `NO_RESULTS` | 1, with no loop |
| Add More, user has 10 of 50 matching durable people | Allocate next unused database people | 0 |
| Add More, only 4 unused durable people remain | Allocate 4 and end the action | 0 |
| Next Add More, unused durable count is zero | Fetch one continuation page | 1 maximum |
| Add More provider page contains only known identities | Allocate none and return “No more people were found.” | 1, with no loop |

For simultaneous first searches, the intent lock serializes provider ownership.
Each waiter rechecks Redis and Postgres after it obtains the lock, so the first
successful durable ingestion becomes reusable by the others. The lock has a
short TTL and release is best-effort. A Redis lock failure cannot make stored
people inaccessible; requests still use Postgres, and database uniqueness
constraints converge duplicate public-person or membership writes safely.

### 23.2.3.2 Semantic role intelligence (pgvector)

Migration `20260820130000_discover_role_semantics` additively enables the
`vector` extension and creates `ProspectRoleSemantic`. It stores one
`vector(1536)` per normalized title + embedding model + dimensions + semantic
policy version. It never adds vectors to `ProspectPerson` or
`DiscoverSearchCachePerson`, and it does not rewrite any existing row.

The database-first order remains: Redis exact intent → durable exact provider
intent → durable same-company pool → exact location guard → hybrid role ranking
→ permanent database zero. Production lookup never scans another user's private
people as a shared fallback. Existing category classification remains
authoritative.
Specialty/breadth policy rejects incompatible categories before vector ranking,
keeps iOS, Forward Deployed, DevOps, management, and CTO intent narrow, and uses
cosine similarity only as a ranking/acceptance signal inside that deterministic
guard. Exact normalized titles and known aliases always outrank vectors.
Broad family requests intentionally admit bounded same-family variants — for
example, Software Engineer/Software Developer and Recruiter/Technical Recruiter/
Recruiting Leader — while still rejecting people classified into an unrelated
role family.

When **Add 10 more** explicitly reaches the provider, exact requested titles are
preserved first, expansions are added round-robin under both per-role and total
caps, and the complete array is sent in **one** Apify actor request. Provider results are normalized, company
validated, identity-deduped, classified, and role-authorized again before durable
public-person persistence. Add More uses the same plan while continuing the saved page;
it never restarts pagination or runs one actor per alias.

`DISCOVER_ROLE_VECTOR_ENABLED=false` performs no embedding or vector query and
preserves the prior cache/provider behavior. With the flag on, OpenAI, extension,
table, or vector-query failures emit privacy-safe fallback logs and preserve
Discover through the deterministic database-first path. Rollback is therefore
only the flag change; the additive extension/table may remain safely.

Backfill is optional for correctness and dry-run-first:

```bash
npx tsx scripts/backfill-discover-role-semantics.ts --dry-run
npx tsx scripts/backfill-discover-role-semantics.ts --apply --batch-size 100 --limit 1000
```

The current helper reads distinct normalized titles from the deprecated legacy
shared table and the title-classification cache, batches missing embeddings, and
upserts only semantic rows. It is optional migration tooling, not a production
people lookup. It never prints or writes person identity, ownership, email,
search, allocation, or provider payload data. Do not run `--apply`
automatically in production.

No-downtime deployment order: apply the additive migration; deploy with the
feature flag off; verify current Discover; run the dry-run; optionally approve a
bounded apply; enable and verify in staging; then enable in production. Safe
Neon verification queries are:

```sql
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
SELECT COUNT(*) AS semantic_title_count FROM "ProspectRoleSemantic";
```

### 23.2.3.3 Historical provider-result promotion

Migration `20260920173000_discover_durable_public_knowledge` performs two safe,
idempotent promotions in the deployment transaction:

1. Every useful `DiscoverSearchCache`/`DiscoverSearchCachePerson` intent and
   person becomes a durable batch/public-person/membership row, canonicalized
   domain-first while retaining LinkedIn slug evidence.
2. Historical `ProspectSearchPerson` allocations are promoted only when their
   owned search has trustworthy provider provenance (`resultSource = PROVIDER`,
   `apifyRunId`, or `apifyDatasetId`). This includes safely traced Add More/cache
   allocations under that provider-backed search. Arbitrary/manual private
   contacts are excluded.

The backfill copies no inferred email, user ownership, selection/export state,
suppression, notes, or raw provider payload. Stable allocation order becomes
provider sort order, and historical timestamps remain historical. The old cache
tables are retained and marked deprecated for rollback; runtime no longer uses
them and a later migration may drop them after rollout verification.

Deployment order for this migration:

1. Back up/confirm normal Neon recovery controls and record legacy cache/person
   counts.
2. Apply Prisma migration
   `20260920173000_discover_durable_public_knowledge` before starting the new
   application code.
3. Deploy the application with Redis configured. Redis may be empty; do not
   prewarm it with Apify.
4. Verify legacy shared rows and provider-backed historical searches produced
   durable people, batches, and memberships.
5. Run production-shaped searches with Redis empty: known intents must report a
   Postgres hit and `providerCalled=false`.
6. Verify a truly unseen intent calls Apify once and writes durable rows before
   private allocation.
7. Keep the old tables read-only/deprecated through the observation window.
   Drop them only in a separate reviewed migration after counts and behavior are
   confirmed.

Safe aggregate verification queries (no personal fields):

```sql
SELECT COUNT(*) AS public_people FROM "DiscoverPublicPerson";
SELECT COUNT(*) AS provider_batches FROM "DiscoverProviderBatch";
SELECT COUNT(*) AS batch_memberships FROM "DiscoverProviderBatchPerson";

SELECT COUNT(*) AS linked_provider_searches
FROM "ProspectSearch"
WHERE "publicProviderBatchId" IS NOT NULL;

SELECT COUNT(*) AS provider_backed_unlinked_searches
FROM "ProspectSearch"
WHERE ("resultSource" = 'PROVIDER' OR "apifyRunId" IS NOT NULL OR "apifyDatasetId" IS NOT NULL)
  AND "publicProviderBatchId" IS NULL;
```

The final query is a review signal, not an automatic deletion/repair command:
some historical searches may legitimately lack enough trustworthy allocation
data. Never promote arbitrary `ProspectPerson` rows merely to make that count
zero.

### 23.2.3.4 User-specific allocation and the grouped company dashboard

Four concepts are deliberately separate:

- **Shared permanent knowledge** — the internal cross-user public models above
  (`DiscoverPublicPerson`/`DiscoverProviderBatch*`). They may hold far more
  candidates for a company/role/location than any one user is entitled to
  (other users' "Add 10 more" expansions accumulate there). It is never exposed
  through GraphQL, pagination, counts, export, or Imports.
- **Search action** — one user-triggered company + role + location request (one
  `ProspectSearch` row). Every action charges only genuinely new people granted to this user.
  Reusing a previously granted person in another role search is free.
- **User allocation** (`ProspectSearchPerson`). The grant of one person to one
  user-owned search. An initial search allocates **at most `maxResults`
  (10)** people from the resolved dataset in stable provider order — a new user
  hitting a 30-person stored pool receives exactly 10, and the backend never
  materializes (so can never return) the unallocated remainder. Each Add 10
  More allocates at most one more batch to the TARGET search only. Grants
  record `allocationOrder` and `allocationSource`
  (`CACHE | PROVIDER | ADD_MORE_CACHE | ADD_MORE_PROVIDER | BACKFILL`), are
  unique per `(searchId, personId)` (concurrent duplicates converge), and
  cascade away with their search or person. Retrying a search keeps its
  existing grants; ordinary retry does not top up from a provider. Usage reservation stays
  idempotent per search id, so a failed allocation can be retried without a
  second charge.
- **Grouped company dashboard** (read model only). `discoverCompanyGroups`
  consolidates the current user's searches into one Search History entry per
  resolved company (`companyId`; company resolution already normalizes
  "Walmart"/"Walmart Inc."/walmart.com to one user-owned `ProspectCompany`,
  and unrelated domains never merge). Grouping changes NOTHING underneath: the
  child `ProspectSearch` rows keep their own roles, location, status, usage
  events, allocations, and Add-More history. The grouped `peopleCount` is the
  **unique union** of the user's allocated people across the group (a person
  granted by two role searches counts once); the group status derives as
  Processing → Needs attention (one child failed while another is usable) →
  Ready → Failed (all failed) → Draft; the timestamp is the latest `updatedAt`
  across children. Pagination counts groups. Deleting a grouped entry runs the
  existing user-scoped `deleteCompany` (that user's searches + allocations +
  materialized people only — never the shared cache or another user).

Role-targeted **Add 10 more**: the grouped detail page resolves which child
search the button extends. An active role tab pins the child search whose
allocated people include that category (`ProspectSearch.positionCategories`);
"All people" with several role searches requires an explicit choice in the
dialog — the backend always receives one owned search id and never fans a batch
out to every role search.

Expansion is Redis/Postgres-first and grant-backed. It removes identities already
granted to the target search and takes unused authorized durable candidates. Any
non-zero DB remainder ends the action, including a partial batch. Only when none
remain does it continue Apify from the durable batch's saved page; exactly one
provider page is processed per Add More action, and the service never loops to
force 10. Valid net-new people are durably ingested before allocation.
An existing user-owned person can therefore receive a new grant for this target
search without duplicating the person row. `addedCount` counts genuinely new
`ProspectSearchPerson` grants, while `totalPeopleCount`, the search's
`totalProcessed`, GraphQL results, export, and Imports use the durable allocation
count. Retried/concurrent expansions converge on the `(searchId, personId)`
unique key and cannot inflate either count.

**Legacy repair**: pre-allocation searches were backfilled by the
`discover_search_person_allocations` migration (every materialized company
person granted to each of that user's searches for the company — exactly the
old company-scoped behavior, nothing lost). A search that clearly received the
full cached pool (READY, `resultSource = CACHE`, no expansions, more grants
than `maxResults`) can be trimmed to its first 10 with
`npx tsx scripts/repair-discover-allocations.ts --searches <ids> [--apply]` —
explicit ids only, dry-run by default, keeps people granted elsewhere, and
never touches the shared cache or another user.

### 23.2.4 Retrying a failed search and safe error handling

A `FAILED` Discover search can be **retried**, and a retry runs the complete
backend pipeline again against the **same** user-owned `ProspectSearch` record
— it never re-renders the old failure, never creates a duplicate Search History
row, and never creates a duplicate company/person.

- **A retry is a real search run.** `FAILED` is deliberately *not* terminal, so
  `processSearch` re-runs company resolution and the complete Redis/Postgres
  ladder. It may call Apify once only if permanent knowledge is still truly zero;
  age or Redis loss never causes a call when Postgres has compatible people.
- **Old status does not hide people.** Any durable people remain candidates. A
  provider-backed empty result becomes `NO_RESULTS` without repeated calls.
- **Processing is synchronous.** There is no people-cache refresh wait or queue
  job in ordinary processing, so retry cannot hang behind a provider lock.
- **Processing attempts + idempotency.** Each run is a tracked attempt on the
  search (`attemptCount`, `lastAttemptId`, `lastAttemptStartedAt`,
  `lastAttemptCompletedAt` — internal only, never in the GraphQL schema). A
  deliberate Retry click sends a fresh `idempotencyKey` (a **new** attempt); a
  browser/network replay of the same key reuses the current attempt (so it is
  never double-counted). People charging stays idempotent per person grant, so a
  retry — click, replay, or refresh — never charges twice, and the
  per-fingerprint lock means two rapid clicks still trigger at most one provider
  run.
- **Users only ever see safe product errors.** Internal codes
  (`COMPANY_UNRESOLVED`, `PROVIDER_TIMEOUT`, `APIFY_RUN_FAILED`,
  `CACHE_REFRESH_FAILED`, …), provider names, stack traces, cache keys, and queue
  details are **never** returned to the client. `src/lib/discover-public-error.ts`
  is the single source of truth that maps a raw internal code to a safe public
  category (`COMPANY_NOT_FOUND`, `TRY_AGAIN_LATER`, `INVALID_SEARCH`,
  `LIMIT_REACHED`, `NOT_AVAILABLE`, `UNKNOWN`) plus a clean title/message and a
  `retryable` flag. The GraphQL `ProspectSearch.errorCode`/`errorTitle`/
  `errorMessage`/`retryable` fields are resolved through this mapper; the **raw**
  internal code stays in the database, server logs (`[discover-process]`), and
  audit events (`discover.retry_started`/`_completed`/`_failed`) for engineers.

### 23.2.5 Provider ingestion integrity and zero-result repair

The Apify layer (`src/services/prospects/apify-profile-search.ts`) guarantees a
successful provider run can never be silently lost between the actor's dataset
and the user's search allocation.

- **Run id vs dataset id.** The actor run id (`apifyRunId`) and the run's
  `defaultDatasetId` (`apifyDatasetId`) are stored separately on the search.
  Items are always read from the run's **own** default dataset — never from a
  run id and never from an older run's dataset.
- **Dataset consistency retry.** Immediately after a run reports `SUCCEEDED`,
  the dataset read can transiently return zero items. `readDatasetItemsWithRetry`
  re-reads a bounded number of times (4 attempts, 500ms → 1s → 2s backoff)
  before accepting an empty result. It never re-runs the actor and never polls
  forever; a failed run's empty dataset is surfaced immediately.
- **Current parser schema.** `normalizeProfile` reads the harvestapi
  dataset-item shape (`currentPosition[0].position`/`companyName`/
  `companyLinkedinUrl`, object `location.linkedinText`) plus the documented
  aliases (`profileUrl`/`url`, `fullName`/`name`, `positions`/`experience`,
  headline fallback). A malformed item increments a rejection counter and never
  fails the batch; everything Sendloom does not need is discarded at this
  boundary.
- **Target-aware company matching.** A live search, Add More continuation, or
  stored-dataset reprocess passes an explicit `LINKEDIN_CURRENT_COMPANY`
  targeting context only when the company resolver supplied a trusted canonical
  LinkedIn company URL. URL slugs are compared on their alphanumeric identity
  (LinkedIn serves `jpmorgan-chase` and `jpmorganchase` as the same company), and
  `companyNamesAliasMatch` tolerates punctuation, corporate suffixes,
  camelCase, `&`/`and`, and word-boundary shortenings such as "JPMorgan" for
  "JPMorgan Chase & Co.". In trusted-target mode, missing or weak redundant
  employer metadata cannot override the provider's positive company constraint.
  A different explicit LinkedIn employer remains a strong contradiction and is
  rejected unless the names pass a generic compact-brand expansion guard (for
  example, a short uppercase brand and its longer division/legacy label). The
  guard is deterministic and contains no company-specific alias table; unrelated
  employers and lookalike prefixes such as "Apple"/"Applebee's" remain denied.
  Untargeted/title-only datasets never receive this relaxed context and stay
  strict. Location filtering is delegated to the actor's `locations` input;
  profile locations are parsed and stored, never used to re-reject a returned
  profile.
- **Ingestion diagnostics.** Every processed dataset logs one privacy-safe
  `[discover-ingestion]` line (counts only: `itemsReturned`, `parsedCandidates`,
  `rejectedBySchema`, `duplicateItems`, `companyMatched`, `rejectedByCompany`,
  `eligiblePeople`) — logged as a **warning** when the provider returned items
  but zero survived, so a legitimate `READY` with zero people is always
  diagnosable and an ingestion bug can never hide. Internal only; never exposed
  to users.
- **Ready-status invariant.** `READY` with zero people is legitimate only when
  the provider genuinely returned nothing or every item was rejected for a
  counted eligibility reason. An ingestion **failure** (parse/persist/allocate
  exception) still becomes a retryable `FAILED` search (23.2.4) — never a
  quiet `READY · 0`.
- **Zero-result reprocessing.**
  `ProspectSearchService.reprocessSearchFromStoredDataset(userId, searchId)`
  rebuilds a search's people from its **stored** dataset: it re-reads the saved
  `apifyDatasetId`, re-runs the corrected normalization/eligibility/
  materialization, and tops the allocation up to the search's own cap through
  the same `(searchId, personId)` grant upserts. It never starts a new actor
  run, never consumes a Discover quota slot, never runs email-format AI (people
  inherit the company's **current** canonical format, so a manual override
  applies immediately), and is idempotent. Operators run it via
  `npx tsx --conditions=react-server scripts/reprocess-discover-datasets.ts (--scan | --searches <ids>)
  [--apply]` — `--scan` is bounded (newest 50 `READY` searches with a stored
  dataset, recorded provider items > 0, and zero allocations) and dry-run is
  the default.

### 23.3 AI responsibilities and cost controls

AI is used only for company resolution (≤1 call, skipped when a website domain is
provided), one **batched** title-classification call, and one company-level
email-domain/pattern ranking call — roughly **three calls per search, never one
per person**.
Deterministic title rules and a database cache
(`ProspectTitleClassification`) avoid repeat model calls; `AiCallBudget` enforces
the `PROSPECT_AI_MAX_*` ceilings. `PROSPECT_AI_MODEL` selects the model for these
tasks and `PROSPECT_AI_REASONING_EFFORT` defaults to `low` (`none`, `low`,
`medium`, `high`, and `xhigh` are accepted; legacy `minimal` is coerced to
`low`). Every AI response is re-validated with Zod and coerced to the allowed
enums. For email inference, the one company-level AI call is GPT-5.5 web search
that returns public evidence (see §23.2.1); the backend — not the model —
selects the format, and the selected email domain and pattern must already
appear in collected evidence, with website domain alone never enough. Candidate
emails are produced with deterministic TypeScript (`generateEmail`) from
`ProspectCompany.emailDomain` plus `emailPattern`. AI logs record only safe task
metadata such as search id, model, evidence/input counts, selected domain/pattern,
latency, and success — never prompts, personal data, candidate emails, raw
payloads, or keys.

### 23.4 Data model

New Prisma models (migration
`prisma/migrations/20260617120000_add_prospect_graph_backend`):

| Model | Purpose |
| --- | --- |
| `ProspectCompany` | Canonical user-owned company node. `canonicalKey` is official-domain-first, then trusted LinkedIn company slug, then normalized-name fallback; `officialWebsiteDomain`/`officialDomain` track the public website, while `emailDomain`, `emailDomainEvidence`, `emailPattern`, and `patternEvidence` are evidence-backed employee email inference fields. Unique per `(userId, canonicalKey)`. |
| `ProspectCompanyPosition` | One node per position category under a company. Unique per `(companyId, category)`. |
| `ProspectPerson` | A discovered professional, assigned to one position node, with inferred-email metadata. Unique per `(userId, sourceProfileId)`. |
| `ProspectSearch` | A discovery request, its status, Apify run references, and counts. |
| `ProspectSearchPerson` | The allocation grant of one person to one user-owned search (order + source). Unique per `(searchId, personId)`; the boundary between the permanent shared public pool and what a user's search actually received (see 23.2.3.4). |
| `DiscoverPublicPerson` | Permanent sanitized public professional facts. No inferred email, tenant state, or people TTL. |
| `DiscoverProviderBatch` | Permanent canonical company + normalized provider-intent/run/continuation provenance. |
| `DiscoverProviderBatchPerson` | Ordered durable membership linking provider batches to public people. |
| `ProspectTitleClassification` | Global cache of title→category classifications. |
| `ProspectRoleSemantic` | Global deduplicated normalized-title semantic cache (`vector(1536)`), versioned by embedding model/dimensions/policy. |

Category, status, and confidence values are stored as strings (mirroring the
`AuditLog` pattern) and validated against GraphQL enums at the API boundary.

### 23.5 Code map

```text
src/graphql/                     GraphQL layer
  schema.ts                      SDL (enums, types, queries, mutations)
  context.ts                     per-request context (session-based auth)
  loaders.ts                     user-scoped DataLoaders (no N+1)
  pagination.ts                  cursor pagination + max page size (100)
  security.ts                    depth limit, field-count limit, no-introspection
  server.ts                      executable schema + Yoga factory
  resolvers/                     company / person / prospect-search / scalars
src/services/prospects/          provider + business logic (no resolver calls providers directly)
  prospect-search-service.ts     pipeline orchestrator
  discover-public-knowledge-service.ts Redis acceleration + permanent Postgres lookup + provider ingestion
  discover-cache-service.ts      deprecated rollout implementation and shared type contracts
  discover-cache-reuse.ts        strong company-identity predicates for shared reuse
  discover-expansion-service.ts  grant-backed Redis/Postgres-first Add More; one provider page after DB exhaustion
  discover-role-intelligence-service.ts deterministic + pgvector role authorization/ranking
  discover-legacy-cache-backfill.ts deprecated legacy-table repair tooling (not production runtime)
  apify-profile-search.ts        Apify actor wrapper + profile normalization
  company-resolution-service.ts  AI task 1
  role-classification-service.ts deterministic map + cache + AI task 2
  email-domain-service.ts        email-domain/pattern evidence ranking + AI task 3
  email-pattern-service.ts       compatibility export for email-domain service
  email-generation-service.ts    deterministic email generation
  prospect-validation.ts         create-search input validation
src/app/api/graphql/route.ts     POST /api/graphql (Yoga), feature-flagged
```

### 23.6 Security and compliance

Every operation requires a valid Sendloom session (reuses `getSessionUser()` plus
the REST API restriction/verification checks). Every API read/write and
user-visible allocation is user-scoped. The durable public tables are internal
service storage only and are never exposed as another user's search, ownership,
selection, export, suppression, email, or notes. Mutations are CSRF-protected by
the existing global middleware. Depth/complexity limits, a max page size of 100,
and a hard feature flag (returns 404 when disabled) apply; introspection is
disabled in production. Only professional fields are stored — photos, phone
numbers, personal emails, education, full employment history, biographies,
posts, and connections are discarded at ingestion. No email is ever sent and no
sequence is created in this phase.

### 23.7 Testing

`npm test` covers the deterministic pieces and provider integration with Apify
and OpenAI mocked (no live calls): normalization, email generation, input
validation, Apify input mapping/normalization/dedupe/company-match, strict and
trusted-target company-alias handling, title classification and semantic policy
(batching, deterministic rules, pgvector fallback, caching, enum coercion), the
exact/company/local reuse ladder, historical-cache backfill, grant-backed Add
More pagination/counting, and the full pipeline (positions upserted, people
assigned, Applied Materials website domain `appliedmaterials.com` kept separate
from email domain `amat.com`, no high-confidence emails without email-domain
evidence, manual override regeneration, bounded AI calls, structured provider
failures). The GraphQL layer covers authentication, depth limits, pagination
bounds, cross-user isolation, DataLoader batching, and disabled-feature
rejection. Use `npm run prospect:test` for a live
end-to-end smoke test against the real providers.

The durable-knowledge regression suite additionally proves:

- a Redis exact-intent hit skips the public-person Postgres lookup and Apify;
- Redis miss/flush/unavailability falls back to Postgres and repopulates Redis;
- 1–9 matching database people return without provider top-up;
- a 365-day-old public person remains reusable;
- domain-first identity reuses a legacy `linkedin:*` batch when trusted domains
  agree, while conflicting domains never merge;
- exact provider intent accepts incomplete candidate geography, while a narrower
  geography or different role remains strict;
- an unseen normal intent calls Apify exactly once, durably persists results,
  and does not loop when the provider returns fewer than 10 or zero;
- Citadel-shaped historical provider data and Wealthfront-shaped legacy identity
  data are reusable across users without private-row access;
- Add More returns every unused durable candidate first, including a partial
  remainder, and calls one provider page only on a subsequent exhausted action;
- duplicate-only Add More provider output creates no duplicate allocation and
  returns “No more people were found.”;
- the SQL migration creates non-expiring durable tables, copies legacy shared
  rows, and promotes only provider-backed historical allocations; and
- concurrent first searches recheck after the intent lock and coalesce provider
  discovery.

Repository verification for this architecture is:

```bash
npm run typecheck --if-present
npx prisma validate
npx prisma generate
npm test -- --run
```

The implementation commit was verified with all 190 Vitest files and 2,767
tests passing. The repository's `next lint` script currently opens the initial
interactive ESLint setup because no ESLint configuration exists; do not create a
new lint policy as an incidental Discover deployment change.

### 23.8 Frontend surface — "Discover"

The Discover surface is split across two routes. Both are client components that
call `POST /api/graphql` through a small typed helper
(`src/components/prospects/prospect-graphql.ts`); CSRF is handled by the global
`window.fetch` patch, so no token is attached by hand and CSRF is never bypassed.
Pure presentation and branching logic lives in
`src/components/prospects/prospect-view.ts` and is unit-tested in the node
environment with no DOM. When the feature flag is off, both routes render a clean
"Discover is not available right now." card — never backend or debug
language.

**`/prospects` — Search History list**
(`src/components/prospects/prospects-list-view.tsx`)

- Page intro, a Refresh action, and a single primary **New search** action that
  opens a modal, never an inline form.
- One row per **company**, grouped from all of that user's searches for that
  company, with a header search box that filters the loaded groups.
- Client-side pagination with compact chevron controls.
- The list never renders company details, the People table, or selection and
  export actions — selecting a row navigates to the detail route.

**`/prospects/[searchId]` — search detail**
(`src/components/prospects/prospect-detail-view.tsx`)

- Company summary with separate website and employee email domains shown clearly
  when they differ, plus a derived email-confidence reading computed at render
  time from the usable-address rate rather than stored as a field.
- An exclusive email-format action shell offering **Find with AI**
  (`discoverCompanyEmailFormat`, GPT-5.5 web search — relabelled **Refresh with
  AI** once a format exists, which forces past the cache), **Use source URL** (a
  direct public page parsed deterministically by `refreshCompanyEmailFormat`, no
  web search), and **Fix manually**. On success the card shows email domain,
  pattern and their respective confidence indicators in one pane, with linked
  source cards and agreement/conflict counts alongside. The correction controls
  sit below; the panes stack on narrow screens in both themes. When
  unavailable it explains the three options. All three paths regenerate existing
  people emails as inferred, never `VERIFIED`. Rate-limit and not-configured
  errors surface as safe messages.
- **Search this company** opens a dialog for a job title and location. When a
  company has saved people and the latest search fails or finds nobody, Search
  History shows **Can’t find people**. The company page names the affected role
  and location above the saved results. **Try another search** reopens the
  fields for editing. A later success clears the message. Running searches show
  **Processing** until they finish.
- Matching a previously failed search shows a short suggestion to change the
  title or location. The client and server still block duplicate requests before
  spending quota. A completed search with no matches can be run again.
- **Add 10 more** extends one role group in place; when several groups exist the
  user chooses which one to extend.
- **People** opens in **All people**, newest first. **Usable** includes verified
  addresses and all three inferred confidence levels. **Needs review** is the
  low-confidence subset of Usable, so those counts overlap. **Invalid** includes
  hard bounces and invalid addresses. The counts reflect the current search and
  other filters, before any confidence choice or pagination.
- **Filters** combines role groups, requested locations (including searches
  without a location), email availability or inferred addresses, all eight
  confidence and delivery states, and direct LinkedIn profiles or profile
  searches. Multiple values within a field match any selected value. Different
  fields must all match. Quick views replace the confidence choices only.
  **Reset filters** keeps the text search and sort order.
- **Sort** orders the full matching set by person, role title, displayed location,
  inferred email, confidence or LinkedIn destination in either direction.
  Missing values stay last. **Clear sorting** restores newest first.
- **Select all matching** carries the filters and text search across pages into
  review, export and import. Changing the filter scope clears that selection.
  Sorting alone preserves it, including any deselected rows.
- People table with selection, **Export** to XLSX (prepared server-side, then
  downloaded through `/api/prospects/exports/[id]`), and **Add to Imports**, which
  stages a pending `Import` finalized when template fields are saved.
- Inferred emails are labelled **inferred, not verified**; only a real `VERIFIED`
  status uses the green badge. Copy controls render only when an address is
  present; missing addresses show "Unavailable". The LinkedIn icon opens a connection note for that row. Profile links open in a new tab with `rel="noopener noreferrer"`.
- Addresses with a confirmed permanent delivery failure stay visible with an
  explanatory badge, are never counted as usable, and are skipped by export and
  Add to Imports ([§26](#26-automatic-delivery-failure-detection-gmail-bounce-monitoring)).
- Delete removes the owned company prospect graph and its related searches only.

**Search input suggestions.** Company, role, and location inputs
(`src/components/prospects/suggestion-input.tsx`) offer autocomplete with
conservative typo correction. Ranking and correction are pure and shared by the
server resolver and the client input. Corrections are deliberately hard to
trigger — a minimum query length, a length-scaled edit-distance budget, and an
absolute cap — and never map one distinct value onto another: "Software Engineer"
and "Data Engineer", "Recruiter" and "Recruiting Manager", "India" and "Indiana",
"United States" and "United Kingdom" all stay distinct. Company suggestions are
global across stored companies and the shared cache; roles and locations are
scoped to the requesting user.

Both routes match the dashboard theme in light and dark, and remain usable with
the sidebar open or collapsed; the People table collapses to stacked cards on
narrow viewports.

**LinkedIn connection notes**

- In the company’s People table, the LinkedIn icon opens an editable popover for that person. Copy the text and choose **View profile** to paste and send the invitation manually. The 300-character limit includes the greeting. Check the person’s identity before sending. Sendloom validates the URL format. It cannot verify who owns the profile. Missing or malformed URLs use **Find profile** to search LinkedIn by name and company.
- Email validity, suppression and availability never gate this control. Opening a note does not change email eligibility, selected contacts, exports, sequence enrollment or Discover people quotas.
- Only opening the popover requests `POST /api/prospects/[id]/linkedin-note`. It requires the Discover feature flag, the existing authenticated AI permission and CSRF protection. The server checks both person and company ownership on each request. The client cannot supply arbitrary prompts. The OpenAI request uses only the stored job title (or saved role group) and company name, with storage disabled. It uses the existing `PROSPECT_AI_ENABLED`, `OPENAI_API_KEY` and `PROSPECT_AI_MODEL` settings.
- Redis stores the validated, greeting-free response for 30 days under `discover:linkedin-note:v1:<digest>`. The digest includes the account, company ID and name, normalized job title and model. A 20-second Redis lock coalesces simultaneous requests. Cache hits bypass the generation limit of 20 per user per minute. No new migration, queue, cron or environment variable is required.
- The browser adds the given name if available. Edits stay in the current row while it is mounted and never change another person’s suggestion. **Reset note** restores the suggestion. When generation is unavailable or its output is unusable, the card offers a local **Starter note**. Local drafts are never written to the shared role cache.

## 24. Dashboard Help System (in-app guided tours)

Every authenticated dashboard route shares one premium Help button and one
tested coachmark engine. There is **no** per-page tour engine — pages only
register a config and add stable target attributes.

### 24.1 Architecture

```
Authenticated layout (ManualProvider, keyed by user ID in src/app/(app)/layout.tsx)
  → ManualButton          floating premium Help button (route-aware label)
  → ManualOverlay         spotlight + coachmark, rendered via createPortal(document.body)
  → getManualForPathname  resolves the current route to a ManualConfig
  → overlayPosition       pure, collision-aware fixed positioning (unit-tested)
```

- `src/components/manual/` — shared engine: `ManualProvider` (context, persistence,
  scroll-lock, focus return), `ManualButton` (premium pill + guide menu),
  `ManualOverlay` (body-portal spotlight + coachmark), `overlayPosition.ts` (pure
  placement math), `manualSteps.ts` (`filterAvailableManualSteps`), `manual.module.css`.
- `src/manuals/` — one `ManualConfig` per route area plus the registry in
  `src/manuals/index.ts` (`getManualForPathname`).

### 24.2 Route registry

`getManualForPathname(pathname)` returns the config for: `/workspace` (Overview),
`/imports`, `/templates`, `/campaigns` (Sequences),
`/campaigns/new` + `/sequences/new` (sequence creation), `/campaigns|/sequences/[id]`
(Sequence detail), `/prospects` + `/prospects/[id]` (Discover list/detail), every
`/analysis*` route (one shared Analysis guide), and every `/admin*` route (one
adaptive admin guide). `/finder` and public/auth/legal routes return `null`, so the button never
appears on a retired or non-dashboard route.

Match order matters: `/campaigns/new` is tested before the `/campaigns/[id]` pattern
because they share a URL shape.

The Analysis guide is six steps — one introduction on the workspace header (covering
the date selector and Export), then one step per tab. It never navigates between
Analysis routes: each tab step highlights the visible tab in place via
`data-tour="analysis-tab-*"`. Individual charts are deliberately not explained,
because every chart already carries its own information tooltip. Its controls are
Skip plus Next/Done — there is no Back button in any guide.

### 24.2.1 Report issue dialog

The guide menu also opens a manual **Report issue** dialog
(`src/components/incident/help-report-dialog.tsx`), reusing the same authenticated
`/api/incidents` endpoint and privacy guarantees as the automatic error report. The
user chooses an issue type (Bug, Confusing UI, Wrong data, Loading/performance,
Guide/tour issue, Other) and writes a note of at most 1,000 characters. Only that
type, the note, the current pathname, the human page label, a stable machine guide
context (for example `sequences_guide_menu`), coarse browser and platform families,
and a per-open idempotency key are sent. No page data, DOM, cookies, tokens, or
contacts are attached; the server redacts the note and derives everything else.
The dialog is a portal-rendered `role="dialog"`, moves focus to the first control on
open, closes on Escape unless a submit is in flight, tracks online/offline state, and
regenerates its idempotency key on every open.

### 24.3 Premium Help button

`ManualButton` renders the premium variant for every config (set
`helpVariant: "simple"` to opt back to the plain circular control). It is a
fixed-position glass icon that expands into a "&lt;Page&gt; guide" pill on
hover/focus and exposes `aria-label="Help with &lt;Page&gt;"`. Clicking opens a
guide menu when there is more than one action (Quick start when
`helpQuickStart` is set, Full page tour, and What changed when a page publishes
`document.documentElement.dataset.tourChangedStage`); otherwise it starts the full
tour directly. A restrained breathing accent runs until the page's first-time
guide is complete and is disabled under `prefers-reduced-motion`.

### 24.4 Coachmark (layout-safe, non-negotiable)

The spotlight + coachmark render through `createPortal(…, document.body)` — never
inside a card, grid, table, or the target — so opening a guide has **zero layout
impact**. The overlay only reads the target's `getBoundingClientRect()` and scrolls
it with `block: "nearest"`; it never mutates the target. `overlayPosition.ts`
places the card beside the target on the first side with genuine room (≥16px gap),
clamps it ≥20px inside the viewport (`document.documentElement.clientWidth`,
scrollbar-safe), and drops to a detached top/bottom-centre fallback when no side
fits — never covering the target when a clear spot exists. The card is a flex
column (`min(25rem, calc(100vw - 40px))`, `box-sizing: border-box`) whose body is
the only scroll region, so text wraps and the close/Skip/Next controls are always
visible. Placement re-runs on resize, scroll, and a `ResizeObserver` (sidebar
toggle, font load, content reflow); observers are cleaned up on close.

### 24.5 State-aware steps + contextual phases

Steps mark state-dependent targets `optional: true`; `filterAvailableManualSteps`
drops any whose target is missing/hidden, so a tour never points at an absent
control (empty states skip data-only steps; pagination/selection steps appear only
when present). Configs may add `resolveStage`/`resolveSteps` to vary the guide by
page state (Overview, Discover, Admin). Contextual phases (e.g. Overview's
foundations / first-sequence / attention) auto-open once when new data appears,
driven by a small client launcher that reads already-loaded page state — Help
never issues backend requests.

### 24.6 Persistence + accessibility

Skipping or finishing a guide stores `true` in this browser under
`sendloom.manual.completed.user:{encodedUserId}:{id}[.{stage}][.{version}]`.
The authenticated layout supplies the account ID and resets the guide when the
account changes. Older browser-wide flags have no owner and are ignored, so
returning users may see an eligible guide once more. If storage is blocked,
dismissal still works but may not persist across visits.

On an empty workspace, the starter guide opens with **Overview at a glance**.
A cancelled startup timer can be rescheduled. Opening a guide manually also
counts toward the one-guide-per-visit limit for automatic launches. Use
**Help → Quick start** to replay the starter guide at any time. The
coachmark is a `role="dialog"`; Escape closes it, focus moves into it on open and
returns to the Help button on close.

### 24.7 Adding Help to a new dashboard route

```
1. Register the route → ManualConfig in src/manuals/index.ts
2. Define page state (reuse data already loaded; no new backend calls)
3. Add stable targets: data-<area>-tour="..." (never Tailwind/text/nth-child selectors)
4. Add quick-start steps (helpQuickStart + a "starter" stage) — keep it short
5. Add full-tour steps (mark state-dependent ones optional)
6. Add contextual phases if new data unlocks controls
7. Add focused tests (registration, label, step builders, optional filtering)
8. Verify zero layout shift (the shared portal guarantees it)
```

## 25. Error Recovery and Incident Reporting

A centralized system that turns unexpected operational failures into a polished, context-appropriate recovery experience and (only when the user chooses) a privacy-preserving incident report an admin can triage — without ever exposing the reporter's identity or any personal data.

### Eligible error categories

Normalized in `src/lib/incident/app-error.ts` (`AppErrorCategory`). Operational/unexpected failures are eligible incidents; normal validation is **not**.

| Category | Example | Default recovery |
| --- | --- | --- |
| `NETWORK_OFFLINE` | browser offline | Try again (disabled while offline) + Report |
| `NETWORK_REQUEST_FAILED` | fetch threw | Try again + Report |
| `REQUEST_TIMEOUT` | aborted/timed out | Try again + Report |
| `SERVER_ERROR` / `SERVICE_UNAVAILABLE` | HTTP 500–599 / 503 | Try again + Report |
| `GMAIL_CONNECTION` / `GMAIL_AUTHORIZATION` | reconnect/refresh failed | Reconnect Gmail + Report |
| `GMAIL_SEND` | send failed | Try again + Report |
| `SEQUENCE_CREATE` / `SEQUENCE_LAUNCH` / `SEQUENCE_RELAUNCH` | run could not start | Try again + Report |
| `IMPORT_PROCESSING`, `TEMPLATE_SAVE`, `DISCOVER_PROCESSING` | feature failed unexpectedly | Try again + Report |
| `CLIENT_RENDER` | React render crash | Reload section + Report |
| `UNKNOWN` | unclassified failure | Try again + Report |

**Never an incident** (keep normal validation messages): empty/invalid input, lacking authorization, a record that genuinely does not exist, a documented limit reached, a prohibited duplicate, or a user cancellation. `categoryFromHttpStatus` returns `null` for all 4xx, and `isReportableCode` marks validation-shaped codes non-reportable.

### Centralized error normalization

`normalizeAppError()` always supplies the user-facing title/message from a hardcoded copy table — a raw backend message, stack, SQL, or provider name can never become the visible text. The client maps failures with `normalizeThrownError` / `normalizeResponseError` (`src/lib/incident/normalize-client-error.ts`). Reuse, never rebuild: this mirrors the existing `discover-public-error.ts` mapper pattern.

### Retry integration rules

- `ErrorRecoveryPanel` receives an `onRetry` callback that re-runs the caller's **existing idempotent** operation — the panel never contains business logic.
- Retry is single-flight (disabled + "Retrying…" while running), and disabled while offline.
- Retry must not create a duplicate run/import/template/report or re-send a Gmail message; rely on existing server-side idempotency/eligibility guards (e.g. the launch API's "already running" guard).
- A successful retry clears the panel locally; it does **not** auto-resolve the admin report.

### Report submission lifecycle

1. An eligible failure auto-captures one sanitized `AppErrorEvent` (`POST /api/incidents/events`, deduped by fingerprint, guarded so re-renders don't recapture).
2. Opening the report dialog creates **nothing**.
3. Clicking **Send report** creates/dedupes an `IncidentReport` (`POST /api/incidents`) and returns `INC-XXXXXX`. The button then reads "Reported"; repeat clicks are no-ops (a per-open idempotency key also makes a double-submit idempotent server-side).
4. Offline: Send is disabled with a clear "you need a connection" message — reporting is never faked.

### Anonymous reporter pseudonyms

`reporterPseudonym(userId) = HMAC_SHA256(userId, REPORT_PSEUDONYM_SECRET)`, shown as `U-7F2A-91C4`. Stable per user, different across users, not reversible without the secret, derived **server-side only**. Never the email, never a bare SHA-256, never the raw DB id. It is the only identity an admin sees.

### Encrypted identity references

If a reversible link is needed for internal follow-up, the raw user id is stored AES-256-GCM encrypted (`encryptReporterRef`, keyed by `REPORT_IDENTITY_ENCRYPTION_KEY`, unique IV + auth tag per row, cloning the `hunter-crypto.ts` pattern). The admin-facing DTOs in `src/services/incident-reports.ts` **omit** the `encryptedReporter*` columns entirely; there is no admin "reveal identity" action and plaintext ids are never logged.

### Diagnostic allow-listing and redaction

The stored `sanitizedContext` is **built** from an explicit allow-list (`buildSafeDiagnostics`), not scraped-then-cleaned. Free-text notes pass through `redactFreeText` (emails/phones/tokens removed, ≤1000 chars, no HTML) and a final `sanitizeAuditMetadata` pass. Stored fields are limited to: feature, operation, route pathname (query stripped), HTTP status, safe category/code, correlation id, app version, browser/OS family, online flag, retry count, `gmailConnected` boolean, allow-listed sequence state, sanitized feature flags, and fingerprints. **Never stored:** name, email, raw user id, Gmail address, tokens/cookies/headers, IP, contacts/recipients, subjects/bodies/attachments, raw request bodies, raw provider responses, or SQL.

### Report deduplication

A `diagnosticFingerprint` (category + feature + operation + internal code + route template + stack fingerprint + app version — no PII) groups occurrences. An identical failure from the same pseudonym within **15 minutes** updates the existing report (`occurrenceCount++`, `lastSeenAt` advances, `firstSeenAt` preserved, severity re-derived) instead of creating a new admin row.

### Report rate limits

Per pseudonym (never email/IP): **5 reports/hour, 20/day**; auto error-event capture has its own separate, looser limit. When limited the user sees "This issue has already been recorded. You do not need to submit it again." — no counters or keys are exposed.

### Correlation IDs

GraphQL already mints a per-request UUID (`src/graphql/context.ts`); REST error paths use `newRequestId()` (`req_…`, `src/lib/request-id.ts`). The safe id is returned to the client, captured into the normalized error, and stored on the report so an admin can find the matching server logs without seeing the user.

### Admin incident workflow

`/admin/operations/incidents` (Operations → Incidents, `requireAdminUser`). The list + detail modal show only safe fields and the anonymous code. Statuses: `NEW → INVESTIGATING → RESOLVED → IGNORED` (reopen supported); admins can add internal notes (never returned to the reporter). Severity (`CRITICAL/HIGH/MEDIUM/LOW`) is derived server-side from category + occurrence count — the client cannot set it. Admin actions audit `incident.viewed`, `incident.status_changed`, `incident.note_added` via the existing `recordAuditEvent` (audit metadata excludes the encrypted reporter identity).

### Privacy guarantees (summary)

Admins never see name, email, username, phone, raw user id, Gmail address, imported-contact identity, IP/geolocation, tokens, message content, or the encrypted-identity columns. Reporter identity is HMAC-pseudonymized; any reversible reference is authenticated-encrypted, server-only, and omitted from every client response.

### Developer integration

Wire a feature's operational failures to the shared panel with the `useErrorRecovery` hook + `ErrorRecoveryPanel`. Validation/4xx keeps its own message; only offline/timeout/5xx escalate.

```tsx
const recovery = useErrorRecovery({ feature: "Sequences", operation: "Launch sequence" });

async function launch() {
  try {
    const res = await fetch(`/api/campaigns/${id}/launch`, { method: "POST" });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      // 5xx → incident panel; 4xx stays your existing inline/toast message.
      if (!recovery.failFromResponse(res, body)) {
        showError(body.error ?? "Could not launch the sequence.");
      }
      return;
    }
    recovery.clear();
    router.refresh();
  } catch (error) {
    recovery.failFromThrown(error); // offline / timeout / network
  }
}

return (
  <>
    <button onClick={() => void launch()}>Launch</button>
    {recovery.error ? <ErrorRecoveryPanel error={recovery.error} variant="inline" onRetry={launch} /> : null}
  </>
);
```

For Gmail authorization failures, render the panel (or `GmailReconnectNotice`) with `category: "GMAIL_AUTHORIZATION"` and pass a sender-specific `reconnectHref`. As a route-level fallback, the app + global error boundaries already render a Report option for `CLIENT_RENDER`.

**Rule:** never pass raw request bodies, user emails, access/refresh tokens, recipient lists, or message content into `context`/`onRetry`. Provide only safe labels (feature, operation) — the backend derives identity, severity, correlation, and the encrypted reference.

### Configuration

`REPORT_PSEUDONYM_SECRET` and `REPORT_IDENTITY_ENCRYPTION_KEY` are server-only (never `NEXT_PUBLIC_`), required in production, and fall back to `SESSION_SECRET` in development. New Prisma models: `AppErrorEvent` and `IncidentReport` (migration `20260627120000_add_incident_reporting`).

## 26. Automatic Delivery-Failure Detection (Gmail Bounce Monitoring)

Gmail can accept a send and only later receive an asynchronous bounce from Mail Delivery Subsystem (e.g. `550 5.1.1 User Unknown`). This system detects those delivery-status notifications (DSNs) automatically, records the permanent failure evidence, marks the recipient **Skipped** (`SUPPRESSED`), adds the address to suppression with a hard-bounce reason, and blocks every future send to it.

### Gmail permission (incremental authorization)

- Sending uses `gmail.send`; bounce detection additionally requires the mailbox-read scope `gmail.readonly` (already part of `GOOGLE_CONNECT_SCOPES`, shared with reply sync). `gmail.metadata` is not sufficient — DSN bodies (`message/delivery-status` parts) are unreadable in metadata format, and `https://mail.google.com/` is deliberately NOT requested.
- Senders connected before the read scope keep sending normally. Their capability shows **Permission required** until they reconnect (`SenderProfile.oauthScope` records what was actually granted; `senderHasBounceReadScope` checks it).
- Keep Gmail disclosures consistent with `/privacy`. Reply matching checks recent inbox headers before the app knows which messages relate to a sequence. Matched replies can include a snippet. Bounce detection checks headers before fetching suspected delivery reports in full. Follow-up checks use the original thread’s metadata.

### Architecture

```
sender connects (scope granted)
  → users.watch registered on INBOX → Pub/Sub topic (GMAIL_PUBSUB_TOPIC)
  → push → POST /api/webhooks/gmail-pubsub (authenticated, acks in <1s, work runs after the response)
  → history.list from the stored per-sender history id (messageAdded only)
  → per-message DSN filtering (metadata headers only) → format=full fetch for likely DSNs
  → parse → classify → correlate → persist → advance history id
```

Key modules: `src/lib/gmail-dsn.ts` (pure detection/parsing/classification), `src/lib/gmail.ts` (watch/history/message API calls), `src/services/bounces.ts` (orchestration), `src/app/api/webhooks/gmail-pubsub/route.ts` (push endpoint), `src/app/api/senders/[id]/sync-bounces/route.ts` (one-time backfill).

Per-sender state on `SenderProfile`: `gmailWatchHistoryId` (last processed position), `gmailWatchExpiresAt`, `gmailWatchStatus` (`ACTIVE`/`PERMISSION_REQUIRED`/`RECONNECT_REQUIRED`/`RENEWAL_FAILED`), `gmailWatchError` (safe category), `bounceLastSyncedAt`, `bounceBackfillCompletedAt` (migration `20260701120000_gmail_bounce_monitoring`).

### Watch renewal and cron fallback

Gmail watches expire after ~7 days. The existing campaign cron (`/api/cron/campaigns`) calls `renewExpiringGmailWatches()` (re-registers watches missing or expiring within 24h — idempotent, no-ops when nothing is due) and `syncDueSenderBounces()` (history-based fallback sync every ≥10 min per sender, so missed pushes — or a deployment without Pub/Sub — still converge). Persistent authorization failures mark the sender `RECONNECT_REQUIRED`; transient registration failures mark `RENEWAL_FAILED` and are retried on the next tick. Bounce-monitoring failures never block sending.

### Pub/Sub webhook security

`POST /api/webhooks/gmail-pubsub` accepts a push only when the shared URL token matches (`GMAIL_PUBSUB_VERIFICATION_TOKEN`, constant-time compare) or the Pub/Sub OIDC bearer validates (`GMAIL_PUBSUB_AUDIENCE`, optional `GMAIL_PUBSUB_SERVICE_ACCOUNT`). With neither configured it rejects everything. The payload is untrusted: it only names a mailbox; the sender is resolved server-side by `fromEmail` and all reads use that sender's own token. Pub/Sub message ids are deduplicated in Redis; malformed-but-authenticated bodies are acked (204) and dropped so poison messages never loop. Mailbox addresses, tokens, and bodies are never logged.

### History processing, first sync, and bounded recovery

`syncSenderBounces` pages `history.list` (messageAdded records only, capped at 200 messages/run) and advances `gmailWatchHistoryId` only after processing succeeds. A 404 (history id too old) triggers ONE bounded recovery pass: a narrow query (`from:mailer-daemon OR from:postmaster OR subject:"Delivery Status Notification" OR subject:Undeliverable`, `newer_than:7d`, ≤100 messages), then re-anchors at the current profile history id. There is never an unbounded mailbox scan.

**First sync** anchors the cursor at the current profile history id AND runs the same bounded recent DSN scan (7 days, ≤100 messages). Anchor-only initialisation would permanently skip any bounce that arrived before monitoring started — that is exactly how a real `550 5.1.0 Address Rejected` bounce was missed in production. Every branch emits the `[bounce-sync] Processed Gmail delivery notifications.` summary (counts + sender id only, never recipient addresses).

### Reply sync vs bounce sync (independent, never competing)

The two mailbox consumers use fully independent cursors — reply sync windows on `lastReplySyncAt` timestamps (Gmail `q=after:` queries), bounce sync advances the Gmail history id — so neither can consume mailbox events the other still needs, in either execution order. A source-assertion test enforces this.

A bounce arrives in the SAME thread as the original send and carries `References` headers, so it looks exactly like a reply to the reply matcher. `mapReplyCandidate` therefore excludes anything matching `looksLikeDeliveryNotification` (single-signal: mailer-daemon/postmaster sender, Mail-Delivery-Subsystem display name, DSN subject, `multipart/report`, `Auto-Submitted`, or `X-Failed-Recipients`) BEFORE reading references — a DSN is never stored as a human reply. For DSNs that an older deploy already stored as replies, the bounce processor heals them: `removeDeliveryNotificationStoredAsReply` deletes the bogus `InboundReply` and recomputes the job's `replyCount`/`repliedAt` from its remaining genuine replies.

### DSN filtering and parsing

A message is inspected further only with strong signals (`isLikelyDeliveryStatusMessage`): `multipart/report; report-type=delivery-status` alone qualifies; otherwise ≥2 of {mailer-daemon/postmaster sender address, DSN-like subject, `Auto-Submitted`, `X-Failed-Recipients`}. A display name alone never qualifies. Parsing (`parseDeliveryStatusFromGmailMessage`) works on Gmail's already-parsed MIME tree: structured `message/delivery-status` fields first (`Final-Recipient`, `Original-Recipient`, `Action`, `Status`, `Diagnostic-Code`, `Remote-MTA`, `Reporting-MTA`), Gmail text patterns ("Address not found", "User Unknown", …) only as fallback. Size limits: 1 MB per message, 64 KB per decoded part, ≤25 recipients, 500-char fields. Only bounded structured fields leave the parser — raw bodies are never returned or stored.

### Classification (`classifyDeliveryError`)

`src/lib/delivery-classification.ts` is the shared source for send-time Gmail errors, DSNs, provider webhooks, and historical read-time projection. It records a diagnostic reason, ownership, user-facing disposition, retry eligibility, and whether the **recipient address itself** is proven invalid. The DSN parser still extracts bounded evidence; the shared classifier decides how that evidence affects a recipient. See [Delivery rejection classification and rollout](./DELIVERY_REJECTION_CLASSIFICATION.md) for the evidence matrix, provider references, migration, and repair procedure.

- **Address-specific proof** (for example a confirmed nonexistent mailbox, invalid recipient syntax/domain, or Microsoft directory rejection with its identifying diagnostic): `recipientValidity: INVALID`; mark the job **Skipped**, upsert an exact-address suppression, and prohibit retry. A bare SMTP 5xx/5.1.0 code or generic rejection is not enough.
- **Terminal external rejection without address proof** (policy, spam, content, attachment, routing, sender reputation, or generic Gmail rejection): a neutral **Invalid** delivery outcome with `recipientValidity: UNKNOWN`; no invalid-address suppression and no automatic or manual retry of that attempt. Analysis reports it as a provider rejection rather than an internal application error.
- **Temporary or delayed delivery**: **Deferred** without suppression. A DSN `Action: delayed` means the receiving provider is already handling retry; Sendloom does not resubmit the original message. A final failed DSN ends that attempt.
- **Sender authentication or quota**: **Paused** with reconnect or capacity guidance, without suppressing the recipient. A retry requires the applicable account recovery or safe pre-send state.
- **Internal processing problem**: **Needs attention**; it does not prove a bad recipient. An uncertain post-submission timeout or network failure is **Delivery unconfirmed** and is not automatically sent again.

The classifier's `retry` value (`NEVER`, `SAFE`, `AFTER_ACCOUNT_RECOVERY`, or `PROVIDER_MANAGED`) is checked alongside persisted status and the durable submission claim. The sequence's **Retry failed recipients** control only appears for eligible finished runs and jobs with positive safe-retry or account-recovery evidence. A terminal external rejection does not become retryable merely because the address was not suppressed.

### Correlation

Matching order (always scoped to the reporting sender's own jobs, ≤30 days): ① original RFC `Message-ID` — Sendloom now generates it at send time (`provider.ts#generateRfcMessageId`, embedded via MailComposer) and stores it in `RecipientJob.metadata.rfcMessageId`; ② Gmail thread association (DSNs arrive in the sent message's thread; thread message ids ↔ `providerMessageId`); ③ normalized failed recipient + sender + bounded window. An unmatched bounce records a safe diagnostic event (no address in the payload) and changes no recipient state.

### Persistence and idempotency

- One DSN Gmail message = one `ProviderEvent` row (`provider: "gmail-dsn"`, `eventType: BOUNCED`, unique key) — the atomic processed-once gate.
- `Suppression` gains structured failure detail: `enhancedStatusCode`, `failureCategory`, `firstFailedAt`, `lastFailedAt`, `failureCount`, `sourceGmailMessageId`. Reprocessing the same Gmail message never increments counts. An existing `UNSUBSCRIBED` record keeps its reason (never relabelled as a failure) while still recording the failure detail.

### Skipped vs Invalid vs Failed (the semantic model)

A hard bounce means the ADDRESS is bad — Sendloom worked correctly and learned the recipient can't be contacted. It is never presented as an application failure:

```
Hard bounce / invalid recipient
→ internal delivery outcome: permanent recipient failure (metadata
  failureCode HARD_BOUNCE_RECIPIENT + failureCategory, ProviderEvent,
  suppression detail — the evidence is never rewritten)
→ sequence disposition: Skipped · Address not found (status SUPPRESSED;
  calm neutral row, no Retry, excluded from Needs attention/Delivered)
→ Overview: Skipped (neutral icon/tone, excluded from Issues and Needs
  attention)
→ Discover quality: Invalid (never counted Usable)
→ future sends: blocked at validation, queue creation, and the final
  worker guard — no Gmail call, no send capacity consumed
```

```
Sendloom internal error or sender configuration problem
→ sequence disposition: Needs attention or Paused
→ Overview: Needs attention / Issue when operator action is required
→ Retry or reconnect only when the classifier and submission state permit it
```

- **Unsubscribed** = opted out. Shown as "Skipped · Unsubscribed" in sequences; never merged into invalid-address statistics.
- **Suppressed** (manual block / complaint) = "Skipped · On the suppression list".
- Suppression remains the internal enforcement mechanism for all of these; reasons stay distinguishable in the suppression log ("Hard bounce", "Invalid address", "Unsubscribed", …).
- `buildRecipientActivityItem`, `classifyRecipientOverviewDisposition`, and `isPermanentRecipientAddressFailure` share the same permanent-address rule. Rows written as FAILED by the pre-Skipped implementation are normalized at read time, and `repairHardBouncedRecipientDispositions` (run on every cron tick, idempotent) converts them durably so run counts agree.

### Future-send blocking

Layers: sequence validation and queue creation (existing suppression checks), retry-failed re-check (existing), and a **mandatory final worker guard** in `processRecipientJob` — live suppression is re-checked immediately before the Gmail call; a suppressed recipient is marked `SUPPRESSED` with a reason, Gmail is never called, and no daily-cap or per-minute send capacity is consumed. Matching is normalized lowercase.

### Discover integration

Person email statuses are overlaid at read time (`overlayEmailCandidateStatus` precedence: UNSUBSCRIBED → SUPPRESSED → FAILED → stored status), in both the people list and `Company.emailStatusCounts`, so the quality summary and table always agree and re-generating an email can never resurrect a failed address. `FAILED`/`UNSUBSCRIBED` are presentation-only enum values — never stored on person rows. Failed people stay visible (transparency) with the badge hint "This address previously returned a permanent delivery failure and will be skipped", are never counted Usable, appear in the quality meter, and are skipped by export/Add-to-Imports through the existing suppression-aware review.

### One-time recent sync

"Sync recent delivery failures" (sender card on /campaigns → `POST /api/senders/[id]/sync-bounces`) scans only likely DSN messages from the last 30 days, capped at 200, idempotent per message, and marks `bounceBackfillCompletedAt` so it never rescans.

### Per-sequence checks: manual and automatic

Two entry points run the *same* shared service, `checkSequenceBounces`
(`src/services/sequence-bounce-check.ts`): one classifier, one suppression writer,
one rollup resync. Neither ever sends email, and neither returns Gmail message
content — the result is counts only.

The service performs a one-time recent backfill for mailboxes that predate bounce
monitoring (a no-op afterwards), a forced incremental sync from the stored history
position, and a broader but bounded scan limited to the sequence's run window and
scoped to that campaign's jobs. It then repairs stored rows whose evidence already
proves an invalid address, covering bounces an earlier idempotency gate consumed.
Running it twice reports zero updates the second time.

Outcomes are typed: `not_found`, `sender_unavailable` (non-Gmail sender),
`sender_disconnected` (no refresh token), `gmail_unavailable` (transient outage or
rate limit that repaired nothing), or `ok` with a summary of Gmail messages checked,
DSNs found, rows reclassified, recipients newly marked invalid, suppressions written,
whether rollups changed, recipients already known invalid, and how many missing Gmail
messages or threads were skipped.

**Manual.** The **Check bounces** button on sequence detail posts to
`/api/campaigns/[id]/sync-bounces` (6 requests/min per user, `maxDuration` 60 s). It
is deliberately separate from the Refresh-validation action — validation checks setup
*before* a launch, this reads delivery reports for messages already sent — and stays
available for completed sequences.

**Automatic.** `runAutomaticSequenceBounceChecks`
(`src/services/sequence-bounce-monitor.ts`) runs on every backend campaign tick — the
cron route in production, the standalone scheduler locally — *after* send work and in
its own error guard, so monitoring and sending never mask each other's failures. No
browser tab, page poll, or button click is involved.

Cadence is enforced by a per-run checkpoint under
`CampaignRun.progressSnapshot.bounceMonitor`:

| Constant | Value | Meaning |
| --- | --- | --- |
| `ACTIVE_BOUNCE_CHECK_INTERVAL_MS` | 5 minutes | While a run is `RUNNING`, at most one check per interval. |
| `COMPLETION_FOLLOW_UP_DELAY_MS` | 10 minutes | Delay before the single post-completion follow-up, for late-arriving bounces. |
| `MAX_COMPLETION_CHECKS` | 2 | One immediate final check plus one follow-up, then automatic checks stop. |
| `COMPLETED_RUN_LOOKBACK_MS` | 24 hours | Runs completed longer ago than this are left to the manual button. |

Per-tick bounds (at most 3 campaigns, a ~25 s budget, and a 50-candidate scan limit)
keep monitoring from crowding out sending; a backlog simply drains over later ticks.
Selection is purely status- and time-based — no company, domain, sender, or recipient
is ever special-cased.

```mermaid
sequenceDiagram
    participant Cron as Cron / scheduler tick
    participant Mon as sequence-bounce-monitor
    participant Chk as sequence-bounce-check
    participant GM as Gmail API
    participant DSN as gmail-dsn parser
    participant DB as Prisma
    participant UI as Sequence UI
    Cron->>Mon: after send work, guarded
    Mon->>DB: read candidate runs + bounceMonitor checkpoint
    DB-->>Mon: runs due for a check
    loop bounded per tick
        Mon->>Chk: checkSequenceBounces(campaignId, userId)
        Chk->>GM: bounded history / DSN scan
        GM-->>Chk: candidate messages
        Chk->>DSN: parse + classify
        DSN-->>Chk: permanent / temporary
        Chk->>DB: reclassify jobs, write INVALID_EMAIL suppressions, resync rollups
        Chk-->>Mon: counts only
        Mon->>DB: update checkpoint (lastCheckAt, outcome, counters)
    end
    Mon-->>Cron: bounceMonitor result in the response
    UI->>DB: next render shows Skipped recipients
```

### Troubleshooting

- **Permission required** → the sender predates the read scope; reconnect Gmail.
- **Reconnect required** → Google revoked/expired the refresh token; reconnect (sending shows the same state).
- **Temporarily unavailable / RENEWAL_FAILED** → watch registration failing (check `GMAIL_PUBSUB_TOPIC` + topic IAM: grant `gmail-api-push@system.gserviceaccount.com` the Pub/Sub Publisher role). Cron retries automatically; sending continues.
- **Bounces not appearing with Pub/Sub unconfigured** → the cron fallback still syncs every ~10 min per sender; check `/api/cron/campaigns` output (`watchRenewal`, `bounceSync`).
- **Unmatched bounces** → recorded as `gmail-dsn` ProviderEvents with `matched: false` and logged as `[bounce-sync] Delivery notification could not be correlated.`; no recipient state is changed.
- **No `[bounce-sync]` logs at all** → the sync never ran: check that the deployed environment actually executes `/api/cron/campaigns` (Vercel cron runs only on the production deployment — a branch preview gets no cron), or trigger "Sync recent delivery failures" on the sender card.
- **A bounce shows as a reply** (recipient marked replied) → predates the DSN exclusion; reprocessing the message through any bounce sync heals the stored reply automatically.

## 27. Analysis Workspace

Analysis is the reporting surface: six tabs over the user's own stored outreach data, answering "what happened, and is it getting better or worse?". It is read-only. It never sends, retries, pauses, or modifies anything.

### 27.1 Routes and shared shell

| Page | Route | `page` key | Subtitle in the UI |
| --- | --- | --- | --- |
| Summary | `/analysis` | `overview` | A quick view of outreach performance. |
| Engagement | `/analysis/engagement` | `engagement` | Track engagement across your outreach. |
| Sequences | `/analysis/sequences` | `sequences` | Compare sequence and template performance. |
| Reliability | `/analysis/reliability` | `reliability` | Understand failures, pauses, and sending health. |
| Senders | `/analysis/senders` | `senders` | Compare connected Gmail senders and capacity. |
| Opt-outs | `/analysis/opt-outs` | `opt-outs` | See when people opt out and which emails were skipped. |

Each route is a thin server component that calls `requireUser()` and renders `<AnalysisWorkspace page="…" />`. Everything else lives in the shared client shell (`src/components/analysis/analysis-workspace.tsx`):

- **Header** — "Analysis", the page subtitle, the date-range control, and the Export button. Carries `data-tour="analysis-header"`.
- **Tab bar** — the six tabs as links that preserve the current `from`/`to` in the query string. The active tab is marked `aria-current="page"` and tracked by an animated underline; each tab carries a stable `data-tour="analysis-tab-*"` attribute for the guided tour. The underline is driven by two near-critically-damped springs whose position and velocity live at module scope, because the six routes are separate pages and the workspace remounts on every tab switch. Under `prefers-reduced-motion: reduce` the underline snaps instead of animating.
- **Metric strip** — the page's headline metrics, each with an icon, value, detail line, an information tooltip, and (where meaningful) a prior-period comparison.
- **Visuals** — the page-specific chart grid.
- **Footer note** — an information tooltip about freshness plus the standing caveat that analytics are calculated in UTC and may not reflect real-time data.

States: a skeleton layout while the first payload loads; a full-page error card with **Try again** when nothing has loaded; an inline error strip with **Retry** when a refresh fails but stale data is still on screen; and an "Updating Analysis…" bar during a background refresh. Every metric that cannot be computed renders an em dash rather than a misleading zero.

### 27.2 Architecture

```mermaid
flowchart LR
    B["Browser: /analysis/*"] --> W["AnalysisWorkspace (client)"]
    W --> N["normalizeAnalysisDateRange"]
    W --> F["fetch /api/analysis/[page]?from&to"]
    F --> R["Route handler: requireApiUser + page validation"]
    R --> S["getAnalysisPageData (src/services/analysis.ts)"]
    S --> P["Prisma"]
    P --> PG["PostgreSQL: Suppression, FollowUpDelivery, GmailSubmission, SendLedger, RecipientJob, CampaignRun, Campaign, Template, InboundReply, ProviderEvent, SenderProfile, AuditLog"]
    S --> Pay["Normalized page payload"]
    Pay --> W
    W --> C["Recharts visuals + metric strip"]
    W --> X["buildAnalysisCsv → client download"]
```

The client owns range state and rendering; the service owns aggregation. The route handler is thin: authenticate, validate the page key, normalize the range, delegate, and return `private, no-store` JSON.

```mermaid
sequenceDiagram
    actor User
    participant UI as Analysis UI
    participant API as GET /api/analysis/[page]
    participant SVC as Analysis service
    participant DB as Prisma / PostgreSQL
    participant EXP as buildAnalysisCsv
    User->>UI: Open a page or change the range
    UI->>UI: normalizeAnalysisDateRange(from, to)
    UI->>API: fetch with credentials, AbortController
    API->>API: requireApiUser, isAnalysisPage, normalize range
    API->>SVC: getAnalysisPageData(userId, page, range)
    SVC->>DB: load current + prior period, campaigns, senders
    DB-->>SVC: rows
    SVC-->>API: normalized payload
    API-->>UI: JSON (private, no-store)
    UI-->>User: metric strip + charts
    User->>UI: Click Export
    UI->>EXP: buildAnalysisCsv(payload)
    EXP-->>UI: CSV text
    UI-->>User: Blob download named for the page and range
```

Every fetch is aborted when the page, range, or retry key changes, so a slow request cannot overwrite newer data.

### 27.3 Date range

Only two presets are queryable, defined in `src/lib/analysis.ts`:

| Preset | `days` | Description shown in the picker |
| --- | --- | --- |
| Last 7 days | 7 | Recent outreach performance |
| Last 30 days | 30 | Monthly outreach performance |

`normalizeAnalysisDateRange` accepts `from`/`to` as `YYYY-MM-DD` UTC date keys and falls back to the latest seven UTC calendar days whenever the request is not one of the presets — a reversed range, a future end date, an arbitrary custom span, a period longer than 30 days, or a malformed key. There is no custom-range picker and no 90-day option. The same function runs on the client and inside the API route, so the UI and the payload can never disagree about the effective range.

Ranges are inclusive UTC calendar days. Each range also computes an immediately preceding equal-length **prior period** used for every comparison. Changing the preset rewrites `from`/`to` with `router.replace` (no scroll, no new history entry), so the range survives reload and deep links.

The picker is a `role="menu"` with `menuitemradio` options: Escape closes and returns focus to the trigger, Arrow Up/Down cycle options, and clicking outside closes it.

### 27.4 Metric definitions

These definitions apply across all six tabs.

| Term | Precise meaning |
| --- | --- |
| **Confirmed send** | A `SendLedger` row inside the range, deduplicated by recipient job (`job:<recipientJobId>`, or `ledger:<id>` when no job is linked), keeping the earliest send time. Gmail accepted the message. It is **not** proof of delivery to an inbox. |
| **Unique tracked open** | A confirmed-send recipient with a recorded `OPENED` provider event, or (as a fallback) a recipient job whose status is `OPENED` and whose `updatedAt` falls in range. Directional only — image blocking suppresses opens, and proxy prefetching can inflate them. |
| **Open rate** | Unique tracked opens ÷ confirmed sends, as a percentage rounded to one decimal. |
| **Unopened** | Confirmed sends minus unique tracked opens, floored at zero. Engagement page only. |
| **Unique matched reply** | A confirmed-send recipient with at least one `InboundReply` correlated back to their recipient job. Mailbox replies that cannot be matched to a recipient job are not counted. |
| **Reply rate** | Unique matched replies ÷ confirmed sends. |
| **Targeted recipients** | Sum of `CampaignRun.totalRecipients` across runs active in the range — people queued for outreach, before any send occurred. |
| **Needs attention** (Summary) | Permanent failures plus suppressed recipients. Pacing and safety waits are excluded. |
| **Retryable failure** (Reliability) | A recipient diagnostic classified `retryable`: Gmail temporary failures, queue/database errors, explicit rate limits, `RETRYING` status, or `metadata.retryable === true`. |
| **Permanent failure** (Reliability) | A recipient diagnostic classified `permanent`: invalid recipient, missing template variables, sender disconnected, attachment/storage problem, provider rejection, or an unclassifiable `FAILED` row. |
| **Safety pause** | A run whose `progressSnapshot.pauseReason` is `DAILY_SEND_LIMIT` or `GMAIL_SENDER_LIMIT`, paused inside the range. Never a recipient failure. |
| **Sender capacity** | The current rolling 24-hour Sendloom safety window for that sender (`GMAIL_DAILY_SEND_SAFETY_LIMIT`), not Gmail's official quota. Sendloom cannot read Gmail's real quota. |
| **Sequence status** | The status of the sequence's most recently updated run in range, falling back to the campaign status. `WAITING_FOR_SLOT` is displayed as "Waiting". |
| **Schedule type** | `Campaign.scheduleType` normalized to Immediate, Once, or Recurring; unknown or null values become Immediate. |
| **Prior-period comparison** | Counts render as a percentage change; rates render as a percentage-point change. With no prior activity the label is "New activity" or "No prior data"; identical values render "Flat vs prior period". |
| **Ranking minimum** | `ANALYSIS_MIN_RANKING_SENDS = 20`. Sequences, runs, templates, and best-day cells below this are excluded from rankings or marked as not meeting the minimum, so a 1-of-1 reply never shows as a 100% leader. |

Failure classification lives in `classifyAnalysisFailure` and reads only stored diagnostics: `metadata.blockedBy`, failure codes, provider error reason/status, `lastError`, and the recipient status. Pacing markers (`DAILY_SEND_LIMIT`, `GMAIL_SENDER_LIMIT`, `GMAIL_SENDER_PACING`) are classified as *pacing*, never as failures.

### 27.5 Summary (`/analysis`)

Answers: how is outreach performing overall, and what changed?

- **Metrics:** Sent, Opened (with open rate), Replies (with reply rate), Needs attention.
- **Outreach activity** — daily sent/opened/replied series across the range.
- **Outcome mix** — three mutually exclusive categories: Replied, Opened (without a reply), and No tracked engagement. They always sum to confirmed sends.
- **Journey funnel** — Targeted → Sent → Opened → Replied, each stage carrying its conversion against the previous meaningful stage.
- **Best days** — confirmed sends and reply rate by UTC weekday (Monday first), flagged when a day meets the 20-send minimum.
- **Top movers** — up to four qualified sequences ranked by reply-rate change against the prior period; with no prior sample, unique replies break the tie and the detail line says so.

Empty state: with no sends and no targeted recipients, `hasData` is false and the visuals render their own empty copy.

### 27.6 Engagement (`/analysis/engagement`)

Answers: how do recipients interact, and when?

- **Metrics:** Sent, Opened, Unopened, Replied.
- **Engagement trends** and **Rate trends** — absolute counts and open/click/reply rates over the range. The click series appears only when at least one click was recorded in the period (`clickAvailable`); otherwise it is omitted rather than drawn as a flat zero.
- **Engagement journey** — the Summary funnel plus the Unopened stage, with a plain-language insight line.
- **Send-time heatmap** — UTC weekday × six four-hour blocks, coloured by reply rate, with each cell marked for whether it meets the 20-send minimum.
- **Schedule type mix** — confirmed sends split across Immediate, Once, and Recurring.

### 27.7 Sequences (`/analysis/sequences`)

Answers: which sequences and templates actually earn replies?

- **Metrics:** Total sequences (distinct sequences created or carrying run/send activity in range), Running now, Best reply rate (unavailable until a sequence clears 20 sends), Needs review.
- **Needs review** counts sequences with a permanent recipient failure, a failed state, or under a 5% reply rate after clearing the minimum sample.
- **Top sequences by reply rate** — up to six qualified sequences.
- **Volume vs replies scatter** — one point per sequence with sends, carrying targeted count and current status.
- **Template performance** — up to six templates with at least 20 sends, ranked by reply rate, including how many sequences used each.
- **Sequence status mix** — current status distribution of the runs in range.
- **Standout runs** — up to five individual runs with at least 20 sends, ranked by reply rate then volume.

### 27.8 Reliability (`/analysis/reliability`)

Answers: what went wrong, what is retryable, and what is merely waiting?

- **Headline metrics:** Successful sends, Retryable issues, Application issues, External rejections. Safety pauses remain available in the pacing panel, operational events, and CSV export.
- **Failure reasons** — the top eight diagnostic categories with counts and shares: Invalid recipient, Gmail temporary failure, Rate limited, Suppressed, Sender disconnected, Missing variables, Permanent provider rejection, Attachment or storage issue, Unknown.
- **Run state distribution** — current state of every run active in range.
- **Operational events** — daily retries, safety pauses, and resumed runs, derived from retry counts, pause snapshots, and audit actions.
- **Pacing** — recipients currently held by pacing rules (a live query, not a range aggregate), send-window pauses in range, and the next recovery time.
- **Attention** — up to four rules raised only when stored diagnostics cross a threshold: high invalid recipients (≥5% of handled recipients), increased safety pauses vs the prior period, rising permanent failures, senders needing reconnect, and mapping-related skips.

Pacing waits are never presented as failures anywhere on this page.

### 27.9 Senders (`/analysis/senders`)

Answers: how is each connected Gmail sender doing?

- **Metrics:** Connected senders, Total sent, Avg reply rate, Remaining capacity (percent of the combined rolling 24-hour window, with the absolute remaining/total in the detail line; unavailable when no connected sender reports a limit).
- **Per-sender rows** carry sent, opened, replied, reply rate, and a capacity block (limit, used, remaining, percent used, reset time, availability).
- **Health** is derived from stored connection facts only:

  | Health | Condition |
  | --- | --- |
  | Reconnect needed | No refresh token, a watch status of `RECONNECT_REQUIRED`/`PERMISSION_REQUIRED`/`RENEWAL_FAILED`, or a stored reply-sync error |
  | Pacing wait | A run in range is paused for this sender with a daily/sender-limit reason |
  | Synced | A recorded reply sync, bounce sync, or an active Gmail watch |
  | Healthy | Connected with none of the above signals |

- **Recent changes** — up to five deduplicated, most-recent-first events inside the range: reconnect required, replies synchronized, delivery-health status refreshed, and sender entered a pacing wait.

Credentials are never returned to this page. Capacity is read per sender through the same rolling-window helper the send path uses; a capacity read failure is logged server-side and the sender simply reports zero limit rather than failing the page.

### Opt-outs after Senders

The last tab in Analysis combines daily totals against the preceding equal period with a source donut and a sequence breakdown. The Opt-outs link appears directly below Senders in the Analysis submenu. There is no separate recipient directory. The authenticated `GET /api/analysis/opt-outs` response and CSV contain aggregate counts only.

- Opt-outs count first recorded requests per workspace address in the local 7- or 30-day range. Initial, follow-up and unknown attribution refer to the link used.
- The rate divides requests recorded in the period by confirmed sequence sends in that period, including replies sent as follow-ups. Requests from older emails can push the ratio above 100%. No sends yields a dash. The denominator excludes tests and ledger rows without a provider message ID.
- Follow-ups skipped counts retained delivery rows marked `SKIPPED` for `UNSUBSCRIBED` during the selected period. It excludes other skip reasons and future sends that were never queued.
- The table includes small sequences, ranks by count or rate and initially shows five rows. Use the magnifying glass beside Count and Rate to search all sequence names in the selected period, including rows outside the top five. Press Escape or the close icon to clear the search. The charts and CSV still cover the entire period. Count scales bars to the highest count. Rate ranks by opt-outs divided by sends and shows each source’s contribution on a labeled scale. The scale runs from zero to 1%, 10%, or 100% depending on the highest rate and extends in 100-point increments above 100%. Sequences without sends rank last in Rate and show a dash. Search keeps the scale fixed. Removed sequences retain their attribution under “Deleted sequence”.

### 27.10 Export

Export is a client-side CSV built by `buildAnalysisCsv` (`src/lib/analysis-export.ts`) from the payload already on screen. There is no server export endpoint.

- **Scope:** the current page and the current range only.
- **Filename:** `sendloom-analysis-<page>-<from>-to-<to>.csv`.
- **Header block:** a title row with the page key, a UTC date-range row, then a blank row.
- **Metric block:** `Metric, Value, Detail` for every metric in the strip; percentages are written with a `%` suffix.
- **Page block:**

  | Page | Columns |
  | --- | --- |
  | Summary, Engagement | Date, Sent, Opened, Clicked, Replied, Open rate, Click rate, Reply rate |
  | Sequences | Sequence, Sent, Replies, Reply rate, Status |
  | Reliability | Failure / outcome category, Count, Share |
  | Senders | Sender, Sent, Opened, Replied, Reply rate, 24h used, 24h limit, Health |
  | Opt-outs | Daily counts and prior dates, then sequence totals, message type counts, sends and rate |

- Values containing a comma, quote, or newline are quoted and internal quotes doubled.
- With no data the file still contains the header and metric blocks; the page block is simply empty.
- The button is disabled until a payload has loaded, and while loading or exporting.
- Authentication applies to the underlying data fetch. The export itself is a local Blob download and issues no additional request.

### 27.11 Responsive, theme, and accessibility behavior

The workspace is a fluid grid: chart rows collapse from two or three columns to one on narrow viewports, the metric strip scrolls horizontally rather than squeezing, and the tab bar scrolls the active tab into view. Because the sidebar is a layout sibling rather than an overlay, collapsing or expanding it re-measures the tab underline through a `ResizeObserver`, so the indicator stays aligned in both sidebar states.

Colors come from the shared `--analysis-*` token layer scoped to the workspace, so charts read correctly in both light and dark themes. Tooltips rendered through a portal must redeclare those tokens, since they escape the scoping element.

Every metric label carries an `AnalysisInfo` tooltip explaining what the number counts and its known limits; charts carry their own tooltips and short insight lines. The tour deliberately does not repeat that per-chart content.

## 28. Account Workspace And Sender Management

`/account` is the operator's own settings surface. It is not part of the product nav — the sidebar footer links to it below the theme control and above logout. Admin accounts do not get the item.

The page calls `requireOperatorUser()` and renders `AccountDashboard` with a server-built overview.

### 28.1 Profile

| Field | Source | Notes |
| --- | --- | --- |
| Email | `User.email` | Read-only. |
| Name | — | Always `null`. `User` has no name column, so the UI shows no invented value. |
| Account type | Derived from `Boolean(User.passwordHash)` | "Password account" or "Google account". Derived from one stored fact; no linked-Google state is claimed that cannot be proven. |
| Created | `User.createdAt` | |
| Last login | `User.lastLoginAt` | |
| Last seen | `User.lastSeenAt` | |

There are no editable profile fields today. The password hash never leaves the server: `getAccountOverview` returns only the derived `hasPassword` boolean.

### 28.2 Password

The password card handles both cases and always requires email OTP confirmation before writing the new hash.

- **Change** (the account already has a password): the current password is required and verified with bcrypt.
- **Set** (a Google-only account): no current password is required.

Validation is shared with the client through `validatePasswordChange` in `src/lib/account.ts`: minimum 8 characters (mirroring signup), and the new password must match its confirmation. Error copy is a fixed set of user-safe strings.

Start behavior (`POST /api/account/password`):

- Requires the normal eligible authenticated API user and CSRF protection.
- Rate limited at 10 requests / 15 minutes per IP, 5 / 15 minutes per user, and 5 / 15 minutes per HMAC-obscured account email.
- A wrong current password returns the same generic message as any other failure, so the response never confirms which field was wrong. That attempt is audit logged as `auth.password_change_failed` with `WARNING` severity.
- The proposed password is bcrypt-hashed before the Redis challenge is written. The UI clears the plaintext fields once the start request succeeds.
- The current `User.passwordHash`, session timestamps, and cookie are unchanged. The route returns the opaque challenge metadata and audit logs `auth.password_verification_sent`.

Verify behavior (`POST /api/account/password/verify`):

- Requires the same authenticated user encoded in the `PASSWORD_CHANGE` challenge.
- Rate limited at 30 requests / 15 minutes per IP, 15 / 15 minutes per user, and 10 / 15 minutes per challenge, with a separate hard cap of five incorrect codes.
- A successful Lua claim deletes the challenge exactly once, then the pending bcrypt hash is written to `User.passwordHash`.
- `setSession()` advances `sessionIssuedAt` (revoking older JWTs everywhere) and issues a fresh cookie so the current browser stays signed in.
- Success is audit logged as `auth.password_changed` or `auth.password_set`; failed verification is `auth.password_verification_failed`.

Resend behavior (`POST /api/account/password/resend`):

- Requires the same authenticated user and challenge purpose.
- The atomic rotation enforces the 60-second cooldown and five-email cap, retains failed attempts, invalidates the previous code, and starts a fresh 10-minute TTL.
- Delivery failure deletes the challenge, forcing a clean restart instead of leaving a valid but undelivered code.

All three endpoints return user-safe error copy and never expose the OTP, password hashes, full email address, or stored challenge. The complete sequence and shared challenge invariants are documented in [§15](#email-otp-verification).

### 28.3 Connected senders

Each sender row shows the display name, the from-address, a friendly provider label (`google_oauth` → "Gmail"), a connection status, and the connected-at time. Status is derived from a single stored fact: a sender with no `oauthRefreshToken` is `reconnect_required`, because it cannot send.

Connecting another mailbox reuses the Gmail OAuth kickoff with a return path, so a newly connected sender appears on the account page (`/api/auth/google/connect?next=/account`; the callback appends `?gmail=connected`).

Removal is gated by three rules, all enforced **server-side inside one transaction** — never by the disabled button alone:

1. The sender must belong to the authenticated user.
2. The user must keep at least one sender.
3. No campaign with status `SCHEDULED`, `WAITING_FOR_SLOT`, `RUNNING`, or `PAUSED` — and no run with status `QUEUED`, `WAITING_FOR_SLOT`, `RUNNING`, or `PAUSED` — may reference it.

```mermaid
flowchart TD
    A["User clicks Remove"] --> B["Confirmation dialog"]
    B -->|Cancel| Z["No change"]
    B -->|Confirm| C["DELETE /api/account/senders/[id]"]
    C --> D{"Belongs to this user?"}
    D -->|No| E["404 not_found"]
    D -->|Yes| F{"More than one sender?"}
    F -->|No| G["409 only_sender"]
    F -->|Yes| H{"Active or scheduled sequences?"}
    H -->|Yes| I["409 active_campaigns"]
    H -->|No| J{"Any sequence references it at all?"}
    J -->|No| K["Hard delete the row"]
    J -->|Yes| L["Detach from user, clear refresh token"]
    K --> M["Audit sender.removed (mode deleted)"]
    L --> N["Audit sender.removed (mode disconnected)"]
```

The disconnect path exists because the `Campaign → SenderProfile` foreign key is `Restrict`: deleting a referenced sender would break historical sequences. Detaching sets `userId = null` and clears the refresh token, which removes it from the account and revokes send access while the row and campaign snapshots stay intact. A hard delete is only taken when no sequence references it at all; the sole remaining relation, `InboundReply`, cascades.

Removal confirmation uses the shared `AppConfirmDialog` — the codebase contains no native `window.confirm` calls, and a test enforces that.

## 29. Attachment Lifecycle

Sequence attachments are content-addressed and deduplicated per user, so uploading the same résumé to twenty sequences stores one object.

### 29.1 Model and keys

`AttachmentAsset` holds one row per unique file per user, unique on `(userId, sha256, sizeBytes, contentType)` and indexed on `(userId, createdAt)`. The storage key is `users/<userId>/attachments/<sha256>` in the attachments bucket, so identical bytes always resolve to the identical object.

The dedupe key is the server-computed SHA-256 plus size plus a **normalized** content type (parameters stripped, lowercased), never the filename — so `APPLICATION/PDF` and `application/pdf; charset=utf-8` do not split one file into two rows.

### 29.2 Upload and reuse

```mermaid
sequenceDiagram
    actor User
    participant UI as Sequence builder / setup editor
    participant API as POST /api/campaigns or PATCH /api/campaigns/[id]
    participant SVC as findOrCreateAttachmentAsset
    participant DB as Prisma
    participant OS as Object storage
    User->>UI: Attach a file (≤ 10 MB)
    UI->>API: multipart/form-data
    API->>SVC: userId + buffer + fileName + contentType
    SVC->>SVC: sha256(buffer), normalize content type
    SVC->>DB: findUnique on the dedupe key
    alt Existing asset
        DB-->>SVC: asset
        SVC-->>API: { asset, reused: true }
    else New content
        SVC->>OS: uploadObject(users/<userId>/attachments/<sha256>)
        OS-->>SVC: key
        SVC->>DB: create AttachmentAsset
        DB-->>SVC: asset (or P2002 → re-read the winner)
        SVC-->>API: { asset, reused: false }
    end
    API->>DB: write templateSnapshot.attachments entry
```

The upload happens **before** the insert on purpose: a failed insert leaves only an idempotent orphan object, healed on the next attach, whereas insert-first could leave a row pointing at a missing object and break sends. Concurrent duplicates write identical bytes to the identical key, so the race is safe; a unique-constraint violation is resolved by re-reading the winning row.

Attachment upload is deliberately deferred until the free-sequence retention gate passes, so a rejected create leaves no draft and no orphaned upload.

### 29.3 Snapshots and backward compatibility

Each campaign's `templateSnapshot.attachments[]` entry keeps the per-upload display name and the raw content type, plus `storagePath`, `assetId`, and `sizeBytes`. Reusing an asset therefore never changes what the user sees or what Gmail receives. Snapshots written before dedupe shipped carry only `fileName`, `storagePath`, and `contentType`, and continue to work unchanged — nothing reads `assetId` as required.

### 29.4 Download and preview

Attachments are always fetched through `GET /api/campaigns/[id]/attachments/[attachmentIndex]`, which requires an authenticated session and campaign ownership before touching storage. There is no public object URL.

- Responses are private and `no-store`.
- Content-Disposition is built RFC 5987/6266-safe: a stripped ASCII `filename=` fallback plus a percent-encoded `filename*=UTF-8''`, with CR/LF rejected in both forms to prevent header injection.
- Only `image/*`, `audio/*`, `video/*`, `application/pdf`, and `text/plain` render `inline`. Everything else is force-downloaded, so an uploaded `.html`, `.svg`, `.xml`, or `.js` file can never render as same-origin content inside the app.
- The in-app preview supports PDFs and images; other types offer download only. Preview navigation uses the shared back-navigation helper so closing a preview returns to the sequence rather than the browser's previous site.

### 29.5 Limits, ownership, and deletion

- 10 MB per attachment, enforced before any upload work. Multipart bodies larger than about 10 MB can fail at the platform layer before the route sees them.
- Assets are owned by the user (`onDelete: Cascade`), so deleting an account removes its asset rows.
- Launch validation reads every attachment from storage and surfaces unreadable objects before sending, which is why the attach path does not perform its own per-attach existence check.
- Deleting a sequence does not delete shared asset rows or objects, because other sequences may still reference the same content. There is no reference-counted garbage collection today; storage lifecycle policies remain the operational lever.

## 30. Sequences Workspace

### 30.1 Dashboard (`/campaigns`)

The page renders a header (`WorkspacePageHeader` with a **New sequence** action), an overview grid, and the sequence list.

**Summary cards.** Active (sequences matching the active filter), Replies (total received), Sent (confirmed sends in the rolling 24-hour window, or an em dash when the send ledger is unreadable), and Scheduled (`QUEUED`/`WAITING_FOR_SLOT` runs).

**Sequences health.** A panel listing at most **two** attention items with a total count badge, each with the sequence name, a title (Run failed / Failed sends detected / Invalid recipients skipped), a plain-language detail, a severity chip, and a "Review sequence" link that carries the current dashboard state as a return path. Critical entries sort before warnings. When more exist, the panel says how many remain under the Needs attention filter. With none, it shows an "All clear" state. Attention items derive only from observed delivery facts — a failed run, failed sends, or invalid recipients. A paused sequence alone is never an alert, because the reason for a manual pause is unknowable.

**Control bar and list.** Result count, a debounced search box, a Status dropdown, and an Email accounts dropdown, over a list of **5 rows per page**. Both dropdowns are custom listbox controls, never a native `select`: the trigger announces the selection, options are real buttons, Arrow/Home/End move focus, and Escape closes and returns focus.

Each row shows the sequence name, audience size and sender, status, current state, creation date, progress, delivery metrics (delivered, opens, replies), and row actions.

Sequences with a follow-up show two progress bars. The left tracks the initial email and the right tracks follow-up deliveries for that same run. Hover over the bars, tap them, or focus them and press Enter to see both statuses. Sequences without a follow-up keep a single bar.

Progress measures how much work has been processed. For example, if 40 people qualify for a follow-up and 20 have been processed, the right bar shows 50% regardless of the original list size. Skipped, cancelled, failed, and unconfirmed attempts count toward progress, so 100% does not guarantee delivery.

**Filters.** Filters overlap by design — a sequence can match several — and counts are shown per option.

| Filter | Matches |
| --- | --- |
| All | Everything |
| Active | Campaign `RUNNING`/`WAITING_FOR_SLOT`, or latest run `QUEUED`/`WAITING_FOR_SLOT`/`RUNNING` |
| Sent in last 24h | At least one confirmed send in the rolling 24-hour window |
| Paused | Campaign or latest run `PAUSED` |
| Needs attention | Campaign or run `FAILED`, or any failed/invalid recipients |
| Completed | Campaign or latest run `COMPLETED` |
| Scheduled | Campaign `SCHEDULED` or `VALIDATED` |
| Draft | Campaign `DRAFT` — only offered when draft sequences exist |

Each filter has its own empty-state headline, so a filtered list with no rows explains the category it is empty for.

The status **pill** shows one primary tone per sequence, resolved by priority: attention → paused → active → completed → scheduled → draft → idle. A completed run with failures still reads "Needs attention". The **current state** column is a separate human sentence (Sending, Waiting for a send slot, Queued to send, Manually paused, Last run failed, Cancelled, Finished sending, Scheduled, Ready to launch, Draft, Not launched yet) in which run status wins over campaign status, because the run reflects the most recent launch.

**URL state.** Filter, sender, search, and page map to `status`, `sender`, `q`, and `page`. Defaults are omitted from the URL entirely (no `status=all`, no `page=1`). Search is debounced at 200 ms and, like pagination, written with `history.replaceState` so typing and paging do not flood browser history; filter and sender changes use `router.replace`. Changing the filter, the sender, or the search resets to page 1. An out-of-range page clamps into range. Sender values are matched case-insensitively against the senders actually present, so a stale sender in the URL falls back to "All email accounts".

**Sorting.** The list is server-ordered by `Campaign.updatedAt` descending. There is no user-facing sort control on this dashboard.

**Row actions.** View (opens detail with a return path back to the current filtered view), pause/resume, relaunch, and delete. Deletion uses the shared confirmation dialog.

### 30.2 Creation (`/campaigns/new`)

The creation wizard assembles a sequence from a processed import, its mapping, a template, a connected Gmail sender, a schedule, and optional attachments. It validates the selection before allowing a launch, surfaces Gmail connection state inline (including a reconnect prompt and the `?gmail=connected` flash), and reports bounce-monitoring readiness for the chosen sender. Creating a sequence is subject to the free-account retention gate described in [§12](#12-sequence-scheduling); attachment uploads only happen after that gate passes.

### 30.3 Detail (`/campaigns/[id]`)

Layout:

- **Overview** — sequence name, status pill, and meta chips for the import file, template, and sender address.
- **Command centre** — a reconnect notice when the sender's access was revoked; a state grid of Send timing, Validation (with the last validated time), and Current run (with the last update); and a status note that distinguishes waiting-for-slot, a live auto-refreshing run, and an idle sequence.
- **Action bar** — Launch (only when there is no active run, no pause, no daily-limit block, and the sender is connected), Refresh validation, **Check bounces**, Pause/Resume, Edit schedule, Retry failed (when eligible), and Delete as a separated destructive action.
- **Delivery metrics** — audience size (with skipped count), sends, opens, replies, and failures for the displayed run. When the newest run has not processed anyone yet and a previous completed run exists, the previous run's numbers are shown and labelled "Last run".
- **Setup panel** — a compact, responsive grid with full-width sequence name and contact list, side-by-side template and sender tiles (stacked in narrow panels), a highlighted read-only send-timing row, and a separate attachment area with spaced actions. Edit mode keeps the same layout, provides native dropdowns with readable selected names and metadata, and retains Save/Cancel, attachment add/preview/replace/remove, and the active-run editing lock.
- **Recipient activity** — paginated per-recipient state including retrying, waiting for the send window, skipped, and failed.

A live run auto-refreshes every 8 seconds. Back navigation honours the `returnTo` parameter written by the dashboard, so returning lands on the same filtered, paged view. The sequence-detail guided tour targets stable `data-tour-sequence-detail` attributes on the overview, run health, actions, delivery stats, setup, and recipient activity regions.

### 30.4 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> VALIDATED: validate passes
    VALIDATED --> SCHEDULED: schedule once or recurring
    VALIDATED --> WAITING_FOR_SLOT: launch, no capacity
    SCHEDULED --> WAITING_FOR_SLOT: due, no capacity
    VALIDATED --> RUNNING: launch, slot claimed
    SCHEDULED --> RUNNING: due, slot claimed
    WAITING_FOR_SLOT --> RUNNING: promoted FIFO
    RUNNING --> PAUSED: manual pause or safety pause
    PAUSED --> RUNNING: resume or auto-resume
    RUNNING --> COMPLETED: all recipients processed
    RUNNING --> FAILED: run-level failure
    RUNNING --> CANCELLED: cancelled
    COMPLETED --> VALIDATED: relaunch
    FAILED --> VALIDATED: revalidate
    COMPLETED --> [*]
    CANCELLED --> [*]
```

These are the `CampaignStatus` and `RunStatus` values the code actually uses. "Needs attention" is a derived display tone, not a stored state. A safety pause is an ordinary `PAUSED` run carrying a `pauseReason` in `progressSnapshot`; a manual pause carries none, which is exactly how auto-resume tells them apart.

### 30.5 Send and reliability pipeline

```mermaid
flowchart TD
    L["Launch or due schedule"] --> S{"Execution slot available?"}
    S -->|No| W["WAITING_FOR_SLOT (sends nothing)"]
    W --> S
    S -->|Yes| Q["Create recipient jobs"]
    Q --> T["Tick: cron, inline processor, or worker"]
    T --> SU{"Suppressed?"}
    SU -->|Yes| SK["SUPPRESSED — Gmail never called, no capacity used"]
    SU -->|No| D{"Rolling 24h capacity left?"}
    D -->|No| DP["Pause run: DAILY_SEND_LIMIT + pauseResumesAt"]
    D -->|Yes| P{"Per-minute window open?"}
    P -->|No| PW["Defer: nextRetryAt + GMAIL_SENDER_PACING (no retry burned)"]
    P -->|Yes| G["Send via Gmail"]
    G -->|Accepted| OK["SENT + SendLedger row"]
    G -->|Invalid address| HB["Skipped + INVALID_EMAIL suppression, never retried"]
    G -->|Retryable| RT["RETRYING with backoff"]
    G -->|Permanent| F["FAILED with diagnostics"]
    OK --> BM["Automatic bounce monitoring"]
    BM -->|DSN proves invalid| HB
```

Pacing waits and safety pauses delay work; they never mark a recipient failed. Only address-quality outcomes produce the Skipped disposition.

## 31. Navigation And Shared Page Shell

### 31.1 Sidebar

`AppNav` (`src/components/nav.tsx`) renders the brand block, a collapse toggle, the nav list, and the session controls footer.

**Collapsed state** persists in both a cookie (`sendloom_sidebar_collapsed`, one year) and `localStorage` (`sendloom.sidebarCollapsed`). The cookie lets the server render the correct initial width, avoiding a flash; the client reconciles on mount and writes both, plus a `data-sidebar-collapsed` attribute on the document element for CSS. Either storage failing degrades to an in-memory state rather than breaking the sidebar.

**Active state** is matched from the current pathname: exact match or a `/<href>/` prefix, except for admin Overview, which is exact-only so it does not light up on every admin sub-page. The active row is drawn with a left accent bar and a coloured icon and label on a transparent row background — the solid-fill treatment and the wider layout variant were both evaluated and reverted.

**Analysis navigation** is nested. When the sidebar is expanded, Analysis renders as a `button` with `aria-expanded` and `aria-controls` pointing at a submenu containing Summary, Engagement, Sequences, Reliability, Senders, and Opt-outs. The sidebar and tabs share their labels, order and routes through `src/components/analysis/analysis-navigation.ts`. The submenu opens automatically when the route is under `/analysis` and follows the route on navigation, but a manual toggle is respected while the user stays on the same path. Child links match exactly, so only the visible page is marked `aria-current="page"`. When the sidebar is collapsed the submenu is not rendered; Analysis becomes a plain link to `/analysis` with a `title` tooltip, as every other collapsed item does.

**Account** is deliberately outside the product nav. It is passed to `SessionControls` as a utility item and appears in the footer below the theme control and above logout, for non-admin users only.

On desktop widths (≥961px) with the sidebar expanded, the nav list gets its own vertical scroll region, so a long nav — including the open Analysis submenu — never pushes the theme or logout controls out of reach. The sidebar itself is sticky and full height.

### 31.2 Page headings

Main list and dashboard pages use `WorkspacePageHeader` for a consistent title, subtitle, and action cluster. Overview and Analysis render their own headers because they carry different controls (workspace actions; date range and export). Sequence detail uses a page-specific overview block rather than the shared header, because its title sits alongside a status pill and meta chips.

### 31.3 Back navigation

Back controls use the shared back-navigation helper rather than raw `history.back()`, so a deep link opened directly still returns somewhere sensible inside the app. The Sequences dashboard encodes its full filtered state into a `returnTo` parameter on every detail link, so returning from a sequence lands on the same filter, sender, search, and page. The Imports workflow exits with `router.replace` specifically so that a Back press does not re-enter the workflow the user just left.

### Discover canonical person names and historical repair

Provider `normalizeProfile` preserves the complete `sourceName` before parsing.
`normalizeDiscoverPersonNames` is the single production boundary: clean two-part
Latin names take a conservative deterministic path; ambiguous names (including
non-Western ordering, mononyms, credentials and taglines) are grouped into batches
of up to 50. It uses `OpenAiProspectClient`, the existing `PROSPECT_AI_MODEL`
configuration and `person_identity` AI budget. Responses uses strict JSON schema,
Zod/domain validation, a 30-second timeout, `store: false`, and no web tools.
Only the source name and already available public title/headline/company context
are sent, with temporary batch IDs. No email, user identity or outreach data is
included. Logs contain aggregate counts and statuses only.

The old deterministic parser treated an unknown credential as a complete family
name; incomplete-identity enrichment therefore never ran. Shared-cache reuse also
bypassed parsing, and the email helper retained a stale guess if its company
pattern/domain/confidence matched. These were independent reinfection paths.
The new boundary runs before provider email inference, shared-cache writes/reuse,
user materialization (including same-user reuse), Add More, historical GraphQL
reads, and export/Add to Imports selection. The UI already renders `fullName`;
Position and profile identities are unchanged. Email generation uses validated
components and eligibility, including on future company-format changes.

The additive migration adds two nullable TEXT fields to **each** person store:
`sourceName` preserves the original text for validation/retry; `nameNormalization`
stores a versioned canonical snapshot and email eligibility. The snapshot binds
to source/display/components so stale state cannot authorize a changed name.
It also prevents repeat normalization from reinterpreting compound names and
records safe failures. No identity keys, allocations, ordering or relations change.
Existing rows are unversioned until normalized. Source data already discarded by
older ingestion cannot be recovered by this repair; it uses the best stored name.

On unavailable AI, exhausted budget, invalid schema, invented tokens or uncertain
structure, unsafe components remain empty and inferred email is Unavailable. The
fallback retains conservative, source-backed display text (including multi-part,
uppercase and international names) and can remove recognized decoration using the
existing parser, without using its split name components for email inference.
A null AI display cannot erase this safe fallback. Role/company/placeholder text
and profile URLs are not name evidence; where no safe source survives, the People
table shows **Name unavailable** rather than a blank cell. No name is fabricated
from a profile URL, and no additional profile fetch is performed.

Historical blank FALLBACK or AI name snapshots with retained safe source text
are recovered at the existing normalization boundary on GraphQL reads, cache
reuse, materialization and export/import. This recovery is display-only, does not
invalidate nonblank snapshots, and requires no extra AI call. Existing rows can
be persisted using the same bounded dry-run/apply repair command below (including
both person and cache stores); a read-time projection does not itself persist the
name or change database search indexes. Rows whose source text was lost or never
provided cannot be reconstructed without trustworthy source evidence. Fallback
source text is retained and can be retried explicitly. No transliteration or
initial expansion is performed. Verified/non-pattern/terminal addresses remain
protected. Suppression overlays remain authoritative for displayed/exported emails.

Deployment order:
1. Deploy the additive migration and code together; run Prisma generation.
2. Verify a credential-containing provider result, a clean result, exact and
   company-cache reuse, same-user reuse, and Add More in the deployed environment.
3. Run a bounded dry run (default mode; it can consume batched OpenAI calls):
   `npx tsx scripts/repair-discover-person-names.ts --dry-run --batch-size 50 --limit 1000`
4. Review aggregate changed/unsafe/email/error counts. Only then run the same
   bounds with `--apply` replacing `--dry-run`.
5. Repeat the dry run; unchanged input and saved normalization produce zero
   additional changes. `--retry-fallback` deliberately reattempts failed AI rows.

`--limit` bounds rows **per store**. Keyset pagination uses `id`; resume large
scans with operator-supplied `--after-person ID` and `--after-cache ID`. Cursors
are not printed to keep output aggregate-only. The script does not call Apify,
consume Discover people allowance, create people, or touch search allocations. It
repairs both ProspectPerson and DiscoverSearchCachePerson using exactly the
production normalizer and current company/cache email-format derivation helper.
Apply uses `id` plus `updatedAt` optimistic comparisons; concurrent changes are
counted as conflicts and must be rescanned. User-owned suppression records protect
both the old and proposed address during historical repair. Dry-run performs no
writes; `--apply` is mandatory to mutate. The old
`repair-discover-person-identities.ts` entry point delegates to this command;
per-person web identity enrichment is no longer part of Discover normalization.

## 32. Account deletion and admin review

`/account` is a centered settings workspace with four disclosures: Account information, Connected Gmail senders, Password, and Delete account. The expanded deletion section explains the two scopes, links to `/privacy` and `/terms`, uses selectable choices and a second destructive confirmation, and shows pending or processing status when applicable. Account-only deletion immediately writes a PII-free `User` tombstone because private workspace relations require a stable owner. The service revokes sessions, clears password/Google/magic-link/Hunter credentials and profile fields, removes the profile photo, strips connected Gmail OAuth credentials and sender identity, cancels active sends, and preserves outreach rows. The session guard rejects `deletedAt` accounts; the send worker checks the same flag before sending. A Resend farewell email is attempted after the database commit using a stable idempotency key.

Full deletion creates a durable `AccountDeletionRequest` (`PENDING_REVIEW`, `PROCESSING`, `COMPLETED`, `REJECTED`, `CANCELLED`, `FAILED`) with a unique nullable `activeUserId` to prevent duplicate active requests. The request-received Resend email uses a stable key. The Account page shows its status and allows cancellation only while pending. The Users workspace links to a 20-row server-paginated, filterable review queue and detail page with counts for sequences, imports, templates, private Discover searches, senders, and attachments. The Overview Needs attention list includes pending requests. Only admins can approve or reject. Rejection requires a note and creates an audit event. Approval atomically claims the request, disables the account and records an audit event before server-side cleanup. The old direct admin deletion endpoint and control were removed because they deleted audit history and bypassed review.

The policy in `src/services/account-deletion.ts` classifies records as DELETE, ANONYMIZE, or PRESERVE. The full purge removes user-owned campaigns/runs/jobs, inbound replies, provider events tied to those jobs, `SendLedger`, `GmailSubmission`, imports/columns/rows, mappings, templates, senders, suppressions, attachment assets, notifications, Hunter searches, private Discover searches/expansions/allocations, private prospects/companies/positions, and user-specific notice/legal/product-update delivery rows. It never removes `DiscoverPublicPerson`, `DiscoverProviderBatch`, shared caches, shared title intelligence, global System Notices, Product Updates, or legal notices. Account-only deletion preserves the private workspace records but strips account and sender identity and credentials.

`AccountDeletionObject` persists the user's import paths, attachment keys, snapshot attachment keys, and profile photo key before database purge. Each R2/local object deletion is idempotent and marked complete individually. Database purge uses explicit ordered deletes rather than relying on cascades alone. If storage or database cleanup fails, the request becomes `FAILED` with a sanitized reason; an admin can retry it. A `PROCESSING` request older than 24 hours can also be reclaimed after a crash. Completed and rejected requests cannot execute again. Completion mail is attempted through Sendloom's Resend infrastructure after private cleanup and before final email anonymization; mail failure never restores data.

AuditLog rows are never deleted. Before account identity is removed, both modern `actorUserId` and legacy `actorEmail` matches are located, as are rows whose free text or JSON contains the old email. Action, category, severity, timestamp, and safe entity type remain; direct identity, names, message, metadata, IP, user agent, and matching entity ID are cleared. A stable deleted-account label can correlate the former actor. Incident reports retain their pseudonym but lose encrypted reversible reporter references and free-text notes. User-specific delivery receipts are removed so a tombstone cannot receive future System Notices, Product Updates, or legal mail; the global content and processing design are unchanged.

The additive migration is `20261002120000_account_deletion_workflow`. Public routes: `GET/POST /api/account/deletion`, `POST /api/account/deletion/cancel`. Admin routes: `GET /api/admin/deletion-requests`, `GET /api/admin/deletion-requests/[id]`, `POST /api/admin/deletion-requests/[id]/approve`, `POST /api/admin/deletion-requests/[id]/reject`. CSRF middleware protects mutations, rate limits apply, and admin guards protect all review routes. The HTML/text transactional messages are “Sorry to see you go 💚”, “We've received your deletion request”, and “Your Sendloom deletion is complete”.

The public Terms and Privacy Policy now explain account-only retention, the reviewed full-data purge, shared public versus private Discover data, stored-object cleanup, and sanitized audit/security records. The FAQ answers the common deletion questions; Anti-Abuse clarifies retained sanitized enforcement history. The three materially changed policies use version `2026-10-02`, last updated October 2, 2026, and the shared `2026-10-02-account-deletion` release group. The existing legal notification processor detects content hashes and, after deployment to an enabled production environment, groups changed policies into one account-service notice. Historical releases and recipient records are not rewritten. The eligibility API still writes its existing `policyVersion: "1.0"` and acceptance timestamps; the app checks those timestamps, so this legal release does not by itself send existing users through a new acceptance gate. Qualified counsel should review final wording before production release.

## 33. Dependency Security Remediation

[Dependabot Remediation](./DEPENDABOT_REMEDIATION.md) is the detailed release record for security commit `97a49e2` and PR #101. It includes every one of the 35 initially open alert IDs, severity, GHSA/CVE, vulnerable range, first patched version, committed version, direct or transitive dependency path, compatibility work, override rationale, verification results, and deployment checks.

All 35 initial alerts were fixed by the merged security commit. This is a historical statement about that alert set. A later GitHub API check on December 19, 2026 found 19 newly open alerts; the detailed record lists them separately. This documentation update changes no dependencies. Consult the live GitHub Dependabot page and `npm audit` before describing current risk.

The safe verification path is `npm ci`, `npm ls --all`, `npm audit`, `npm run typecheck`, `npm test`, `npm run prisma:generate`, and `npx next build` with local test environment values. The repository's `npm run build` runs `prisma migrate deploy` first and therefore must not be used against a production database solely for dependency validation. A successful merge or closed GitHub alert does not itself establish which commit is live in production; verify the deployment commit and perform the relevant OAuth, Gmail, import, GraphQL, storage, Redis, and route smoke checks separately.
