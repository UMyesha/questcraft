# QuestCraft

A top-down 2D pixel-art RPG where a real-world goal becomes an explorable
campaign. You walk a character around a guild town, accept quests on a board you
physically visit, and completing real work earns XP, raises skill mastery, and
unlocks new regions — with every progression rule computed by a deterministic,
tested engine. AI can draft a campaign; it never decides game state.

> **Project status:** portfolio project in early development. **Phase 0
> (foundations)** — nothing is playable yet. No production usage is claimed.

## Documentation

- [docs/PLAN.md](docs/PLAN.md) — the frozen architecture, MVP scope, and Phase 0–9 plan
- [docs/art-direction.md](docs/art-direction.md) — the art contract, asset family, and licensing rules
- [CREDITS.md](CREDITS.md) — asset sources and attribution

## Requirements

- Node.js 24 (see `.nvmrc`) and npm 11
- Docker — PostgreSQL runs via `docker-compose.yml`

## Setup

```bash
npm ci
docker compose up -d postgres          # PostgreSQL 17 on host port 5433
cp .env.example .env                   # then fill in DATABASE_URL and AUTH_SECRET
npm run db:deploy                      # apply migrations
npm run db:seed                        # seed the fixture campaign + demo account
```

## Commands

```bash
npm run dev                  # http://localhost:3000
npm run verify               # typecheck → lint → unit tests → production build
npm run test:coverage        # unit tests + the 95% src/domain coverage gate
npm run test:integration     # PostgreSQL integration tests (needs the database)
npm run test:e2e             # builds with NEXT_PUBLIC_E2E=1; needs `npx playwright install chromium`
npm run assets:placeholders  # regenerate CI placeholder images
npm run assets:map           # regenerate the Guild Town map (public/game/maps/hub.tmj)
```

The seeded demo account is `demo@questcraft.dev`. Its password comes from
`SEED_DEMO_PASSWORD`; outside production the seed falls back to a known
development value, and in production it refuses to create the account at all.

Visit `/play` for the Guild Town hub: walk with **WASD** or the **arrow keys**.

## License

QuestCraft's original source code and documentation are [MIT licensed](LICENSE).

**Third-party assets are not relicensed under MIT.** The game's art, fonts, and
audio come from the [Ninja Adventure Asset Pack](https://pixel-boy.itch.io/ninja-adventure-asset-pack)
by Pixel-Boy and AAA, used under **CC0 1.0** — attribution is not required by
that license, but is given in [CREDITS.md](CREDITS.md) and in-app.

## Rules CI enforces

1. **`src/domain` stays pure.** No Prisma, Phaser, React, Next.js, or app-layer
   imports — an ESLint rule, with a test proving the rule fires.
2. **One palette.** No raw color literals anywhere in `src/` outside
   `src/game/palette.ts`, and Tailwind's default palette is removed.
