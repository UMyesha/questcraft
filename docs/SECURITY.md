# QuestCraft — Dependency Security Status

Standalone security remediation against Phase 6 (`3c88643`), December 2026.
Phase 7 is not started. Advisory data is taken from the GitHub-reviewed
advisory records (`gh api /advisories/<GHSA>`) and the upstream release notes,
not from `npm audit`'s suggested fixes.

**Vocabulary used here.** *Patched* means the installed version is outside the
advisory's vulnerable range. *Mitigated* means a vulnerable version is still
installed and application controls keep its vulnerable behaviour away from
untrusted input. *Accepted* means a vulnerable version is still installed and
QuestCraft does not reach the vulnerable functionality. A package is never
called patched because its flaw is unreachable.

## 1. Status at a glance

| Status | Advisories |
|---|---|
| **Patched** (dependency upgraded) | Every `next` advisory that affected 15.5.25 (15 of them), `sharp` GHSA-wq5f-xc86-pv6w, `source-map-js` GHSA-68fv-2mgg-jv7q, `semver` 7.x GHSA-rfgr-cjwv-66j6 |
| **Mitigated, not patched** | `zod` GHSA-mrhx-c7xc-m3w5 (no fixed 3.x exists) |
| **Accepted, not patched** | `postcss` nested in `next` (4 advisories), `deepmerge-ts` GHSA-ggr8-5vv4-36mx, `effect` GHSA-7589-6fvf-x4pw |

`npm audit --omit=dev` after remediation: 7 findings (6 high, 1 moderate),
every one in the mitigated or accepted rows above. The 1 moderate is `next`
itself, flagged only because it depends on the nested `postcss`. Full
`npm audit`, development tools included, reports the same 7 (§2.1).

## 2. Patched production dependencies

| Package | Before → after | Advisories closed | Notes |
|---|---|---|---|
| `next` (direct) | 15.5.25 → **15.5.31** (range `^15.5.31`) | GHSA-2464-fhr4-w9xw (critical), GHSA-p3m5-59mp-jv5r, GHSA-7qx7-33qx-rqx2, GHSA-4jqv-mc3x-m676, GHSA-mcj8-r9mp-w47p, GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385, GHSA-4f2j-f7g9-g3gf, GHSA-rq6j-fh97-5944, GHSA-88fg-wmqf-r2vf, GHSA-8887-pcm3-cj28, GHSA-7v27-pfr2-q832, GHSA-v7pf-f7p7-pj9g, GHSA-v3w4-h9c5-whmh, GHSA-ccxq-p9j9-rxm5 | 15.5.31 is the lowest release outside every range (there is no 15.5.30). Releases 15.5.26–15.5.31 are security-only. Stays on Next 15. |
| `sharp` (`next` → `sharp`, optional) | 0.35.4 → **0.35.5** | GHSA-wq5f-xc86-pv6w (librsvg CVE-2026-96889) | Lowest patched; ships librsvg 2.63.2 (`require('sharp').versions.rsvg`). Platform binaries `@img/sharp-*` 0.35.5, libvips 1.3.4. |
| `source-map-js` (`next` → `postcss` → `source-map-js`) | 1.2.1 → **1.2.2** | GHSA-68fv-2mgg-jv7q | Lowest patched; the 1.3.0 feature release was deliberately not taken. |
| `semver` 7.x (`next` → `sharp` → `semver`) | 7.8.5 → **7.8.6** | GHSA-rfgr-cjwv-66j6 | Lowest patched 7.x. sharp only parses its own libvips version ranges with it. |

Unchanged on purpose: Next 15, Prisma 6.19.3, Zod 3.25.76, Phaser 3.90.0.

### 2.1 Patched development tools

These packages are never in the production image. Each was raised to the
lowest release outside every advisory range, inside its current major.

| Package | Path | Before → after | Advisories closed |
|---|---|---|---|
| `vite` | `vitest → vite` | 8.3.0 → **8.3.7** | GHSA-p4f5-76q4-ffq7 (critical, published 2026-12-16), GHSA-587h-7wmj-h5pm, GHSA-698v-4r3x-3vcv, GHSA-r825-w8mm-5pxw, GHSA-9jrq-w75r-8gcw, GHSA-rq7h-c2jc-7f22, GHSA-vfpm-58rq-9qcg |
| `vitest`, `@vitest/coverage-v8`, `@vitest/mocker` (direct) | | 5.0.1 → **5.0.3** (`^5.0.3`) | GHSA-qxg6-89mg-rqv8, GHSA-xp26-3454-mjgp. Upgraded in lockstep; coverage-v8 peers on the exact vitest version. |
| `cross-spawn` | `eslint → cross-spawn` | 7.0.6 → **7.1.1** | GHSA-ghv9-86vm-4v8m (critical), GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f. 7.1.1 no longer splits a command string on spaces. Only ESLint depends on it, and QuestCraft code never spawns processes; lint passes on 7.1.1. |
| `minimatch` | `@typescript-eslint/typescript-estree → minimatch` | 10.2.6 → **11.0.15** | GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249. This needed `@typescript-eslint/*` 8.70.0 → **8.73.0**, the first release on `minimatch ^11`, still within `eslint-config-next`'s `^8` range. |
| `semver` 6.x | `eslint-plugin-import`, `eslint-plugin-react`, `node-exports-info` | 6.3.1 → **6.3.2** | GHSA-rfgr-cjwv-66j6 |

The lockfile was regenerated on Linux (`node:24-alpine`,
`npm install --package-lock-only --ignore-scripts`) with unrelated transitive
packages pinned, so only these upgrades and their required dependencies moved:
`rolldown` 1.2.18 (`vite` 8.3.7 needs `~1.2.18`), `postcss` 8.5.32 (dev copy),
`why-is-node-running` 3.2.1 (pinned by `vitest` 5.0.3), and `tinyexec` 1.3.0 → 1.3.1, deduplicated with the copy `nypm` already used.
After this, full `npm audit` reports only the production rows below.

## 3. Application hardening

### 3.1 Request-size enforcement (`src/server/http/boundedBody.ts`)

The forge route used to call `await request.text()` and then compare
`string.length` with 4096. That buffers the whole upload before looking at it,
and it counts UTF-16 code units, not bytes. The replacement:

1. **Declared length first.** A `Content-Length` above the ceiling gets **413**
   before the session lookup and before any body byte is read. A malformed
   `Content-Length` gets **400**.
2. **Incremental byte count.** Otherwise the body stream is read chunk by
   chunk. After each chunk the running total of **bytes** is compared with the
   ceiling. Past it, reading stops, the reader is **cancelled**, and the
   response is 413. This covers requests with no `Content-Length` (chunked)
   and requests whose `Content-Length` understates the body.
3. **Strict UTF-8.** The bytes are decoded with a fatal decoder. Invalid UTF-8
   gets 400 and is never replaced with U+FFFD.
4. Only then: `JSON.parse`, the strict body schema, the quota reservation and
   the provider. A refused request creates no `CampaignGeneration` row, spends
   no quota and starts no provider call (`tests/integration/generateRoute.int.test.ts`).

| Endpoint | Ceiling | Enforced by |
|---|---|---|
| `POST /api/campaigns/generate` | 4,096 UTF-8 bytes | `readBoundedText` |
| `POST /api/auth/*` (Auth.js, public) | 8,192 bytes | `boundedAuthPost`. Next applies no limit to route handlers, and Auth.js reads the whole form before `authorize()` runs the credentials schema. |
| Server Actions | 64 KB (Next default 1 MB) | `experimental.serverActions.bodySizeLimit` in `next.config.mjs` |

**Why 64 KB for Server Actions.** The largest legitimate payload is a quest
turn-in at the contract's ceiling: 20 criteria of 200 characters each. That is
about 4 KB of ASCII, and at most about 25 KB if every character were
JSON-escaped to 6 bytes. Sign-in, sign-up and character creation are under
2 KB each, including multipart framing and React's action-state encoding.
Position saves and quest mutations other than the turn-in are under 200 bytes.
64 KB leaves about 2.5× headroom over that worst case and is 16× below the
default. Over the limit, Next 15 raises its own `Body exceeded 64kb limit`
error before the action runs. It reports that as an error response, not a
413. `tests/e2e/security.spec.ts` therefore proves the refusal by its effect:
the action under test (the hub position save) writes nothing.

### 3.2 Zod compensating control (GHSA-mrhx-c7xc-m3w5)

This is **a compensating mitigation, not a patched dependency.** Zod 3 records
an array's `.max()` violation and then validates every element anyway,
allocating an issue for each failing element. No 3.x release fixes this; the
fix is in 4.6.6.

- `criteriaChecked` is the only client-supplied array in the application.
  `criteriaWithinBound()` (`src/server/validation.ts`) checks `Array.isArray`
  and `length` alone, without reading an element. `completeQuest` refuses
  `length > 20` with `E_INVALID_INPUT` before `completeQuestSchema` runs. The
  contract maximum (20 criteria of up to 200 characters) is unchanged. Tests
  cover 0, 19 and 20 items, 21 items, and 100,000 items with zero element
  reads, plus sparse arrays and throwing getters.

**Every externally reachable zod boundary, inspected:**

| Boundary | Input bound before zod | Collections | Assessment |
|---|---|---|---|
| `POST /api/campaigns/generate` → `bodySchema` | 4,096 bytes (§3.1) | none | Bounded |
| Auth.js credentials `authorize()` → `credentialsSchema` | 8 KB (§3.1) | none | Bounded. Before this change the body was unbounded, so trim, lowercase and email regex could run on an arbitrarily large string. |
| Server Actions: sign-in, sign-up, character, position, quest accept/abandon/track/complete | 64 KB | `criteriaChecked` only | Bounded; `criteriaChecked` is length-checked first |
| Provider reply → `parseCandidate` (`campaignSchema`) | 120,000 characters, checked before `JSON.parse` (`src/ai/llm.ts`) | 9 arrays | Bounded, not length-checked. Measured worst case at the cap: about 40,000–60,000 failing elements, 12–80 ms, **≤ 65 MB transient heap** per parse. At most two parses per attempt and two attempts per generation. One PENDING generation per user, 5 per day. Template and fixture output is trusted. |
| `forgeEventSchema` (`src/lib/forgeClient.ts`) | n/a | none | Browser-side, parsing our own SSE; no server resource at stake |

### 3.3 Image optimisation disabled

`images: { unoptimized: true }`. QuestCraft never uses `next/image`; every
sprite and tile is served unchanged from `/public` and drawn by Phaser. With
optimisation off, `next start` answers every `/_next/image` request with 404
before any fetch or decode. That closes the image-optimizer advisory class
(SVG via librsvg, TIFF, oversized PNG) at the configuration level, on top of
the patched `next` and `sharp`. It was verified against the production
container (see the closure report).

## 4. Accepted and deferred advisories

Each row stays installed and vulnerable. None is reachable today. The
invalidating conditions say exactly what would change that.

### 4.1 `postcss` nested in `next`

- **Advisories:** GHSA-qx2v-qp2m-jg93 (CVE-2026-41305), GHSA-6g55-p6wh-862q (CVE-2026-45623), GHSA-r28c-9q8g-f849 (CVE-2026-73646), GHSA-fxqj-rqcc-2cmp (CVE-2026-69153). The last fixed version is 8.5.23.
- **Installed:** `postcss` **8.4.31** at `node_modules/next/node_modules/postcss`. Path: `questcraft → next@15.5.31 → postcss@8.4.31` (Next pins it exactly; even 15.5.31 does). The top-level `postcss` used by Tailwind is a separate, unaffected copy.
- **Reachability:** none. Next's CSS pipeline runs PostCSS at build time on the repository's own stylesheets only. No request, upload or generated content is ever passed to PostCSS, and no code path stringifies attacker CSS into a `<style>` tag.
- **In the production image:** yes, as an unused transitive runtime dependency.
- **Mitigations:** none needed for current reachability.
- **Status:** accepted, **not patched**. The only fix inside Next 15 would be an `overrides` entry, which would override Next's exact pin. That was rejected for this session.
- **Invalidated if:** the app processes user-supplied CSS (themes, custom stylesheets); any code imports `postcss` at runtime; or a build step processes CSS from an untrusted source.
- **Follow-up:** re-check every Next 15 patch release for an updated pin. Reassess at the Phase 9 gate.

### 4.2 `deepmerge-ts` and `effect` under the Prisma CLI

- **Advisories:** GHSA-ggr8-5vv4-36mx (deepmerge-ts, CVE-2026-40345, fixed only in 8.0.0) and GHSA-7589-6fvf-x4pw (effect, CVE-2026-121707, fixed in 3.22.1).
- **Installed:** `deepmerge-ts` **7.1.5** and `effect` **3.21.0**. Path: `questcraft → prisma@6.19.3 → @prisma/config@6.19.3 → {deepmerge-ts, effect}`. Both are pinned exactly by `@prisma/config`; 6.19.3 is the last Prisma 6 release.
- **Reachability:** none. `@prisma/config` is loaded only by the Prisma **CLI** (`prisma generate` at install, `prisma migrate deploy` as a release step) to read local, trusted config. `@prisma/client` does not depend on it, and `next start` never loads it. Its compiled code contains no `Schema.TemplateLiteral`, and it never merges cyclic or untrusted objects.
- **In the production image:** yes. The `prisma` CLI is a runtime dependency (D-010) for `postinstall`, but it never runs in the request path.
- **Mitigations:** migrations run as a separate release step, never at container start.
- **Status:** accepted, **not patched**. `npm audit fix --force` would install Prisma 7, a major upgrade the owner has deferred until after the MVP.
- **Invalidated if:** any runtime code imports `prisma`, `@prisma/config` or `effect`; the app passes request data to Prisma CLI commands; or a newly discovered `@prisma/client` path reaches either package.
- **Follow-up:** reassess at the Phase 9 gate. Prisma 7 migration after the MVP.

### 4.3 `zod` 3.25.76

- **Advisory:** GHSA-mrhx-c7xc-m3w5 (CVE-2023-54404), vulnerable `< 4.6.6`.
- **Installed:** `zod` **3.25.76** (direct; also an optional peer of `@anthropic-ai/sdk`, which accepts `^3.25.0 || ^4.0.0`). The `zod/v4` subpath inside 3.25.76 is the same unfixed package.
- **Reachability:** reachable only through bounded inputs (§3.2). The one client-controlled array is length-checked before zod. The provider-reply path is bounded by the 120,000-character cap.
- **Status:** **mitigated, not patched.**
- **Invalidated if:** a new endpoint or action accepts an array, record or set from a client without a pre-zod length check; any size ceiling in §3.1 is raised or removed; `LLM_MAX_REPLY_CHARS` grows; or zod is used to parse anything not already size-bounded.
- **Follow-up:** migrating to a patched Zod 4 release (≥ 4.6.6), or an explicitly reviewed alternative, is a **Phase 9 release gate** and must happen before public deployment.

## 5. Conditions that would invalidate the image-optimizer assessment

The image-optimizer advisories are patched, and the endpoint is also off.
Reassess if any of these happens: `next/image` is introduced; `images.unoptimized`
is removed; `images.remotePatterns` or `localPatterns` are added; or an endpoint
starts serving user-uploaded bytes from the same origin.

## 6. Release gate

`docs/PLAN.md` Phase 9 carries the security release gate. Before public
deployment: migrate to a patched Zod 4 or record a reviewed alternative; run
fresh production and full audits; reassess §4.1 and §4.2; and verify the
request-size limits and the disabled image optimizer against the production
deployment.
