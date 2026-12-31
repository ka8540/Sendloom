# Sendloom

Sendloom is a full-stack outreach operations app. One workspace covers the whole loop: import a list or use Discover to find relevant people, review inferred work contacts, write the message, connect a Gmail sender, launch a sequence, watch it send, and analyse what came back.

Sending happens through the user's own Google OAuth-connected Gmail account. Sendloom never acts as an anonymous relay.

> **Full reference:** architecture, per-page behavior, API contracts, data model, security controls, and the operational runbook live in [DOCUMENTATION.md](./documentation/DOCUMENTATION.md). This README is the entry point and stays deliberately shorter.

The UI is branded **Sendloom**. The npm package name in `package.json` is still `mergepilot`; that mismatch is expected in the current codebase.

---

## Contents

- [Current product surface](#current-product-surface)
- [Key capabilities](#key-capabilities)
- [Finder and Hunter.io on hold](#finder-and-hunterio-on-hold)
- [Typical operator workflow](#typical-operator-workflow)
- [Architecture overview](#architecture-overview)
- [Email OTP verification](#email-otp-verification)
- [Main authenticated pages](#main-authenticated-pages)
- [Main public pages](#main-public-pages)
- [Important operational behavior](#important-operational-behavior)
- [Tech stack](#tech-stack)
- [Route summary](#route-summary)
- [API summary](#api-summary)
- [Data-model summary](#data-model-summary)
- [Repository guide](#repository-guide)
- [Environment variables](#environment-variables)
- [Local development](#local-development)
- [Dependency security](#dependency-security)
- [Where to go next](#where-to-go-next)

---

## Current product surface

The expanded operator sidebar (`src/components/nav.tsx`) groups Overview and Discover under **Workspace**, Imports, Templates, and Sequences under **Outreach**, and Analysis under **Reports**. Both sidebar widths use the six outline icons in `src/components/workspace-nav-icons.tsx`. Collapsing the sidebar hides the headings and keeps the icons in the same order. Analysis expands in place below Reports. Its six links stay in one column, with **Opt-outs** directly below **Senders**. The expanded sidebar keeps the theme switch above the divider, with Account and Log out on separate rows below it. If the links exceed the available height, only the middle navigation scrolls.

| Nav item | Route | What it is |
| --- | --- | --- |
| Overview | `/workspace` | Workspace landing: summary strip, quick actions, Gmail send window, recent sequences, recent activity |
| Discover | `/prospects` | Company/role prospect discovery (feature-flagged by `PROSPECT_GRAPH_ENABLED`) |
| Imports | `/imports` | CSV/XLSX upload, column mapping, template fields |
| Templates | `/templates` | Plain-text, HTML, and JSON template editor with AI assistance |
| Sequences | `/campaigns` | Sequence dashboard, creation wizard, and per-sequence detail |
| Analysis | `/analysis` + 5 sub-pages | Reporting workspace: Summary, Engagement, Sequences, Reliability, Senders, Opt-outs |

Two more surfaces sit outside the primary nav:

- **Account** (`/account`) — profile, password, and connected Gmail senders. Rendered in the sidebar footer (below the theme control, above logout), not in the product nav.
- **Admin** (`/admin` and sub-pages) — replaces the operator nav entirely for `isAdmin` accounts.

Non-admin users must complete the eligibility gate at `/verify-eligibility` (18+, Terms, Privacy, Anti-Abuse) before the app shell opens.

## Key capabilities

- **Imports** — CSV/XLS/XLSX upload (25 MB cap), column detection, preview rows, template-field selection, and a three-step Upload → Map fields → Review workflow whose position is encoded in the URL.
- **Templates** — `PLAIN_TEXT`, `HTML`, and `JSON` formats, pasted bullets and numbering in plain-text templates, live sanitized preview, merge-variable detection, OpenAI-backed subject/body enhancement, and local spam-risk scoring.
- **Sequences** — built from an import + mapping + template + Gmail sender + schedule, with optional attachments. Immediate, one-time, and recurring schedules. Validate, launch, pause, resume, relaunch, retry-failed, and delete. Track the initial email and optional follow-up side by side in the Sequences list.
- **Gmail safety** — a rolling 24-hour per-sender send cap plus a per-minute per-sender pacing window. Both delay work; neither marks recipients as failed.
- **Delivery health** — a shared classifier distinguishes a proven invalid address from an external rejection, temporary deferral, sender problem, internal error, or unconfirmed submission. Only address-specific evidence creates an invalid-address suppression; Gmail DSNs are checked automatically and on demand.
- **Analysis** — six reporting tabs over user-scoped stored data with 7-day and 30-day presets, prior-period comparisons, per-metric information tooltips, and per-page CSV export.
- **Discover** — Redis-accelerated, permanent-Postgres-first company + role + location discovery; Apify runs once only after durable knowledge is empty, while private allocations, optional pgvector role intelligence, and email-format inference remain tenant-scoped.
- **Account and signup security** — email/password signup and account password set/change require a six-digit email OTP; successful password updates rotate the session. Connected-sender removal has server-enforced safety rules.
- **Guided help** — active dashboard routes have a Help button with a page-specific coachmark tour, plus a "Report issue" dialog that files a privacy-preserving incident report. Each account has its own tour progress in the current browser. Replay the Overview walkthrough from **Help → Quick start**.

## Finder and Hunter.io on hold

Finder was Sendloom's Hunter.io-backed email lookup and domain-search experience. We have **temporarily put its user interface on hold** because Discover is now the single visible workflow for finding people and reviewing inferred work contacts. This is a product-surface decision, not a removal of the integration or its data.

| Area | Current behavior |
| --- | --- |
| Navigation and help | Finder is absent from the normal sidebar and the active help-route registry. The old Finder manual and dashboard component remain in source for possible reuse. |
| Old URL | `/finder` is retained as a server-side redirect to `/prospects`, so saved links do not land on the old UI or a 404. |
| Public product copy | Landing and FAQ pages describe Imports and Discover; they do not advertise Hunter key setup or Finder searches. |
| Historical activity | Stored `hunter.*` audit events and `HunterDomainSearch` records are preserved while their owner account remains active. If shown on Overview, they use neutral contact-lookup wording and link to `/prospects`. Deleting an account can scrub matching audit identifiers or remove user-owned Hunter searches according to the chosen deletion scope. |
| Backend and data | Hunter client/crypto helpers, key and saved-search services, API handlers, Prisma fields, migrations, encrypted user keys, and search history remain intact. Existing authenticated API routes were **not disabled** by this UI change; hiding Finder is not an API access control. |
| Discover | Its provider pipeline, quotas, email inference, and public email-format evidence logic are unchanged. A public Hunter.io page may still be considered as evidence; the old Hunter API/Finder workflow is not part of Discover's visible navigation. |

The retained legacy endpoints are `POST /api/save-api-key`, `POST /api/email-finder`, `POST /api/domain-search`, and `GET /api/domain-search/[id]`. They still require the existing authentication and rate limits, and searches still require a saved user key. Do not delete the routes, stored keys, migrations, or historical audit data just to remove a mention of Hunter from the repository. Reintroducing Finder would require an explicit product decision, a review of the current UX and API access policy, and fresh end-to-end tests before restoring navigation or the old manual. See [the detailed implementation notes](./documentation/DOCUMENTATION.md#finder-on-hold-implementation-notes).

## Typical operator workflow

```mermaid
flowchart LR
    A["Sign up / sign in"] --> B["Confirm 18+ and accept policies"]
    B --> C["Import a CSV/XLSX list and map columns"]
    B --> D["Use Discover and review inferred work contacts"]
    C --> E["Review outreach list"]
    D --> F["Add selected people to a list"]
    F --> E
    E --> G["Write a template and connect Gmail"]
    G --> H["Create and validate a sequence"]
    H --> I["Launch: now, once, or recurring"]
    I --> J["Monitor on Overview and sequence detail"]
    J --> K["Review results in Analysis"]
    C -. file stored .-> S["Object storage (local or Cloudflare R2)"]
    H -. attachments deduped + stored .-> S
    I -. attachments read at send time .-> S
```

After the eligibility gate, a user can start with an imported list or Discover results. Attachments are optional.

## Architecture overview

```mermaid
flowchart TD
    UI["Next.js App Router UI"] --> API["Route handlers in src/app/api"]
    UI --> SSR["Server-rendered product pages"]
    UI --> GraphQL["GraphQL endpoint /api/graphql (Discover)"]
    API --> Services["Business logic in src/services"]
    SSR --> Services
    GraphQL --> Services
    Services --> Lib["Shared helpers in src/lib"]
    Services --> Prisma["Prisma ORM"]
    Prisma --> Postgres["PostgreSQL"]
    Services --> Redis["Redis: OTP challenges, rate limits, pacing windows, send reservations, Discover result acceleration/quota/locks"]
    Redis --> Workers["BullMQ workers and scheduler"]
    Services --> Storage["Object storage helper (src/lib/storage.ts)"]
    Storage --> Local["Local uploads directory (development)"]
    Storage --> R2["Cloudflare R2 S3-compatible API (production)"]
    Services --> Google["Google OAuth, Gmail send, reply sync, DSN bounce sync"]
    API --> Resend["Resend: authentication and legal account notices"]
    Services --> Hunter["Hunter API (retained legacy integration)"]
    Services --> OpenAI["OpenAI Responses API"]
    Services --> Apify["Apify LinkedIn profile-search actor (Discover)"]
    Cron["/api/cron/campaigns"] --> Services
    PubSub["Google Cloud Pub/Sub push"] --> API
```

Runtime shape:

- **Frontend:** Next.js 15 App Router + React 19
- **API:** route handlers in `src/app/api`
- **Domain logic:** `src/services`
- **Shared helpers and pure logic:** `src/lib`
- **Persistence:** Prisma + PostgreSQL
- **OTP state, rate limiting, pacing, queueing:** Redis + BullMQ
- **Object storage:** local `uploads/` in development, Cloudflare R2 in production
- **Outreach email transport:** Gmail API via OAuth2 (Nodemailer `MailComposer` builds the MIME)
- **Sendloom transactional email transport:** Resend for authentication and legal account notices
- **Charts:** Recharts (Analysis)

The live send path is the cron/inline processor (`processPendingCampaignWork`). BullMQ workers exist and share the same safety gates, but the polling processor is what production runs.

## Email OTP verification

Email/password signup and account password set/change use the same Redis-backed OTP core. Starting either flow validates the request, hashes the proposed password, and stores an expiring challenge containing the pending hash plus an HMAC-SHA256 digest of a cryptographically generated six-digit code—never the plaintext code. Resend delivers the code. The `User` row and session state are not changed until verification succeeds; the start action itself is audit logged.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant UI as Signup or Account UI
    participant Start as Start endpoint
    participant OTP as OTP core and Redis
    participant Mail as Resend
    participant Verify as Verify endpoint
    participant DB as PostgreSQL
    participant Session as Session cookie

    User->>UI: Submit credentials or a new password
    UI->>Start: Start verification
    Start->>OTP: Store purpose-bound pending hash and OTP digest
    Start->>Mail: Send six-digit code
    Start-->>UI: Challenge id, masked email, expiry, resend delay
    Note over Start,DB: No account creation or password update yet
    User->>UI: Enter code
    UI->>Verify: Submit challenge id and code
    Verify->>OTP: Atomically validate and consume once
    OTP-->>Verify: Purpose-bound pending operation
    Verify->>DB: Create user or update password hash
    Verify->>Session: Issue or rotate the signed session
    Verify-->>UI: Success
```

Challenges expire after 10 minutes, allow at most five incorrect attempts, are consumed atomically, and cannot cross from signup to password change. Password challenges are additionally bound to the authenticated user. A successful resend rotates the code, starts a fresh 10-minute validity window without resetting failed attempts, enforces a 60-second cooldown, and allows at most five emails for one challenge. See [Email OTP Verification](./documentation/DOCUMENTATION.md#email-otp-verification) for the endpoint-specific rate limits and failure behavior.

## Main authenticated pages

### Overview — `/workspace`

Header with **Discover People** and **View Analytics**, then a four-cell summary strip, quick actions, a recent-sequences preview, the Gmail send-window card, and a recent-activity feed.

- Summary cells: **Active sequences**, **Sent (24h)**, **Needs attention**, **Lists ready**. The first three link into the Sequences dashboard with a preselected status filter; "Lists ready" links to Imports.
- Recent sequences shows the **4** most recently updated sequences, with a client-side search over name and summary, plus row actions (view, pause/resume, relaunch, delete). "View all sequences" opens `/campaigns`.
- The panel auto-refreshes every 4 seconds while a run is live and pauses while the tab is hidden.
- The Gmail send-window card shows the selected connected sender’s independent rolling 24-hour submission quota. A split meter shows used and remaining capacity side by side, with proportional segmented usage and the next available slot time. Click the Gmail account row to choose another connected account by name and full email in a compact capacity-first menu showing remaining slots and used/limit. The selected account’s quota, limit, health, progress, and reset time update immediately; the preference is saved in this browser for your Sendloom account and survives dashboard refreshes. A disconnected or deleted account falls back to the next connected sender. Switching this view does not change sequence senders or sending defaults.
- Recent activity is derived from domain tables (runs, imports, templates, Discover searches and expansions, historical contact lookups, confirmed delivery failures) — not from the admin audit console. Legacy lookup rows use neutral labels and open Discover. Each sequence run counts sent, opened and clicked recipients once each. Pending recipients do not count as sent.

Metric → filter navigation:

```mermaid
sequenceDiagram
    actor User
    participant OV as Overview (/workspace)
    participant R as Next.js router
    participant SEQ as Sequences (/campaigns)
    User->>OV: Click a summary metric
    OV->>OV: buildSequenceDashboardFilterHref(filter)
    OV->>R: Navigate to /campaigns with a status param
    R->>SEQ: Server render with the status param
    SEQ->>SEQ: readSequenceDashboardUrlState(): filter set, q empty, page 1
    SEQ-->>User: Filtered list, Status dropdown preselected
```

The status parameters are `active`, `sent`, and `needs-attention`. Because the link carries no `q` or `page`, search resets to empty and pagination resets to page 1; browser Back returns to Overview.

### Sequences — `/campaigns`

Four summary cards (Active, Replies, Sent in the last 24h, Scheduled runs), a **Sequences health** panel listing at most two attention items, and the sequence list.

The list has a control bar — result count, debounced search, a Status dropdown, and an Email accounts dropdown — over a table of **5 rows per page**. Search, status, sender, and page are all reflected in the URL (`q`, `status`, `sender`, `page`) via `history.replaceState`, so the state survives reload and deep links but does not spam browser history.

`/campaigns/new` is the creation wizard. `/campaigns/[id]` is the detail page: compact two-column setup summary with inline editing, validation state, schedule, attachments, a unified four-metric delivery strip (audience, successful sends, skipped/invalid, needs attention), paginated recipient activity, and the action bar (launch, revalidate, **Check bounces**, pause/resume, edit schedule, retry failed, delete). `/sequences`, `/sequences/new`, and `/sequences/[id]` are aliases.

### Analysis — `/analysis`

Six tabs share the same header, date range and CSV export.

| Page | Route | Question it answers |
| --- | --- | --- |
| Summary | `/analysis` | How is outreach performing overall? |
| Engagement | `/analysis/engagement` | How do recipients interact, and when? |
| Sequences | `/analysis/sequences` | Which sequences and templates perform best? |
| Reliability | `/analysis/reliability` | What failed, what is retryable, what is waiting? |
| Senders | `/analysis/senders` | How healthy is each connected Gmail sender? |
| Opt-outs | `/analysis/opt-outs` | Which sequences and messages led to opt-outs, and how many queued follow-ups were skipped? |

Only **7-day** and **30-day** presets are supported. Any other requested range — reversed, future, arbitrary custom, or longer than 30 days — normalizes back to the last 7 local calendar days. Every page compares against the immediately preceding equal-length period, and performance rankings require at least **20** confirmed sends. The opt-out breakdown includes all sequences with sends or recorded opt-outs in the selected period. It shows five sequences per page. Search and Count/Rate sorting apply across all matching sequences before pagination. CSV exports include the full report for the selected range.

See [DOCUMENTATION.md → Analysis workspace](./documentation/DOCUMENTATION.md#27-analysis-workspace) for per-page metric definitions.

### Sequence unsubscribe rollout

Apply `20261230140000_sequence_opt_outs` before deploying the app and worker. Verify the public HTTPS origin accepts unauthenticated POST requests to `/unsubscribe/[token]` without a redirect or deployment challenge. For Vercel Preview, both the footer and one-click header use the branch URL or the deployment URL. Test with a new sequence to an inbox you control. Existing messages retain the original URL. Opening a footer link only shows a confirmation. The mailbox one-click POST needs no further interaction. Verify DKIM coverage of both list headers on a delivered test message. See [delivery and release checks](./documentation/DOCUMENTATION.md#sequence-unsubscribe) before rollout, including review of the two customer notice summaries.

### Imports — `/imports`

Two modes on one route. The **library** lists finalized imports with search and per-import editing; the **workflow** is the three-step Upload → Map fields → Review flow. The workflow is URL-identifiable (an import context id or `step=upload`), and leaving it uses `router.replace` so a Back press does not re-enter it.

### Templates — `/templates`

Library plus create/edit wizard, with format switching, sanitized preview, merge-variable detection, AI enhancement, and spam-risk cleanup.

### Discover — `/prospects`

`/prospects` is the Search History list (one row per company). `/prospects/[searchId]` is the detail workspace: company summary, a responsive email-format and evidence panel with three correction actions, role groups, people table, inline "Search this company", **Add 10 more**, and XLSX export. Feature-flagged by `PROSPECT_GRAPH_ENABLED` (legacy naming retained for deployment compatibility).

In **People**, switch between **All people**, **Usable**, **Needs review**, and **Invalid**. Use **Filters** to combine role groups, locations, email availability, confidence, and LinkedIn profile availability. **Sort** orders all matching pages by any of the six data columns. Search stays in the same place and works with each view.

If the latest company search fails or finds nobody, **Can’t find people** shows the job title and location above your saved results. **Try another search** reopens those fields so you can change either one.

In **Discover → People**, click a person’s LinkedIn icon to open an editable connection note. Sendloom suggests wording for their role and company, up to 300 characters including the greeting. Choose **Copy**, then **View profile** to paste it into an invitation on LinkedIn. Nothing is sent automatically. An invalid or missing email does not block the note or change email eligibility. If there is no usable profile link, **Find profile** searches LinkedIn by name and company.

The people pipeline is **permanent Postgres knowledge → Firecrawl → Tavily → Bright Data Google SERP → Apify**. Redis accelerates sanitized exact-intent reads and never becomes authoritative. `DiscoverPublicPerson`, `DiscoverProviderBatch`, and `DiscoverProviderBatchPerson` permanently store public people, intent membership, provenance, and independent provider cursors. A normal search returns existing matching people first, even a partial batch, without external discovery. Firecrawl returns public search metadata candidates only: Sendloom validates canonical LinkedIn identity, current employment, role semantics, location, and duplicates before persistence. All valid unique people are persisted; only the requested subset is allocated.

**Add 10 more** follows the same order and excludes people already granted to that search. Any unused permanent DB people—even a partial remainder—end that action without an Apify top-up. A later Add More may resume a bounded provider action only after unused matching Postgres people reach zero. `ProspectSearchPerson` grants remain the private source of truth for user-visible counts and deduplication.

Discover company identity is domain-first everywhere: normalized official domain → trusted LinkedIn company slug when no official domain exists → normalized company name when neither exists. The migration promotes historical `linkedin:*` rows under the domain identity when their stored trusted domain is available, while retaining the LinkedIn slug as evidence. For same-company reuse, an exact normalized role-and-location intent reuses the provider-backed entry directly without reclassifying individual people. Any different role or geography still runs the strict person-level policy, so provenance is never carried across requests such as Software Engineer → Recruiter or United States → San Francisco.

The durable-public-knowledge migration promotes useful legacy `DiscoverSearchCache*` rows and provider-backed historical allocations without copying tenant ownership, inferred email, saved state, or private notes. The old cache tables are deprecated rollout artifacts and production runtime no longer reads or writes them. Email-format TTL/freshness remains separate on company/email-format state. See [the Discover backend reference](./documentation/DOCUMENTATION.md#23-prospect-graph-backend-local-graphql-prototype) for the lookup, backfill, concurrency, and tenancy invariants.

#### Discover storage responsibilities

| Layer | Responsibility | Durability and failure behavior |
| --- | --- | --- |
| Redis | Sanitized exact-intent result payloads, company-version counters, rolling people-quota state, and short provider/expansion locks | Acceleration and coordination only. Exact-result entries expire after `DISCOVER_REDIS_RESULT_TTL_SECONDS` (default 900 seconds). Cache misses and outages fall through to Postgres for people lookup; quota coordination fails closed in production when Redis is unavailable. |
| Postgres / Neon | `DiscoverPublicPerson`, `DiscoverProviderBatch`, `DiscoverProviderBatchPerson`, private `ProspectSearch`/`ProspectPerson`/`ProspectSearchPerson`, and provider continuation metadata | Permanent source of truth. Public people do not expire because of `createdAt`, `firstSeenAt`, `lastSeenAt`, cache age, or the old shared-cache TTL. |
| Firecrawl | First external provider after permanent-DB zero | Metadata-only web Search, default 50 raw results per query; strict shared validation and durable query-index continuation. |
| Tavily | Fallback after Firecrawl exhaustion or availability failure | Existing bounded title-plan queries and durable query-index continuation. |
| Bright Data / Google SERP | Fallback after Tavily exhaustion or availability failure | Uses public Google result evidence only. Location is persisted only when supported by public evidence (with the strict single-country fallback); enrichment is bounded. |
| Apify | Trusted continuation after Bright is truly exhausted, or temporary availability fallback when Bright fails | Called at most once per normal search or Add More action. It is never selected by a Bright result-count threshold and never fills a partial DB batch. |

The public/private boundary is intentional. Shared durable rows contain public profile identity, public title/location, normalized company evidence, and provider provenance. They never contain a requester `userId`, inferred/generated email, saved/selected/export state, suppression state, manual corrections, notes, or another user's history. Reused people are copied into the requesting user's own tenant-scoped company/person/allocation records before they are returned.

#### Normal Discover request

```mermaid
flowchart TD
    A[Resolve company and normalize intent] --> B[Read durable Postgres people via optional Redis cache]
    B --> C{Any usable people?}
    C -- Yes --> D[Allocate requested subset privately]
    C -- No --> E[Lock intent and recheck durable knowledge]
    E --> F[Firecrawl metadata search]
    F --> G[Validate and persist ALL valid unique people]
    G --> H{Enough people or positive exhausted batch?}
    H -- Yes --> D
    H -- More query work --> F
    H -- Exhausted empty or availability failure --> I[Tavily]
    I -- Validated persisted people --> D
    I -- Remaining queries --> I
    I -- Exhausted empty or availability failure --> J[Bright Data]
    J -- Validated persisted people --> D
    J -- Exhausted empty or availability failure --> K[Company-targeted Apify]
    K --> L[Validate and persist all valid people]
    L --> D
```

Important consequences:

- Cached Postgres people are always used before paid external discovery. Redis is optional.
- Firecrawl Search defaults to **50 raw results per query**, not 50 authorized people. Result-page scraping is disabled, `scrapeOptions` is omitted, and only `data.web` metadata is consumed.
- Query 0 uses the exact first requested title; later queries use the existing authorized provider title plan. Company aliases, escaping, and location clauses use shared query builders.
- A successful query advances its durable index, including empty or fully rejected results. An action cap or parent deadline never marks the provider exhausted.
- Initial background discovery resumes successful unfinished Firecrawl/Tavily work under the same parent deadline until its target is filled or its bounded plan is consumed. A spent deadline with unfinished work produces a retryable failure and preserves the people/cursors.
- Fallback follows exhaustion or safe availability failure, never a low-result threshold. As on the existing chain, a positive exhausted provider batch is returned first; the next explicit provider opportunity may proceed downstream after that batch is consumed.
- Firecrawl failures leave the failed query unconsumed and allow Tavily for that action while the parent budget permits. There is no immediate retry loop or extra user quota reservation.
- All valid unique people are persisted before the requested subset is allocated. Exact intent provenance, company/role/location policy, tenant isolation, and quota identity are unchanged.

#### Add 10 more order

1. Return unused durable matching people first, even a partial remainder, without buying a top-up.
2. Only a later explicit action with zero unused people may call providers.
3. Resume Firecrawl at `firecrawlNextQueryIndex`, Tavily at `tavilyNextQueryIndex`, Bright at `brightNextPage`, and Apify at `apifyNextPage`.
4. Add More executes one bounded provider action. Its per-action cap leaves durable continuation for the next explicit click and reports `exhausted=false` while work remains.
5. Double-clicks/replays reuse the same durable expansion and people-allocation reservation.

#### Firecrawl rollout and verification

Apply `20260929010000_discover_firecrawl_provider_chain` before deploying the code. Existing batches receive `providerChainVersion=1` and keep their pre-Firecrawl provider sequence; new batches default to version 2. Existing Firecrawl cursors default to zero/false and downstream cursors remain untouched. This prevents old completed searches from restarting discovery at a newly introduced provider.

Set the server-only `FIRECRAWL_API_KEY` in the deployment environment. In a non-production environment, verify a narrowly scoped search persists its full validated candidate pool with `FIRECRAWL` membership provenance, allocates ten, and makes no downstream calls when the target is met. Consume the stored remainder using Add More, flush Redis, and verify the next explicit provider action resumes the stored query index. Inspect aggregate events only.

See [the Firecrawl implementation reference](./documentation/DISCOVER_FIRECRAWL.md) for API sources, limits, continuation, failure behavior, rollout, and verification commands.

#### Durable ingestion, invalidation, and concurrency

`DiscoverPublicKnowledgeService.appendProviderPeople` is the provider-write choke point. Every runtime Firecrawl, Tavily, Bright Data, or Apify result follows:

```text
normalize → sanitize → attach canonical company → stable identity dedupe
→ upsert permanent public person → upsert provider batch
→ link ordered batch membership → increment Redis company version
→ materialize tenant-private allocation
```

Result keys use the logical shape
`discover:people:<schema-version>:<company-hash>:<company-version>:<intent-hash>`.
Writes increment `discover:company-version:<canonical-company-key>`, so old exact-result keys become unreachable and expire naturally; request paths never use Redis `SCAN` or wildcard deletion. A short distributed intent lock coalesces simultaneous first searches. Waiters recheck Redis/Postgres after obtaining the lock and reuse the winner's durable result. If Redis locking is unavailable, Postgres remains authoritative and the request still proceeds.

#### Migration and rollout

Migration `20260920173000_discover_durable_public_knowledge` is additive. It creates the three durable shared models, adds `ProspectSearch.publicProviderBatchId`/`publicIntentHash`, migrates useful legacy shared rows, and promotes historical allocations only when the owning search has trustworthy provider evidence (`resultSource = PROVIDER`, `apifyRunId`, or `apifyDatasetId`). Historical provider order and timestamps are retained. Manual/private contacts are not promoted.

The old `DiscoverSearchCache` and `DiscoverSearchCachePerson` tables remain temporarily for rollback and legacy maintenance tools, but production service composition no longer instantiates their runtime service. Do not restore people TTL logic or run an age-based cleanup against the new durable tables. Apply the migration before deploying this application version; after rollout, verify durable counts and search behavior before scheduling a later drop of the deprecated tables.

### Legacy Finder route — `/finder`

This URL redirects to `/prospects` on the server. The Hunter-backed Finder implementation, encrypted user keys, and saved domain-search history remain in the repository and database while the UI is on hold. See [Finder and Hunter.io on hold](#finder-and-hunterio-on-hold).

### Account — `/account`

Profile card (email, account type, created/last-login/last-seen), email-verified password set or change, and the connected-sender list with a remove action. The password form verifies the current password when one exists, then requires the emailed OTP before committing the new hash and rotating the session. Sender removal is refused server-side when the sender is the only one or when active/scheduled sequences reference it.

### Admin command center

Admin navigation has six workspaces: **Overview** (`/admin`), **Users** (`/admin/users` and `/admin/users/[id]`), **Analytics** (`/admin/analytics`), **Operations** (`/admin/operations`), **Communications** (`/admin/communications`), and **Audit & Security** (`/admin/audit`). Overview combines health, confirmed sends from `SendLedger`, compact attention and live-state summaries, a seven-day product activity chart, recent admin actions, and newly joined accounts. Users has a 20-row server-paginated table, URL-backed search/status filters, and a detail console with 30-day usage charts and guarded access toggles. Analytics uses persisted adoption and UTC daily series over 7/30/90-day ranges; missing days are displayed as zero rather than omitted.

Admin count labels distinguish **all accounts** (including admins) from **product users** (non-admin accounts). “Active” or “last seen” counts use the latest persisted `User.lastSeenAt` in the stated period; the daily chart says “Last seen” because the database does not retain a complete per-user daily activity history. Confirmed sends always come from `SendLedger`.

Operations has Platform, Sending, Discover, and Incidents tabs. Sending and Discover chart grouped persisted events; their failure tables use 10-row server pages. Incident triage continues to use the privacy-preserving incident service with 20-row pages. Communications groups Product Updates, System Notices, and read-only Legal Releases. Both communication queues and histories use separate 20-row server pages while retaining their separate delivery processors, recipient ledgers, exact preview, and confirmation flows. Legal Releases monitor immutable policy delivery in 20-row pages; they do not edit policy text. Audit & Security uses 25-row server pages with URL-backed search and advanced filters. The admin sidebar shows only the six workspaces, while child pages are reached through workspace tabs.

Old admin URLs remain as redirects: `/admin/restrictions` → `/admin/users?status=restricted` (or a specified user's Access tab), `/admin/system-health` → `/admin/operations`, `/admin/activity` → `/admin/audit` (or a specified user's Activity tab), `/admin/incidents` → `/admin/operations/incidents`, `/admin/system-notices` → `/admin/communications/system-notices`, and `/admin/product-updates` → `/admin/communications/product-updates`. The existing admin API URLs remain unchanged.

## Main public pages

`/` (landing), `/product` (Product Tour), `/login`, `/signup`, `/faq`, `/privacy`, `/terms`, `/abuse`, `/verify-eligibility`, plus the token routes `/track/open/[token]`, `/track/click/[token]`, and `/unsubscribe/[token]`. Email/password signup is a two-stage flow: credentials first, then the six-digit code sent to that email. Google signup/login is unchanged.

The public tour and FAQ distinguish connected Gmail and Google Workspace senders from CSV and XLSX uploads. Download a file first when working in Google Sheets or Drive. Each sequence run supports one optional follow-up in the original thread after 1 to 10 days. A scheduled start and a rolling Gmail quota do not set daily working hours.

The initial email can signal an open through a tracking image. Ordinary links are left alone. Initial sequence emails and threaded follow-ups include an **Unsubscribe** footer and the Gmail one-click headers. A confirmed opt-out skips queued follow-ups and blocks future outreach to that address across the workspace. Requests received by reply still need to be honored separately. Review aggregate results in **Analysis → Opt-outs** after Senders. Run `npm test -- src/app/public-claims.test.ts` to check the public examples and disclosures.

The landing page’s Data section uses split-view previews to show CSV field mapping, Discover results, and contact review. The previews use sample data and never add contacts to a workspace.

In **Workflow**, scroll through **Write**, **Send**, and **Follow up** or choose a step. Try **Preview** to see how sample names and companies appear in an email. The demo never sends mail or connects to your inbox.

The landing page introduces `/product` in a Product chapter after Data, Sequences, and Control. Its **See product tour** CTA opens the public tour in the same tab; the public navbar has no Product link. The teaser uses one muted Sequence preview. The tour shows real Discover, Import, Templates, and Sequences demos served directly from public Cloudflare R2 URLs, with feature videos started by the visitor and signup CTAs pointing to `/signup`. No video files are stored in the repository.

The **Built for deliberate outreach** section explains what Sendloom checks before launch, how it paces messages and handles retries, and what happens after a reply.

Visitors with a valid session are redirected from the landing and auth pages straight to `/workspace`.

## Important operational behavior

### Confirmed sends, not delivered mail

Sendloom records a **confirmed send** — Gmail accepted the message — in the `SendLedger` table. It does not observe inbox placement. Everywhere the product says "Sent", it means confirmed sends. Opens are *tracked* opens (pixel loads, affected by image blocking), and replies are *matched* replies (Gmail messages correlated back to a recipient job by references/thread).

### Gmail rolling 24-hour cap

- Default **450 chargeable Gmail submission attempts** per connected sender per rolling 24 hours; override with `GMAIL_DAILY_SEND_SAFETY_LIMIT`. This is Sendloom's safety budget, not Google's exact internal quota.
- Gmail acceptance, direct recipient rejection, and uncertain submission timeouts use a slot. A later bounce, reply, or `Invalid` reclassification never restores one. Distinct retry attempts use distinct slots. Confirmed pre-submission authorization/rate-limit refusals, suppressed recipients, and local errors before the Gmail request do not use slots.
- Example: 400 accepted emails + 50 Gmail submission rejections + 20 invalid addresses skipped before submission = **450 used**, **0 remaining**, and **400 confirmed sends** in delivery analytics.
- Rolling window, not a midnight reset: `resetAt` is the oldest chargeable submission + 24 hours.
- Hitting the cap pauses the `CampaignRun` with `progressSnapshot.pauseReason = "DAILY_SEND_LIMIT"` and `pauseResumesAt`. The in-flight recipient stays `PENDING`, never `FAILED`.
- `resumeCampaignRunsBlockedByDailyLimit` releases those runs once the reset passes. Manual pauses are left alone.
- `GmailSubmission` durably records each attempt immediately before the Gmail POST. Redis atomically reserves capacity and keeps a committed marker until a database reader sees that row; this closes the handoff race between workers. Pre-submission skips release their reservation. If Redis or the quota table is unavailable, sending pauses rather than making an unsafe DB-only reservation.
- Campaign sends, BullMQ worker sends, and the `/api/send` test message all use this same per-sender budget.
- `/api/send-window` includes each sender's window and an informational aggregate whose limit and remaining capacity are the sums of independent sender budgets.
- `SendLedger` separately records Gmail-accepted messages for Sent and Analysis metrics. The deployment migration backfills accepted submissions with reliable original times; run `npx tsx scripts/reconcile-gmail-submissions.ts` for a dry-run report of older proven rejections, then `--apply` after review. No production database is contacted by this repository change.

### Threaded sequence follow-ups

In **Create a sequence → Message**, choose an optional **Follow-up template** from your saved templates. Under **Timing**, switch the follow-up on or off and use **−** or **+** to choose a delay of 1 to 10 days. The original email keeps its own schedule.

- **Original time** is the default. Each day adds 24 hours to that recipient’s confirmed send time.
- **Send at** lets you choose an hour, minute, second and AM/PM. Press **OK** to use that time or **Clear** to return to Original time. Review shows the template, day count and any chosen time and zone.
- With a time selected, the delay counts calendar dates in the displayed time zone. For example, one day after a Monday afternoon send at a chosen time of 9 AM means Tuesday at 9 AM, even if fewer than 24 hours have passed.

- The delay starts separately for each confirmed original send. A failed run can still have successful recipients. Paused sequences cannot send follow-ups.
- Sendloom checks for replies and delivery problems before replying in the same Gmail conversation. Connect Gmail with read and send access. A missing contact field can skip that recipient's follow-up.
- The compact card under **Recent recipient activity** shows a two-line excerpt and delivery counts. Closing the tab does not stop delivery.
- The default wait is three days. The chosen time is the earliest a follow-up can go out. Worker checks, Gmail pacing and daily limits can delay delivery. Unsent replies expire at the start of day 11. Set `FOLLOW_UP_MIN_DELAY_MINUTES` to enforce a longer minimum on new plans.

**Preview sends real email.** Test with addresses you control. Preview and production use the Vercel queue trigger in `vercel.json`. Keep the authenticated campaign cron or `npm run scheduler` running as a fallback for each database. See the [delivery and rollout notes](documentation/DOCUMENTATION.md#threaded-follow-ups).

### Gmail per-minute pacing

- `GMAIL_SENDS_PER_MINUTE` (default **3**) per connected sender, enforced by an atomic Redis per-minute window.
- Parallel sequences for one sender share that window round-robin so no sequence starves; different senders are independent.
- A full window defers the recipient with a future `nextRetryAt` and a `GMAIL_SENDER_PACING` marker. Gmail is not called, `retryCount` is not incremented, and nothing is marked failed.
- `GMAIL_SENDER_CONCURRENCY` (default **2**) caps simultaneous sends; it never bypasses pacing.

### Delivery failures and invalid recipients

- A Gmail mailbox watch plus a Cloud Pub/Sub push endpoint feeds delivery-status notifications into `src/lib/gmail-dsn.ts`, which classifies each as permanent or temporary.
- A proven invalid address becomes **Skipped** and receives an exact-email `INVALID_EMAIL` suppression. It cannot be retried or sent to again without a separate correction of that address.
- A terminal provider, policy, spam, content, or sender rejection can be shown as a neutral **Invalid** delivery outcome without declaring the recipient address invalid or creating an address suppression. A bare SMTP code or generic “Gmail rejected this recipient” message is insufficient proof of a bad mailbox.
- Temporary deferrals, Gmail account/reconnect problems, and internal errors retain distinct reasons. An ambiguous submission stays **Delivery unconfirmed**; Sendloom does not automatically repeat a Gmail send whose acceptance is uncertain.
- Automatic monitoring runs on every cron/scheduler tick after send work: at most one check per 5 minutes while a run is `RUNNING`, then one final check and one delayed follow-up after completion. The cadence checkpoint lives in `CampaignRun.progressSnapshot.bounceMonitor`.
- The **Check bounces** button on sequence detail runs the same shared service on demand.
- Historical rows are projected through the shared classifier at read time. The targeted deployment migration and the optional, scoped repair tool are described in [Delivery rejection classification and rollout](./documentation/DELIVERY_REJECTION_CLASSIFICATION.md).

### Engagement tracking never resurrects a terminal outcome

Open and click tracking use conditional `updateMany` writes: opens only advance `SENT`, clicks only advance `SENT` or `OPENED`. A pixel or link fetched from a quoted bounce report can no longer flip a confirmed invalid address back to "Opened".

### Attachment deduplication

Attachments are content-addressed. `findOrCreateAttachmentAsset` hashes the bytes (SHA-256), looks for an existing `AttachmentAsset` for that user keyed on `(userId, sha256, sizeBytes, contentType)`, and uploads to `users/<userId>/attachments/<sha256>` only on a miss. Campaign `templateSnapshot.attachments` entries keep the per-upload display name and `storagePath`, so legacy snapshots that predate dedupe keep working unchanged. Downloads still go through the authenticated, ownership-checked route.

### Free sequence limits and the waiting queue

- Free accounts retain up to **50** sequences and may have up to **10** concurrently in the send pipeline. The owner account is exempt through a server-only entitlement helper.
- Retention is enforced under a per-user PostgreSQL advisory lock in the same transaction as `Campaign.create`, and attachment uploads are deferred until the gate passes.
- A run consumes a slot only while `QUEUED`/`RUNNING` **and** holding a durable `executionSlotClaimedAt`. `WAITING_FOR_SLOT` sends nothing and is promoted FIFO by `waitingForSlotAt ASC, id ASC`.
- The final processor and the BullMQ workers both re-check the claim, so a direct API call or stale job cannot bypass it.

### Replies

Reply sync runs against connected Gmail senders on cron ticks and surfaces on sequence detail, the Sequences dashboard, and Analysis. Only replies matched back to a recipient job count — not all mailbox traffic.

## Tech stack

| Layer | Technology | Why it is here |
| --- | --- | --- |
| Web app | Next.js 15 + React 19 | App Router pages, server components, route handlers |
| Language | TypeScript | Shared types across UI, services, and libs |
| Database | PostgreSQL + Prisma | Sequences, imports, templates, senders, replies, ledger, prospects |
| Redis | ioredis | OTP challenges, rate limits, pacing windows, send reservations, and Discover result acceleration/quota/locks |
| Queues | BullMQ | Background worker path (the cron processor is the live send path) |
| Auth | JWT session cookie + bcrypt + Google OAuth + HMAC email OTP | Password accounts, verified signup/password changes, Google login, Gmail sender connection |
| Sending | Gmail API via OAuth2 + Nodemailer MIME building | Send from the user's own mailbox |
| Transactional account mail | Resend | Send Sendloom-owned authentication and legal policy notices |
| Charts | Recharts | Analysis visualizations |
| AI | OpenAI Responses API | Template enhancement and Discover email-format web search |
| Prospect discovery | Firecrawl, Tavily, Bright Data, Apify, Postgres, Redis | Discover's current company/role/location search and durable public-people knowledge |
| Retained integration | Hunter API | Legacy Finder backend and stored data; UI on hold |
| File ingest | `xlsx` + `csv-parse` | Spreadsheet upload and normalization |
| Object storage | Local filesystem or Cloudflare R2 | Import files and sequence attachments |
| Tests | Vitest | Library, service, and source-assertion coverage |

## Route summary

### Public routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page (redirects signed-in visitors to `/workspace`) |
| `/product` | Public Product Tour with four workflow demos; linked from the landing-page Product chapter |
| `/signup`, `/login` | Email-verified account creation and sign-in |
| `/faq` | Frequently asked questions |
| `/privacy`, `/terms`, `/abuse` | Legal and anti-abuse policy pages |
| `/verify-eligibility` | 18+, Terms, Privacy, Anti-Abuse confirmation gate |
| `/track/open/[token]` | Open-tracking pixel |
| `/track/click/[token]` | Click-tracking redirect (same-origin only) |
| `/unsubscribe/[token]` | Unsubscribe / suppression route |

### Authenticated operator routes

| Route | Purpose |
| --- | --- |
| `/workspace` | Overview |
| `/finder` | Legacy URL; server-side redirect to `/prospects` |
| `/prospects` | Discover — Search History list |
| `/prospects/[searchId]` | Discover — one search's company, roles, people, and export |
| `/imports` | Import library and Upload → Map → Review workflow |
| `/templates` | Template library and editor |
| `/campaigns` | Sequences dashboard |
| `/campaigns/new` | Sequence creation wizard |
| `/campaigns/[id]` | Sequence detail and controls |
| `/analysis` | Analysis — Summary |
| `/analysis/engagement` | Analysis — Engagement |
| `/analysis/sequences` | Analysis — Sequences |
| `/analysis/reliability` | Analysis — Reliability |
| `/analysis/senders` | Analysis — Senders |
| `/analysis/opt-outs` | Analysis — Opt-outs |
| `/account` | Profile, password, connected senders |
| `/sequences`, `/sequences/new`, `/sequences/[id]` | Aliases for the `/campaigns` surfaces |
| `/suppressions` | Redirects to `/workspace` (backend suppression APIs remain) |

### Admin routes

`/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/analytics`, `/admin/operations`, `/admin/operations/sending`, `/admin/operations/discover`, `/admin/operations/incidents`, `/admin/communications`, `/admin/communications/product-updates`, `/admin/communications/system-notices`, `/admin/communications/legal`, `/admin/audit`. Legacy route redirects are listed in [Admin command center](#admin-command-center).

## API summary

All operator endpoints require an authenticated, eligible, unrestricted session; unsafe methods additionally require the CSRF double-submit token.

### Authentication and account

- `POST /api/auth/signup` — validate credentials and send a signup OTP; does not create a user
- `POST /api/auth/signup/verify` — consume the OTP, create the user, and issue the session
- `POST /api/auth/signup/resend` — atomically rotate and resend the pending signup code
- `POST /api/auth/login`, `POST /api/auth/logout`
- `GET /api/auth/google/login`, `GET /api/auth/google/login/callback`
- `GET /api/auth/google/connect`, `GET /api/auth/google/callback`
- `GET /api/auth/eligibility-status`, `POST /api/auth/verify-eligibility`, `POST /api/auth/report-ineligible`
- `GET /api/account` — profile + connected senders (never returns hashes or tokens)
- `GET`/`POST /api/account/deletion`, `POST /api/account/deletion/cancel` — read/request a deletion choice or cancel a pending full-data request
- `POST /api/account/password` — validate/hash the proposed password and send an OTP; does not update the user
- `POST /api/account/password/verify` — consume the user-bound OTP, update the password hash, and rotate the session
- `POST /api/account/password/resend` — atomically rotate and resend the pending password code
- `DELETE /api/account/senders/[id]` — remove or disconnect a connected sender
- `GET /api/csrf`

### Imports and templates

- `POST /api/imports`, `PATCH /api/imports/[id]`, `DELETE /api/imports/[id]`
- `GET /api/imports/[id]/columns`, `POST /api/imports/[id]/mapping`, `POST /api/imports/[id]/template-fields`
- `GET /api/templates`, `POST /api/templates`, `POST /api/templates/enhance`

### Sequences

- `POST /api/campaigns`, `PATCH /api/campaigns/[id]`, `DELETE /api/campaigns/[id]`
- `POST /api/campaigns/[id]/validate`, `/launch`, `/wait-for-slot`, `/pause`, `/resume`, `/retry-failed`
- `GET` / `POST` / `DELETE` on `/api/campaigns/[id]/follow-up` for preview, scheduling, status and cancellation
- `POST /api/campaigns/[id]/sync-bounces` — manual delivery-status check (6/min per user)
- `GET /api/campaigns/[id]/status`, `GET /api/campaigns/[id]/recipient-activity`
- `GET /api/campaigns/[id]/attachments/[attachmentIndex]`
- `GET /api/send-window`, `POST /api/send` (test email to the authenticated user only)

### Analysis

- `GET /api/analysis/[page]?from=YYYY-MM-DD&to=YYYY-MM-DD` — `page` is one of `overview`, `engagement`, `sequences`, `reliability`, `senders`, `opt-outs`. Returns a normalized page payload with `private, no-store` caching. Unknown pages return 404; unsupported ranges normalize to the last 7 days rather than erroring.

### Discover and retained Finder APIs

- `POST /api/graphql` — Discover graph (gated by `PROSPECT_GRAPH_ENABLED`)
- `GET`/`DELETE /api/prospects/exports/[id]` — prepared XLSX export download
- Retained legacy Hunter routes: `POST /api/save-api-key`, `POST /api/email-finder`, `POST /api/domain-search`, `GET /api/domain-search/[id]`. They remain callable under existing auth/rate limits; they are not part of the visible workflow.

### Delivery health, background, and webhooks

- `POST /api/senders/[id]/sync-bounces`
- `GET`/`POST /api/cron/campaigns` — send work, threaded follow-ups, reply sync, watch renewal, bounce sync, disposition repair, automatic bounce monitoring
- `GET`/`POST /api/cron/legal-policy-notices` — protected legal-version detection and resumable account-notice delivery
- `GET`/`POST /api/cron/system-notices` — protected, production-gated operational notice delivery
- `POST /api/webhooks/gmail-pubsub`, `POST /api/webhooks/resend`

### Incidents, admin, health

- `POST /api/incidents`, `POST /api/incidents/events`
- `GET /api/admin/users`, `PATCH /api/admin/users/[id]`, `GET /api/admin/users/search`, `/[id]/summary`, `/[id]/activity`
- `GET /api/admin/incidents`, `PATCH /api/admin/incidents/[id]`, `GET /api/admin/system-health`
- `GET`/`POST /api/admin/system-notices`, `GET`/`PATCH /api/admin/system-notices/[id]`, plus `/preview`, `/schedule`, `/send-now`, and `/cancel` actions
- `GET /api/health`
- `GET`/`POST /api/suppressions`, `DELETE /api/suppressions/[id]` (internal; no operator UI)

## Data-model summary

| Model | Purpose |
| --- | --- |
| `User` | Account, auth state, admin flag, eligibility/policy timestamps, per-user restrictions, encrypted Hunter key |
| `SenderProfile` | Connected Gmail sender identity, OAuth refresh token, reply-sync and bounce-watch state |
| `Import`, `ImportColumn`, `ImportRow` | Uploaded spreadsheet metadata, column definitions, row-level audience data |
| `Mapping` | Import-column → reserved-field and merge-variable mapping |
| `Template` | Subject/body, format, preview payload, variable manifest |
| `Campaign` | Sequence definition plus template/mapping/sender snapshots and schedule config |
| `CampaignRun` | One execution: status, counts, `progressSnapshot` (pause reason, bounce-monitor checkpoint) |
| `RecipientJob` | Per-recipient delivery state, retry/error metadata, provider message id |
| `LegalPolicyNotice` | Immutable baseline/release ledger with policy version, content hash, authored summary, and materialization progress |
| `LegalPolicyNoticeRecipient` | Individually addressed account-notice delivery state, lease, retry count, and Resend message id |
| `SystemNotice` | Admin-authored operational content, UTC schedule/impact instants, IANA display zone, and delivery lifecycle |
| `SystemNoticeRecipient` | One snapshotted account recipient per notice with claim lease, retry state, and Resend message id |
| `AttachmentAsset` | Content-addressed attachment dedupe row, unique per `(userId, sha256, sizeBytes, contentType)` |
| `SendLedger` | Confirmed Gmail sends for Sent and Analysis metrics |
| `GmailSubmission` | Durable chargeable attempt ledger for the rolling 24-hour safety budget |
| `InboundReply` | Gmail reply matched back to a recipient job |
| `ProviderEvent` | Normalized provider/tracking events (opens, clicks, webhook events) |
| `Suppression` | Per-user suppressed address (unsubscribe, hard bounce, invalid, complaint, manual) |
| `AuditLog` | Operational and security audit trail |
| `IncidentReport` | Privacy-preserving error and manual issue reports |
| `HunterDomainSearch` | Saved Finder domain-search history |
| `ProspectCompany` | Discover company node with canonical key, email domain, pattern, and discovery status |
| `ProspectCompanyPosition` | Role-category node under a company |
| `ProspectPerson` | Discovered professional with an inferred (never verified) business email |
| `ProspectSearch` | One Discover request and its pipeline status |
| `ProspectSearchPerson` | Per-search allocation grant — the ownership boundary between shared public knowledge and what a user receives |
| `DiscoverPublicPerson` / `DiscoverProviderBatch` / `DiscoverProviderBatchPerson` | Permanent sanitized public people plus exact provider-intent provenance (no people TTL) |
| `DiscoverSearchExpansion` | Private, idempotent "Add 10 more" action record |
| `DiscoverSearchCache*` | Deprecated rollout tables; runtime caching is Redis-only |
| `ProspectTitleClassification` | Global cache of AI title → category classifications |
| `RateLimitWindow` | Legacy table; active rate limiting is Redis-backed |

Full field-level notes and the migration history are in [DOCUMENTATION.md → Data Model Documentation](./documentation/DOCUMENTATION.md#9-data-model-documentation).

OTP challenges are intentionally absent from the Prisma data model. Pending password hashes and OTP digests live only in expiring Redis records and are deleted when claimed, exhausted, expired, or when delivery fails.

## Repository guide

```text
.
├── .env.example
├── .nvmrc                     # 22
├── README.md
├── documentation              # product, operations, and implementation guides
│   ├── DOCUMENTATION.md
│   ├── DISCOVER_FIRECRAWL.md
│   ├── DELIVERY_REJECTION_CLASSIFICATION.md
│   └── DEPENDABOT_REMEDIATION.md
├── prisma
│   ├── migrations
│   └── schema.prisma
├── scripts                    # one-off repair/backfill scripts (tsx)
├── src
│   ├── app
│   │   ├── (app)              # authenticated shell
│   │   │   ├── account
│   │   │   ├── admin
│   │   │   ├── analysis       # page.tsx + engagement/sequences/reliability/senders/opt-outs
│   │   │   ├── campaigns      # dashboard, new, [id]
│   │   │   ├── finder         # legacy URL redirects to Discover
│   │   │   ├── imports
│   │   │   ├── prospects      # Discover list + [searchId]
│   │   │   ├── sequences      # aliases
│   │   │   ├── templates
│   │   │   └── workspace      # Overview
│   │   ├── api
│   │   ├── product            # public Product Tour and demo-video component
│   │   ├── track
│   │   ├── unsubscribe
│   │   └── (other public pages: login, signup, faq, privacy, terms, abuse, verify-eligibility)
│   ├── components
│   │   ├── account            # account-dashboard
│   │   ├── analysis           # analysis-workspace, analysis-charts, analysis-ui
│   │   ├── dashboard          # Overview command center, send window, sequence panel, activity feed
│   │   ├── incident           # help-report-dialog
│   │   ├── manual             # shared help/tour engine
│   │   └── prospects          # Discover list/detail views
│   ├── graphql                # Discover schema, resolvers, loaders
│   ├── lib                    # pure helpers and shared domain logic
│   ├── manuals                # one ManualConfig per route area + registry
│   ├── services               # business logic
│   └── workers                # BullMQ worker + standalone scheduler
├── uploads                    # local object storage in development
└── vitest.config.ts
```

Notable files:

- `src/components/nav.tsx` — sidebar, collapsed persistence, nested Analysis navigation, Account footer item
- `src/app/page.tsx` / `src/components/landing-product-preview.tsx` — landing-page Product chapter and its single R2 preview
- `src/app/product/page.tsx` / `src/app/product/product-demo-video.tsx` — public Product Tour and reusable demo-video markup
- `src/components/workspace-page-header.tsx` — the shared page header used by list/dashboard pages
- `src/components/dashboard/overview-command-center.tsx` — Overview server component
- `src/app/(app)/campaigns/sequence-dashboard.tsx` — Sequences control bar, table, and pagination
- `src/lib/sequence-dashboard.ts` / `src/lib/sequence-dashboard-url.ts` — pure filter/pagination logic and URL-state encoding
- `src/lib/analysis.ts`, `src/lib/analysis-types.ts`, `src/lib/analysis-export.ts`, `src/services/analysis.ts` — Analysis range normalization, payload types, CSV builder, aggregation
- `src/lib/account.ts` / `src/services/account.ts` — account view types and sender-removal rules
- `src/lib/auth-otp.ts` / `src/lib/auth-email.ts` — OTP challenge lifecycle, atomic Redis scripts, HMAC verification, and Resend delivery
- `src/lib/legal-policies.ts` / `src/lib/legal-policy-notifications.ts` / `src/lib/legal-notice-email.ts` — policy registry, durable release processor, and Resend rendering/delivery
- `src/lib/system-notice-notifications.ts` / `src/lib/system-notice-email.ts` — admin-authored operational notice processor and exact preview/delivery renderer
- `src/components/otp-code-input.tsx` / `src/components/otp-verification-form.tsx` — shared accessible six-digit verification UI
- `src/lib/daily-send-limit.ts` — rolling 24-hour submission budget and separate confirmed-send reader
- `src/services/gmail-submissions.ts` — durable attempt records and Redis reservation handoff
- `src/services/attachment-assets.ts` — content-addressed attachment dedupe
- `src/services/sequence-bounce-check.ts` / `sequence-bounce-monitor.ts` — manual and automatic delivery-health checks
- `src/lib/gmail-dsn.ts` — DSN detection, parsing, and classification
- `src/manuals/index.ts` — route → guided-tour registry

## Environment variables

Copy `.env.example` to `.env` and fill it in. Never commit real secrets.

### Core

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Prisma/PostgreSQL connection |
| `DATABASE_URL_UNPOOLED` | Recommended | Direct connection used by Prisma `directUrl` for migrations |
| `REDIS_URL` | Yes | OTP challenges, rate limits, pacing windows, reservations, BullMQ |
| `SESSION_SECRET` | Yes | JWT signing for session cookies **only** |
| `AUTH_OTP_SECRET` | For email signup/password changes | HMAC key for purpose-bound OTP digests and opaque email rate-limit keys; minimum 32 bytes and distinct from other secrets |
| `TRACKING_SECRET` | Production | Signs tracking tokens and derives the unsubscribe encryption key. Keep stable and distinct from `SESSION_SECRET` so existing links keep working |
| `APP_BASE_URL` | Yes | Public origin for redirects, tracking and unsubscribe links. Use HTTPS in production |
| `CRON_SECRET` | Production | Protects scheduled processor routes; legal, system-notice, and product-update processors fail closed without it |

### Authentication mail and Gmail safety

| Variable | Required | Purpose |
| --- | --- | --- |
| `MAIL_PROVIDER` | Optional | Outreach backend selector; defaults to `gmail` and does not control OTP delivery |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | For Google auth | OAuth client credentials |
| `RESEND_API_KEY` | For auth mail and enabled account notices | Sends Sendloom-owned transactional mail; it is independent from the Gmail outreach transport |
| `DEFAULT_FROM_EMAIL` | For auth mail and enabled account notices | Verified Sendloom sender address used for transactional mail |
| `DEFAULT_FROM_NAME` | Optional | Transactional sender display name; defaults to `Sendloom` |
| `LEGAL_NOTICE_PROCESSING_ENABLED` | Production legal delivery | Mass-delivery feature flag; defaults to `false` and is insufficient unless both Node and Vercel report Production |
| `LEGAL_NOTICE_BATCH_SIZE` | Optional | Cursor/materialization and claim batch size; defaults to `25`, maximum `50` |
| `LEGAL_NOTICE_MAX_PER_RUN` | Optional | Maximum Resend attempts in one processor invocation; defaults to `50` |
| `SYSTEM_NOTICE_PROCESSING_ENABLED` | Production operational delivery | Admin system-notice mass-delivery flag; defaults to `false` and still requires both Node and Vercel Production |
| `SYSTEM_NOTICE_BATCH_SIZE` | Optional | System-notice materialization and claim batch size; defaults to `25`, maximum `50` |
| `SYSTEM_NOTICE_MAX_PER_RUN` | Optional | Maximum system-notice Resend attempts in one processor invocation; defaults to `50` |
| `PRODUCT_UPDATE_PROCESSING_ENABLED` | Production product-update delivery | Admin Product Update email-broadcast flag; defaults to `false` and still requires both Node and Vercel Production |
| `PRODUCT_UPDATE_BATCH_SIZE` | Optional | Product-update materialization and claim batch size; defaults to `25`, maximum `50` |
| `PRODUCT_UPDATE_MAX_PER_RUN` | Optional | Maximum Product Update Resend attempts in one processor invocation; defaults to `50`, maximum `500` |
| `GMAIL_DAILY_SEND_SAFETY_LIMIT` | Optional | Chargeable Gmail submissions per sender per rolling 24h. Default `450` |
| `GMAIL_SENDS_PER_MINUTE` | Optional | Sends per minute per connected sender. Default `3`. Raise only with verified mailbox headroom |
| `GMAIL_SENDER_CONCURRENCY` | Optional | Simultaneous Gmail sends. Default `2` |
| `RESEND_WEBHOOK_SECRET` | Production, if the Resend webhook is enabled | HMAC secret for `/api/webhooks/resend`; outbound auth/legal delivery does not require the webhook |

### Gmail bounce monitoring (Pub/Sub push)

| Variable | Required | Purpose |
| --- | --- | --- |
| `GMAIL_PUBSUB_TOPIC` | For bounce monitoring | Topic the Gmail mailbox watch publishes to |
| `GMAIL_PUBSUB_VERIFICATION_TOKEN` | One of these two | Shared secret appended to the push endpoint URL |
| `GMAIL_PUBSUB_AUDIENCE` | One of these two | Expected audience of the Pub/Sub OIDC push token |
| `GMAIL_PUBSUB_SERVICE_ACCOUNT` | Optional | Service-account email the OIDC token must carry |

Without either the verification token or the OIDC audience, the webhook rejects everything.

### Storage

| Variable | Required | Purpose |
| --- | --- | --- |
| `OBJECT_STORAGE_MODE` | Yes | `local` or `r2` |
| `LOCAL_UPLOAD_DIR` | When `local` | Local upload destination |
| `CLOUDFLARE_R2_ACCOUNT_ID` | When `r2` | Cloudflare account id for the S3-compatible endpoint |
| `CLOUDFLARE_R2_IMPORTS_BUCKET` | When `r2` | Bucket for import spreadsheets |
| `CLOUDFLARE_R2_ATTACHMENTS_BUCKET` | When `r2` | Bucket for sequence attachments |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` / `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | When `r2` | Server-side R2 API credentials |
| `CLOUDFLARE_R2_PUBLIC_BASE_URL` | Optional | Only if a bucket is served publicly |

With `OBJECT_STORAGE_MODE=r2`, the five required `CLOUDFLARE_R2_*` values must be present or the server fails fast at startup.

### Integrations and AI

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | Optional | Template enhancement, Discover email-format web search, and feature-flagged role embeddings |
| `HUNTER_KEY_ENCRYPTION_SECRET` | Production | Still required by production env validation while Finder UI is on hold; encrypts retained Hunter keys and must differ from `SESSION_SECRET` |
| `APIFY_API_TOKEN` | For Discover | Apify LinkedIn profile-search actor token |
| `APIFY_PROSPECT_ACTOR_ID` | Optional | Actor id/slug. Default `harvestapi/linkedin-profile-search` |
| `DISCOVER_FIRECRAWL_ENABLED` | Optional | Enables the first external provider; default `true`, usable only with an API key |
| `FIRECRAWL_API_KEY` | With Firecrawl enabled | Server-only Bearer credential; never persisted or logged |
| `DISCOVER_FIRECRAWL_TIMEOUT_MS` | Optional | Default `30000`; bounded by the remaining parent budget and a cleanup reserve |
| `DISCOVER_FIRECRAWL_MAX_RESULTS_PER_QUERY` | Optional | Default `50` raw results; supported range 1–100 |
| `DISCOVER_FIRECRAWL_MAX_QUERIES` | Optional | Default `5` bounded title queries; supported range 1–20 |
| `DISCOVER_FIRECRAWL_MAX_QUERIES_PER_ACTION` | Optional | Default `2` queries per provider action; supported range 1–10 |
| `DISCOVER_FIRECRAWL_SCRAPE_RESULTS` | Optional | Must be `false`; enabling scraping is rejected |
| `DISCOVER_BRIGHTDATA_ENABLED` | Optional | Enables Bright Data public-people discovery before Apify. Default `false` |
| `BRIGHTDATA_API_KEY` / `BRIGHTDATA_SERP_ZONE` | With Bright enabled | Server-only Bright Data credentials and SERP zone |
| `DISCOVER_BRIGHTDATA_TIMEOUT_MS` | Optional | Per-attempt timeout for each Bright Data SERP request. Default `90000`, maximum `120000`; each page makes at most two attempts |
| `DISCOVER_BRIGHTDATA_MAX_PAGES` | Optional | Independent Bright continuation ceiling. Default `10`; each action stops early when its valid-person target is reached |
| `DISCOVER_BRIGHTDATA_LOCATION_ENRICHMENT_LIMIT` | Optional | Maximum bounded public Google location-enrichment calls per action. Default `2` |

### Incident reporting

| Variable | Required | Purpose |
| --- | --- | --- |
| `REPORT_PSEUDONYM_SECRET` | Production | HMAC key for the anonymous reporter pseudonym. Server-only |
| `REPORT_IDENTITY_ENCRYPTION_KEY` | Production | AES-256-GCM key for the reversible internal reporter reference. Server-only |

Both fall back to `SESSION_SECRET` in development. Never prefix either with `NEXT_PUBLIC_`.

### Discover and prospect graph

| Variable | Required | Purpose |
| --- | --- | --- |
| `PROSPECT_GRAPH_ENABLED` | Optional | Master flag for Discover / the GraphQL backend. Default `false` |
| `GRAPHQL_GRAPHIQL_ENABLED` | Optional | GraphiQL playground locally. Default `false`; never serves in production |
| `LOCAL_PROSPECT_MAX_RESULTS` | Optional | Hard cap on results per search. Default `25` |
| `PROSPECT_EXPORT_MAX_ROWS` | Optional | Max rows in one prospect export. Default `5000` |
| `DISCOVER_RESULTS_PER_SEARCH` | Optional | Fixed people per processed search. Default `10` |
| `DISCOVER_PEOPLE_LIMIT_24H` | Optional | Actual new people delivered per user in a rolling 24 hours. Default `40` |
| `DISCOVER_QUOTA_EXEMPT_EMAILS` | Optional | Server-only allowlist exempt from the **rolling people** quota only. Resolved from the session, never a request body |
| `DISCOVER_SHARED_CACHE_VERSION` | Optional | Discover intent/result schema version. Default `v1` |
| `DISCOVER_REDIS_RESULT_TTL_SECONDS` | Optional | TTL for sanitized Redis result acceleration only. Default `900`; does not affect Postgres people |
| `DISCOVER_ROLE_VECTOR_ENABLED` | Optional | Enables pgvector role matching and safe provider-title expansion. Default `false` |
| `DISCOVER_ROLE_EMBEDDING_MODEL` | Optional | Title embedding model. Default `text-embedding-3-small` |
| `DISCOVER_ROLE_EMBEDDING_DIMENSIONS` | Optional | Must match the migration's `vector(1536)` column. Default `1536` |
| `DISCOVER_ROLE_SEMANTIC_VERSION` | Optional | Version for coexistence/rollout of semantic policy. Default `v1` |
| `DISCOVER_ROLE_MAX_APIFY_TITLES` | Optional | Maximum exact + expanded provider titles per requested role. Default `5`, hard max `8` |
| `DISCOVER_ROLE_MAX_APIFY_TITLES_TOTAL` | Optional | Maximum titles in one Apify actor input across all requested roles. Default `8`, hard max `20` |
| `DISCOVER_EXPANSION_BATCH_SIZE` | Optional | New people per "Add 10 more". Default `10` |
| `DISCOVER_EXPANSION_MAX_PROVIDER_PAGES` | Optional | Maximum Bright continuation pages within one Add More action. Default `5` |
| `PROSPECT_EMAIL_DISCOVERY_PROVIDER` | Optional | `openai_web_search` (default) or `none` |
| `PROSPECT_EMAIL_FORMAT_WEB_SEARCH_ENABLED` | Optional | Master switch for AI web search. Default `true` |
| `PROSPECT_EMAIL_FORMAT_MAX_WEB_RESULTS` | Optional | Public results weighed per company. Default `5` |
| `PROSPECT_EMAIL_FORMAT_AI_HOURLY_LIMIT` / `..._DAILY_LIMIT` | Optional | Per-user AI email-format search caps. Defaults `5` / `20` |
| `WEB_SEARCH_PROVIDER` | Optional | Legacy scraper: `none` (default), `serper`, `brave` |
| `SERPER_API_KEY` / `BRAVE_SEARCH_API_KEY` | With that provider | Keys for the legacy scraper path |
| `PROSPECT_AI_ENABLED` | Optional | Enables AI company/role/pattern steps. Default `true` |
| `PROSPECT_AI_MODEL` | Optional | Overrides both per-task defaults; blank keeps them |
| `PROSPECT_AI_REASONING_EFFORT` | Optional | `none`\|`low`\|`medium`\|`high`\|`xhigh`. Default `low` |
| `PROSPECT_AI_MAX_COMPANY_CALLS_PER_SEARCH` | Optional | Default `2` |
| `PROSPECT_AI_MAX_ROLE_CALLS_PER_SEARCH` | Optional | Default `1` |
| `PROSPECT_AI_MAX_PATTERN_CALLS_PER_SEARCH` | Optional | Default `1` |
| `PROSPECT_AI_MAX_UNIQUE_TITLES` | Optional | Default `100` |
| `PROSPECT_ALLOW_LOW_CONFIDENCE_EMAILS` | Optional | Local testing only. Default `false` |

### Admin bootstrap

`ADMIN_EMAIL` and `ADMIN_PASSWORD` bootstrap the first admin. Admin authority afterwards comes only from the `users.isAdmin` column.

> **Security notes.** Generate each secret with `openssl rand -hex 32`. Keep `SESSION_SECRET`, `AUTH_OTP_SECRET`, `TRACKING_SECRET`, `HUNTER_KEY_ENCRYPTION_SECRET`, and the two `REPORT_*` secrets distinct. Never prefix an authentication secret with `NEXT_PUBLIC_`. Set `CRON_SECRET` before deploying — the cron route refuses to run without it in production. Response security headers (HSTS, CSP, X-Frame-Options) are emitted by `next.config.mjs`; confirm the deployed host returns them.

## Updating a legal policy

Legal policy text and release metadata live together in `src/lib/legal-policies.ts`. The public Terms, Privacy, and Anti-Abuse pages render those shared sections, and the production processor fingerprints the same content with SHA-256.

1. Edit the relevant policy sections.
2. Bump `version` using `YYYY-MM-DD` or `YYYY-MM-DD-v2` for another release on the same day.
3. Update `lastUpdated`.
4. Add one to four concise, human-written `changeSummary` bullets. Never generate this summary automatically with AI.
5. Assign an explicit, non-empty `releaseGroup`. Policies intentionally changed together must use the same value; policies that should produce separate account emails must use different values.
6. Run the focused legal tests, full tests, typecheck, Prisma validation, and a safe `npx next build`.
7. Merge and deploy to Vercel Production.
8. The protected daily processor detects each changed policy, groups its immutable notice by `releaseGroup`, snapshots account recipients once for that release, and sends each account one individual Resend message containing all member-policy summaries.
9. Verify `LegalPolicyRelease`, its member `LegalPolicyNotice` rows, and aggregate release-recipient status counts. Do not log or export recipient lists.

For example, if Terms, Privacy, and Anti-Abuse change together on October 1, give each changed policy its own new `version`, `lastUpdated`, and `changeSummary`, plus the same `releaseGroup: "2026-10-01-policy-refresh"`. The result is **one user email** with three policy sections. If only Privacy changes on November 15, use a new group such as `releaseGroup: "2026-11-15-privacy"`; the result is one email containing only Privacy. **Same `releaseGroup` means the same user email. Different `releaseGroup` values mean separate user emails.** Grouping is never inferred from deployment or cron timing.

The first processor run records the current three versions as `BASELINE` and sends nothing. A content/hash change without a version bump, a version rollback/reuse, a missing `releaseGroup`, or a new version without `changeSummary` is rejected and logged without sending. **Never reuse an old version after changing policy content.** Preview, Development, local, test, and CI delivery are blocked even if the feature flag is set; real delivery requires `NODE_ENV=production`, `VERCEL_ENV=production`, and `LEGAL_NOTICE_PROCESSING_ENABLED=true` together.

These are transactional account/service notices and remain isolated from marketing preferences, campaign Gmail senders, and connected Gmail credentials. Final legal-notice content and compliance requirements should be reviewed by qualified counsel.

## Sending an operational system notice

System Notices are separate from legal-policy releases and incident reports. They are transactional operational emails for maintenance, degraded performance, disruptions, recovery updates, and general service communications.

1. An administrator opens **Admin → Communications → System Notices** and creates a draft.
2. The administrator chooses the notice type, plain-text content, affected area, optional impact window, and IANA display timezone.
3. **Preview exact email** renders the same HTML/text pair used by production delivery. Preview does not create recipient rows or call Resend.
4. The administrator chooses **Send now** or **Schedule**. Scheduled timestamps are stored as UTC instants and are never processed early; with the five-minute external-scheduler cadence, delivery normally begins at or shortly after the selected instant.
5. The all-users confirmation shows the current account-recipient count and delivery details. Send now additionally requires typing `SEND TO ALL USERS`.
6. Send now records `scheduledSendAt = now` and leaves delivery to the durable processor; the browser/API never loops over users.
7. At delivery start, the processor snapshots every `User.id` + `User.email` exactly once. Connected Gmail senders, prospects, campaign recipients, and client-supplied addresses are never audience sources.
8. Aggregate progress is visible in Admin. A unique notice/user row, atomic leases with `SKIP LOCKED`, recipient-state checks, and the stable `system-notice-{noticeId}-{recipientId}` Resend key prevent duplicate successful sends.

Production delivery requires `SYSTEM_NOTICE_PROCESSING_ENABLED=true` in addition to `NODE_ENV=production` and `VERCEL_ENV=production`. Keep the flag `false` in local, Preview, Development, test, and CI environments. The processor reuses `RESEND_API_KEY`, `DEFAULT_FROM_EMAIL`, `DEFAULT_FROM_NAME`, `APP_BASE_URL`, and `CRON_SECRET`; it never uses connected Gmail credentials.

Vercel Hobby does not schedule the high-frequency system-notice processor. Configure an external scheduler with these settings:

- Schedule: `*/5 * * * *` (every five minutes).
- URL: `https://<production-domain>/api/cron/system-notices`.
- Method: `GET` or `POST`.
- Header: `Authorization: Bearer <CRON_SECRET>` (preferred), or `x-cron-secret: <CRON_SECRET>`.
- Treat HTTP `200` as success and allow up to 60 seconds for the request.

Use the same strong `CRON_SECRET` value in the external scheduler and the Vercel Production environment. Never put the secret in the URL or query string. The route fails closed when the secret is absent or incorrect, and Preview deployments remain unable to deliver because the processor also requires `VERCEL_ENV=production`.

## Sending a Product Update

Product Updates are admin-authored feature-announcement emails. They are not an in-app feed, notification-bell event, dashboard banner, or user-facing “What's New” page.

1. An administrator opens **Admin → Communications → Product Updates** and creates a draft with a subject, headline, intro, and one to five feature blocks.
2. Each feature has a title and description plus an optional paired CTA label and safe authenticated Sendloom path.
3. **Preview exact email** uses the same pure HTML/text renderer as delivery and cannot create recipients or call Resend.
4. **Send now** requires typing `SEND TO ALL USERS`; **Schedule** stores the selected local time as a UTC instant with its IANA timezone.
5. Delivery starts only when the separate protected processor runs. It snapshots every persisted `User.id` + `User.email`, writes one unique recipient ledger row per account, and sends individually through Resend.
6. Bounded claims, `FOR UPDATE SKIP LOCKED`, expiring leases, five-attempt retries, and stable `product-update-{broadcastId}-{recipientId}` provider keys make overlapping processor requests safe.

Production delivery requires all three gates: `NODE_ENV=production`, `VERCEL_ENV=production`, and `PRODUCT_UPDATE_PROCESSING_ENABLED=true`. Keep the feature flag `false` for the initial deployment and enable it only after the additive migration, admin composer, preview, and scheduler are verified. The processor reuses `RESEND_API_KEY`, `DEFAULT_FROM_EMAIL`, `DEFAULT_FROM_NAME`, `APP_BASE_URL`, and `CRON_SECRET`; it never uses connected Gmail credentials or campaign audiences.

Configure an external scheduler only after rollout verification:

- Schedule: every five minutes.
- URL: `https://sendloom.net/api/cron/product-updates`.
- Method: `POST`.
- Header: `Authorization: Bearer <CRON_SECRET>`.
- Body: none.

No current account preference in this repository applies to Product Update email. The broadcast audience is therefore all persisted account users; campaign suppression rows are intentionally not used as an account-communication preference.

## Local development

### Prerequisites

- Node.js **22.x** (pinned in `.nvmrc`; `package.json` requires `22.x` and npm `>=10`)
- npm 10+
- PostgreSQL
- Redis
- A Resend API key and verified sender for authentication and legal-notice testing

### Setup

```bash
npm install
```

```bash
cp .env.example .env
```

```bash
npm run prisma:generate
```

```bash
npm run prisma:migrate
```

```bash
npm run dev
```

### Brand icons

After editing the Lift mark in `src/components/sendloom-logo.tsx`, run `node --import tsx scripts/generate-brand-icons.ts` from the repository root. Commit the regenerated SVG, favicon and PNG files with the component. The Apple touch icon renders the mark directly.

### Extra processes

```bash
npm run worker
```

```bash
npm run scheduler
```

### Checks

```bash
npm test
```

```bash
npm run typecheck
```

> `npm run build` runs `prisma migrate deploy` first, so it mutates the database pointed at by `DATABASE_URL`. Use `npx next build` when you only want to compile.

### Notes

- The app processes campaign work inline during launches and status refreshes, so local development works without a separate worker.
- `/api/cron/campaigns` advances pending campaigns and follow-ups, syncs replies, renews Gmail watches, and runs automatic bounce monitoring.
- Uploads default to the local `uploads/` directory with `OBJECT_STORAGE_MODE=local`. Production should use `r2`.
- Vitest covers pure library logic, service behavior, and source assertions that pin UI structure; some tests deliberately assert on component source text rather than rendering.

## Dependency security

[PR #101](https://github.com/ka8540/Sendloom/pull/101) fixed the 35 Dependabot alerts open on October 8, 2026. The security commit updated the affected Next.js, Nodemailer, CSV parser, sanitizer, Vitest, and transitive packages. Typecheck, 3,241 tests, Prisma generation, and a migration-free Next build passed; npm audit reported zero findings **at that time**. See [the complete Dependabot remediation record](./documentation/DEPENDABOT_REMEDIATION.md) for every alert, version and advisory, dependency paths, overrides, compatibility edits, test limits, and deployment checks.

Security status changes. A later GitHub API snapshot on December 19, 2026 found **19 additional open alerts**, separate from those 35 fixes. This documentation update does not alter dependencies or resolve the newer alerts. Check [the live Dependabot list](https://github.com/ka8540/Sendloom/security/dependabot) and the actual production deployment commit before claiming a vulnerability is cleared in production.

## Where to go next

[DOCUMENTATION.md](./documentation/DOCUMENTATION.md) is the exhaustive reference. Frequently used sections:

- [Current Product Surface](./documentation/DOCUMENTATION.md#4-current-product-surface)
- [Route Map](./documentation/DOCUMENTATION.md#8-route-map)
- [Data Model Documentation](./documentation/DOCUMENTATION.md#9-data-model-documentation)
- [Gmail Sending System](./documentation/DOCUMENTATION.md#10-gmail-sending-system) and [Gmail Safety Controls](./documentation/DOCUMENTATION.md#11-gmail-safety-controls)
- [Storage System](./documentation/DOCUMENTATION.md#13-storage-system)
- [Security Controls](./documentation/DOCUMENTATION.md#15-security-controls)
- [Environment Variables](./documentation/DOCUMENTATION.md#17-environment-variables)
- [Operational Runbook](./documentation/DOCUMENTATION.md#20-operational-runbook)
- [Prospect Graph Backend / Discover](./documentation/DOCUMENTATION.md#23-prospect-graph-backend-local-graphql-prototype)
- [Dashboard Help System](./documentation/DOCUMENTATION.md#24-dashboard-help-system-in-app-guided-tours)
- [Error Recovery and Incident Reporting](./documentation/DOCUMENTATION.md#25-error-recovery-and-incident-reporting)
- [Automatic Delivery-Failure Detection](./documentation/DOCUMENTATION.md#26-automatic-delivery-failure-detection-gmail-bounce-monitoring)
- [Delivery Rejection Classification and Rollout](./documentation/DELIVERY_REJECTION_CLASSIFICATION.md)
- [Analysis Workspace](./documentation/DOCUMENTATION.md#27-analysis-workspace)
- [Account Workspace And Sender Management](./documentation/DOCUMENTATION.md#28-account-workspace-and-sender-management)
- [Attachment Lifecycle](./documentation/DOCUMENTATION.md#29-attachment-lifecycle)
- [Dependency Security Remediation](./documentation/DOCUMENTATION.md#33-dependency-security-remediation) and [the full alert ledger](./documentation/DEPENDABOT_REMEDIATION.md)

Discover names use one canonical, batched normalization boundary across provider,
shared-cache, Add More, export/import and historical repair paths. Ambiguous names
use the configured prospect OpenAI Responses model without web search; uncertain
names cannot generate inferred email. When normalization is unavailable, safe
source-backed display names are retained (including recovery of historical blank
name snapshots); rows with no safe name evidence show “Name unavailable”. Deploy the additive name-state migration
before this code. See **Discover canonical person names and historical repair**
in [DOCUMENTATION.md](./documentation/DOCUMENTATION.md) for deployment order and repair flags.
Start historical repair with:

```sh
npx tsx scripts/repair-discover-person-names.ts --dry-run --batch-size 50 --limit 1000
```

### Account deletion

The centered `/account` settings workspace has Account information, Connected Gmail senders, Password, and Delete account disclosures. The deletion section links to the public Privacy Policy and Terms. Eligible non-admin users can choose **Delete my account** to immediately revoke sessions and credentials, remove profile information, disconnect Gmail credentials, stop active sends, and retain outreach records behind a non-login tombstone. **Delete my account and outreach data** creates one active `AccountDeletionRequest`; the request stays visible on Account until an admin reviews it in **Admin → Users → Deletion requests** (`/admin/users/deletion-requests`). Pending requests can be cancelled. Admin approval disables access and runs the server-side purge; failed work can be retried, and a processing request older than 24 hours can be resumed. The old direct admin user-delete action has been removed so it cannot bypass review or delete audit history.

The additive `20261002120000_account_deletion_workflow` migration adds `User.deletedAt`, `AccountDeletionRequest`, and `AccountDeletionObject`. Account-only and full deletion use Sendloom's Resend account, never a connected Gmail sender, for farewell, request-received, and completion emails. Stable Resend idempotency keys guard retries. Failed email delivery does not restore deleted data. The account-only farewell address exists only in request memory after the tombstone update; full-deletion completion mail is attempted after private-data cleanup and before the account email is anonymized.

The full purge removes private imports, rows, mappings, templates, sequences, runs, jobs, replies, suppressions, senders, `SendLedger` and `GmailSubmission` rows, attachment assets, user-specific notification receipts, Hunter searches, and private Discover searches, allocations, people, and companies. Its durable object manifest tracks import files, attachment objects, and profile photos for retry-safe R2/local deletion. Shared `DiscoverPublicPerson`, provider batches, legacy shared caches, title intelligence, global notices, and product updates remain. Audit/security events remain, with legacy actor-email rows and matching identity-bearing fields scrubbed; incident reports keep their pseudonym but lose reversible reporter references. The processor leaves failed requests in `FAILED` with the account disabled for admin retry. Audit logs cannot be selected for deletion.

Routes: `GET/POST /api/account/deletion`, `POST /api/account/deletion/cancel`, `GET /api/admin/deletion-requests`, `GET /api/admin/deletion-requests/[id]`, `POST /api/admin/deletion-requests/[id]/approve`, and `POST /api/admin/deletion-requests/[id]/reject`. Mutations use the existing CSRF middleware and rate limits; admin routes use `requireAdminApiUser`.

The public Terms, Privacy Policy, and FAQ explain the two scopes, the review step, and retained sanitized audit/security history. Privacy also distinguishes user-owned private Discover activity, which the full purge removes, from independently stored shared public business knowledge, which remains. The Anti-Abuse Policy notes that sanitized security and abuse history can remain after deletion. Terms, Privacy, and Anti-Abuse are released together as version `2026-10-02` with `releaseGroup: "2026-10-02-account-deletion"`; the existing legal-notice processor groups their account-service notice after deployment. The onboarding eligibility gate continues to check acceptance timestamps and does not force existing users to re-accept solely because the public policy release version changed. Final policy wording still requires qualified legal review before production release.
