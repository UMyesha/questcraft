# QuestCraft Art Direction

This is a contract, not a mood board. Every visual asset, color, and font in
QuestCraft must satisfy it. The architecture it serves is in [PLAN.md](PLAN.md)
(§E rendering, §F art direction, §Q asset strategy).

> **Status (2026-09-15, Phase 0):** rules and licensing policy are final.
> **Asset family: DECIDED — [Ninja Adventure Asset Pack](#asset-family-decision)
> (CC0).** Its raw files may live in this public repository, so no private asset
> pipeline is needed. Raw files are acquired at the start of Phase 1; CI and E2E
> run on project-generated placeholders either way.

---

## 1. Style

- Top-down 2D pixel-art RPG, 16-bit handheld-inspired, built from one coherent family.
- One consistent top-down perspective and one light direction across every asset.
- Readable over ornate. Modern polish (motion, feedback) without losing the pixel identity.
- **The chosen family's world is Japanese-flavoured adventure fantasy.** QuestCraft's
  locations are interpreted within it rather than forced into a European guild
  aesthetic the assets do not contain — the Guild Hall, Academy, Workshop, Town
  Square, and Character Room are built from the pack's own exterior and interior
  tiles. Vocabulary in the UI stays QuestCraft's (Guild, quests, trials).

## 2. Rendering contract (summary of PLAN.md §E)

| Item | Value |
|---|---|
| Tile grid | **16×16** |
| Character grid | **16×16** — the family's character size (approved deviation **D-001**; see [§9](#9-approved-deviations)) |
| Base resolution | **320×180**, fixed backing store, CSS **integer** upscale |
| Scaling | Phaser `Scale.NONE`, `pixelArt: true`, `antialias: false`, `roundPixels: true`; CSS `image-rendering: pixelated` |
| In-canvas text | Bitmap fonts only |

Never scale by a non-integer, never rotate a pixel sprite, never blur.
**Never upscale or redraw a family asset to hit a different grid size** — the
implementation adapts to the assets, not the reverse.

## 3. The asset family

An **asset family** is one visually compatible asset series or style — **not**
merely assets by the same creator. A creator can publish several series in
incompatible styles, so a shared author proves nothing.

Every pack used together must pass **every** axis:

| Axis | Requirement |
|---|---|
| Tile resolution | Identical 16×16 base grid; no mixed or rescaled grids |
| Perspective | Same top-down projection and light direction |
| Sprite proportions | Same character body grid (16×16 here) and head-to-body ratio |
| Outline convention | One rule — all-dark outline, selective outline, or none — applied consistently |
| Palette & shading | Same palette family, shading depth, and dithering conventions |
| Intended ecosystem | Packs explicitly designed to be used together, not packs that merely look similar in thumbnails |

QuestCraft satisfies this trivially today: **one single pack supplies everything**
(tiles, characters, monsters, items, UI, fonts, effects, audio). Any *second*
source must be checked against every axis on the actual files and recorded in §8.

### When the family lacks something

**Hand-drawing pixel art is never a requirement of any phase.** Resolve gaps in this order:

1. Use another asset from within the same pack.
2. Redesign the feature around what the family does provide. (No boss portrait?
   Present the trial as a sealed decree using the region's tile motif.)
3. Cut the feature.

Custom art is an optional enhancement, never a blocker on any acceptance criterion.

## 4. Licensing policy

**The license terms control in every case.** Nothing below is a workaround for a
license; each channel is used only if the specific license permits it. Channels
are evaluated separately because licenses treat them differently.

| Distribution channel | Rule |
|---|---|
| Public source repository | Restricted raw assets are **never** committed unless the license explicitly permits redistribution of raw files. |
| Public source archives, GitHub Releases, downloadable zips, public CI artifacts | Same rule. A public release or archive is **not** a workaround — it is still public redistribution. Actions artifacts and caches on a public repo are downloadable, so restricted assets are never built into or uploaded from public CI. |
| Deployed finished game (sprites served to players' browsers) | Allowed **only** when the license permits distribution as part of a finished product. Confirm it; never assume it. |
| Private storage (private repo or bucket pulled with a secret) | A storage mechanism only. It grants no right the license does not. |

If a license permits **neither** public raw redistribution **nor** finished-product
distribution, the pack is rejected.

**Current status:** the admitted family is **CC0**, so every channel above is
permitted and no restricted-asset handling is active. This policy stays in force
for any future asset from another source.

### Repository layout for assets

| Path | Committed? | Contents |
|---|---|---|
| `public/game/placeholder/` | Yes | Project-generated CI/E2E placeholders (`npm run assets:placeholders`) |
| `public/game/` (tilesets, atlas, maps, fonts) | Yes | Ninja Adventure files in use — permitted because the pack is CC0 |
| `public/game/vendor/` | **No** — `.gitignore`d | Reserved for any future restricted third-party raw assets. Empty today. |

The `public/game/vendor/` ignore rule stays in place as a standing guard even
though the current family does not need it.

## 5. Palette

`src/game/palette.ts` is the single source of color. `npm run lint` fails on any
raw color literal elsewhere in `src/`, and Tailwind's default palette is removed
in `src/app/globals.css`.

| Role group | Purpose |
|---|---|
| `terrain.*` | grass, dirt, sand, cobble, water |
| `structure.*` | wood, stone, roof, thatch |
| `ui.*` | ground (letterbox), panel, panel shade, border, shadow, text tones |
| `accent.gold` | rewards, XP |
| `accent.arcane` | skills, magic, unlocks |
| `rarity.*` | common → legendary |
| `state.*` | success, danger, locked |

**The current hex values are provisional.** They are re-sampled from the Ninja
Adventure tiles and UI frames at the start of Phase 1, so the web UI and the game
world share one palette. The role names do not change.

## 6. Fonts

The pack ships **2 fonts**. One is chosen as QuestCraft's pixel font for all
in-canvas text and all game-UI headings, buttons, labels, XP numbers, and quest
titles, used at integer multiples of its design size. A clean readable face is
permitted only for long descriptions, settings, and auth forms, still on
QuestCraft's palette and panels. Both pack fonts are covered by its CC0 license.

## 7. Hard bans

- Emoji anywhere in the game frame
- Vector icon libraries (Lucide, Heroicons, etc.) in the game frame — icons come from the family
- Mixed tile sizes or outline conventions
- Upscaled, downscaled, or redrawn family assets
- Glassmorphism, blurred shadows, gradients, glossy SaaS cards, default Tailwind card styling on gameplay screens
- AI-generated sprites as the base art layer
- Art values invented by generated content — anything that resolves to art uses a closed enum

## 8. Asset records

One record per source. A source is not used until its record is complete.

### Record: Ninja Adventure Asset Pack — **ADMITTED**

| Field | Value |
|---|---|
| Pack / series name | Ninja Adventure Asset Pack |
| Creators | Pixel-Boy and AAA |
| Source URL | <https://pixel-boy.itch.io/ninja-adventure-asset-pack> |
| License | **CC0 1.0 Universal** ([deed](https://creativecommons.org/publicdomain/zero/1.0/)) |
| License read on | 2026-09-15 |
| Version | Update #8, 2026-03-30 |
| Download | `Ninja Adventure - Asset Pack.zip`, 89 MB (the Godot sample projects are not used) |
| Cost | Free |
| Raw redistribution in a public repo / archive? | **Permitted** (CC0) |
| Distribution as part of a finished web game? | **Permitted** (CC0) |
| Attribution required? | **No** — given voluntarily: "Ninja Adventure Asset Pack by Pixel-Boy and AAA (CC0)" |
| Where attribution is displayed | `CREDITS.md`, `README.md`, and Settings → Credits in-app |
| Contents | 50+ animated characters with facesets, 30+ monsters, 9 bosses, 60+ items, tilesets (floor autotiling, exterior and interior), UI elements, 2 fonts, 30+ visual effects, 100+ sound effects, 37 music tracks |
| Dimensions | Characters and tiles **16×16**; bosses larger |
| Compatibility axes (§3) | Satisfied by construction — one pack supplies every category. Per-axis confirmation on the extracted files is recorded at the start of Phase 1. |
| Storage | Committed under `public/game/` (permitted by CC0) |

### Verification against the real files (2026-09-17)

The pack was downloaded from the documented source and extracted to
`.asset-source/` (gitignored, local-only — nothing is committed from there
directly; only the specific files listed below are copied into `public/game/`).
Inspected with `scripts/inspect-assets.ts`, which decodes PNGs directly.

**Pack contents:** 2,234 files / 104.8 MB, of which 1,915 are PNGs.
Top level: `Actor/` (1,366), `Audio/` (188), `Backgrounds/` (61), `FX/` (105),
`Items/` (142), `Ui/` (361), plus `LICENSE.txt`, `README.md`, and `Palette.png`.

**License re-confirmed from the files themselves:** `LICENSE.txt` is the full
CC0 1.0 Universal text; `README.md` credits Pixel-boy and AAA and states the
assets may be used in any project including commercial ones, with attribution
appreciated but not required.

#### Compatibility axes — all six PASS

| Axis | Verdict | Evidence from the actual files |
|---|---|---|
| Tile resolution | **PASS** | Tilesets are 16-aligned: `TilesetField` 80×240, `TilesetHouse` 528×368, `TilesetNature` 384×336, `TilesetWater` 448×272, `TilesetRelief` 320×192, `TilesetElement` 256×240. *One caveat, handled:* `TilesetFloor.png` is 352×**417** — its width is 22×16 but its height leaves a 1-pixel remainder (26×16 + 1). It **is** used, for ground and paths: the tile grid is `floor(417/16) = 26` rows and the stray final pixel row falls outside the grid and is never addressed (`tilecount` is pinned to 22×26 = 572 in the map). Flagged here so the odd dimension is not mistaken for a mistake later. |
| Perspective | **PASS** | One top-down projection across tilesets, characters, and props, with light from the upper-left throughout; no isometric or side-view assets among those selected. |
| Sprite proportions | **PASS** | All characters are **16×16** frames on a consistent body grid (`SeparateAnim/Walk.png` = 64×64 = 4 frames × 4 directions). 90 characters share the identical sheet layout — the uniformity is the proof. Confirms deviation **D-001**. |
| Outline convention | **PASS** | A single dark outline `#141b1b` dominates characters *and* environment tiles (top color in `Boy/SpriteSheet.png`, `TilesetNature`, `TilesetHouse`, `TilesetElement`, `FlagRed`). One rule, applied everywhere. |
| Palette & shading | **PASS** | The pack ships its own `Palette.png` (10×9, **53 distinct colors**), and the tilesets draw from it — e.g. `#74a334`/`#adbc3a` (grass) recur across Field, Nature and Floor; `#a3754e`/`#965340` (wood) across House and Nature. `src/game/palette.ts` is re-sampled from this swatch and a test enforces membership. *Minor:* the Godot GUI theme in `Ui/Theme/Theme Wood` sits slightly off-swatch (`#131b1b`, `#ffad55` vs the tiles' `#141b1b`, `#ffad5d`), so QuestCraft takes its UI colors from `Ui/Dialog` and the swatch instead. |
| Intended ecosystem | **PASS** | A single pack by one team supplying tiles, characters, monsters, items, UI, fonts, FX, and audio — designed together, shipped together. No second source is involved. |

#### Sprite-sheet and animation conventions

| Convention | Value |
|---|---|
| Character frame | 16×16 |
| `SeparateAnim/Walk.png` | 64×64 — **4 frames across × 4 direction rows** |
| `SeparateAnim/Idle.png` | 64×16 — one idle pose per direction (not a 4-frame loop) |
| Other `SeparateAnim` sheets | `Attack`, `Dead`, `Item`, `Jump`, `Special1`, `Special2` (64×16) — unused in Phase 1 |
| `SpriteSheet.png` | 64×112 — all animations stacked; QuestCraft uses the per-animation `SeparateAnim` files instead, which are unambiguous to slice |
| `Faceset.png` | 38×38 — portrait, for later dialogue |
| Animated props | 4-frame 64×16 strips (`Water Ripples/SpriteSheet16x16.png`, `Flag/Flag*16x16.png`) |
| Fonts | `Ui/Font/font8x8.png` (120×64), `font24x30.png` (360×240), `NormalFont.ttf` — reserved for Phase 4 UI |

**Consequence of the idle convention (documented adaptation):** the pack has no
multi-frame idle, so QuestCraft's idle state is the walk sheet's first frame for
the facing direction. No frames are invented, redrawn, or upscaled.

*Misleading filename to know about:* `Backgrounds/Animated/Flower/SpriteSheet16x16.png`
is actually **20×8**, not a 16×16 grid — excluded from use.

#### Files copied into `public/game/`

Only these are committed. Everything else stays in local `.asset-source/`.

| Source in pack | Destination | Size | Use |
|---|---|---|---|
| `Backgrounds/Tilesets/TilesetFloor.png` | `public/game/tilesets/floor.png` | 352×417 | grass ground + dirt paths/plaza |
| `Backgrounds/Tilesets/TilesetField.png` | `public/game/tilesets/field.png` | 80×240 | field patches (available, unused by the hub map) |
| `Backgrounds/Tilesets/TilesetHouse.png` | `public/game/tilesets/house.png` | 528×368 | hub buildings |
| `Backgrounds/Tilesets/TilesetNature.png` | `public/game/tilesets/nature.png` | 384×336 | trees, rocks, bushes |
| `Backgrounds/Tilesets/TilesetWater.png` | `public/game/tilesets/water.png` | 448×272 | fountain/pond |
| `Actor/Character/NinjaGreen/SeparateAnim/Walk.png` | `public/game/sprites/player-walk.png` | 64×64 | player |
| `Actor/Character/Villager/SeparateAnim/Walk.png` | `public/game/sprites/villager-walk.png` | 64×64 | ambient NPC |
| `Backgrounds/Animated/Water Ripples/SpriteSheet16x16.png` | `public/game/props/water-ripples.png` | 64×16 | fountain ambient animation |
| `Backgrounds/Animated/Flag/FlagRed16x16.png` | `public/game/props/flag-red.png` | 64×16 | flag ambient animation |

### Record: QuestCraft placeholders

| Field | Value |
|---|---|
| Pack / series name | QuestCraft CI placeholders |
| Creator | Generated by `scripts/generate-placeholders.ts` in this repository |
| License | **CC0 1.0 Universal** — dedicated to the public domain by the repository owner, confirmed 2026-09-15 |
| Raw redistribution permitted? | Yes |
| Finished-game distribution permitted? | Yes, though these are test shapes and are not shipped as game art |
| Attribution required? | No |
| Compatibility axes | N/A — flat-color test shapes on the 16px grid (a row of 16×16 terrain tiles, a 16×16 character, a 24×24 nine-slice); every pixel uses a palette color, enforced by `scripts/placeholders.test.ts` |
| Storage | Committed: `public/game/placeholder/` |

## 9. Approved deviations

| ID | Deviation | Approved | Reason |
|---|---|---|---|
| **D-001** | **Characters are 16×16, not the originally planned 16×32.** Tiles remain 16×16; base resolution remains 320×180. | 2026-09-15 | Ninja Adventure ships 16×16 characters. The implementation adapts to the family (§3); assets are **not** upscaled or redrawn to satisfy the old target. Practical effect: shorter sprites relative to buildings, so building entrances and interaction zones are laid out against the pack's own proportions, and the `[E]` prompt sits closer above the player. |
| **D-002** | Family is CC0 and free, rather than a paid licensed pack. | 2026-09-15 | Removes redistribution uncertainty; raw assets may live in the public repo. The licensing machinery in §4 is retained for any future asset. |

---

## Asset family decision

**Status: DECIDED — 2026-09-15. Ninja Adventure Asset Pack (CC0), by Pixel-Boy and AAA.**

### Why

- **CC0 across every distribution channel.** Raw files may be committed to this
  public repository, included in releases and CI, and served by the deployed
  game. No private asset pipeline, no creator correspondence, no legal ambiguity.
- **One pack covers everything** — tiles, characters, monsters, items, **UI
  frames, fonts, effects, and audio** — so the §3 compatibility axes are
  satisfied by construction rather than by careful matching across sources.
- **Actively maintained**, most recently Update #8 (2026-03-30).
- Trade-offs accepted knowingly: a Japanese-flavoured setting rather than a
  European guild town (see §1), and 16×16 characters (D-001).

### Alternatives considered and rejected (licenses read 2026-09-15)

| Candidate | License | Why rejected |
|---|---|---|
| [Seliel the Shaper — Mana Seed](https://itch.io/c/398089/mana-seed-official) ([license](https://selieltheshaper.weebly.com/user-license.html)) | Use in one game; **no redistribution**, commercially or freely; non-transferable | Closest to the original cozy-SNES vision, but raw files could not be committed to a public repo, and the license does not explicitly address serving sprite files from a public web game. Would have required written confirmation from the creator plus a private asset pipeline. |
| [Cup Nooble — Sprout Lands](https://cupnooble.itch.io/sprout-lands-asset-pack) (premium) | Commercial use allowed; **no resale or redistribution, even modified** | Same licensing burden as Mana Seed, with a pastel farming theme that fits a guild town less well. |
| [Kenney — Tiny Town](https://kenney.nl/assets/tiny-town) (+ Tiny series) | CC0 | Licensing is equally clean and the medieval town theme fits, but the detail level is markedly lower and the series lacks the UI/font/audio breadth of the chosen pack. Remains the fallback if the Ninja Adventure look is later rejected. |

### Remaining step

Acquire and extract the 89 MB pack into `public/game/` at the start of Phase 1,
then confirm each §3 axis on the extracted files and re-sample the palette (§5).
