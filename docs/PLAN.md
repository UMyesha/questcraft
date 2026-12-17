# QuestCraft — Architecture & Development Plan

> **This file is the authoritative copy of the frozen plan.** It began as a mirror of a scratch plan file outside the repo; that copy is gone, so changes are made here.

> **STATUS: FROZEN — approved 2026-09-15.** Architecture, MVP scope, and the Phase 0–9 ordering are locked. Changes require explicit user approval and must be recorded as deviations in the relevant phase report. Execution is phase-gated: each phase stops for approval before the next begins.

## Deviation log

Approved departures from the frozen text. Each is owner-approved and dated; the affected sections below are annotated to point here.

| ID | Deviation | Approved | Reason |
|---|---|---|---|
| **D-001** | **Characters are 16×16, not 16×32.** Tiles stay 16×16 and base resolution stays 320×180. | 2026-09-15 | The admitted asset family (Ninja Adventure) ships 16×16 characters. Per §F, the implementation adapts to the family; assets are **not** upscaled or redrawn to satisfy the original target. |
| **D-002** | Asset family is **Ninja Adventure (CC0)**, acquired at no cost, rather than a paid licensed pack. | 2026-09-15 | CC0 removes all redistribution uncertainty; raw assets may live in the public repo. The §F licensing machinery is retained unchanged for any future asset. |
| **D-003** | `node:24-alpine` in the Dockerfile, not `node:20-alpine` (§T). | Phase 0 | Node 20 reached end of life in April 2026. |
| **D-004** | `next.config.mjs`, not `next.config.ts`. | Phase 0 | `next start` needs the `typescript` package to load a `.ts` config, which the production image does not install; the container crashed on boot. CI now runs the image, not just builds it. |
| **D-005** | Assets split into committed `public/game/placeholder/` and gitignored `public/game/vendor/`, rather than a single `public/game/tilesets/`. | Phase 0 | Separates always-shippable placeholders from any future restricted raw assets. |
| **D-006** | Lint rules are stricter than written: the palette check also bans `0x` colors and `rgb()/hsl()/oklch()`; the purity rule also bans `@/app`, `@/server`, `@/game`, `@/components`, `@/ai`. | Phase 0 | Same intent, wider coverage. |
| **D-007** | ~~`window.__questcraft` debug handle exposed in all builds.~~ **RESOLVED 2026-10-10 (start of Phase 2), ahead of the original Phase 9 schedule.** | Phase 1 → resolved Phase 2 | The handle is now gated on `NEXT_PUBLIC_E2E === "1"`, which Next inlines at build time, so ordinary development and production builds compile the check away and never install it. E2E builds via `npm run build:e2e` (Playwright's webServer builds with the flag, since `next start` cannot add an inlined value afterwards). `src/game/debugHandle.test.ts` proves both directions — absent without the flag, present with it — and an E2E test asserts its presence in a real browser. The pre-existing rule that `CAMPAIGN_GENERATOR=fixture` is permitted in production only with the same flag is unchanged. |
| **D-008** | Phaser scenes use `import * as Phaser from "phaser"`, not a default import. | Phase 1 | Phaser 3 has no ESM default export; the bundler warned `'phaser' does not contain a default export`, which would have left `Phaser` undefined at runtime while still building successfully. |
| **D-009** | `CharacterSnapshot` gained `hubTileX` / `hubTileY` — an additive change to the Phase 2 `WorldSnapshot` contract. | Phase 3 | §I lists the last hub position as persisted state the client needs, and "reload and retain the saved hub position" is a Phase 3 acceptance criterion. No patch field carries it; `applyWorldPatch` preserves it, which is now tested. |
| **D-010** | The `prisma` CLI is a runtime **dependency**, not a devDependency. | Phase 3 | The production image runs `npm ci --omit=dev`, whose `postinstall` must still run `prisma generate` to emit the client. Same pattern AgentOps used for `tsx`. |
| **D-011** | Authorization is split in two: `src/server/ownership.ts` (pure ownership primitives and error types) and `src/server/authz.ts` (the session gateway, which re-exports them). | Phase 3 | Importing the ownership primitive used to drag Auth.js — and therefore `next/server` — into plain Node integration tests, which could not resolve it. The split also states the architecture more honestly: ownership is data, session access is I/O. Ownership logic is still centralised in exactly one module. |
| **D-012** | `trustHost: true` in the Auth.js config. | Phase 3 | Self-hosted origins (Docker, Railway, `127.0.0.1` under Playwright) are otherwise rejected with `UntrustedHost`; platforms like Vercel set this automatically and we do not run there. |
| **D-013** | E2E still runs locally rather than in CI; CI runs unit+coverage, PostgreSQL integration, and the Docker build/run smoke. | Phases 1–3 | Unchanged from earlier phases; §S schedules the full E2E CI job for Phase 9, which also adds the pinned-container visual suite. |
| **D-014** | `WorldSnapshot` gained `regions: RegionSnapshot[]` and `skills: SkillSnapshot[]`, and `QuestSnapshot` gained `kind` and `regionId` — an additive extension of the Phase 2 contract. | Phase 4 | The Phase 2 snapshot carried no region or skill identity, but the Phase 4 overlays must group the Quest Log by region, mark boss quests as trials, and list the Academy's skills. §I forbids the client deriving any of that, so the server must supply it. `applyWorldPatch` now also flips `regions[].unlocked` / `skills[].unlocked` monotonically from `regionsUnlocked` / `skillsUnlocked`, and stays idempotent (tested). |
| **D-015** | Overlay frames live in `src/components/overlays/*` and are drawn with CSS (4px solid palette borders, hard unblurred offset shadow, the pack's `normal-font.ttf`) rather than `src/components/pixel/*` 9-slice `border-image` panels cut from the pack's UI sprites. | Phase 4 | Equivalent visual result with no new asset-slicing step, and pixel-exact at any integer DOM scale without per-asset `border-image` tuning. Every §F hard ban still holds: palette-only colors (lint-enforced), the pack's own font face, no emoji, no vector icons, no gradients, no glassmorphism, no Tailwind cards. 9-slice frames remain available as a Phase 8 game-feel upgrade. |
| **D-016** | `QuestSnapshot` gained the state machine's affordances (`canStart`, `canResume`, `canComplete`, `canAbandon`, `isTracked`) and `acceptanceCriteria`. | Phase 5 | Phase 5 requires that a control appear only where the engine permits the transition, and §I forbids the client deriving that. `toQuestView` already answers it by asking the machine, so carrying its answer in the snapshot lets React render affordances without importing a domain evaluator. `applyWorldPatch` re-derives them for every quest through the same function (`src/domain/world/questFields.ts`), so a patch and a fresh snapshot cannot disagree. The server re-validates every transition regardless — a hidden button is never the boundary. |
| **D-017** | `buildWorldSnapshot` loads the ACTIVE campaign, or the most recently COMPLETED one when there is no ACTIVE campaign. | Phase 5 | Phase 3's query filtered on `status: ACTIVE`, which was correct until campaigns could be completed. Without this, clearing a campaign blanks the world — no quests, no regions, no Quest Log. Nothing in a COMPLETED campaign is actionable: the state machine denies every transition whose campaign is not ACTIVE, which is asserted. |
| **D-018** | The Serializable transaction's read footprint is minimised. The immutable campaign graph is read **before** the transaction opens, and the XP/mastery projections are computed arithmetically inside it rather than re-summed with `SUM(XpEntry)`. `docker-compose.yml` also raises Postgres `max_pred_locks_per_page` (2 → 256) and `max_pred_locks_per_transaction` (64 → 512). | Phase 5 | Serializable Snapshot Isolation takes predicate locks that escalate from tuple to page granularity after `max_pred_locks_per_page`, which defaults to **2**. Reading the whole campaign graph — several hundred rows across six tables that the quest loop never writes — plus two `SUM` scans over a nearly-empty `XpEntry`, locked enough pages that completions for **unrelated characters** aborted one another with 40001 and exhausted the retry budget. Isolation level, the three-attempt bound, optimistic concurrency and the ledger's unique-constraint idempotency are all unchanged. The projection write stays inside the same transaction as the ledger rows, and `auditCharacter` re-sums the ledger independently to prove the arithmetic — with integration tests that corrupt a projection and assert the audit reports the drift rather than repairing it. |
| **D-019** | `completeQuest` on a quest that is already `COMPLETED` returns an idempotent patch instead of `E_TERMINAL`. Accept and abandon on a cleared quest still return `E_TERMINAL`, and the state machine itself is unchanged. | Phase 5 | Phase 5 requires both that `COMPLETED` be terminal and that a replayed completion return current state with `idempotent: true` rather than award again. Once the first completion has committed those two are indistinguishable from the request alone, so the replay boundary is drawn at the operation: re-submitting *the completion* is safe and silent, while any other transition on a cleared quest is still refused. §L's transition table is untouched and still tested directly. |
| **D-020** | D-007's wording is corrected: the `NEXT_PUBLIC_E2E` gate is a **runtime** check against an undefined value, not code that is tree-shaken away. | Phase 5 | Verified by reading the production image's own bundle, which ships `"1"===n.env.NEXT_PUBLIC_E2E` and the dead branch behind it — Next's inliner leaves the expression to the `process` shim when the variable is undefined at build time. The security property is unchanged and was confirmed at runtime inside the production container on an authenticated `/play`: `window.__questcraft` is `undefined` and the snapshot probe renders zero elements. "Compiled away entirely" was too strong; "present but never true" is accurate. |
| **D-021** | `Character.revision` (a monotonic integer) and `WorldPatch.revision` / `campaignId` order every snapshot and patch. The client classifies each response with the pure `patchDisposition`: **APPLY**, **APPLY_AND_RESYNC** (a gap — apply, then fetch a fresh snapshot), **STALE** (older than what is held — dropped), or **FOREIGN** (about another campaign — dropped and resynced). `WorldSnapshot` gained `revision`. | Phase 6 | Phase 6 brings campaign turnover. A completion that started against the old campaign can resolve after the new one is in hand, and without ordering its patch would be merged into the wrong world. Every mutation bumps the revision in the same transaction as its write. Persisting a generated campaign also bumps it and clears `trackedQuestId`. Both the pure function and the store are unit-tested, and turnover is integration-tested. |
| **D-022** | Published campaign graphs are **immutable at the database**. Triggers on `Region`, `QuestChain`, `Quest`, `PrereqGroup`, `QuestPrereqEdge`, `Skill`, `SkillPrereqEdge` and `QuestSkill` refuse `UPDATE` and direct `DELETE`, while cascades from the owning user still work. A `Campaign`'s identity columns are fixed, and its `status` may only move forward (ACTIVE → COMPLETED). | Phase 6 | The Phase 5 → 6 check requires that published definitions be immutable and that an old graph never mutate a new campaign. D-018 already reads the graph outside the Serializable transaction on the premise that it cannot change, and this makes that premise enforced instead of assumed. The completion transaction still revalidates campaign identity, ownership and ACTIVE status. |
| **D-023** | The forge lives in the **Guild Master's overlay** (`src/components/forge/ForgePanel.tsx`), not on a separate `src/app/(app)/forge/page.tsx`. | Phase 6 | §U's objective is "speak to the Guild Master". Keeping the player in town keeps keyboard isolation, focus restoration and snapshot replacement on the existing bridge path, with no navigation. The panel keeps the `campaign-status` test marker, so earlier specs still address the Guild Master the same way. |
| **D-024** | `CampaignGenerator` has an optional `repair(input, issues, signal)` method. A `GenerationAttempt` table records every provider attempt (ordinal, source, model, outcome ACCEPTED / REJECTED / ERRORED / TIMED_OUT, sanitised reason, duration). | Phase 6 | "At most one repair" needs the LLM to keep its own conversation, so repair belongs to the provider. The template and fixture do not implement it. Attempts get their own table so failed-attempt evidence survives a successful fallback; the row's `source` is always the provider that actually produced the campaign. |
| **D-025** | Region gating is computed by **graph analysis** at ingest. Every quest in region *n* that is not already provably behind region *n − 1*'s trial gets an engine-authored prerequisite group on that trial. | Phase 6 | §O says regions unlock on the previous trial. Since the model never supplies progression structure, the engine guarantees it. The analysis (`gatedBy`, `unachievable`) is pure and tested, and `validateWriteModel` re-proves that no quest bypasses a region gate. |
| **D-026** | The optional LLM provider is **Anthropic** (`@anthropic-ai/sdk`, default model `claude-opus-5-5`, effort `low`, strict JSON-schema structured output, 20 s per attempt, 16 000 max tokens, no tools, SDK retries off). `CAMPAIGN_GENERATOR=llm` now requires `ANTHROPIC_API_KEY`; a configured `OPENAI_API_KEY` no longer satisfies it. Without a key, `llm` degrades to the template. The API's server-side model `fallbacks` are not used. | Phase 6 | One provider, implemented and tested properly, rather than two half-wired. The template is already the fallback, so a second network provider would add cost and failure modes without adding availability. The key is read only in server modules. Tests use an injected transport and never touch the network. |
| **D-027** | `prisma/seed.ts` leaves an existing published demo campaign untouched instead of rewriting it. | Phase 6 | With D-022's triggers, the old upsert-in-place would fail. A published graph is not the seed's to rewrite. |
| **D-028** | Quota is **5 generations per user per rolling 24 h**. Every attempt counts, except one the server itself lost (`E_INTERRUPTED`, written by the stale sweep). One PENDING generation per user is enforced by a partial unique index, and `(userId, requestId)` makes a resubmission a replay rather than a second charge. Stale recovery is a **lazy sweep** (3 min) on reservation and on status reads, not a startup job. | Phase 6 | Lazy sweeping needs no scheduler or worker (the brief forbids queue infrastructure) and is correct across multiple instances. The sweep's guarded `updateMany … WHERE status = 'PENDING' AND createdAt < cutoff` cannot touch a newer or a READY generation, and a late writer to a swept row is refused (`GenerationClosedError`). |
| **D-029** | `src/instrumentation.ts` reports environment misconfiguration (variable **names** only, never values) once at server start, without aborting. `FORGE_PACE_MS` (0–2000, default 350) paces the forge's stage messages. | Phase 6 | Surfaces a missing key or an invalid model name in the logs instead of only as a silent template fallback. Pacing lets the player read each stage of the template forge, which is otherwise instant. Tests set it to 0. |
| **D-030** | The SSE stream is decoupled from the work: closing the connection stops **writes**, not the generation, which runs to completion and persists. Clients recover through `GET /api/campaigns/generation/:id` and `/latest`. | Phase 6 | §O argued for a streaming request with no queue. Decoupling keeps that model and still means a dropped tab never loses a paid-for or quota-counted generation. Verified end to end: `forge.spec.ts` aborts the fetch after `accepted`, and the generation still reaches READY. |
| **D-031** | **Request-size ceilings are enforced in bytes, while reading.** `POST /api/campaigns/generate` refuses a declared `Content-Length` over 4,096 bytes with 413 before the session lookup, then reads the body incrementally, counting UTF-8 bytes, and cancels the stream at byte 4,097 (413). Invalid UTF-8 or JSON gets 400. A refused request reserves no quota, creates no generation row and never reaches the provider. The Auth.js `POST` route gets the same reader at 8 KB (`boundedAuthPost`). | Security remediation, 2026-12 | Replaces the Phase 6 `request.text()` + `string.length` check, which buffered unbounded uploads and counted UTF-16 units. Next applies no body limit to route handlers. See `docs/SECURITY.md` §3.1. |
| **D-032** | Server Actions body limit lowered from Next's default 1 MB to **64 KB** (`experimental.serverActions.bodySizeLimit`). | Security remediation, 2026-12 | The largest legitimate action (a quest turn-in with 20 × 200-character criteria) is about 25 KB in the worst escaping case. Forms are under 2 KB. Over the limit, Next refuses before the action runs (it reports this as a 500, not a 413). |
| **D-033** | `completeQuest` refuses `criteriaChecked` longer than 20 (`criteriaWithinBound`) **before** zod parses it, reading only `Array.isArray` and `length`. The contract maximum (20 × 200 chars) is unchanged. | Security remediation, 2026-12 | **Compensating mitigation** for zod GHSA-mrhx-c7xc-m3w5: zod 3 validates every element of an over-long array, and no 3.x fix exists. zod is still the vulnerable 3.25.76. Patching it is a Phase 9 gate. |
| **D-034** | `images.unoptimized: true`: `/_next/image` answers 404 and never fetches or decodes. | Security remediation, 2026-12 | QuestCraft never uses `next/image` (Phaser draws everything from `/public`). Disabling it removes the image-optimizer advisory class at the configuration level, on top of the patched `next` 15.5.31 / `sharp` 0.35.5. |

## Context

QuestCraft is a new greenfield portfolio project. Nothing exists yet — I verified there is no `C:\questcraft` and no QuestCraft reference anywhere in `C:\agentops`. It will be a **new sibling repo at `C:\questcraft`**, independent of AgentOps.

**The problem it solves for you (portfolio-wise):** AgentOps already tells an "AI agent observability platform" story — queues, workers, LLM orchestration, dashboards. Repeating any of that here wastes the project. QuestCraft must tell a *different* engineering story: **a deterministic game engine — pure-function domain logic, finite state machines, DAG algorithms, an append-only XP ledger with materialized projections — driving a real-time canvas, with AI as a bounded content generator that is never on the critical path of play.**

**The product thesis:** QuestCraft is a *game* that happens to have a database, not a task manager that happens to have a canvas. Every decision below is biased toward that. A new user should look at it and think "this is a game" before anyone explains anything.

**Decisions you made up front:**
| Decision | Choice |
|---|---|
| Repo | New repo at `C:\questcraft` |
| Art | **One licensed asset pack** as single source of truth |
| AI | Provider abstraction, deterministic generator as default |
| Scope | Substantial — ~10 phases, keeps nearly all of the 24 MVP items |

**The one architectural rule that governs everything:**

```
src/domain/**  must not import  @prisma/client | phaser | react | next/*
```

Enforced by an ESLint `no-restricted-imports` zone rule, checked in CI. Everything that *decides* anything — XP, levels, availability, legal transitions, layout, campaign validation — is a pure function over plain data. Prisma is a dumb reader/writer at one edge; Phaser is a dumb renderer at the other. This single constraint is what makes "AI proposes, the engine disposes" structural rather than aspirational, and it is what makes the test pyramid cheap.

---

# A. Final Product Definition

**QuestCraft turns a real-world goal into an explorable pixel-art RPG campaign.**

You state an ambition ("I want to learn Python"). The Guild drafts a campaign: regions, quest chains, quests, and a boss trial per region, plus a skill constellation. You then *walk* a character around a 16-bit guild town, visit the Quest Board, accept a bounty, do the real work, return and turn it in. XP floats up off your sprite, the bar fills, a skill rank-up shakes the screen, and when you clear a region's boss the sealed portal in the town square cracks open.

- The **AI is a campaign author**, invoked once per campaign, behind a provider interface, fully replaceable by deterministic templates.
- The **engine is the referee**: every XP number, prerequisite, unlock, and state transition is computed deterministically server-side and is unit-testable without a database, a browser, or a network.
- The **client renders, it never derives.** No XP math, no availability evaluation, no level formula exists anywhere in React or Phaser.

---

# B. Recommended MVP Scope

Your 24-item list, with my verdict on each.

| # | Item | Verdict |
|---|---|---|
| 1 | Auth / player account | **In** — Auth.js v5, GitHub OAuth + credentials |
| 2 | Character profile | **In** — one character per user (1:1) |
| 3 | Small pixel hub world | **In — exactly ONE map.** See cut below |
| 4 | Player sprite + movement | **In** |
| 5 | Several interactables | **In — exactly 5** |
| 6 | Real-world goal creation | **In** |
| 7 | AI campaign generation | **In** — streaming, 3 generator impls |
| 8 | Regions / chapters | **In** — as portals + a map board in the hub |
| 9 | Quests | **In** |
| 10 | Boss quests | **In** — one per region, gates the next region |
| 11 | Deterministic prerequisites | **In** — the centerpiece |
| 12 | Quest completion | **In** |
| 13 | XP | **In** — append-only ledger + materialized projections |
| 14 | Character levels | **In** |
| 15 | Skill-specific progression | **In** — 5 mastery ranks |
| 16 | Visual skill tree | **In** — its own Phaser scene, star-map style |
| 17 | Quest Log | **In** — a board you physically walk to |
| 18 | Inventory / rewards | **Trimmed → "Trophy Case"** |
| 19 | Locked/unlocked content | **In** |
| 20 | Quest-complete & level-up feedback | **In** — non-negotiable, this *is* the product |
| 21 | Persistent save state | **In** — including last hub position |
| 22 | Tests | **In** |
| 23 | CI/CD | **In** |
| 24 | Deployable production build | **In** |

### Where I'm pushing back

**#18 Inventory → Trophy Case.** A real inventory implies items, equipment slots, stacking, currency, and a shop — a week of modeling for something with no gameplay consequence in a goal-tracking RPG. Instead: **earned titles, badges, and cosmetic sprite/palette unlocks**, displayed in the Character Room. Same reward *feeling*, one table, no economy. Full inventory is post-MVP.

**#3 One map, not a world.** Regions live as **portals around the town square plus a Region Map board**, not as separate playable tilemaps. Region 2 unlocking = a sealed portal visibly cracking open, not a second 40×30 map to design, populate, and collision-test. `BaseWorldScene` is written as an abstract class so adding real region maps post-MVP is subclassing, not a rewrite. This alone saves ~2 weeks and costs almost nothing in "feels like a game."

**One active campaign per character — stated as an enforced invariant, not a vague intention:**

> **INV-CAMPAIGN-1:** A `Character` has **at most one** `Campaign` with `status = ACTIVE` at any time.
> **INV-CAMPAIGN-2:** Campaign generation is **refused** (`E_CAMPAIGN_ACTIVE`) when the character already has an `ACTIVE` campaign. The refusal happens *before* any generator is invoked — no LLM call, no quota spend.
> **INV-CAMPAIGN-3:** An `ACTIVE` campaign leaves that state only by being **completed** (all regions cleared → `COMPLETED`), which is the sole MVP path to generating another.

Enforced at three layers: a **partial unique index** `CREATE UNIQUE INDEX campaign_one_active_per_character ON "Campaign"("characterId") WHERE status = 'ACTIVE';` (the database makes a second active campaign impossible); a guard in `campaignService.generate` returning `E_CAMPAIGN_ACTIVE`; and the UI — the Guild Master offers campaign *status*, not a new-campaign form, while one is active.

**Migration note — the partial index lives in hand-edited SQL.** Prisma's schema language cannot express a `WHERE`-filtered unique index, so it is **not** declared in `schema.prisma`. It is created by generating the migration with `prisma migrate dev --create-only`, appending the `CREATE UNIQUE INDEX … WHERE status = 'ACTIVE'` statement to that `migration.sql` (alongside the CHECK constraints), then applying it. Three consequences are handled explicitly:
- **Drift:** because Prisma doesn't know the index exists, a later `migrate dev` may generate a `DROP INDEX "campaign_one_active_per_character"` in a new migration. Every generated migration is reviewed and any such statement removed before commit.
- **`db push` bypasses it:** `prisma db push` never runs migration SQL, so tests and CI always use `prisma migrate deploy`, never `db push`.
- **Guard test:** an integration test queries `pg_indexes` and fails if the index is missing, and another inserts a second `ACTIVE` campaign directly and asserts the unique violation.

**The exact ACTIVE → COMPLETED transition.**
- **Completion condition (pure, deterministic):** a campaign is complete when **every region's `BOSS` quest has a `COMPLETED` `QuestProgress` row** for that character. Because region *n+1* is gated on region *n*'s boss and each boss requires its chains' terminal quests, the final region's boss is always the last satisfiable condition. Expressed as `isCampaignComplete(bossQuestIds, completedQuestIds): boolean` in `src/domain/campaign/completion.ts`.
- **Where it runs:** inside `questService.completeQuest`, **in the same Serializable transaction** as the quest completion — never a separate request, cron, or client call. After the `QuestProgress` → `COMPLETED` write and ledger rows, *if the completed quest's `kind` is `BOSS`*, the service evaluates `isCampaignComplete`.
- **The transition itself:** `campaignService.completeCampaignInTx(tx, campaignId)` performs a guarded compare-and-set: `tx.campaign.updateMany({ where: { id: campaignId, status: 'ACTIVE' }, data: { status: 'COMPLETED' } })`.
  - `count === 1` → the transition happened: write the `CAMPAIGN_CLEARED` `XpEntry` with idempotency key `cc:${campaignId}`, clear `Character.trackedQuestId`, and set `patch.campaignCompleted = true`.
  - `count === 0` → already `COMPLETED` (a replay): no-op, no ledger write, `patch.idempotent` semantics apply.
- **Effect on INV-CAMPAIGN-2:** once that transaction commits, the row no longer matches the partial index's `WHERE status = 'ACTIVE'`, so the character may generate a new campaign. No schema change is required: the `CAMPAIGN_CLEARED` ledger row's `createdAt` records when completion occurred.
- **Tests:** pure `isCampaignComplete` table tests; integration — completing the final boss flips the campaign to `COMPLETED` and writes exactly one `CAMPAIGN_CLEARED` entry; completing a non-final boss leaves it `ACTIVE`; replaying the final completion writes nothing; generation is refused before completion and permitted after.

**Explicitly post-MVP:** abandoning or archiving an active campaign, replacing one, switching between several, per-campaign XP attribution, and any multi-campaign UI. These are a UI/UX problem with no new engineering story, and the partial index means adding them later is a migration plus a service change — not a remodel.

**No mobile.** On-screen twin-stick controls for a pixel RPG is a multi-week project of its own. Ship a "best on desktop" gate.

**Hard scope-creep firewall — explicitly deferred to post-MVP:** real inventory & equipment · currency & shop · NPC dialogue trees · achievements beyond titles · streaks & daily quests · quest deadlines & `EXPIRED` · leaderboards & social · guilds · multiple characters · campaign sharing · playable region maps · mobile · evidence uploads · GitHub/Strava integrations · notifications · per-object y-depth sorting · admin campaign editor · un-complete/correction flow · weather/day-night.

---

# C. User Journey (signup → gameplay → leveling)

1. **Landing** (`/`) — marketing page, pixel hero art, one "Enter the Guild" button. The only page allowed to look like a website.
2. **Sign up** (`/login`) — GitHub OAuth or email+password. Clean form layout, but in QuestCraft's palette and pixel font.
3. **Character creation** (`/awaken`) — name + sprite choice from 4 presets, on a pixel panel. Creates `Character`, level 1, 0 XP.
4. **First entry** (`/play`) — you spawn in the Guild Town. No campaign yet, so the **Guild Master** has an `!` above his head. Torches flicker, a fountain animates, an NPC walks a patrol path. *The town is alive before you have done anything.*
5. **Speak to the Guild Master** — walk over, press `E`. A pixel dialogue box: *"What ambition brings you here?"* → a textarea inside an in-world panel.
6. **The Forge** — you submit "I want to learn Python". The screen does **not** show a spinner. The Guild Master's quill animates while SSE frames drive an in-world sequence: `CLASSIFYING` → *"He studies your words…"*; `DRAFTING` → parchment unfurls, region names type out one at a time; `VALIDATING` → *"The scribes check the decree…"*; `DONE` → the campaign title stamps onto the parchment. 10–40 seconds of *content*, not waiting.
7. **Campaign accepted** — the Region Map board updates, Region I's portal is open, Regions II–V are visibly sealed with chains.
8. **Quest Board** — walk to the board, press `E`. Quest Log overlay: Region I's quests. Available ones glow; locked ones are dimmed with a readable reason — *"Sealed — the Guild requires Variables & Types."*
9. **Accept** — pick "Variables & Types". State `NOT_STARTED → IN_PROGRESS`. It becomes your tracked quest; the HUD shows it persistently. Close the overlay, character unfreezes.
10. **Do the real thing** — offline. The app is not involved.
11. **Turn in** — return to the board, press `E`, open the quest, check off its acceptance criteria, hit **Complete**. Server runs one Serializable transaction: validate the transition → re-check availability → write `QuestProgress` → write 3 `XpEntry` rows → update projections → diff availability → return a `WorldPatch`.
12. **The payoff (~1.5s, before the modal closes):**
    - `+120 XP` floats off your sprite in bitmap font
    - the HUD XP bar tweens and fills
    - *"Python Syntax — APPRENTICE"* rank-up, small screen shake
    - the newly-unlocked quest pings on the board
13. **Level up** — if the patch says `level.after > level.before`, a full-screen sequence takes over: input frozen, light burst, `LEVEL 3`, a sound. ~2s. React waits on `game:fx-finished` before showing anything else.
14. **Boss trial** — after all of Region I's chains, *Build a CLI Adventure* becomes available. 600 XP.
15. **Region unlock** — completing it satisfies the prereq group on Region II's first quest. The patch carries `regionsUnlocked: ['data-caverns']`. In the world: camera pans to the sealed portal, chains shatter, particles, the portal glows. **This is the moment the product either lands or doesn't — it gets real animation budget.**
16. **The skill constellation** — the Academy door leads to `SkillTreeScene`: your skills as a star map, completed nodes lit, available ones pulsing, locked ones dim with constellation lines between them.
17. **Return visits** — you spawn exactly where you left off. The tracked quest is still in the HUD.

---

# D. Game-World Design — The First Playable Hub

**Guild Town** — one Tiled map, **40×30 tiles** (640×480 px world), camera-scrolled within a 320×180 viewport. Cozy fantasy, cobblestone plaza, five buildings around a central fountain, trees and lamp posts framing the edges.

The five interactables (matching your spec, mapped to `InteractableKind`):

| Location | Kind | Interaction |
|---|---|---|
| **Quest Board** (plaza center-left) | `QUEST_BOARD` | Quest Log overlay — accept, track, complete |
| **Guild Master** (Guild Hall steps) | `GUILD_MASTER` | Campaign creation + campaign status |
| **Academy door** (north) | `ACADEMY_DOOR` | → `SkillTreeScene` (scene change, not a modal) |
| **Workshop door** (east) | `WORKSHOP_DOOR` | Boss trials — the region's milestone quest, presented as a challenge |
| **Character Mirror** (Character Room, west) | `CHARACTER_MIRROR` | Profile, level, mastery ranks, Trophy Case |

Plus **Region Portals** (`REGION_PORTAL`) — one arch per region ringing the plaza's north edge. Locked ones are chained and dark; unlocked ones glow. In MVP they open the Region Map board rather than loading a new map — the *unlock* is the gameplay beat, not the travel.

**Ambient life (this is what separates a game from a menu):** an animated fountain, two flickering torches, a wandering NPC on a tween path, a cat that idles and occasionally repositions, leaves drifting. Cheap to build, and a static room with one sprite in it reads as a menu no matter how good the tiles are.

---

# E. Tile Size & Base Resolution

## **16×16 tiles. Characters 16×16 (see D-001). Base resolution 320×180.**

**Why 16×16 — the decisive argument is asset coherence, not aesthetics.** The largest internally-coherent affordable top-down RPG packs are 16×16 (LimeZu Modern Interiors/Exteriors, Sprout Lands, Ninja Adventure, Kenney roguelike). A single pack covering exteriors + interiors + props + NPCs + **UI**, all by one hand, is worth more than any custom work — because the failure mode here is three sources with three outline conventions and three palettes.

**Density seals it.** At 16px in a 320×180 viewport you see **20×11 tiles** — all five buildings, the fountain, and wandering NPCs fit on one screen. The town reads as a *place*. At 32px the same viewport shows 10×5 tiles: a hallway. You're upscaling 4–6× regardless, so "chunky" is a style choice, not a resolution limit.

**Honest trade-off:** 16px leaves little room for readable signage painted on a facade. Mitigation — building names render as **bitmap-font labels above the door in `UIScene`**, which is better for clarity and i18n anyway.

**Why 320×180** — exactly 16:9, integer-scales to every resolution that matters:

| Zoom | Output |
|---|---|
| ×3 | 960×540 (small laptop) |
| ×4 | 1280×720 (720p exact) |
| ×6 | 1920×1080 (1080p exact) |

The alternative 256×144 hits 720p at ×5 but misses 1080p (×7.5, fractional). 320×180 wins.

## Pixel-perfect rendering contract

**`Scale.NONE` at a fixed 320×180 backing store, upscaled by CSS at integer zoom. Not `Scale.FIT`.**

```ts
// src/game/config.ts
{
  type: Phaser.WEBGL,
  width: 320, height: 180,
  pixelArt: true,
  render: { antialias: false, roundPixels: true, pixelArt: true },
  scale: { mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER },
  physics: { default: 'arcade', arcade: { fps: 60, fixedStep: true, gravity: { x: 0, y: 0 } } },
  input: { keyboard: { target: parentEl } },   // NOT window — see I.5
}
```

A `ResizeObserver` computes `zoom = Math.max(1, Math.floor(Math.min(w/320, h/180)))` and sets the canvas **CSS** size to `320*zoom × 180*zoom`. The backing store never changes.

```css
.qc-stage canvas { image-rendering: pixelated; image-rendering: crisp-edges; display: block; }
```

Why not `Scale.FIT`: it produces **fractional zoom** (e.g. 4.27×), which shimmers on every tilemap seam and moving sprite. It is the single most common reason indie pixel games look wrong. A fixed backing store also renders 57,600 px/frame regardless of display size, sidesteps `devicePixelRatio` entirely, and gives visual-regression tests a **size-stable, comparable** canvas (see §S Layer 4 for why "comparable" is the honest word rather than "byte-identical").

**The remaining rules, enforceable at review:**
- `camera.setZoom(1)` always — game-level scaling does the work.
- Camera follow is lerped **then snapped**: `cam.scrollX = Math.round(cam.scrollX)` every `update`. Lerped follow yields fractional scroll, which shears tilemaps even with `roundPixels` on. This one line is the difference between smooth and crawling.
- Never `setScale()` non-integer. Never rotate a pixel sprite.
- **Bitmap fonts only** in-canvas (`this.load.bitmapFont`). `GameObjects.Text` rasterizes TTF with antialiasing and looks wrong next to tiles.
- React overlays: pixel webfont at integer multiples, `-webkit-font-smoothing: none`, 9-slice borders via CSS `border-image` with `image-rendering: pixelated`, sourced from **the same pack**.

---

# F. Art-Direction Specification

Lives at `docs/art-direction.md` and is treated as a contract, not a mood board.

**Style:** top-down 2D, cozy fantasy guild town, 16-bit handheld-inspired. Consistent ¾-ish top-down perspective. Readable over ornate.

**The single hardest rule — ONE ASSET FAMILY.** An "asset family" means **one visually compatible asset series / style** — *not* merely "assets by the same creator." A creator can sell several series in incompatible styles; sharing an author proves nothing. Every pack used together must share **all** of:

| Compatibility axis | Requirement |
|---|---|
| Tile resolution | Identical base grid (16×16) — no mixed or rescaled grids |
| Perspective | Same top-down / ¾ projection and the same light direction |
| Sprite proportions | Same character body grid (**16×16**, per the admitted Ninja Adventure family — D-001) and head-to-body ratio |
| Outline convention | Same rule — all-dark outline, selective outline, or none — applied consistently |
| Palette & shading style | Same palette family, shading depth, and dithering conventions |
| Intended ecosystem | Packs **explicitly designed to be used together** (a named series, a stated "compatible with X"), not packs that merely look similar in a thumbnail |

The family is the source of truth for tiles, characters, props, and UI frames. Budget $15–30. Any candidate pack is checked against every row of that table before it is admitted, and the result is recorded in `docs/art-direction.md`.

**Hand-drawing pixel art is never a requirement of any phase.** When the family lacks something, the resolution order is:
1. Use an asset from **the same compatible series** that passes every row of the table above.
2. **Redesign the feature around what the pack does provide.** (Example: no boss-portrait art → the boss trial is presented as a sealed decree on parchment with the region's tile motif, not a character portrait.)
3. Cut the feature.

Custom art is an *optional* enhancement you may do if you feel like it, never a blocker on a phase's acceptance criteria.

**License verification is a Phase 0 gate — before any asset is committed.** **The license terms control in every case.** Nothing in this plan is a workaround for a license; each channel below is permitted only if the specific license permits it.

Distribution channels are evaluated **separately**, because licenses treat them differently:

| Channel | Rule |
|---|---|
| **Public source repository** | Restricted raw assets are **never** included unless the license explicitly permits redistribution of raw assets. |
| **Public source archives / GitHub Releases / downloadable zips / public CI artifacts** | Same rule. **A public release or archive is not a workaround** — it is still public redistribution of the raw files. Also note that Actions artifacts and caches on a public repository are downloadable, so restricted assets must never be built into or uploaded from public CI. |
| **Deployed finished game** (sprites served to players' browsers as part of the running product) | Allowed **only when the license permits distribution as part of a finished product** — which many commercial asset licenses do, but that must be confirmed, not assumed. |
| **Private storage** (a private repo or private bucket the deploy pulls from with a secret) | Allowed only as a *storage* mechanism when the license permits the finished-product use; it does not grant any right the license doesn't. |

**If the license prohibits raw redistribution:** the raw asset directory is `.gitignore`d by default; a local setup step is documented in `docs/art-direction.md` (pack name, where to buy it, where to place the files); the production build obtains the files from private storage; and CI and E2E run against **placeholder tiles we are unambiguously allowed to ship** (CC0, or project-original and dedicated CC0), so no public pipeline ever touches restricted files. If the license permits neither public redistribution nor finished-product distribution, the pack is **rejected**.

`docs/art-direction.md` must record, for every asset source: **pack name · creator · purchase/source URL · license name and SPDX (or the license text) · whether raw redistribution is permitted · whether attribution is required · the exact attribution string · and where in the app that attribution is displayed** (a Credits panel reachable from Settings, plus a `CREDITS.md`).

**Palette** — locked in `src/game/palette.ts` as hex constants, with defined roles. **A color not in that file does not ship** — not in CSS, not in a particle, not in a font.

| Role | Purpose |
|---|---|
| `terrain.*` | grass, dirt, cobble, water |
| `structure.*` | wood, stone, roof, thatch |
| `ui.panel` / `ui.border` / `ui.shadow` | 9-slice frames |
| `accent.gold` | rewards, XP, currency |
| `accent.arcane` | skills, magic, unlocks |
| `rarity.*` | common → legendary, for titles/trophies |
| `state.success` / `state.danger` / `state.locked` | feedback |

**Fonts:** one pixel bitmap font for all in-canvas text and all game-UI headings/buttons/labels. One clean readable sans (system stack) permitted *only* for long descriptions, settings, and auth forms — and even there, on QuestCraft's palette and panels. Never sacrifice legibility for the aesthetic.

**Hard bans (each one is individually fatal):**
- ❌ Emoji anywhere in the game frame
- ❌ Vector icon libraries (Lucide/Heroicons) inside the game frame — a vector icon next to a 16px sprite is instantly disqualifying. Icons come from the tileset.
- ❌ Mixed tile sizes, mixed outline conventions (all-black vs selective vs none)
- ❌ Glassmorphism, drop shadows with blur, gradients, glossy SaaS cards
- ❌ Default Tailwind card/button styling on any gameplay screen
- ❌ AI-generated sprites as the base layer
- ❌ Any `biome`/asset value the LLM invented — closed enums only (see O)

---

# G. Phaser Architecture

| Scene | Role |
|---|---|
| `BootScene` | Loads loader sprite + bitmap font. Installs the resize/zoom observer. Reads the already-hydrated snapshot from `worldStore`. ~30 lines. |
| `PreloadScene` | Atlas, tilemaps, fonts, audio. Registers animations from a data table. Shows a filling potion — **never a progress bar**. |
| `BaseWorldScene` (abstract) | Tilemap loading, collider building, interaction zones, player factory, `world:patch` subscription. Makes future region maps a subclass. |
| `HubScene extends BaseWorldScene` | Guild Town. The only gameplay scene in MVP. |
| `SkillTreeScene` | The skill DAG as a star map from stored `gridX/gridY`. Integer-step pan/zoom, constellation lines. |
| `UIScene` | **Launched in parallel, never slept.** HUD, XP bar, level pip, tracked quest, `[E]` prompt, floating text, FX orchestration. Camera ignores world scroll. |
| `TransitionScene` | Above everything. Authored wipes/fades between scenes. |

**`UIScene` in parallel rather than a DOM HUD is the key call.** It puts the XP bar, the `[E]` prompt, and the floating `+120 XP` in *the same pixel grid as the world*. A DOM HUD over a pixel canvas always looks like a web page with a game embedded in it.

**Tilemap: Tiled `.tmj`, not code-defined.** A loader throws on any missing layer, enforcing this contract:

| Layer | Type | Purpose |
|---|---|---|
| `ground` | tile | terrain, depth 0 |
| `decor_below` | tile | paths, rugs, shadows — depth 1 |
| `decor_above` | tile | canopies, eaves — depth 20, drawn over the player |
| `collision` | **object** | rectangles, not tile flags |
| `interactables` | object | props: `kind`, `targetId`, `promptText`, `facing` |
| `spawns` | object | `player_default`, portal return points |

**Collision from an object layer, not tile properties** — one collider per wall run instead of one per tile (~25 bodies instead of ~400 on a 40×30 map), editable independently of the art, and a doorway becomes walkable without repainting tiles.

**Arcade physics, not Matter.** 8-direction movement against axis-aligned rects needs nothing more; Matter costs bundle, CPU, and API surface for zero benefit. `fixedStep: true, fps: 60` makes movement frame-rate independent and reproducible.

**Depth sorting:** static depths in MVP (ground 0, decor_below 1, player 10, decor_above 20). Per-object y-sorting is post-MVP.

**Movement is a pure function**, extracted so it's testable without Phaser:
```ts
// src/game/systems/movement.ts — pure
export function resolveMovement(input: DirInput, speed: number):
  { vx: number; vy: number; facing: Direction | null };
```
Diagonals normalized by `Math.SQRT1_2` — un-normalized diagonals being 41% faster is the most common beginner bug in top-down games and is immediately noticeable. Speed 70 px/s (~4.4 tiles/s). Facing uses hysteresis (prefer the previous axis on diagonals) so the sprite doesn't flicker between left and up.

**Interaction** likewise splits pure from Phaser:
```ts
export function pickNearest(player: Pt, candidates: readonly Cand[], radiusPx: number):
  InteractableRef | null;   // tie-broken by ref.id for determinism
```
The tie-break matters — two adjacent interactables producing a flickering prompt is a real bug.

**Animations registered from a data table**, not imperative code, so a second playable sprite is a data change.

---

# H. Next.js Architecture

Next.js 15 App Router, React 19, TypeScript strict, `@/*` → `./src/*` (matching your AgentOps conventions — no reason to relearn muscle memory).

| Route | Type | Purpose |
|---|---|---|
| `/` | RSC, `(marketing)` | Landing |
| `/login` | Client | Auth |
| `/awaken` | RSC + client form | Character creation |
| `/play` | **RSC** | Builds `WorldSnapshot` server-side → `<GameShell snapshot={...}/>` |
| `/forge` | Client | Streaming campaign generation |
| `/settings` | RSC + form | Clean web layout, QuestCraft palette |
| `/api/campaigns/generate` | Route Handler | **SSE stream** |
| `/api/quests/*`, `/api/health` | Route Handlers | |

**Mutations are Server Actions**, not REST — `completeQuestAction`, `acceptQuestAction`, `trackQuestAction`. They return a typed `ActionResult<WorldPatch>`. Generation is the one SSE Route Handler because it streams.

**The critical Next 15 detail:** `next/dynamic` with `ssr: false` is **illegal inside a Server Component** in Next 15. So `/play` (RSC) fetches the snapshot and renders `<GameShell>` (`'use client'`), which does the `dynamic(() => import('./GameCanvas'), { ssr: false })`. Bonus: the snapshot renders server-side into the HUD skeleton while Phaser's ~1.1MB chunk downloads.

`serverExternalPackages: ['@prisma/client', 'bcryptjs']` in `next.config.ts`; Phaser code-split so it never touches marketing pages.

---

# I. React ↔ Phaser Communication

## The four problems this must solve
1. Phaser touches `window` at import time → must never evaluate during SSR/RSC render.
2. **React 19 StrictMode runs mount → cleanup → mount.** Naive `new Phaser.Game()` in `useEffect` yields two canvases, two WebGL contexts, doubled input listeners, doubled RAF loops. And `game.destroy()` is *not* fully synchronous — destroy-then-create in one tick races.
3. Two state systems that must not fight: Phaser mutates position at 60fps; React must never re-render at 60fps.
4. Discrete *intents* ("pressed E at the board") are **events, not state**. Modeling them as store state creates the set-flag-then-clear bug, which StrictMode makes worse.

## Three channels, explicit ownership

| Channel | Direction | Carries | Impl |
|---|---|---|---|
| `gameEvents` | Phaser → React | discrete occurrences (past tense) | typed bus |
| `gameCommands` | React → Phaser | orders (imperative mood) | typed bus |
| `worldStore` | shared read model | domain projection | Zustand **vanilla** store |

**Two one-way buses, not one bidirectional.** A single bus invites feedback loops and makes dependency direction unreadable at the import site.

**Not Phaser's `EventEmitter`:** it's owned by the `Game` instance, so it dies on teardown — every React subscriber would need lifecycle-keyed re-subscription. It's also structurally untyped. The bridge contract must outlive the Phaser instance.

**Not Zustand alone:** stores model *state*; `game:interact` is an *event*. `{ pendingInteraction: Ref | null }` forces a clear-after-consume protocol that breaks under StrictMode replay and drops rapid repeats.

**Zustand `vanilla`, not the hook:** `createStore()` works from non-React code. Phaser calls `.getState()`/`.subscribe()`; React calls `useStore(worldStore, selector)`. One truth, zero React inside `src/game/scenes`.

## The contract

```ts
// src/game/bridge/types.ts — imports nothing from phaser or react
export type GameEvent =
  | { type: 'game:ready' }
  | { type: 'game:scene-changed'; scene: SceneKey }
  | { type: 'game:interactable-focused'; target: InteractableRef | null }
  | { type: 'game:interact'; target: InteractableRef }
  | { type: 'game:player-moved'; tileX: number; tileY: number }   // throttled 4Hz
  | { type: 'game:fx-finished'; effect: FxKind }                  // lets React await animations
  | { type: 'game:error'; message: string };

export type GameCommand =
  | { type: 'world:snapshot'; snapshot: WorldSnapshot }
  | { type: 'world:patch'; patch: WorldPatch }
  | { type: 'ui:modal-opened' } | { type: 'ui:modal-closed'; refocus?: InteractableRef }
  | { type: 'camera:focus'; tileX: number; tileY: number; durationMs?: number }
  | { type: 'scene:goto'; scene: SceneKey }
  | { type: 'fx:play'; effect: FxKind; payload?: unknown };

export interface TypedBus<E extends { type: string }> {
  emit<T extends E['type']>(e: Extract<E, { type: T }>): void;
  on<T extends E['type']>(t: T, h: (e: Extract<E, { type: T }>) => void): () => void;  // returns unsubscribe
  once<T extends E['type']>(t: T, h: (e: Extract<E, { type: T }>) => void): () => void;
  clear(): void;
}
```

`on` returning an unsubscribe closure is the only shape that composes with `useEffect` cleanup without leaking.

## State ownership

| State | Owner |
|---|---|
| Player x/y, velocity, facing, anim frame | **Phaser** — never enters React |
| Camera, tweens, particles, tilemap, colliders | **Phaser** |
| Which interactable is in range | **Phaser** — prompt drawn *in* `UIScene` |
| Input enabled/frozen | **Phaser**, driven by `ui:modal-*` commands |
| Level, XP, mastery, quest progress, availability | **React/server** via `worldStore` — Phaser reads, never writes |
| Modal open, form state, session | **React** |
| Last hub position | Phaser emits → React debounces to server every 5s |

**Hard rule: Phaser never calls `fetch`.** All server I/O goes through React/server actions. Phaser receives fully-computed `WorldSnapshot` / `WorldPatch` objects.

## The StrictMode fix — `GameHost` refcount with deferred teardown

Do **not** own the Phaser instance inside `useEffect`. Own it in a module-scope singleton:

```ts
// src/game/GameHost.ts
class GameHost {
  acquire(parent: HTMLElement): void {     // synchronous — refcounting is never racy
    this.refs++;
    if (this.teardownTimer !== null) { clearTimeout(this.teardownTimer); this.teardownTimer = null; }
    if (this.game) { this.reparent(parent); return; }
    this.initPromise ??= this.boot(parent);   // only the Phaser import is async
  }
  release(): void {
    if (--this.refs > 0) return;
    // Defer: a StrictMode remount lands in the same macrotask, so we never
    // actually destroy/recreate the WebGL context in dev.
    this.teardownTimer = window.setTimeout(() => this.destroyNow(), 0);
  }
  private async boot(parent) {
    const Phaser = (await import('phaser')).default;
    if (this.refs === 0) return;            // released before the chunk landed
    this.game = new Phaser.Game(createGameConfig(Phaser, parent));
  }
}
export const gameHost = new GameHost();
```

```tsx
useEffect(() => { gameHost.acquire(el); return () => gameHost.release(); }, []);
```

This is ~50 lines with the highest bug-per-line potential in the project, so it gets a dedicated unit test (see S, Layer 2).

## "Walked to the Quest Board and pressed E"

1. `InteractionSystem` overlaps player vs. zone bodies built from the `interactables` object layer; `pickNearest` picks one.
2. On change → `game:interactable-focused`. **`UIScene`** — not the DOM — draws the bobbing `[E]` prompt above the object. *A DOM tooltip floating over a pixel canvas is the single most immersion-breaking thing you can ship.*
3. On `E`: `player.freeze()`, emit `game:interact`.
4. `GameEventBridge` maps `target.kind` → overlay. `QUEST_BOARD` → `<QuestBoardOverlay/>`; `ACADEMY_DOOR` → `scene:goto SkillTree` instead of a modal.
5. React emits `ui:modal-opened`; **`HubScene` disables the keyboard plugin entirely.** Without this, typing "e"/"w"/"s" in a textarea walks your character and Phaser's global capture swallows keys from the input. Also configure `input.keyboard.target` to the canvas container, not `window`.
6. On close → `ui:modal-closed`; re-enable keyboard, unfreeze, restore the prompt.

## Server mutation → world update

```ts
const res = await completeQuestAction({ questId, criteriaChecked });
if (!res.ok) return showError(res.error);
worldStore.getState().applyPatch(res.data);                   // React HUD
gameCommands.emit({ type: 'world:patch', patch: res.data });  // Phaser FX
```

`HubScene`'s patch handler is **presentation only**: `regionsUnlocked` → destroy the portal's blocking collider, tween the seal out, particle burst, `camera:focus`; `xp.gained` → `UIScene` tweens the bar, floats `+120 XP`; `level.after > level.before` → full-screen sequence, input frozen, emits `game:fx-finished` so React can queue what's next; **`idempotent: true` → apply state, skip all FX** (replays should be invisible, not celebratory).

---

# J. Backend Architecture

**A single Next.js process. No worker, no Redis, no queue.** (Deliberate divergence from AgentOps — see the argument in O.6.)

- **Server Actions** for mutations, **Route Handlers** for the one SSE stream and health checks.
- `src/server/services/*` — the only place Prisma is touched for writes. Each service composes pure `src/domain` functions with I/O.
- `src/server/snapshot.ts` — `buildWorldSnapshot(userId)`, two queries, wrapped in React `cache()` for per-request dedupe. **No cross-request cache in MVP** — user-scoped data that mutates on every completion is pure invalidation risk for no measurable win. If it ever gets slow, the fix is a projection table, not Redis.
- **Authorization in one place**: an `ownedCharacterWhere(userId)` Prisma fragment + `requireSession()`, reused by every read and write. Every service asserts ownership before mutating.
- **The one transactional path** — `questService.completeQuest` — runs at `isolationLevel: 'Serializable'` with **bounded retry (3×) on Postgres `40001`**. That retry wrapper is not optional and must be tested, or you'll ship intermittent 500s that only appear under double-click.

**If a genuine background need appears later** (streak expiry, daily rotation): a Railway cron hitting `POST /api/cron/tick` with a shared-secret header, guarded by a Postgres advisory lock. Still no Redis.

---

# K. Domain Model (MVP)

```prisma
// ── Auth (Auth.js v5 + Prisma adapter) ─────────────────────────
model User { id String @id @default(cuid()) /* …standard… */  character Character? }
model Account { /* standard */ }  model Session { /* standard */ }
model VerificationToken { /* standard */ }

// ── Character ──────────────────────────────────────────────────
model Character {
  id             String   @id @default(cuid())
  userId         String   @unique                 // 1:1 in MVP
  name           String
  spriteKey      String   @default("hero_01")
  level          Int      @default(1)             // projection of levelFromXp(totalXp)
  totalXp        Int      @default(0)             // projection of SUM(XpEntry CHARACTER)
  hubTileX       Int      @default(10)            // last position — returning-player polish
  hubTileY       Int      @default(8)
  trackedQuestId String?                          // replaces the proposed ACTIVE state
  // relations: user, trackedQuest, campaigns, questProgress, xpEntries, masteries, trophies
}

// ── Campaign generation ────────────────────────────────────────
enum CampaignStatus   { DRAFT ACTIVE COMPLETED ARCHIVED }
enum CampaignSource   { LLM TEMPLATE FIXTURE }
enum GenerationStatus { PENDING READY FAILED }

model CampaignGeneration {
  id String @id @default(cuid())
  userId String  goalText String
  status GenerationStatus @default(PENDING)
  source CampaignSource?  model String?
  rawOutput Json?  diagnostics Json?
  campaignId String? @unique  error String?
  createdAt DateTime @default(now())  completedAt DateTime?
  @@index([userId, createdAt])          // also powers the daily quota count
}

model Campaign {
  id String @id @default(cuid())
  characterId String  title String  premise String
  goalText String  goalRestatement String
  status CampaignStatus @default(ACTIVE)  source CampaignSource
  @@index([characterId, status])
  // INV-CAMPAIGN-1 enforced by a partial unique index (see CHECK block below):
  //   UNIQUE(characterId) WHERE status = 'ACTIVE'
}

// ── Campaign graph ─────────────────────────────────────────────
enum Biome           { MEADOW FOREST MOUNTAIN COAST RUINS CITADEL }
enum QuestDifficulty { TRIVIAL EASY STANDARD HARD BOSS }
enum QuestKind       { STANDARD BOSS }

model Region     { id …  campaignId  key  title  description  biome  orderIndex
                   gridX Int  gridY Int  mapKey String   @@unique([campaignId, key]) }
model QuestChain { id …  regionId  key  title  premise  orderIndex
                   @@unique([regionId, key]) }

model Quest {
  id String @id @default(cuid())
  chainId String  key String  title String
  flavorText String  objective String  acceptanceCriteria String[]
  difficulty QuestDifficulty  kind QuestKind @default(STANDARD)
  xpReward Int      // ← ENGINE-assigned, never from the LLM
  topoRank Int      // ← ENGINE-assigned; acyclicity invariant
  gridX Int  gridY Int   // ← ENGINE-assigned by layoutDag
  estimatedMinutes Int  orderIndex Int
  @@unique([chainId, key])
}

model PrereqGroup {
  id String @id @default(cuid())
  questId String
  requireCount Int @default(1)     // 1 = OR, == edge count = AND, else k-of-n
  label String?                    // "Complete any two trials"
  @@index([questId])
}
model QuestPrereqEdge {
  id String @id @default(cuid())
  groupId String  requiresQuestId String
  @@unique([groupId, requiresQuestId])
  @@index([requiresQuestId])       // "what does completing X unlock?"
}

model Skill           { id …  campaignId  key  name  description  tier  gridX  gridY
                        @@unique([campaignId, key]) }
model SkillPrereqEdge { id …  skillId  requiresSkillId  @@unique([skillId, requiresSkillId]) }
model QuestSkill      { questId  skillId  @@id([questId, skillId]) }

// ── Progression ────────────────────────────────────────────────
enum QuestProgressStatus { IN_PROGRESS COMPLETED ABANDONED }   // NOT_STARTED = no row

model QuestProgress {
  id String @id @default(cuid())
  characterId String  questId String
  status QuestProgressStatus
  startedAt DateTime @default(now())
  completedAt DateTime?  abandonedAt DateTime?
  criteriaChecked String[] @default([])  note String?
  version Int @default(0)                 // optimistic concurrency
  @@unique([characterId, questId])
  @@index([characterId, status])
}

enum XpTarget { CHARACTER SKILL }
enum XpReason { QUEST_COMPLETED BOSS_DEFEATED CHAIN_COMPLETED
                REGION_CLEARED CAMPAIGN_CLEARED CORRECTION }

model XpEntry {
  id String @id @default(cuid())
  characterId String
  target XpTarget  skillId String?      // required iff target = SKILL
  amount Int                            // negative only when reason = CORRECTION
  reason XpReason  sourceType String  sourceId String
  idempotencyKey String                 // server-derived, NEVER client-supplied
  createdAt DateTime @default(now())
  @@unique([characterId, idempotencyKey])
  @@index([characterId, createdAt])
  @@index([characterId, skillId])
}

enum SkillRank { NOVICE APPRENTICE ADEPT EXPERT MASTER }
model SkillMastery {
  id String @id @default(cuid())
  characterId String  skillId String
  xp Int @default(0)                      // projection of SUM(XpEntry where skillId)
  rank SkillRank @default(NOVICE)         // projection of rankFromXp(xp)
  @@unique([characterId, skillId])
}

// ── Trophy Case (the trimmed "inventory") ──────────────────────
enum TrophyKind { TITLE BADGE SPRITE PALETTE }
model Trophy        { id  key String @unique  kind TrophyKind  name  description  rarity String }
model CharacterTrophy {
  characterId String  trophyId String
  earnedAt DateTime @default(now())  equipped Boolean @default(false)
  @@id([characterId, trophyId])
}
```

**Postgres CHECK constraints** (hand-edited into the generated migration — Prisma can't express these):
```sql
ALTER TABLE "QuestProgress" ADD CONSTRAINT qp_completed_at_iff_completed
  CHECK ((status = 'COMPLETED') = ("completedAt" IS NOT NULL));
ALTER TABLE "QuestProgress" ADD CONSTRAINT qp_abandoned_at_iff_abandoned
  CHECK ((status = 'ABANDONED') = ("abandonedAt" IS NOT NULL));
ALTER TABLE "XpEntry" ADD CONSTRAINT xp_skill_iff_skill_target
  CHECK ((target = 'SKILL') = ("skillId" IS NOT NULL));
ALTER TABLE "XpEntry" ADD CONSTRAINT xp_nonneg_unless_correction
  CHECK (amount >= 0 OR reason = 'CORRECTION');

-- INV-CAMPAIGN-1: at most one ACTIVE campaign per character.
-- Prisma cannot represent a partial unique index, so this lives ONLY in the
-- hand-edited migration.sql (see §B migration note: drift review, no db push).
CREATE UNIQUE INDEX campaign_one_active_per_character
  ON "Campaign"("characterId") WHERE status = 'ACTIVE';
```

**Deliberately absent: no `RegionUnlock` table.** Region availability is *derived* from the boss-quest prereq group, and the "just unlocked" signal comes from the before/after availability diff inside the completion transaction. Adding a table for something derivable is how a model rots.

---

# L. Quest State Machine

## Critiquing your proposed enum

`LOCKED / AVAILABLE / IN_PROGRESS / COMPLETED / FAILED / ABANDONED / ACTIVE` has four defects:

**(a) `LOCKED`/`AVAILABLE` are *derived*, not stored — mixing them into the same enum is a category error.** They're a pure function of the prereq graph and the completed set. Persisting them causes:
- **Write amplification** — completing one quest must cascade-update every downstream quest, an unbounded fan-out inside the hot transaction.
- **Staleness** — edit a campaign and every stored `AVAILABLE` is potentially a lie with no signal.
- **Dual truth** — `status = 'AVAILABLE'` vs `evaluatePrereqs() = LOCKED` can disagree, with no principled winner.
- **Row bloat** — you'd materialize a row for all 120 quests at generation time.
- **It breaks the machine itself** — `AVAILABLE → LOCKED` can occur with *no user action at all*. A transition with no triggering event isn't a transition; it's a recomputation. Putting it in the table poisons the model.

**(b) `ACTIVE` and `IN_PROGRESS` are the same state.** "The quest my HUD tracks" is a *selection*, 1-of-N across quests — an enum on each row can't express that invariant. → `Character.trackedQuestId`.

**(c) `FAILED` has no producer in MVP.** Nothing in a self-reported goal can fail without a deadline, and MVP quests have no deadlines. An enum value no code path can write is dead weight every `switch` carries forever. Cut it; add `EXPIRED` when deadlines ship, produced by a clock.

**(d) `ABANDONED` is right and worth keeping** — genuinely different from "never started", and a real signal that a quest is badly scoped. But it must be re-enterable.

## The recommended model: two orthogonal axes

```
QuestView = Availability × Progress
```

**Axis A — Availability (derived, never persisted):**
```ts
export type Availability =
  | { kind: 'AVAILABLE' }
  | { kind: 'LOCKED'; unmet: UnmetRequirement[] };
```
Returning the **unmet list** rather than a boolean is the highest-value choice here: the UI can say *"Sealed — the Guild requires Variables & Types"* and Phaser can draw a chain with a readable reason. A boolean would force the client to re-derive it, violating "the client derives nothing."

**Axis B — Progress (persisted, sparse):** `IN_PROGRESS | COMPLETED | ABANDONED`. **`NOT_STARTED` is the absence of a row** — it exists in TypeScript as `| null` but never in Postgres. A 120-quest campaign starts with zero progress rows; they're created lazily on first transition.

**One pure function produces everything the UI sees:**
```ts
export interface QuestView {
  questId: string;
  availability: Availability;
  progress: QuestProgressStatus | null;
  canStart: boolean; canComplete: boolean; canAbandon: boolean; canResume: boolean;
  displayState: 'SEALED' | 'READY' | 'ACCEPTED' | 'CLEARED' | 'FORSAKEN';  // in-world vocabulary
}
```
Note `displayState` uses game language. **The word "task" does not exist in this codebase.**

## Transition table

| From | Event | To | Guards |
|---|---|---|---|
| `NOT_STARTED` | `START` | `IN_PROGRESS` | available; campaign `ACTIVE` |
| `NOT_STARTED` | `COMPLETE` | ✗ `E_NOT_STARTED` | must accept before turning in — keeps the ledger honest |
| `NOT_STARTED` | `ABANDON` | ✗ `E_NOT_STARTED` | |
| `IN_PROGRESS` | `COMPLETE` | `COMPLETED` | availability **re-checked inside the txn**; all required criteria checked |
| `IN_PROGRESS` | `ABANDON` | `ABANDONED` | — |
| `IN_PROGRESS` | `START` | no-op `{ok:true, noop:true}` | double-click is normal, not an error |
| `ABANDONED` | `START` | `IN_PROGRESS` | available |
| `ABANDONED` | `COMPLETE` | ✗ `E_NOT_ACCEPTED` | |
| `COMPLETED` | *any* | ✗ `E_TERMINAL` | terminal |

`COMPLETED` is **terminal**. Un-completing is not a rollback — it's an admin compensating operation writing a negative `XpEntry`, preserving the audit trail. Post-MVP.

For one-click turn-in UX, **do not relax the table** — expose `acceptAndComplete` that runs `START` then `COMPLETE` in one transaction. The machine stays pure; convenience lives in the service.

The `noop: true` channel matters: errors are for genuinely illegal intent; replays are normal.

## Enforcement — four layers

1. **Pure function**, exhaustive `switch` with `assertNever(x: never)` so adding an enum value is a **compile error at every decision site**.
2. **`@@unique([characterId, questId])`** — double-accept is a P2002, not a duplicate row.
3. **Optimistic concurrency via `version`** — `updateMany({ where: { id, version: n } })`, assert `count === 1`, else 409. Two tabs completing the same quest: one wins, one gets a clean conflict.
4. **Postgres CHECK constraints** (K) — impossible states unrepresentable at rest.

There is deliberately **no DB artifact for availability at all**. That's the whole point.

---

# M. XP / Leveling / Skill Mastery

## An append-only XP ledger with materialized projections and reconciliation

**Precise framing, because how this gets described matters.** This is **not an event-sourced application**, and it should never be called one. There is no event store, no replay, no aggregates, and application state is not rebuilt from a log. Ordinary mutable CRUD covers characters, campaigns, quests, and quest progress.

What is actually true, and narrower: **progression specifically is append-only.**

| Piece | Role |
|---|---|
| `XpEntry` rows | **Immutable, append-only.** The authoritative record of every award. Corrections are new negative rows, never edits. |
| `Character.totalXp` / `.level`, `SkillMastery.xp` / `.rank` | **Materialized projections**, written in the same transaction as the ledger rows. |
| `auditCharacter()` | **Reconciliation** — proves the projections still equal the ledger. |

"Append-only ledger with materialized projections and a reconciliation check" is both more accurate *and* more credible than "event-sourced" — and a reviewer who knows the difference will notice which one you claimed.

The ledger is the authority; the projection is an index. A mutable `xp Int` on its own loses the *why*, can't be audited, can't be corrected without overwriting history, and makes idempotency an application-level race rather than a database guarantee.

**The `target` discriminator keeps the audit clean.** Completing a 120 XP quest training 2 skills writes **three rows**: `CHARACTER/120`, `SKILL/60`, `SKILL/60`. Then:
```
Character.totalXp      === SUM(amount) WHERE target = 'CHARACTER'
SkillMastery(C,S).xp   === SUM(amount) WHERE skillId = S
```
Both exactly checkable. A single row counting toward both totals would make character XP unverifiable — that's the trap.

## Idempotency — by unique constraint, never by an application read

An "have we already done this?" read is a TOCTOU race; two concurrent requests both read "no" and both insert.

```ts
// src/domain/xp/keys.ts — pure
questCompletionKeys(questProgressId, skillIds) => ({
  character: `qc:${questProgressId}:char`,
  skills: skillIds.map(id => ({ skillId: id, key: `qc:${questProgressId}:skill:${id}` })),
})
```
Keying on `questProgressId` (not `questId`) means a future un-complete/re-complete legitimately re-awards, while a double-submit of *the same* completion cannot.

On replay: catch the unique violation, read current state, return the same patch with `idempotent: true`. **Deliberately not `skipDuplicates: true`** — that would silently write a partial set if the key set ever changed. Fail loudly, handle the replay explicitly.

## Level curve: `xpToNext(n) = round(100 · n^1.5 / 10) · 10`, `MAX_LEVEL = 50`

- Level 2 at 100 XP (≈ one quest) — **the first level-up must land in the first session** or the loop never hooks.
- Level 10 at ~5,700 XP (≈ 45 quests) — a completed small campaign lands you around level 8–12.
- Level 50 at ~380k XP — a real long-term horizon.
- **Why not linear:** a constant XP-per-level curve *is* a progress bar, and a progress bar is the single most "productivity app" element you could ship. Growth is what makes it feel like an RPG.
- **Why not exponential:** levels 20+ become unreachable and the number stops meaning anything. Polynomial at 1.5 is the classic JRPG shape.
- **Precomputed cumulative array + binary search** — 50 integers built at module load, `O(log 50)`, and trivially property-testable (`levelFromXp(CUM[n]).level === n ∀n`).

## XP values come from a rubric, not from the LLM

```ts
export const XP_BY_DIFFICULTY = { TRIVIAL: 25, EASY: 60, STANDARD: 120, HARD: 250, BOSS: 600 };
export const CHAIN_COMPLETION_BONUS = 150;
export const REGION_COMPLETION_BONUS = 500;
```
The LLM emits `difficulty: 'HARD'`. The engine emits `250`. **The generation schema contains no number that affects progression** — the constraint made structural, not procedural.

## Skill mastery

Five fixed tiers at `[0, 300, 900, 2000, 4500]` → `NOVICE → MASTER`. Deliberately coarser than character level: mastery should be a *statement about you* ("Adept of Async Python"), not a meter. Five ranks means each rank-up earns a screen shake; fifty would be noise.

## The audit function — a feature, not a chore

```ts
auditCharacter(characterId): Promise<LedgerAudit>   // ledger vs projection drift
```
Called from an `afterEach` in every integration scenario, an `/api/admin/audit` route, and a CI job against the seeded DB. If the projection ever drifts you find out in CI, not from a user with the wrong level. **Screenshot this in the README** — it's the clearest possible proof the "deterministic engine" claim is real.

---

# N. Skill-Tree / Prerequisite Graph

**Two graphs, kept separate** (conflating them is the common mistake): the **quest prereq DAG** (~40–200 nodes, drives what you can do next) and the **skill DAG** (~10–30 nodes, drives mastery and identity). Connected by `QuestSkill`, but different topologies and different visual treatments.

## Storage: adjacency table + group metadata. Not closure, not JSON.

- **Not a closure table** — it buys O(1) ancestor queries for O(n·depth) maintenance writes and real complexity. The whole campaign graph is ≤200 nodes / ≤400 edges and is fetched wholesale for the map view *anyway*. Paying maintenance cost for a speedup you'll never measure is over-engineering, which is this project's primary failure mode.
- **Not JSON** — a `prereq: Json` blob can't be foreign-keyed (delete a quest → dangling refs), can't index the reverse query, can't be DB-validated. The reverse index `@@index([requiresQuestId])` is what powers "completing this unlocks 3 quests" in the celebration overlay.

## AND / OR / k-of-n via `requireCount`

```
satisfied(q) ⟺ ∀ groups g: |{e ∈ g.edges : e.requires ∈ completed}| ≥ g.requireCount
```
- **AND** = one group, `requireCount = edges.length`
- **OR** = one group, `requireCount = 1`
- **k-of-n** = `requireCount = k` ("clear any 2 of the 4 trials" — a genuinely good RPG pattern)
- **AND-of-ORs** = multiple groups (implicit AND across them) → covers "(A or B) and C"
- Zero groups ⇒ `AVAILABLE`. Root quests need no special case.

**Explicitly rejected: arbitrary boolean expression trees.** An LLM authors nested AND/OR/NOT badly; you can't render a NOT on a map a player understands; you can't write a comprehensible "why is this locked" for a nested expression; and you'll never need it. **This is a conscious expressiveness ceiling — document it in the README as a decision, not an oversight.**

## Cycle prevention: topological rank as a structural invariant

Every `Quest` carries `topoRank`, assigned once at ingest by Kahn's algorithm. **Invariant: for every edge, `requires.topoRank < quest.topoRank`.** Checked in the pure ingest validator; post-MVP a Postgres trigger makes it a single cheap comparison rather than a recursive CTE.

```ts
findCycle(nodes, edges): string[] | null   // returns the ACTUAL cycle path, not a boolean
topoRank(nodes, edges): Map<string, number>
```
`findCycle` returning the path feeds the deterministic repair step (drop the back-edge) and produces a useful diagnostic. All graph writes go through the validated ingest path — there is no other writer, so no other place a cycle can enter.

## Evaluation: one query, then pure in-memory

Two round trips (~300 rows): the campaign with nested includes, plus the character's progress rows. Then `evaluateAll(quests, ctx)` is **O(E)** — one pass over ≤400 edges, microseconds.

**Incremental re-evaluation after a completion:** don't re-evaluate everything. Completing `X` can only affect quests transitively depending on `X` — use the reverse index, re-evaluate the direct dependents, and diff:
```ts
diffAvailability(before, after): Array<{ questId, availability }>
```
**That diff is exactly the `patch.quests` array on the wire.**

## Layout: computed once at ingest, stored as integer tile coordinates

**Stored, never runtime force-directed.** Reasons: (1) a skill tree that re-flows when you complete a node feels broken — players build spatial memory; (2) force-directed layouts are seed/iteration dependent, and two page loads producing different trees is a bug you'll chase for a week; (3) Phaser needs tile-aligned integers, physics gives you `143.7291`; (4) stored coords can be hand-nudged later; (5) it runs once, offline, in a pure function.

Store `gridX/gridY` in **tile units**, not pixels — the renderer multiplies by tile size, so changing tile size later doesn't invalidate the database.

**Algorithm — Sugiyama-lite, three deterministic passes:** (1) layer = longest-path depth (`topoRank`) → `gridY`; (2) ordering = barycenter heuristic, **exactly two fixed iterations** (bounded is deterministic; until-convergence is not), ties broken by the node's stable `key`; (3) center each layer, snap to grid, one collision-resolution sweep pushing right. The stable `key` tie-break is *why* the LLM must author stable slugs.

Test assertions: same input → byte-identical output; no coordinate collisions; every edge points to a strictly greater `gridY`.

---

# O. AI Campaign Generation

## Pipeline

```
goal text
 → [generator]         Llm | Template | Fixture   (same output type)
 → [gate 1 syntactic]  Zod safeParse, .strict()
 → [gate 2 referential] keys resolve, no dupes, bounds
 → [gate 3 structural] acyclic, topo-rankable, one boss/region, reachable root
 → [gate 4 quality]    objective specificity, title diversity, text safety
 → [deterministic repair]  bounded, recorded as diagnostics
 → [ingestCampaign]    PURE: assigns XP, topoRank, layout, region gating  ← ENGINE TAKES OVER
 → [persistCampaign]   one Prisma transaction, zero game-rule conditionals
```

Gates 2–4 and `ingestCampaign` are pure functions in `src/domain/campaign/` — testable with zero infrastructure.

## The structured-output contract

```ts
const Key = z.string().regex(/^[a-z0-9][a-z0-9-]{2,47}$/);   // stable slug, used for edges AND layout tie-breaks

const GeneratedQuest = z.object({
  key: Key,
  title: z.string().min(4).max(60),
  flavorText: z.string().min(15).max(240),     // in-world framing, the Guild's voice
  objective: z.string().min(15).max(300),      // the real-world action
  acceptanceCriteria: z.array(z.string().min(5).max(140)).min(1).max(5),
  difficulty: z.enum(['TRIVIAL','EASY','STANDARD','HARD','BOSS']),
  kind: z.enum(['STANDARD','BOSS']),
  estimatedMinutes: z.number().int().min(5).max(480),   // DISPLAY ONLY
  skillKeys: z.array(Key).min(1).max(3),
  requires: z.array(Key).max(4).default([]),            // AND group
  requiresAnyOf: z.array(Key).max(4).default([]),       // OR group
}).strict();

export const GeneratedCampaignSchema = z.object({
  title: z.string().min(4).max(80),
  premise: z.string().min(40).max(600),
  goalRestatement: z.string().min(10).max(200),
  skills: z.array(GeneratedSkill).min(3).max(12),
  regions: z.array(GeneratedRegion).min(2).max(5),   // region: biome enum + 1-3 chains of 2-8 quests
}).strict();
```

**Three load-bearing properties:**
1. **No progression numbers.** No `xpReward`, no `requiredLevel`, no `unlockThreshold`. The only number is cosmetic. It is **type-impossible** for the LLM to influence XP, levels, or unlocks.
2. **`biome` is a closed enum.** The LLM cannot invent "Crystalline Nebula Wastes" for which no tileset exists. Closed enums on anything that resolves to art is the primary structural defense against visual incoherence.
3. **`.strict()` everywhere** — unknown keys fail validation rather than being silently dropped.

Bounds cap scope at 5 × 3 × 8 = **120 quests hard ceiling**.

## Validation, repair, rejection

- **Gate 2 referential** — all keys resolve; no dupes; a quest may only require quests in the same or an earlier region (declaration order), which prevents most cycles by construction.
- **Gate 3 structural** — `findCycle` null; exactly one `BOSS` per region, last, requiring each chain's terminal quest; **at least one quest in region 1 has zero prereqs** (an unstartable campaign is a real LLM failure mode).
- **Gate 4 quality — the one that separates a product from a demo.** Reject if any objective has <6 distinct words or is a prefix-variant of another; reject if mean pairwise trigram similarity of titles is too high (catches "Python Basics 1/2/3"); reject if acceptance criteria merely restate the objective (>0.8 similarity); reject control chars, URLs, and instruction-like text (`ignore previous`, `system:`) — **the goal string is user input that reaches a prompt.**

**Repair — deterministic first, bounded LLM second.** Deterministic (no network): drop the back-edge `findCycle` identified; drop unresolvable skill keys (keeping ≥1); rename duplicate keys; truncate at word boundaries; synthesize a missing boss from a template; root an orphan. LLM repair: **exactly one retry**, only when deterministic repair can't yield a valid campaign, message containing only the Zod issue paths. A repair loop is how you burn $40 and five minutes on one request.

**Diagnostics are surfaced, not swallowed:** *"The Guild scribes corrected two conflicting decrees."* Silently mutating AI output is how you lose trust in your own system.

## Where the engine takes over — `ingestCampaign` (pure)

Assigns: XP from the rubric · `topoRank` via Kahn · `gridX/gridY` via `layoutDag` · `biome → mapKey` · **and the region unlock rule** — region *n+1* is gated on region *n*'s boss being `COMPLETED`, expressed as an ordinary prereq group on region *n+1*'s first quest. The LLM never expresses region gating; the engine imposes a uniform, testable rule.

`persistCampaign` is then ~60 lines of Prisma in one transaction, resolving keys→ids in two passes, with **zero conditionals about game rules**. If you find yourself writing `if (quest.difficulty === …)` in persistence, the boundary has leaked.

## Working without an LLM

```ts
export interface CampaignGenerator {
  readonly source: CampaignSource;
  generate(input: GoalInput, signal: AbortSignal): AsyncIterable<GenerationFrame>;
}
```
Three implementations, all emitting the **same shape** through the **same four gates and the same `ingestCampaign`**. There is not one `if (aiEnabled)` branch downstream of the interface.

- **`TemplateCampaignGenerator`** — **the production default, including on the public portfolio deployment.** 8 hand-authored archetypes (programming language, instrument, fitness, write a book, ship a side project, certification, spoken language, build a habit) chosen by a deterministic keyword classifier **over the visitor's actual goal text**, with a generic "Personal Quest" fallback. The archetype's region titles, quest titles, flavor text, and skill names **interpolate the goal's extracted subject**, so someone typing *"I want to learn bass guitar"* gets a campaign about bass guitar — a real, goal-specific response. This is the product when no API key is configured, **not a degraded stub**, and it must be good enough to stand on its own.
- **`FixtureCampaignGenerator`** — reads `prisma/fixtures/campaigns/*.json`. **Seed and E2E only. Never the production default** — it returns the same campaign regardless of what the visitor typed, which reads as a fake demo and undermines the whole product claim.
- **`LlmCampaignGenerator`** — **optional**, enabled by configuring an API key and setting `CAMPAIGN_GENERATOR=llm`. Strictly an upgrade over the template path, never a dependency of it.

Selected by `CAMPAIGN_GENERATOR` env (**default `template`** when unset), **plus automatic fallback**: LLM timeout (20s), error, or total gate failure → template, `source: TEMPLATE`, surfaced in-world (*"The Oracle is resting. The Guild archivist drafted your campaign from the old records."*). Never a stack trace, never an error toast.

**A consequence worth stating plainly:** because template quality *is* the public product quality, the 8 archetypes and the subject-extraction classifier get real authoring effort in Phase 6 — they are not a stub to be rushed. The quality gates in §5.3 apply to template output too.

## Streaming request, no queue — the argument

**Recommendation: an SSE Route Handler. Do not add Redis/BullMQ.**

1. **The problem a queue solves isn't present.** BullMQ exists for work that must survive the request, be retried, be cross-process rate-limited, or fanned out. This is one call, 10–40s, ~5/user/day. No throughput problem, no retry storm.
2. **A queue costs a week here** — Redis instance, second Railway service, shared Prisma in two deploy targets, a job-status endpoint *anyway*, job-state UI, orphan cleanup — to make a 30-second request feel *worse*.
3. **Streaming turns the wait into a game beat.** Frames drive the Guild Master's quill, unfurling parchment, region names typing out. That's **content**. A queue gives you a spinner and a polling loop. This is precisely the game-vs-productivity-app difference, available for free.
4. **Durability is 90% solved in ~40 lines.** The `CampaignGeneration` row is created *before* the model call. The stream body keeps executing server-side on client disconnect. A reconnecting client polls `GET /api/campaigns/generation/:id`. The only real gap — server restart mid-generation — is handled by a startup sweep marking stale `PENDING` rows `FAILED`. Honest cost: one edge case.
5. **It's the better portfolio story.** AgentOps already demonstrates queues; repeating them adds nothing. A streaming pipeline with a four-gate validator and deterministic repair is a *different* skill.

Rate limiting: `COUNT(*) WHERE userId = ? AND createdAt > now() - interval '1 day'`. One indexed query. Redis is not required to count to five.

---

# P. Deterministic vs AI-Assisted

| System | Owner |
|---|---|
| Campaign narrative, titles, flavor text | **AI** (or template) |
| Goal decomposition into regions/chains/quests | **AI** (or template) |
| Objectives & acceptance criteria | **AI** (or template) |
| Difficulty *label* | **AI** (constrained enum) |
| Biome *selection* | **AI** (closed enum only) |
| Declared prereq relationships | **AI proposes → engine validates/repairs** |
| **XP values** | **ENGINE** — rubric only |
| **Level curve & current level** | **ENGINE** |
| **Skill mastery XP & ranks** | **ENGINE** |
| **Availability / LOCKED / unmet reasons** | **ENGINE** |
| **Quest state transitions & guards** | **ENGINE** |
| **Region unlock rule** | **ENGINE** — uniform, LLM never expresses it |
| **topoRank & acyclicity** | **ENGINE** |
| **Skill-tree layout coordinates** | **ENGINE** |
| **Idempotency & concurrency** | **ENGINE + Postgres constraints** |
| **Rewards / trophies** | **ENGINE** |

The boundary is enforced **by the type system**, not by discipline: the generation schema physically cannot express a progression number.

---

# Q. Asset Strategy

| Asset | Source | Rule |
|---|---|---|
| Tilesets | **Ninja Adventure Asset Pack (CC0)** — one family, everything (D-002) | Exteriors + interiors + props from the same pack. `public/game/` (committable: CC0); `public/game/vendor/` stays gitignored for any future restricted asset (D-005) |
| Character sprites | Same pack | **16×16**, 4 directions, animations + facesets as shipped (D-001) |
| NPCs & props | Same family | |
| **UI frames** | Same family's UI set | 9-slice panels, buttons, bars — **never Tailwind cards** |
| Icons | Same family | **Zero Lucide, zero emoji in the game frame** |
| **Anything the family lacks** | Same compatible series (passes every §F compatibility axis) → else redesign → else cut | **Never a hand-drawn requirement.** Same creator alone is *not* sufficient. No phase's acceptance criteria may depend on custom art |
| Bitmap font | Free pixel font (OFL/CC0 8px face), converted | `.xml` + `.png`, used in-canvas |
| Webfont | Same face as WOFF2 | React overlays, integer sizes, `font-smoothing: none` |
| Particles | Generated in code from `palette.ts` | No stock particle images — sidesteps licensing entirely |
| Audio | Optional, Phase 8 | One **CC0** SFX pack, or nothing at all |
| CI/E2E placeholders | **CC0 / unambiguously redistributable** | So the pipeline never depends on restricted files |

**Licensing is part of the asset strategy, not an afterthought.** Every row above needs verified, per-channel answers — public repo? public archives/releases? deployed finished game? — *before* the file is committed. See §F for the channel table, the Phase 0 gate, and the required `docs/art-direction.md` fields. A pack whose license forbids raw redistribution is usable **only if** its license permits finished-product distribution; it then stays out of git and every public archive, with CI running on placeholders. License terms control in every case.

**Packing:** one texture atlas (`atlas.png` + `atlas.json`) for all characters and props — one draw-call batch, one request. Tilesets stay separate since Tiled references them by file.

**How coherence is maintained, concretely:**
1. `docs/art-direction.md` names the family, its license and redistribution terms, its attribution string, and its conventions. Every new asset is checked against it.
2. `src/game/palette.ts` is the single color source. A CI lint rule greps `src/**/*.{ts,tsx,css}` for raw hex literals outside `palette.ts` and fails the build.
3. Closed enums (`Biome`, `spriteKey`, `TrophyKind`) mean generated content can never request art that doesn't exist.
4. The visual-regression E2E test (S, Layer 4) catches accidental scaling or smoothing regressions, within a documented tolerance.
5. A PR checklist item: *"Does every new asset come from the approved family, and is its license recorded?"*

---

# R. Repository Structure

```
C:\questcraft\
├─ .github/workflows/ci.yml
├─ docs/{architecture,art-direction,game-design,deployment,portfolio}.md
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/                    # hand-edited for CHECK constraints
│  ├─ seed.ts
│  └─ fixtures/campaigns/*.json      # E2E + demo deploy
├─ public/game/
│  ├─ atlas.png  atlas.json
│  ├─ maps/hub.tmj
│  ├─ tilesets/*.png                 # ONE pack
│  └─ fonts/questcraft.{xml,png}
├─ src/
│  ├─ app/
│  │  ├─ (marketing)/page.tsx
│  │  ├─ (app)/{play,forge,awaken,settings}/page.tsx
│  │  └─ api/{campaigns,quests,health}/...
│  ├─ components/
│  │  ├─ ui/                         # shadcn primitives (auth/settings only)
│  │  ├─ pixel/                      # 9-slice panel, pixel button, XP bar, dialogue box
│  │  └─ overlays/                   # QuestBoard, GuildMaster, CharacterSheet, LevelUp
│  ├─ game/                          # Phaser only — no prisma, no server imports
│  │  ├─ GameHost.ts GameCanvas.tsx GameShell.tsx GameEventBridge.tsx
│  │  ├─ config.ts palette.ts
│  │  ├─ bridge/{types,bus,worldStore}.ts
│  │  ├─ scenes/{Boot,Preload,BaseWorld,Hub,SkillTree,UI,Transition}Scene.ts
│  │  ├─ objects/{Player,Interactable,FloatingText}.ts
│  │  └─ systems/{movement,interaction,collision,animations,camera,patchApply}.ts
│  ├─ domain/                        # PURE. The heart. No prisma/phaser/react/next.
│  │  ├─ quests/{stateMachine,availability,view,rubric}.ts
│  │  ├─ graph/{dag,topo,layout}.ts
│  │  ├─ xp/{curve,mastery,keys,audit}.ts
│  │  ├─ campaign/{schema,validate,quality,repair,ingest}.ts
│  │  ├─ world/{snapshot.types,patch}.ts
│  │  └─ result.ts
│  ├─ server/                        # 'server-only'
│  │  ├─ db.ts auth.ts snapshot.ts
│  │  ├─ services/{quest,campaign,character,trophy,audit}Service.ts
│  │  ├─ persist/persistCampaign.ts
│  │  └─ actions/{quests,campaigns,character}.ts
│  ├─ ai/
│  │  ├─ generator.ts {llm,template,fixture}.ts prompt.ts
│  │  └─ templates/*.ts
│  └─ lib/{env,idempotency,sse,utils}.ts
├─ tests/e2e/                        # Playwright
└─ eslint.config.mjs                 # domain-purity zone rules
```

Colocated `*.test.ts` next to each module (your AgentOps convention); E2E separate.

---

# S. Testing Strategy

## Layer 1 — Pure game rules (`src/domain`) · Vitest node, **zero mocks** · the majority of all tests

- **State machine**: table-driven over the **full cross product** of `QuestState × QuestEvent × guard combinations`, every cell asserted including every illegal one with its exact error code. ~60 cases, one table literal.
- **Availability**: empty prereqs; AND satisfied/partial; OR 1-of-3; k-of-n at k−1/k/k+1; AND-of-ORs; and the **contents and ordering of the unmet list**.
- **XP curve** — property tests (`fast-check`): `levelFromXp(CUM[n]).level === n ∀n`; `levelFromXp(CUM[n] − 1).level === n − 1` (**the off-by-one that always bites**); monotonicity; clamp at `MAX_LEVEL`; `progress ∈ [0,1)`.
- **Graph**: `findCycle` returns the actual cycle for hand-built cyclic graphs, null for DAGs; `topoRank` respects every edge; `layoutDag` run twice is deep-equal, has no coordinate collisions, every edge strictly downward.
- **Campaign validation/repair**: one good fixture + ~20 hand-crafted bad ones (cycle, dangling key, dupes, no root, two bosses, no boss, 400 quests, empty region, prompt injection, near-identical titles) — each asserting a specific diagnostic code or rejection.
- **`ingestCampaign`**: snapshot-test the `CampaignWriteModel` — locks the XP rubric, topo ranks, layout, and region gating in **one assertion**.
- **`applyWorldPatch`**: idempotent (apply twice → same state).

**Coverage gate: 95%+ on `src/domain` specifically**, enforced per-directory in CI. Global coverage targets are noise; a directory target on the pure core is meaningful.

## Layer 2 — Phaser logic · Vitest node + one jsdom file

**Do not test rendering.** Test the logic extracted out of the scenes:
- `resolveMovement` — diagonal normalization, facing hysteresis, all 16 input combinations
- `pickNearest` — nearest wins, radius exclusion, deterministic tie-break, empty set
- Bus — subscribe/unsubscribe/once, no leak after `clear()`, a throwing handler doesn't break others
- **`GameHost` under simulated StrictMode** — inject a fake game factory, `acquire → release → acquire` in one tick, assert the factory was called **exactly once** and no destroy fired; then `release` + flush timers → exactly one destroy. *This is the test that protects the trickiest code in the project.*
- One jsdom smoke test: a real double-mount leaves exactly one `<canvas>`.

## Layer 3 — API / services · Vitest against **real Postgres** (Docker locally, CI service container)

No mocked Prisma — mocking the DB is how you ship a broken transaction.
- **Happy path** — accept → complete → assert `QuestProgress`, 3 `XpEntry` rows, `totalXp`/`level`, `SkillMastery`, and the returned patch.
- **Idempotency** — complete twice sequentially → one set of ledger rows, second returns `idempotent: true`.
- **Concurrency** — `Promise.allSettled` of two identical completions → awarded exactly once. Plus two *different* quests concurrently → both succeed, totals correct (catches lost-update on the projection).
- **Prereq enforcement** — completing a LOCKED quest → `E_LOCKED`/409, **no ledger rows written**.
- **Optimistic concurrency** — two updates at the same `version` → one 409.
- **Serializable retry** — force a `40001` and assert the bounded retry recovers.
- **Ledger audit invariant** — `auditCharacter()` returns `consistent: true` in an `afterEach` after *every* scenario above.
- **Authorization** — user A cannot read or mutate user B's anything, for every route and action.
- **Generation** — the SSE route with the fixture generator, asserting frame order and persistence; plus a forced failure asserting template fallback and a `FAILED` row.

## Layer 4 — E2E · Playwright

Canvas is opaque to Playwright, so expose a narrow test API **gated on `NEXT_PUBLIC_E2E`** (tree-shaken from production):
```ts
window.__questcraft = { ready, teleport(x,y), interact(id), getState() }
```
Scenarios: signup → hub, exactly one canvas · forge a campaign (fixture) and see streaming frames · interact with the board and accept · complete and assert XP bar + level-up overlay + newly-READY quest · clear the boss and assert the region-unlock FX · **double-click Complete → XP increased exactly once** · reload → spawns at the persisted position · **visual regression** (below).

### Visual regression — controlled environment, then the smallest tolerance that is actually stable

Keep the test; **do not assume `maxDiffPixels: 0` is achievable.** WebGL output can vary harmlessly across GPU/driver/ANGLE backends and headless-Chromium versions, and a flaky screenshot test gets disabled within a week — which is worse than a slightly tolerant one.

**Step 1 — remove every source of variance we control:**
- Pin the Playwright container image and browser version; run this suite **only** in that image (a `@visual` tag, skipped on other runners and locally by default).
- Fixed viewport, fixed integer zoom, camera teleported to a known tile, `physics.pause()`, all tweens and particle emitters stopped, animations forced to frame 0, and an `await gameHost.settled()` barrier before the shot.
- Fixture campaign, fixture character, frozen clock — no time-varying text on screen.
- Screenshot the **canvas element only**, not the page.

**Step 2 — measure, then set the threshold empirically.** Run the pinned suite ~20× and record the actual diff distribution. Then:
- If it is genuinely 0 across all runs → **assert `maxDiffPixels: 0`** and say so in `docs/architecture.md`.
- If there is small non-deterministic variance → set `maxDiffPixels` just above the observed ceiling (and/or a low `threshold`), and **document in `tests/e2e/visual.spec.ts` the measured distribution, the chosen number, and why.** An undocumented magic tolerance is how these tests rot.
- Consider a WebGL-independent supplement that *is* deterministic: assert the canvas's `width`/`height` attributes are exactly 320×180 and its CSS size is an exact integer multiple. That catches an accidental `Scale.FIT` regression with **zero** flake risk, and is the real guarantee the pixel-perfect contract needs.

The goal is a test that fails when rendering actually regresses and never otherwise.

## CI pipeline
`typecheck → lint (incl. domain-purity + no-raw-hex rules) → unit → integration (postgres service) → build → e2e (fixture generator) → domain coverage gate`

---

# T. Deployment

- **Host:** Railway (you already know it). One web service, one Postgres. **No Redis, no worker service.**
- **Image:** multi-stage `node:20-alpine`, non-root runner. Single process (`npm start`).
- **Migrations:** `prisma migrate deploy` as an explicit release step, never baked into the image.
- **Public deployment config:** **`CAMPAIGN_GENERATOR=template`.** A visitor types their own real goal and gets a real, goal-specific campaign — **no API key, no quota, no cold 30-second wait.** `fixture` is seed/E2E only and never the public default. The LLM adapter is enabled by supplying a key and switching the env var.
- **Env:** `DATABASE_URL`, `AUTH_SECRET`, `AUTH_GITHUB_ID/SECRET`, `CAMPAIGN_GENERATOR` (**defaults to `template`**), optional `ANTHROPIC_API_KEY`/`OPENAI_API_KEY`, `NEXT_PUBLIC_E2E`. Validated by a pure `collectEnvErrors(env)` that never logs values — only names. **`collectEnvErrors` rejects `CAMPAIGN_GENERATOR=fixture` when `NODE_ENV=production` and `NEXT_PUBLIC_E2E` is unset** — a guard so the demo generator can't reach the public app by accident.
- **Health:** `/api/health` (liveness), `/api/ready` (DB reachable + migrations applied).
- **Assets:** shipped in the image under `public/game/`. No CDN in MVP. **If the asset license forbids raw redistribution**, the production build obtains the raw files from **private** storage (private repo or private bucket, pulled with a secret) — never from public git, a public release, or a public CI artifact — and only if the license permits distribution as part of the finished game. See §F.

---

# U. Development Phases

Ten phases, each gated on your approval before the next begins (mirroring your FHIRBridge workflow). **Risk-first ordering: the walkable hub lands in Phase 1, before a single line of domain logic** — because the game either exists early or it never exists.

---

### Phase 0 — Foundation & Art Lock
**Objective:** A repo that builds, lints, tests, and deploys an empty page — plus the art contract locked *before* any pixel is placed.
**Features:** none (infrastructure).
**Architecture:** Next 15 + TS strict + Tailwind; ESLint flat config with the **`src/domain` purity zone rule** and the **no-raw-hex rule**; Vitest; Playwright scaffold; CI workflow; Dockerfile; docker-compose Postgres; Railway project.
**Files:** `package.json`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `.github/workflows/ci.yml`, `Dockerfile`, `docker-compose.yml`, `src/lib/env.ts`, `src/game/palette.ts`, `docs/art-direction.md`, `public/game/tilesets/`.
**Tests:** `env.test.ts` (including the `CAMPAIGN_GENERATOR=fixture`-in-production rejection); a CI smoke that the purity and hex rules actually fail on a violation.
**Acceptance:** `npm run typecheck && lint && test && build` all green in CI. `palette.ts` has every role filled. **The asset-license gate is closed:** the chosen family is acquired, its license read, and `docs/art-direction.md` records pack · creator · source · license · **whether raw redistribution is permitted** · attribution string · where attribution is displayed — with `CREDITS.md` created. Every admitted pack passes every §F compatibility axis (recorded). If redistribution is prohibited, the assets are `.gitignore`d, kept out of every public archive/release/CI artifact, the local setup step is documented, and **CC0 placeholders are committed so CI is never blocked.** License terms control in every case.
**Non-goals:** no Prisma schema, no Phaser, no auth, no pages beyond a placeholder. **No hand-drawn art — not in this phase or any later one.**

---

### Phase 1 — Walkable Hub *(the risk-first phase)*
**Objective:** **Walk a pixel character around Guild Town at a crisp integer scale.** No backend, no React state, no domain logic.
**Features:** hub tilemap, player sprite, 8-dir movement, collisions, camera follow, ambient life.
**Architecture:** `GameHost` refcount + deferred teardown; `createGameConfig` with the `Scale.NONE` contract; `ResizeObserver` integer zoom; `BootScene`/`PreloadScene`/`BaseWorldScene`/`HubScene`; Tiled `.tmj` with the enforced layer contract; object-layer colliders; pure `resolveMovement`; data-table animations.
**Files:** `src/game/{GameHost.ts,GameCanvas.tsx,GameShell.tsx,config.ts}`, `src/game/scenes/*`, `src/game/systems/{movement,collision,animations,camera}.ts`, `src/game/objects/Player.ts`, `public/game/maps/hub.tmj`, `src/app/(app)/play/page.tsx`.
**Tests:** `resolveMovement.test.ts` (16 input combos + diagonal normalization + facing hysteresis); **`GameHost.test.ts` StrictMode simulation** (exactly one construct, exactly one destroy); jsdom double-mount → one `<canvas>`.
**Acceptance:** You can walk around Guild Town with WASD/arrows. Walls block. Camera follows without shimmer. **Resizing the window snaps between integer zooms with zero blur at every size.** The fountain animates and an NPC patrols. Dev StrictMode produces exactly one canvas.
**Non-goals:** no interactables yet, no HUD, no database, no auth, no React state.
**🚩 Hard checkpoint:** *if this isn't working by the end of Phase 1, the art scope is wrong and must be cut before any systems work.*

---

### Phase 2 — The Deterministic Engine (pure, headless)
**Objective:** Every game rule, fully implemented and tested, with no database, browser, or network.
**Features:** none visible — this is the heart.
**Architecture:** quest state machine; availability evaluation with unmet reasons; prereq groups with AND/OR/k-of-n; DAG cycle detection + Kahn topo rank; deterministic Sugiyama-lite layout; XP curve + mastery ranks; XP rubric; idempotency key derivation; `WorldSnapshot`/`WorldPatch` types + `applyWorldPatch`.
**Files:** all of `src/domain/**`.
**Tests:** Layer 1 in full — the transition cross product, availability matrix, `fast-check` curve properties, graph determinism, patch idempotency.
**Acceptance:** **95%+ coverage on `src/domain`.** Every illegal transition asserted with its error code. `layoutDag` run twice is byte-identical. `levelFromXp(CUM[n] − 1).level === n − 1` passes. Zero imports of prisma/phaser/react/next in `src/domain` (CI-enforced).
**Non-goals:** no Prisma, no UI, no AI, no persistence.

---

### Phase 3 — Persistence, Auth & Character
**Objective:** Real users, real characters, a real campaign in the database, loaded into a real `WorldSnapshot`.
**Features:** signup/login, character creation, persistent hub position.
**Architecture:** full `schema.prisma`; hand-edited CHECK constraints; Auth.js v5 (GitHub + credentials); `ownedCharacterWhere` authorization fragment; `buildWorldSnapshot`; seed script loading a fixture campaign; `characterService`.
**Files:** `prisma/{schema.prisma,seed.ts,fixtures/campaigns/python-path.json}`, `src/server/{db,auth,snapshot}.ts`, `src/server/services/characterService.ts`, `src/app/(app)/awaken/page.tsx`, `src/app/login/page.tsx`.
**Tests:** integration — snapshot shape from a seeded campaign; CHECK constraints reject impossible rows; cross-user authorization denied on every path; hub position round-trips.
**Acceptance:** Sign up → create a character → `/play` renders the hub with a seeded campaign in the snapshot. Illegal rows are rejected by Postgres, not just by TypeScript.
**Non-goals:** no AI generation, no quest mutation yet, no bridge.

---

### Phase 4 — The Bridge & Quest Log (read-only)
**Objective:** Walk to the Quest Board, press `E`, and see your real campaign in a pixel overlay.
**Features:** 5 interactables, `[E]` prompts, Quest Log, Character Sheet, Region Map — all read-only.
**Architecture:** `gameEvents`/`gameCommands` typed buses; `worldStore` vanilla Zustand; `GameEventBridge`; `InteractionSystem` + pure `pickNearest`; `UIScene` HUD (XP bar, level pip); **keyboard-disable on modal open**; `components/pixel/*` 9-slice panels.
**Files:** `src/game/bridge/*`, `src/game/GameEventBridge.tsx`, `src/game/systems/interaction.ts`, `src/game/scenes/UIScene.ts`, `src/components/{pixel,overlays}/*`.
**Tests:** `pickNearest` (nearest, radius, deterministic tie-break, empty); bus subscribe/unsubscribe/once/no-leak/throwing-handler; overlay render tests; E2E — teleport → interact → overlay opens → close → movement resumes.
**Acceptance:** All five interactables show an in-world `[E]` prompt and open the right overlay. **Typing in a textarea does not walk the character.** Locked quests render `SEALED` with a readable reason. The HUD is drawn by `UIScene`, not the DOM.
**Non-goals:** no mutations, no XP, no skill tree scene, no generation.

---

### Phase 5 — The Quest Loop *(the core payoff)*
**Objective:** Accept and complete a quest, gain XP, level up, unlock the next quest — with real game feedback.
**Features:** accept, track, abandon, complete (with criteria checklist); XP gain; level-up; mastery rank-up; newly-available pings.
**Architecture:** `questService.completeQuest` in one **Serializable** transaction with bounded `40001` retry; ledger writes + projection updates; availability diff → `patch.quests`; server actions returning `ActionResult<WorldPatch>`; `patchApply` FX switchboard in `HubScene`/`UIScene`; `auditCharacter`.
**Files:** `src/server/services/{questService,auditService}.ts`, `src/server/actions/quests.ts`, `src/game/systems/patchApply.ts`, `src/game/objects/FloatingText.ts`, `src/components/overlays/LevelUpOverlay.tsx`.
**Tests:** the entire Layer 3 suite — happy path, idempotency, concurrency (both same-quest and different-quest), prereq enforcement, optimistic concurrency, serializable retry, **ledger audit in `afterEach`**; E2E double-click → XP once.
**Acceptance:** Completing a quest floats `+120 XP` off the sprite, fills the bar, and rank-ups shake the screen — all **before** the modal closes. Level-up takes over the screen for ~2s. **Double-submitting awards XP exactly once and plays no FX.** `auditCharacter` is consistent after every test scenario.
**Non-goals:** no boss/region unlock FX yet, no generation, no trophies.

---

### Phase 6 — Campaign Generation
**Objective:** Speak to the Guild Master, state a real goal, and watch a campaign be forged.
**Features:** goal input, streaming generation, **8 authored templates (the production default)**, optional LLM adapter, fallback, quota, one-active-campaign enforcement.
**Architecture:** `CampaignGenerator` interface + 3 impls; subject-extraction keyword classifier; Zod schema; four validation gates; deterministic repair with diagnostics; `ingestCampaign` (pure); `persistCampaign` (one transaction); SSE Route Handler; `CampaignGeneration` durability row + stale sweep; in-world generation scene; **`INV-CAMPAIGN-1..3` — partial unique index + `E_CAMPAIGN_ACTIVE` service guard + Guild Master showing status instead of a form.**
**Files:** `src/domain/campaign/*`, `src/ai/{generator,template,fixture,llm}.ts`, `src/ai/templates/*`, `src/app/api/campaigns/generate/route.ts`, ~~`src/app/(app)/forge/page.tsx`~~ `src/components/forge/*` (D-023), `src/lib/sse.ts`, `prisma/migrations/*` (partial index).
**Tests:** one good + ~20 bad fixtures against the gates; `ingestCampaign` write-model snapshot; repair diagnostics; prompt-injection rejection; **template output passes the same Gate 4 quality checks as LLM output**; **subject extraction across ~15 varied goal strings**; integration — SSE frame order, persistence, forced-failure → template fallback + `FAILED` row; **second generation attempt with an ACTIVE campaign → `E_CAMPAIGN_ACTIVE`, no generator invoked, no quota consumed**; **the partial unique index rejects a second ACTIVE row written directly**; E2E forge flow.
**Acceptance:** With **no API key at all** (`CAMPAIGN_GENERATOR=template`), typing *"I want to learn bass guitar"* produces a playable campaign **about bass guitar** in <5s with **no spinner anywhere** — this is the public product, so it must stand on its own. With a key, the LLM path produces a richer campaign in <40s and a cyclic output is repaired with the diagnostic surfaced in-world. A character with an ACTIVE campaign cannot start another, at the DB *and* service *and* UI layer.
**Non-goals:** no prompt-quality tuning marathon for the LLM path (that's Phase 9), **no campaign switching / replacement / archive UX**, no multi-campaign.

---

### Phase 7 — Skill Tree, Boss Trials & Region Unlocks
**Objective:** The three moments that make it feel like an RPG rather than a list.
**Features:** `SkillTreeScene` star map; Workshop boss trials; region portal unlock sequence.
**Architecture:** `SkillTreeScene` rendering stored `gridX/gridY` with constellation lines and integer-step pan/zoom; `TransitionScene` wipes; boss-quest presentation; portal collider destruction + seal tween + particles + `camera:focus` on `regionsUnlocked`.
**Files:** `src/game/scenes/{SkillTreeScene,TransitionScene}.ts`, `src/components/overlays/BossTrialOverlay.tsx`, `src/game/objects/Interactable.ts` (portal states).
**Tests:** layout determinism against the seeded campaign; integration — boss completion emits `regionsUnlocked` and satisfies the next region's gate; E2E — clear boss → portal unlock FX → previously-sealed quests become READY.
**Acceptance:** The Academy door transitions to a star map where completed nodes are lit, available ones pulse, locked ones are dim — and **it looks identical on every reload**. Clearing a boss cracks the portal open with a camera pan and particles.
**Non-goals:** no playable region maps (portals open the Region Map board), no skill-rank prereq gates.

---

### Phase 8 — Game Feel & Trophy Case
**Objective:** Close the gap between "works" and "feels good."
**Features:** Trophy Case (titles, badges, cosmetic sprite/palette unlocks); Character Room; polish pass on every animation; optional audio.
**Architecture:** `Trophy`/`CharacterTrophy`; `trophyService` awarding deterministically on milestones inside the completion transaction; a small FX queue in `UIScene` so celebrations never overlap; interact-prompt bob, button-press feedback, dialogue transitions, particles.
**Files:** `src/server/services/trophyService.ts`, `src/components/overlays/{CharacterSheet,TrophyCase,RewardReveal}.tsx`, `src/game/scenes/UIScene.ts`.
**Tests:** trophy award idempotency; equip/unequip; FX queue ordering (level-up never overlaps rank-up); E2E reward reveal.
**Acceptance:** Every one of your §9 motion items exists and is polished: idle, walk, interact prompt, button feedback, XP popup, quest-complete, level-up, reward reveal, region unlock, particles, dialogue transitions. Nothing overlaps or stutters.
**Non-goals:** no real inventory/equipment/currency, no NPC dialogue trees, no music composition.

---

### Phase 9 — Hardening, CI/CD & Production Release
**Objective:** Ship it, and make the engineering story legible.
**Features:** full E2E suite, visual regression, production deploy, docs.
**Architecture:** `NEXT_PUBLIC_E2E` test API (tree-shaken); pinned-container visual suite with a **measured, documented** tolerance plus the deterministic canvas-dimension assertion; per-directory coverage gate; `/api/health` + `/api/ready`; **Railway deploy with `CAMPAIGN_GENERATOR=template`**; template- and prompt-quality iteration against Gate 4.
**Files:** `tests/e2e/*` (incl. `visual.spec.ts` with the tolerance rationale in comments), `.github/workflows/ci.yml`, `docs/{architecture,art-direction,game-design,deployment,portfolio}.md`, `CREDITS.md`, `README.md`.
**Tests:** all 8 E2E scenarios green; the visual suite run ~20× to establish its tolerance before it is committed as a gate; the ledger-audit CI job against a seeded DB.
**Acceptance:** Full pipeline green. **Public URL playable end-to-end with no API key, responding meaningfully to whatever goal a visitor types** (template generator). README leads with an honest project-status note, describes progression accurately as an append-only ledger with materialized projections (**not** "event-sourced"), shows the reconciliation audit, and documents the deliberate expressiveness ceiling on prereq groups. Asset attribution is displayed in-app and in `CREDITS.md`. `docs/architecture.md` has mermaid diagrams of the state machine, the bridge, and the generation pipeline.
**Security release gate (owner-approved 2026-12, see D-031–D-034 and `docs/SECURITY.md`):** public deployment is blocked until all of these hold:
1. zod is migrated to a patched Zod 4 release (≥ 4.6.6, GHSA-mrhx-c7xc-m3w5), **or** an explicitly reviewed and owner-approved alternative remediation is recorded. The D-033 pre-zod bound is a mitigation, not a fix.
2. Fresh `npm audit --omit=dev` **and** full `npm audit` are run on the release commit, and every finding is patched, or recorded in `docs/SECURITY.md` with reachability and owner sign-off.
3. The deferred advisories are reassessed against the release code: `postcss` nested in `next` (GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q, GHSA-r28c-9q8g-f849, GHSA-fxqj-rqcc-2cmp), and `deepmerge-ts` / `effect` under `@prisma/config` (GHSA-ggr8-5vv4-36mx, GHSA-7589-6fvf-x4pw), including every invalidating condition listed there.
4. On the production deployment itself: an oversized forge body (declared and chunked) gets 413; an oversized Auth.js POST gets 413; an over-64 KB Server Action is refused with no effect; and `/_next/image` does not serve an optimised image.

**Non-goals:** everything on the post-MVP list.

---

# 1. Recommended Final Architecture

A **single Next.js 15 process** serving an RSC/Server-Action app shell, hosting a **code-split Phaser 3 canvas** at a fixed 320×180 backing store. Three layers with hard boundaries:

- **`src/domain`** — pure TypeScript. Every game rule. No prisma, no phaser, no react, no next (CI-enforced). 95%+ covered.
- **`src/server`** — Prisma + Auth.js. Composes domain functions with I/O. One Serializable transaction path for quest completion. Returns computed `WorldPatch` objects.
- **`src/game`** — Phaser. Renders. Never fetches, never derives.

Connected by **two one-way typed buses plus a vanilla Zustand read model**, with Phaser's lifecycle owned by a refcounted `GameHost` singleton that survives StrictMode. AI enters at exactly one point — `CampaignGenerator` — behind four validation gates and a pure `ingestCampaign` that assigns every number the game cares about. **That interface's default implementation is deterministic and needs no API key**, so the public deployment is a complete product on its own and the LLM is a configurable upgrade.

Progression is an **append-only `XpEntry` ledger with materialized projections and a reconciliation check** — not event sourcing; the rest of the model is ordinary CRUD.

---

# 2. Final MVP Feature List

Auth (GitHub + credentials) · character creation & profile · **Guild Town hub, one 40×30 map, walkable, ambient life** · 8-dir movement + collisions + camera · **5 interactables** (Quest Board, Guild Master, Academy, Workshop, Character Mirror) + region portals · goal creation · **streaming campaign generation — authored templates by default, LLM optional** · **one active campaign per character (DB-enforced)** · regions, chains, quests, **boss trials** · **deterministic prereq DAG** with AND/OR/k-of-n and readable lock reasons · accept / track / abandon / complete with acceptance criteria · **append-only XP ledger** + materialized projections + reconciliation audit · 50-level curve · 5-rank skill mastery · **visual skill-tree star map** · Quest Log · Region Map · **Trophy Case** (titles/badges/cosmetics) · region unlock sequence · **full game feedback** (XP popup, quest complete, level-up, rank-up, reward reveal, portal unlock) · persistent save incl. hub position · 4-layer test suite with visual regression · CI/CD · **production deploy running the template generator (no API key required)**.

---

# 3. Final Technology Stack

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js 15 App Router, React 19, TS strict** | RSC gives a server-rendered snapshot before the 1.1MB game chunk lands |
| Game | **Phaser 3 (WEBGL, Arcade physics)** | The right tool; React divs would be the wrong answer here |
| Bridge | **Two typed buses + `zustand/vanilla`** | Events stay events; state stays state; works outside React |
| DB | **PostgreSQL** | Arrays, CHECK constraints, Serializable isolation |
| ORM | **Prisma 6** | You know it; enums encode state machines; migrations are hand-editable for CHECKs |
| Auth | **Auth.js v5 + Prisma adapter** | Known quantity; auth is not this project's story |
| Validation | **Zod** | The AI contract and the env validator |
| AI | **Provider abstraction, template default**, one LLM adapter | App provably works with AI unavailable |
| Styling | **Tailwind + shadcn/ui — auth/settings ONLY** | Gameplay UI is 9-slice pixel panels, never Tailwind cards |
| Maps | **Tiled → `.tmj`** | Code-defined maps don't survive 40×30 |
| Tests | **Vitest + fast-check + Playwright** | Property tests for the curve; canvas visual regression |
| Deploy | **Railway + Docker, single service** | |
| **Not used** | ~~Redis~~ ~~BullMQ~~ ~~worker process~~ ~~Matter.js~~ ~~Python/FastAPI~~ | No real need; AgentOps already tells the queue story |

**On Python specifically:** no. Every algorithm here (Kahn, barycenter layout, availability evaluation) is 30 lines of TypeScript that must run in the same transaction as the Prisma write. A network hop to FastAPI would make it slower, less reliable, and untestable as a unit. Adding it would be resume-driven development.

---

# 4. Proposed Folder Structure

See **section R** above.

---

# 5. Proposed Domain Model

See **section K** above. Summary: `User → Character → Campaign → Region → QuestChain → Quest`, with `PrereqGroup`/`QuestPrereqEdge` as the DAG, `Skill`/`SkillPrereqEdge`/`QuestSkill` as the skill graph, and `QuestProgress` / `XpEntry` / `SkillMastery` / `CharacterTrophy` as progression. Availability is **derived, never stored**. `NOT_STARTED` is **the absence of a row**. There is **no `RegionUnlock` table**.

---

# 6. Development Phases

See **section U** — Phase 0 through Phase 9, each with objective, features, architecture, files, tests, acceptance criteria, and explicit non-goals. Risk-first: walkable hub in Phase 1.

---

# 7. The 8 Strongest Interview Talking Points

1. **"I separated derived state from persisted state in the quest model."** Walk through why `LOCKED`/`AVAILABLE` in the status enum causes write amplification, staleness, dual truth, and a transition with no triggering event — and how splitting into `Availability × Progress` (with `NOT_STARTED` as row absence) fixes all four. This is a modeling insight, not a framework fact, and it's the best single answer in the project.

2. **"Progression is an append-only ledger with materialized projections and database-enforced idempotency."** Every XP award is an immutable row carrying a server-derived key under a unique constraint — so a double-submit is impossible *at the database*, not via an application read that would be a TOCTOU race. Projections are written in the same transaction, and `auditCharacter()` reconciles them in CI. **Be precise: this is a ledger, not event sourcing** — no event store, no replay, no aggregates, and the rest of the model is ordinary CRUD. Scoping the claim correctly is the stronger answer, and over-claiming "event-sourced" is exactly what a senior interviewer probes.

3. **"The AI physically cannot affect game state."** Not by convention — the Zod output schema contains no field that influences XP, levels, or unlocks, and `biome` is a closed enum so it can't request art that doesn't exist. Then four validation gates, deterministic repair with surfaced diagnostics, and a pure `ingestCampaign` that assigns every number. This is the answer to "how do you build reliably on an unreliable component."

4. **"I made the React↔Phaser lifecycle survive StrictMode."** Explain why `new Phaser.Game()` in `useEffect` double-mounts, why `destroy()` isn't synchronous, and the refcounted singleton with deferred teardown that fixes it — plus the unit test that simulates StrictMode and asserts exactly one construction. Deep integration debugging, not tutorial work.

5. **"Two one-way typed buses plus a vanilla store, because events aren't state."** Why `{ pendingInteraction: Ref | null }` breaks under StrictMode replay, why Phaser's own emitter dies with the instance, and how ownership is split so React never re-renders at 60fps.

6. **"Deterministic graph layout, and why I rejected force-directed."** Kahn layering + bounded-iteration barycenter + stable key tie-break, stored as integer tile coordinates. Same input → byte-identical output, asserted in a test. Ties into a real product argument: a skill tree that re-flows feels broken.

7. **"I argued *against* adding a queue."** AgentOps has Redis/BullMQ; QuestCraft doesn't need them. One 30-second call, 5/user/day — a queue would cost a Redis instance, a second service, a job-status endpoint, and orphan cleanup to make it feel *worse*, while SSE turns the wait into a game beat. Knowing when not to add infrastructure is a senior signal.

8. **"Pixel-perfect rendering is a testable contract, not a vibe."** Fixed 320×180 backing store with CSS integer upscale instead of `Scale.FIT`, camera scroll snapped to integers, bitmap fonts only. Verified two ways: a **deterministic** assertion that the backing store is exactly 320×180 and its CSS size an exact integer multiple (zero flake), plus a canvas screenshot in a pinned container with an **empirically measured** tolerance. The good follow-up answer here is *why* I didn't just assert `maxDiffPixels: 0` — WebGL varies harmlessly across drivers, and a flaky visual test gets disabled, which is worse than a documented tolerance.

---

# 8. Biggest Risks & Prevention

| # | Risk | Prevention |
|---|---|---|
| 1 | **Scope creep — the project-killer.** ~6 weeks of work already; the domain engine is fun and will absorb infinite time while the game doesn't exist. | The §B cut list is the plan, not decoration. One map. One campaign. One character. No items, no dialogue, no mobile. **Phase 1 hard checkpoint: if the hub isn't walkable, cut art scope before any systems work.** |
| 2 | **Pixel-art incoherence — the credibility-killer.** Three styles on one screen and it reads as amateur instantly. | ONE asset family for everything. `palette.ts` as the only color source, **CI-enforced by a raw-hex lint rule**. Emoji and vector icons banned in the game frame. Closed enums on anything resolving to art. Visual regression within a documented tolerance. **Missing assets are resolved by redesign, never by a hand-drawing requirement.** |
| 2b | **Asset licensing.** Committing non-redistributable purchased assets to a public portfolio repo is a real legal problem, and a public repo is the point of this project. | License verified per distribution channel **before** the first asset is committed (Phase 0 gate); license terms control in every case. If raw redistribution is prohibited: assets stay out of git **and out of every public archive, release, and CI artifact**; CI/E2E run on CC0 placeholders; the deployed game uses them only if the license permits finished-product distribution, pulling from private storage. Pack, license, redistribution terms, and attribution recorded in `docs/art-direction.md` + `CREDITS.md`, with attribution shown in-app. |
| 2c | **Flaky visual-regression test.** A zero-tolerance WebGL screenshot fails on a driver change, gets disabled, and then guards nothing. | Pinned container + frozen scene + canvas-only shot; tolerance **measured over ~20 runs** and documented with its rationale; plus a fully deterministic assertion on backing-store and CSS dimensions that carries the real guarantee. |
| 3 | **"Productivity app in a costume" — the thesis-killer.** All six systems work and it still feels like Todoist with a sprite. | **No spinners in the game frame** (a filling potion instead). **No toast library** — floating pixel text from the sprite. **The quest log is a board you walk to** — if it's reachable without moving, you built a menu. A ~1.5s celebration *before* the modal closes. Ambient life in the hub. **Vocabulary discipline: "task", "todo", "productivity", "goal" appear nowhere in the UI.** |
| 4 | **Self-reported completion has no integrity.** | Say so out loud in the README. MVP is honour system + checkable criteria. Evidence attachments post-MVP. **Do not build GitHub/Strava/Duolingo verification** — different product, infinite pit. |
| 5 | **Boring generated campaigns.** "Learn basics → Practice → Build a project" kills it on first use — **and now this risk is larger**, because the templates are the *public default*, not a fallback. | Gate 4 exists for this and is the gate most likely to be skipped under time pressure — **it applies to template output too, not just LLM output.** The 8 archetypes and the subject-extraction classifier get real authoring effort in Phase 6, with a hand-polished fixture as the quality target, and iteration budgeted again in Phase 9. Acceptance is explicit: a visitor's own goal must produce a campaign visibly *about that goal*. |
| 6 | **Serializable retry storms.** Concurrent completions produce `40001`; without a bounded retry you ship intermittent 500s that only appear on double-click. | The retry wrapper is mandatory and has its own integration test. |
| 7 | **`GameHost` is the subtlest code in the project** — ~50 lines, highest bug-per-line. | A dedicated StrictMode simulation unit test, written in Phase 1 alongside it. |
| 8 | **Phaser bundle (1.1MB) and unreliable HMR.** | `next/dynamic` code-split so marketing pages never load it. Accept full reloads during scene work rather than fighting HMR. |
| 9 | **Duplicating AgentOps's story.** | No Redis, no BullMQ, no worker, no multi-agent, no observability dashboard. Explicitly argued in the README's decision log. The AI supports the product; it is not the product. |

---

# 9. What Finished v1 Feels Like

You land on a dark landing page with a pixel guild hall and one button: **Enter the Guild**. You sign in, name your character, pick a sprite.

The screen fades into a cobblestone town square at 4× crisp pixel scale. A fountain is animating. Two torches flicker. A villager walks a slow loop past the Academy. Your character stands there in a two-frame idle. You press `W` and you *walk* — not a hover state, not a route transition, you walk, and the camera follows without a shimmer.

A `!` bobs over the Guild Master. You walk up; `[E]` appears above him in the same pixel font as everything else. You press it, a wooden panel slides up, and he asks what ambition brings you here. You type "I want to learn Python."

His quill starts moving. Parchment unfurls. **Forgotten Syntax** types itself out, then **Data Caverns**, then **The Serpent's Archive**. No spinner appears at any point. The parchment stamps with a seal: **The Python Path**.

You turn around. The Region Map board has changed, and three stone arches now ring the north edge of the plaza — one glowing, two wrapped in chains.

You walk to the Quest Board. *Variables & Types* glows; *Loops* is dimmed with the line **Sealed — the Guild requires Conditionals**. You accept the first one and it pins to your HUD.

You go away and actually learn about variables. You come back, check off three criteria, and hit **Complete**. `+120 XP` floats off your head in bitmap numerals, the bar slides forward, and **PYTHON SYNTAX — APPRENTICE** flashes with a small screen shake. Two quests on the board light up. It takes a second and a half and you feel it.

Later, you clear **Build a CLI Adventure**. The screen goes white for a beat — **LEVEL 7** — then the camera pans on its own to the second arch. The chains shatter into pixels and the portal lights up.

You walk through the Academy door and the screen wipes to a star map: your skills as constellations, six of them lit, two pulsing, the rest dim. It's laid out exactly the way it was last time, because you built it that way on purpose.

Nothing on the screen says "task." Nothing says "productivity." It's a game — and underneath it, every number was computed by a pure function with a test asserting it.

---

## Verification (end of each phase)

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

```bash
npm run test:integration && npx playwright test
```

Plus the human check that no automated test can replace: **walk around, complete a quest, and ask whether it felt like a game.** If it felt like filling in a form, that's the real failure and it gets fixed before the next phase starts.
