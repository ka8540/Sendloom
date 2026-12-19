# Dependabot remediation record — October 8, 2026

This is the historical release record for the 35 Dependabot alerts addressed by [PR #101](https://github.com/ka8540/Sendloom/pull/101). It describes the dependency state that was reviewed and tested. GitHub's alert list and the deployed production commit can change after this record; check them live before making a current security claim.

## Release identity and scope

| Item | Recorded value |
| --- | --- |
| Repository | `ka8540/Sendloom` |
| Work branch | `security/fix-all-dependabot-alerts` |
| Branch base | `origin/master` at `e6450863a071e35bd11a5f6d3ef8bdd7ee7e5661` |
| Security commit | `97a49e2b22c98fb41e526fcb65e7774edea40cbf` |
| Pull request | [#101](https://github.com/ka8540/Sendloom/pull/101) |
| Merge commit | `8b8ed96fac161b1ed852e3056b8ca4263ed57321` |
| Initial open Dependabot alerts | 35: 2 critical, 13 high, 20 moderate, 0 low |
| Result for the initial set | All 35 reported `fixed` after the merge; all 35 committed package versions were outside their alert ranges |
| Files in the security commit | `package.json`, `package-lock.json`, `vitest.config.ts`, and two Vitest test files |

The package versions below are the exact versions in the security commit's `package-lock.json`. They are not claims about a later install or deployment. The npm package is named `mergepilot`; the product is Sendloom.

## What changed and why

| Package | Relationship and dependency path | Before → locked after | Remedy |
| --- | --- | --- | --- |
| `next` | Direct runtime dependency | 15.5.21 → 15.5.27 | Stayed on Next 15 and passed both critical advisories' 15.5.24 minimum. React remained on 19. |
| `nodemailer` | Direct runtime dependency; `src/lib/provider.ts` imports `nodemailer/lib/mail-composer` | 9.0.1 → 10.0.16 | Major upgrade was required for alert #74. Mail composition and sending tests passed. |
| `csv-parse` | Direct runtime dependency; `src/lib/uploads.ts` imports `csv-parse/sync` | 5.6.0 → 7.0.3 | Major upgrade was required for alert #58. The import API used by Sendloom retained the same entry point. |
| `sanitize-html` | Direct runtime dependency | 2.17.5 → 2.18.0 | Cleared both XSS advisories without changing the application's sanitization policy. |
| `vitest` | Direct development dependency | 3.2.6 → 4.1.11 | Cleared alert #65 and pulled the matching `@vitest/mocker` fix. Required test-only compatibility edits described below. |
| `@vitest/mocker` | `vitest` → `@vitest/mocker` | 3.2.6 → 4.1.11 | Cleared alert #60 through the parent upgrade. |
| `@fastify/busboy` | `graphql-yoga` → `@whatwg-node/fetch` → `@whatwg-node/node-fetch` → busboy | 3.2.0 → 3.2.2 | Targeted transitive refresh within the parent's allowed range. |
| `axios` | `apify-client` → axios | 1.18.0 → 1.20.0 | Targeted transitive refresh within the parent's allowed range. |
| `ip-address` | `apify-client` → `proxy-agent` → `socks-proxy-agent` → `socks` → ip-address | 10.5.0 → 10.7.3 | Targeted transitive refresh within the parent's allowed range. |
| `basic-ftp` | `apify-client` → `proxy-agent` → `pac-proxy-agent` → `get-uri` → basic-ftp | 5.3.1 → 6.2.1 | Added an exact npm override because `get-uri` still requested basic-ftp 5.x. Its `Client`, `access`, `list`, and download API used by `get-uri` were checked; the major release also changes FTP transfer-host policy. No live FTP integration was exercised. |
| `sharp` | Optional Next.js image-processing dependency | 0.35.0 → 0.35.5 | Raised the existing exact override. 0.35.4 cleared initial alert #66; 0.35.5 also cleared a separate npm audit finding present during this work. |
| `fflate` | `@types/three` → fflate | 0.8.2 → 0.8.3 | Targeted transitive refresh within the parent's allowed range. |
| `graphql-yoga` and GraphQL Tools | Direct `graphql-yoga` → `@graphql-tools/*` | 5.21.2 → 5.24.4; `@graphql-tools/utils` 10.11.0 → 12.0.3 | Additional patch for a separate npm audit finding. GraphQL and Discover tests passed. |
| `source-map-js` | `next` → overridden `postcss` → source-map-js | 1.2.1 → 1.2.2 | Additional targeted transitive refresh for a separate npm audit finding. |

The existing `deepmerge-ts: 8.0.0` and `postcss: 8.5.23` overrides were preserved. No schema, migration, application UI, API contract, authentication flow, or product logic was changed in the security commit. The lockfile was regenerated intentionally after the manifest and override edits; most of its larger changes are the Vite 8/Vitest 4 and sharp platform-package graphs.

### Major-version compatibility work

- **Nodemailer 9 → 10:** Sendloom creates Gmail MIME messages through `MailComposer`; it does not switch mail providers. The provider tests and complete suite passed. SMTP or Gmail behavior against a live external account was not tested during this change.
- **csv-parse 5 → 7:** `csv-parse/sync` remains the imported entry point. Import tests, typecheck, and the application build passed. Live customer files were not replayed.
- **Vitest 3 → 4:** Vitest 4 resolves Vite 8. `vitest.config.ts` sets Oxc's automatic JSX transform so component tests compile with the application's `jsx: preserve` TypeScript setting. Two test files received narrow mock-type annotations to satisfy Vitest 4's types; production code was untouched.
- **basic-ftp 5 → 6 override:** The immediate parent `get-uri` still declares `^5.0.2`. The methods it calls remain available in 6.2.1. The override should be revisited if `get-uri` later supports a patched major itself. FTP traffic through a real proxy was not tested.

## Initial Dependabot alert ledger

All 35 entries below were `open` when collected before editing. The “locked” version is from the security commit. “First patch” is GitHub's advisory minimum; a higher locked version is intentional. All 35 were checked against their reported vulnerable ranges in the committed lockfile, including nested installs, and GitHub marked them `fixed` after PR #101 merged. The source for each row is the linked GitHub Security Advisory.

| Alert | Severity | Package | Vulnerable range | First patch | Locked | Advisory | CVE |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| 91 | High | `@fastify/busboy` | `>=3.1.0, <3.2.1` | 3.2.1 | 3.2.2 | [GHSA-xjh9-v7x6-24jw](https://github.com/advisories/GHSA-xjh9-v7x6-24jw) | CVE-2026-19484 |
| 90 | High | `@fastify/busboy` | `>=1.0.0, <3.2.1` | 3.2.1 | 3.2.2 | [GHSA-x8mw-p69m-v3mx](https://github.com/advisories/GHSA-x8mw-p69m-v3mx) | CVE-2026-19481 |
| 89 | High | `basic-ftp` | `<=6.2.0` | 6.2.1 | 6.2.1 | [GHSA-c475-qrg2-pj4r](https://github.com/advisories/GHSA-c475-qrg2-pj4r) | CVE-2026-102990 |
| 88 | Moderate | `axios` | `>=1.0.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-j8rh-479h-cp32](https://github.com/advisories/GHSA-j8rh-479h-cp32) | CVE-2026-101904 |
| 87 | Moderate | `axios` | `>=1.12.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-4hqw-qxg8-jxx2](https://github.com/advisories/GHSA-4hqw-qxg8-jxx2) | CVE-2026-101900 |
| 86 | High | `axios` | `>=1.15.2, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-m8m8-qj5v-23w3](https://github.com/advisories/GHSA-m8m8-qj5v-23w3) | CVE-2026-101905 |
| 85 | Moderate | `axios` | `>=1.15.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-44g4-m2mj-wpvx](https://github.com/advisories/GHSA-44g4-m2mj-wpvx) | CVE-2026-101899 |
| 84 | High | `axios` | `>=1.17.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-r4gj-5m52-g5wh](https://github.com/advisories/GHSA-r4gj-5m52-g5wh) | CVE-2026-101907 |
| 83 | Moderate | `axios` | `>=1.7.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-vh66-26gq-q6x8](https://github.com/advisories/GHSA-vh66-26gq-q6x8) | CVE-2026-101908 |
| 82 | Moderate | `axios` | `>=1.0.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-9fr6-4gfg-395g](https://github.com/advisories/GHSA-9fr6-4gfg-395g) | CVE-2026-101902 |
| 81 | High | `axios` | `>=1.16.1, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-c29m-xwm3-cm6r](https://github.com/advisories/GHSA-c29m-xwm3-cm6r) | CVE-2026-101903 |
| 80 | High | `axios` | `>=1.15.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-mghh-pgcx-3jjj](https://github.com/advisories/GHSA-mghh-pgcx-3jjj) | CVE-2026-101906 |
| 79 | High | `axios` | `>=1.15.1, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-x97p-jq2g-jp4f](https://github.com/advisories/GHSA-x97p-jq2g-jp4f) | CVE-2026-101909 |
| 78 | High | `axios` | `>=1.13.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-3pq3-5fj3-cg6v](https://github.com/advisories/GHSA-3pq3-5fj3-cg6v) | CVE-2026-101898 |
| 77 | High | `axios` | `>=1.13.0, <1.20.0` | 1.20.0 | 1.20.0 | [GHSA-542g-h47m-68v8](https://github.com/advisories/GHSA-542g-h47m-68v8) | CVE-2026-101901 |
| 76 | Moderate | `ip-address` | `<=10.7.0` | 10.7.1 | 10.7.3 | [GHSA-j6r3-76f7-8jcv](https://github.com/advisories/GHSA-j6r3-76f7-8jcv) | CVE-2026-101912 |
| 75 | Moderate | `ip-address` | `<=10.7.0` | 10.7.1 | 10.7.3 | [GHSA-h3mg-xc3c-68pw](https://github.com/advisories/GHSA-h3mg-xc3c-68pw) | CVE-2026-101911 |
| 74 | High | `nodemailer` | `<=10.0.5` | 10.0.6 | 10.0.16 | [GHSA-v53p-9fqp-m79j](https://github.com/advisories/GHSA-v53p-9fqp-m79j) | — |
| 73 | Moderate | `nodemailer` | `<10.0.2` | 10.0.2 | 10.0.16 | [GHSA-8vvx-rff5-p5rq](https://github.com/advisories/GHSA-8vvx-rff5-p5rq) | — |
| 71 | Moderate | `nodemailer` | `>=5.0.0, <10.0.2` | 10.0.2 | 10.0.16 | [GHSA-6vj9-mwq6-2f5v](https://github.com/advisories/GHSA-6vj9-mwq6-2f5v) | — |
| 70 | Moderate | `ip-address` | `<=10.5.0` | 10.5.1 | 10.7.3 | [GHSA-rpw4-54j3-4h4q](https://github.com/advisories/GHSA-rpw4-54j3-4h4q) | CVE-2026-101913 |
| 69 | Moderate | `ip-address` | `>=10.2.0, <=10.5.0` | 10.5.1 | 10.7.3 | [GHSA-2vr4-cq9g-pvrc](https://github.com/advisories/GHSA-2vr4-cq9g-pvrc) | CVE-2026-101910 |
| 68 | Critical | `next` | `>=10.0.0, <15.5.24` | 15.5.24 | 15.5.27 | [GHSA-2xp9-vwfh-vxw4](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4) | — |
| 67 | Critical | `next` | `>=13.4.0, <15.5.24` | 15.5.24 | 15.5.27 | [GHSA-p293-qw3h-jr36](https://github.com/advisories/GHSA-p293-qw3h-jr36) | CVE-2026-75604 |
| 66 | High | `sharp` | `<0.35.4` | 0.35.4 | 0.35.5 | [GHSA-rgj7-g3m4-5g8c](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c) | — |
| 65 | Moderate | `vitest` | `>=2.1.0, <4.1.11` | 4.1.11 | 4.1.11 | [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) | CVE-2026-84373 |
| 64 | Moderate | `nodemailer` | `<=9.1.0` | 9.1.1 | 10.0.16 | [GHSA-8m3c-c648-2xjj](https://github.com/advisories/GHSA-8m3c-c648-2xjj) | — |
| 63 | Moderate | `nodemailer` | `<9.1.0` | 9.1.0 | 10.0.16 | [GHSA-wmmp-3585-3rmp](https://github.com/advisories/GHSA-wmmp-3585-3rmp) | — |
| 62 | High | `nodemailer` | `<9.1.0` | 9.1.0 | 10.0.16 | [GHSA-2x7j-588g-ccc2](https://github.com/advisories/GHSA-2x7j-588g-ccc2) | — |
| 60 | Moderate | `@vitest/mocker` | `>=2.1.0, <4.1.11` | 4.1.11 | 4.1.11 | [GHSA-82fw-gwwq-j7x9](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) | CVE-2026-84373 |
| 59 | Moderate | `nodemailer` | `>=6.9.16, <9.1.0` | 9.1.0 | 10.0.16 | [GHSA-cc9r-2j5m-2m83](https://github.com/advisories/GHSA-cc9r-2j5m-2m83) | — |
| 58 | Moderate | `csv-parse` | `<7.0.2` | 7.0.2 | 7.0.3 | [GHSA-8cw4-87c7-c6xx](https://github.com/advisories/GHSA-8cw4-87c7-c6xx) | CVE-2026-85063 |
| 56 | Moderate | `sanitize-html` | `<=2.17.5` | 2.17.6 | 2.18.0 | [GHSA-jxwj-j7wr-gfrw](https://github.com/advisories/GHSA-jxwj-j7wr-gfrw) | CVE-2026-63670 |
| 55 | Moderate | `fflate` | `>=0.8.0, <0.8.3` | 0.8.3 | 0.8.3 | [GHSA-px8p-9vwx-vf98](https://github.com/advisories/GHSA-px8p-9vwx-vf98) | CVE-2026-45820 |
| 54 | Moderate | `sanitize-html` | `>=1.9.0, <=2.17.6` | 2.17.7 | 2.18.0 | [GHSA-g8qq-57p8-ggw5](https://github.com/advisories/GHSA-g8qq-57p8-ggw5) | CVE-2026-84371 |

## Verification performed for the security commit

| Check | Recorded result |
| --- | --- |
| Runtime used | Node 22.23.2; npm 11 used for lockfile installation after npm 10.9.8 stopped in its peer resolver with an `edgesOut` error |
| Dependency tree | `npm ls --all` passed; each alerted package's parent was traced |
| Alert ranges | A semver check found no installed package version in any of the 35 initial vulnerable ranges |
| npm audit before | 23 findings: 3 critical, 15 high, 5 moderate |
| npm audit after | 0 findings **at the time of the security commit** |
| Prisma | `prisma generate` passed; no migration was created or deployed |
| Typecheck | `npm run typecheck` passed |
| Tests | `npm test` passed: 231 files and 3,241 tests, using disposable local environment values |
| Build | `next build` passed with disposable local environment values and network access to fetch configured Google Fonts |
| Diff | `git diff --check` passed; only five intended files were committed |
| Lint | `npm run lint` opened Next's interactive ESLint setup prompt because the repository had no ESLint configuration. No lint configuration was added as part of the security change. |

The repository's `npm run build` command starts with `prisma migrate deploy`. It was deliberately not used for verification because that command applies migrations to the database in `DATABASE_URL`; `next build` verified compilation without that database operation. No production database migration or deployment command was run during the security commit. Passing tests and a build do not prove that Google OAuth, live Gmail sending, R2, Redis, BullMQ, Apify/proxy behavior, or production traffic cannot regress.

### Release checks for a deployment

1. Confirm the exact production deployment commit separately from GitHub's alert state. A merged PR or `fixed` alert is evidence about the repository's default branch, not proof of a successful production rollout.
2. Check public `/` and `/product`, login/signup and Google OAuth, `/api/graphql` and Discover, CSV/XLSX imports, sanitized template preview, sequence creation/scheduling, Gmail MIME sending and bounce handling, R2 attachment upload/read/delete, and worker/Redis health in a safe environment.
3. Watch deployment logs and the actual production health endpoint. Do not use the repository's `npm run build` as a harmless local check against a production `DATABASE_URL`.
4. If a rollback is needed, remember that reverting the dependency commit restores vulnerable versions. Prefer a tested fix-forward path, or explicitly assess the security exposure of a temporary rollback.

## Later alert snapshot — December 19, 2026, 04:04 UTC

This is a **separate, later** read of the GitHub Dependabot API. The original 35 alerts above were still `fixed`, while **19 additional alerts were open**: 1 critical, 5 high, 12 moderate, and 1 low. These were not among the initial 35 and are **not remediated by PR #101**. Alert #100 and #101 concern the same Zod advisory in different manifests. This documentation-only update does not change package versions or claim to fix these newer alerts. Re-query GitHub for the live state before acting.

| Alert | Severity | Package | Locked version | First patch | Advisory | Manifest |
| ---: | --- | --- | --- | --- | --- | --- |
| 111 | Critical | `vite` | 8.3.4 | 8.3.7 | [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) | `package-lock.json` |
| 110 | Moderate | `fast-xml-parser` | 5.7.3 | 5.12.1 | [GHSA-7cfw-w2rf-f3jc](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc) | `package-lock.json` |
| 109 | Moderate | `next` | 15.5.27 | 15.5.29 | [GHSA-pc58-hwjq-p385](https://github.com/advisories/GHSA-pc58-hwjq-p385) | `package-lock.json` |
| 108 | Moderate | `next` | 15.5.27 | 15.5.29 | [GHSA-7qx7-33qx-rqx2](https://github.com/advisories/GHSA-7qx7-33qx-rqx2) | `package-lock.json` |
| 107 | Moderate | `next` | 15.5.27 | 15.5.29 | [GHSA-f3mh-rxg3-f5g2](https://github.com/advisories/GHSA-f3mh-rxg3-f5g2) | `package-lock.json` |
| 105 | Moderate | `basic-ftp` | 6.2.1 | 6.2.3 | [GHSA-r4jh-29pc-gfqr](https://github.com/advisories/GHSA-r4jh-29pc-gfqr) | `package-lock.json` |
| 104 | Moderate | `basic-ftp` | 6.2.1 | 6.2.4 | [GHSA-5pm8-86m8-9m6r](https://github.com/advisories/GHSA-5pm8-86m8-9m6r) | `package-lock.json` |
| 103 | Low | `fast-xml-parser` | 5.7.3 | 5.12.0 | [GHSA-474x-hrwr-fgx4](https://github.com/advisories/GHSA-474x-hrwr-fgx4) | `package-lock.json` |
| 102 | High | `follow-redirects` | 1.16.0 | 1.16.2 | [GHSA-mrwp-f3q8-3g9p](https://github.com/advisories/GHSA-mrwp-f3q8-3g9p) | `package-lock.json` |
| 101 | High | `zod` | 3.25.76 | 4.6.6 | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) | `package-lock.json` |
| 100 | High | `zod` | 3.25.76 | 4.6.6 | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) | `package.json` |
| 99 | Moderate | `nodemailer` | 10.0.16 | 10.1.4 | [GHSA-m943-m63m-w62w](https://github.com/advisories/GHSA-m943-m63m-w62w) | `package-lock.json` |
| 98 | Moderate | `nodemailer` | 10.0.16 | 10.1.4 | [GHSA-8c8m-p3m8-cjg8](https://github.com/advisories/GHSA-8c8m-p3m8-cjg8) | `package-lock.json` |
| 97 | Moderate | `ip-address` | 10.7.3 | 10.7.4 | [GHSA-rxp7-6hxx-x8q5](https://github.com/advisories/GHSA-rxp7-6hxx-x8q5) | `package-lock.json` |
| 96 | Moderate | `@vitest/mocker` | 4.1.11 | 4.1.12 | [GHSA-qxg6-89mg-rqv8](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) | `package-lock.json` |
| 95 | Moderate | `@vitest/mocker` | 4.1.11 | 4.1.12 | [GHSA-xp26-3454-mjgp](https://github.com/advisories/GHSA-xp26-3454-mjgp) | `package-lock.json` |
| 94 | Moderate | `sanitize-html` | 2.18.0 | 2.18.1 | [GHSA-c9rx-x947-fp3h](https://github.com/advisories/GHSA-c9rx-x947-fp3h) | `package-lock.json` |
| 93 | High | `follow-redirects` | 1.16.0 | 1.16.1 | [GHSA-q3jh-wrc6-jgq8](https://github.com/advisories/GHSA-q3jh-wrc6-jgq8) | `package-lock.json` |
| 92 | High | `follow-redirects` | 1.16.0 | 1.16.1 | [GHSA-8r9p-f939-6h3c](https://github.com/advisories/GHSA-8r9p-f939-6h3c) | `package-lock.json` |

The critical Vite alert is in a development dependency graph, but its advisory still needs investigation. Zod's listed first patched version is a new major and requires an API/type migration assessment before upgrading. The other first-patched versions and dependency paths also require normal testing. Do not treat the October 8 zero-audit result as a statement about this December snapshot.

## Reproduce the checks and get current status

Use Node 22 as specified by `.nvmrc` and a clean checkout. Keep environment values local; do not put production secrets in shell history or documentation.

```bash
npm ci
npm ls --all
npm audit
npm run typecheck
npm test
npm run prisma:generate
npx next build
git diff --check
```

`npm test` and `next build` may need safe local environment values for `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`, `APP_BASE_URL`, and production-only secret validators. The build also needs access to the configured Google Fonts host. Use a disposable database URL for these verification commands; do not invoke `prisma migrate deploy` against production merely to check dependencies.

```bash
gh api --paginate -H 'Accept: application/vnd.github+json' \
  '/repos/ka8540/Sendloom/dependabot/alerts?state=open&per_page=100'
```

GitHub Dependabot is the authoritative alert set for this repository. `npm audit` is an additional check with its own advisory timing and grouping. Recheck both when preparing a new fix; alert counts and patched versions are time-sensitive.
