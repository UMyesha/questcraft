/**
 * Generates the Guild Town map (`public/game/maps/hub.tmj`).
 *
 * The map is generated rather than hand-drawn in Tiled so that every tile index
 * has a name, the layer contract is guaranteed, and the output is deterministic
 * and testable (scripts/hub-map.test.ts). The format is Tiled's JSON map, so the
 * map can still be opened and edited in Tiled later.
 *
 * Tile indices were identified from the real tilesets with
 * `tsx scripts/inspect-assets.ts --map ...` — see docs/art-direction.md.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const TILE = 16;
export const MAP_WIDTH = 40;
export const MAP_HEIGHT = 30;

interface TilesetSpec {
  readonly name: string;
  readonly image: string;
  readonly imagewidth: number;
  readonly imageheight: number;
  readonly columns: number;
  readonly rows: number;
}

/** Order fixes the firstgid allocation; never reorder without regenerating. */
const TILESET_SPECS: readonly TilesetSpec[] = [
  { name: "floor", image: "../tilesets/floor.png", imagewidth: 352, imageheight: 417, columns: 22, rows: 26 },
  { name: "house", image: "../tilesets/house.png", imagewidth: 528, imageheight: 368, columns: 33, rows: 23 },
  { name: "nature", image: "../tilesets/nature.png", imagewidth: 384, imageheight: 336, columns: 24, rows: 21 },
  { name: "water", image: "../tilesets/water.png", imagewidth: 448, imageheight: 272, columns: 28, rows: 17 },
];

const FIRST_GIDS = (() => {
  const gids = new Map<string, number>();
  let next = 1;
  for (const spec of TILESET_SPECS) {
    gids.set(spec.name, next);
    next += spec.columns * spec.rows;
  }
  return gids;
})();

/** Global tile id for a tile at (column,row) of a named tileset. */
export function gid(tileset: string, column: number, row: number): number {
  const spec = TILESET_SPECS.find((candidate) => candidate.name === tileset);
  const firstGid = FIRST_GIDS.get(tileset);
  if (!spec || firstGid === undefined) throw new Error(`unknown tileset ${tileset}`);
  if (column < 0 || column >= spec.columns || row < 0 || row >= spec.rows) {
    throw new Error(`tile ${column},${row} is outside ${tileset}`);
  }
  return firstGid + row * spec.columns + column;
}

/** Named tiles, so the map reads as a description rather than a wall of numbers. */
export const TILES = {
  grass: gid("floor", 2, 12),
  dirt: gid("floor", 5, 8),
  water: gid("water", 1, 7),
} as const;

/** A building's 4x3 block of tiles, by its top-left cell in house.png. */
const BUILDING_VARIANTS = {
  guild: { column: 0, row: 0 },
  academy: { column: 4, row: 0 },
  workshop: { column: 8, row: 0 },
} as const;

type BuildingVariant = keyof typeof BUILDING_VARIANTS;

export const BUILDING_WIDTH = 4;
export const BUILDING_HEIGHT = 3;

export interface Building {
  readonly name: string;
  readonly variant: BuildingVariant;
  readonly x: number;
  readonly y: number;
}

/** The five hub locations from the plan, laid out around a central plaza. */
export const BUILDINGS: readonly Building[] = [
  { name: "Guild Hall", variant: "guild", x: 6, y: 4 },
  { name: "Academy", variant: "academy", x: 18, y: 3 },
  { name: "Workshop", variant: "workshop", x: 29, y: 4 },
  { name: "Character Room", variant: "academy", x: 8, y: 21 },
  { name: "Storehouse", variant: "guild", x: 28, y: 21 },
] as const;

/** Trees are 4 wide x 3 tall in nature.png: two canopy rows plus a trunk row. */
const TREE_ORIGIN = { column: 0, row: 2 };
export const TREE_POSITIONS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 2, y: 2 }, { x: 12, y: 2 }, { x: 24, y: 2 }, { x: 35, y: 2 },
  { x: 2, y: 9 }, { x: 35, y: 9 },
  { x: 2, y: 15 }, { x: 35, y: 15 },
  { x: 2, y: 25 }, { x: 14, y: 25 }, { x: 22, y: 25 }, { x: 35, y: 25 },
];

export const FOUNTAIN = { x: 19, y: 14, width: 2, height: 2 } as const;
export const PLAZA = { x: 14, y: 11, width: 12, height: 9 } as const;
export const PLAYER_SPAWN = { tileX: 20, tileY: 18 } as const;

/** NPC patrol, walked as a loop; also the ambient life requirement. */
export const NPC_PATROL: ReadonlyArray<{ tileX: number; tileY: number }> = [
  { tileX: 16, tileY: 12 },
  { tileX: 24, tileY: 12 },
  { tileX: 24, tileY: 18 },
  { tileX: 16, tileY: 18 },
];

export const FLAG_POSITION = { tileX: 10, tileY: 7 } as const;

/**
 * The five hub locations. Each sits on a walkable tile beside its building, so
 * the player can stand next to it; the scene turns these into focusable
 * interaction points.
 */
export const INTERACTABLES: ReadonlyArray<{
  readonly name: string;
  readonly kind: string;
  readonly tileX: number;
  readonly tileY: number;
  readonly prompt: string;
}> = [
  { name: "quest_board", kind: "QUEST_BOARD", tileX: 16, tileY: 13, prompt: "Read the Quest Board" },
  { name: "guild_master", kind: "GUILD_MASTER", tileX: 8, tileY: 7, prompt: "Speak to the Guild Master" },
  { name: "academy_door", kind: "ACADEMY_DOOR", tileX: 20, tileY: 6, prompt: "Enter the Academy" },
  { name: "workshop_door", kind: "WORKSHOP_DOOR", tileX: 31, tileY: 7, prompt: "Enter the Workshop" },
  { name: "character_mirror", kind: "CHARACTER_MIRROR", tileX: 10, tileY: 24, prompt: "Look into the Mirror" },
];

interface TileLayer {
  data: number[];
  height: number;
  id: number;
  name: string;
  opacity: number;
  type: "tilelayer";
  visible: boolean;
  width: number;
  x: number;
  y: number;
}

interface MapObject {
  id: number;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  visible: boolean;
  point?: boolean;
  properties?: Array<{ name: string; type: string; value: string }>;
}

interface ObjectLayer {
  draworder: "topdown";
  id: number;
  name: string;
  objects: MapObject[];
  opacity: number;
  type: "objectgroup";
  visible: boolean;
  x: number;
  y: number;
}

export interface TiledMap {
  compressionlevel: number;
  width: number;
  height: number;
  infinite: boolean;
  layers: Array<TileLayer | ObjectLayer>;
  nextlayerid: number;
  nextobjectid: number;
  orientation: "orthogonal";
  renderorder: "right-down";
  tiledversion: string;
  tileheight: number;
  tilesets: Array<Record<string, unknown>>;
  tilewidth: number;
  type: "map";
  version: string;
}

class TileCanvas {
  readonly data: number[];

  constructor(fill = 0) {
    this.data = new Array<number>(MAP_WIDTH * MAP_HEIGHT).fill(fill);
  }

  set(x: number, y: number, value: number): void {
    if (x < 0 || y < 0 || x >= MAP_WIDTH || y >= MAP_HEIGHT) return;
    this.data[y * MAP_WIDTH + x] = value;
  }

  fillRect(x: number, y: number, width: number, height: number, value: number): void {
    for (let row = y; row < y + height; row++) {
      for (let column = x; column < x + width; column++) this.set(column, row, value);
    }
  }

  /** Stamps a block of tiles from a tileset, given its top-left cell. */
  stamp(tileset: string, origin: { column: number; row: number }, x: number, y: number, width: number, height: number, rowOffset = 0, rowCount = height): void {
    for (let row = rowOffset; row < rowOffset + rowCount; row++) {
      for (let column = 0; column < width; column++) {
        this.set(x + column, y + row, gid(tileset, origin.column + column, origin.row + row));
      }
    }
  }
}

export function buildHubMap(): TiledMap {
  const ground = new TileCanvas(TILES.grass);
  const decorBelow = new TileCanvas(0);
  const decorAbove = new TileCanvas(0);
  const collision: MapObject[] = [];
  let nextObjectId = 1;

  const solid = (name: string, tileX: number, tileY: number, tilesWide: number, tilesHigh: number) => {
    collision.push({
      id: nextObjectId++,
      name,
      type: "solid",
      x: tileX * TILE,
      y: tileY * TILE,
      width: tilesWide * TILE,
      height: tilesHigh * TILE,
      rotation: 0,
      visible: true,
    });
  };

  // Plaza and the paths that reach it, so every building is walkable-to.
  ground.fillRect(PLAZA.x, PLAZA.y, PLAZA.width, PLAZA.height, TILES.dirt);
  ground.fillRect(4, 15, MAP_WIDTH - 8, 2, TILES.dirt);
  ground.fillRect(19, 4, 2, MAP_HEIGHT - 8, TILES.dirt);

  // Fountain: water tiles, with ripples animated on top by HubScene.
  ground.fillRect(FOUNTAIN.x, FOUNTAIN.y, FOUNTAIN.width, FOUNTAIN.height, TILES.water);
  solid("fountain", FOUNTAIN.x, FOUNTAIN.y, FOUNTAIN.width, FOUNTAIN.height);

  for (const building of BUILDINGS) {
    decorBelow.stamp(
      "house",
      BUILDING_VARIANTS[building.variant],
      building.x,
      building.y,
      BUILDING_WIDTH,
      BUILDING_HEIGHT,
    );
    solid(building.name, building.x, building.y, BUILDING_WIDTH, BUILDING_HEIGHT);
  }

  for (const tree of TREE_POSITIONS) {
    // Canopy rows draw over the player; the trunk row draws under them.
    decorAbove.stamp("nature", TREE_ORIGIN, tree.x, tree.y, 4, 3, 0, 2);
    decorBelow.stamp("nature", TREE_ORIGIN, tree.x, tree.y, 4, 3, 2, 1);
    solid("tree", tree.x + 1, tree.y + 2, 2, 1);
  }

  // Map edges: one collider per side beats 140 tile bodies.
  solid("edge-north", 0, 0, MAP_WIDTH, 1);
  solid("edge-south", 0, MAP_HEIGHT - 1, MAP_WIDTH, 1);
  solid("edge-west", 0, 0, 1, MAP_HEIGHT);
  solid("edge-east", MAP_WIDTH - 1, 0, 1, MAP_HEIGHT);

  const spawns: MapObject[] = [
    {
      id: nextObjectId++,
      name: "player_default",
      type: "spawn",
      x: PLAYER_SPAWN.tileX * TILE + TILE / 2,
      y: PLAYER_SPAWN.tileY * TILE + TILE / 2,
      width: 0,
      height: 0,
      rotation: 0,
      visible: true,
      point: true,
    },
  ];

  // Ambient life lives in the map so HubScene stays generic: the scene reads
  // these markers rather than hardcoding town coordinates.
  const point = (name: string, tileX: number, tileY: number): MapObject => ({
    id: nextObjectId++,
    name,
    type: "ambient",
    x: tileX * TILE + TILE / 2,
    y: tileY * TILE + TILE / 2,
    width: 0,
    height: 0,
    rotation: 0,
    visible: true,
    point: true,
  });

  const ambient: MapObject[] = [
    point("fountain_ripples", FOUNTAIN.x, FOUNTAIN.y + 1),
    point("flag", FLAG_POSITION.tileX, FLAG_POSITION.tileY),
    ...NPC_PATROL.map((step) => point("npc_patrol", step.tileX, step.tileY)),
  ];

  const tileLayer = (id: number, name: string, canvas: TileCanvas): TileLayer => ({
    data: canvas.data,
    height: MAP_HEIGHT,
    id,
    name,
    opacity: 1,
    type: "tilelayer",
    visible: true,
    width: MAP_WIDTH,
    x: 0,
    y: 0,
  });

  const objectLayer = (id: number, name: string, objects: MapObject[]): ObjectLayer => ({
    draworder: "topdown",
    id,
    name,
    objects,
    opacity: 1,
    type: "objectgroup",
    visible: true,
    x: 0,
    y: 0,
  });

  return {
    compressionlevel: -1,
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    infinite: false,
    layers: [
      tileLayer(1, "ground", ground),
      tileLayer(2, "decor_below", decorBelow),
      tileLayer(3, "decor_above", decorAbove),
      objectLayer(4, "collision", collision),
      objectLayer(5, "spawns", spawns),
      objectLayer(
        6,
        "interactables",
        INTERACTABLES.map((interactable) => ({
          id: nextObjectId++,
          name: interactable.name,
          type: "interactable",
          x: interactable.tileX * TILE + TILE / 2,
          y: interactable.tileY * TILE + TILE / 2,
          width: 0,
          height: 0,
          rotation: 0,
          visible: true,
          point: true,
          properties: [
            { name: "kind", type: "string", value: interactable.kind },
            { name: "promptText", type: "string", value: interactable.prompt },
          ],
        })),
      ),
      objectLayer(7, "ambient", ambient),
    ],
    nextlayerid: 8,
    nextobjectid: nextObjectId,
    orientation: "orthogonal",
    renderorder: "right-down",
    tiledversion: "1.11.0",
    tileheight: TILE,
    tilesets: TILESET_SPECS.map((spec) => ({
      columns: spec.columns,
      firstgid: FIRST_GIDS.get(spec.name) ?? 1,
      image: spec.image,
      imageheight: spec.imageheight,
      imagewidth: spec.imagewidth,
      margin: 0,
      name: spec.name,
      spacing: 0,
      tilecount: spec.columns * spec.rows,
      tileheight: TILE,
      tilewidth: TILE,
    })),
    tilewidth: TILE,
    type: "map",
    version: "1.10",
  };
}

export const MAP_PATH = "public/game/maps/hub.tmj";

function main(): void {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const outPath = join(root, MAP_PATH);
  mkdirSync(join(root, "public/game/maps"), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(buildHubMap(), null, 1)}\n`);
  console.log(`wrote ${MAP_PATH} (${MAP_WIDTH}x${MAP_HEIGHT} tiles, ${BUILDINGS.length} buildings, ${TREE_POSITIONS.length} trees)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
