import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  BUILDINGS,
  MAP_HEIGHT,
  MAP_PATH,
  MAP_WIDTH,
  NPC_PATROL,
  PLAYER_SPAWN,
  TILE,
  TILES,
  TREE_POSITIONS,
  buildHubMap,
  gid,
} from "./generate-hub-map";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const map = buildHubMap();

const tileLayer = (name: string) => {
  const layer = map.layers.find((candidate) => candidate.name === name);
  if (!layer || layer.type !== "tilelayer") throw new Error(`missing tile layer ${name}`);
  return layer;
};

const objectLayer = (name: string) => {
  const layer = map.layers.find((candidate) => candidate.name === name);
  if (!layer || layer.type !== "objectgroup") throw new Error(`missing object layer ${name}`);
  return layer;
};

const solids = () => objectLayer("collision").objects;

function isInsideSolid(pixelX: number, pixelY: number): boolean {
  return solids().some(
    (solid) =>
      pixelX >= solid.x && pixelX < solid.x + solid.width && pixelY >= solid.y && pixelY < solid.y + solid.height,
  );
}

describe("hub map", () => {
  it("matches the committed file (run `npm run assets:map` if this fails)", () => {
    const committed = JSON.parse(readFileSync(join(repoRoot, MAP_PATH), "utf8")) as unknown;
    expect(committed).toEqual(map);
  });

  it("is deterministic", () => {
    expect(buildHubMap()).toEqual(buildHubMap());
  });

  it("is a 40x30 orthogonal 16px map", () => {
    expect([map.width, map.height]).toEqual([MAP_WIDTH, MAP_HEIGHT]);
    expect([map.tilewidth, map.tileheight]).toEqual([TILE, TILE]);
    expect(map.orientation).toBe("orthogonal");
    expect(map.infinite).toBe(false);
  });

  it("provides exactly the layers the loader contract requires", () => {
    // BaseWorldScene throws on a missing layer, so this contract is load-bearing.
    expect(map.layers.map((layer) => layer.name)).toEqual([
      "ground",
      "decor_below",
      "decor_above",
      "collision",
      "spawns",
      "interactables",
      "ambient",
    ]);
    expect(map.layers.map((layer) => layer.type)).toEqual([
      "tilelayer",
      "tilelayer",
      "tilelayer",
      "objectgroup",
      "objectgroup",
      "objectgroup",
      "objectgroup",
    ]);
  });

  it("places the five hub interactables on walkable tiles", () => {
    const interactables = objectLayer("interactables").objects;
    expect(interactables).toHaveLength(5);

    const kinds = interactables.map(
      (object) => object.properties?.find((property) => property.name === "kind")?.value,
    );
    expect(kinds.sort()).toEqual(
      ["ACADEMY_DOOR", "CHARACTER_MIRROR", "GUILD_MASTER", "QUEST_BOARD", "WORKSHOP_DOOR"].sort(),
    );

    for (const object of interactables) {
      expect(object.point, object.name).toBe(true);
      // Standing next to one must be possible: none may sit inside a collider.
      expect(isInsideSolid(object.x, object.y), object.name).toBe(false);
      expect(object.properties?.some((property) => property.name === "promptText")).toBe(true);
    }
  });

  it("gives every interactable a unique, stable name to break focus ties", () => {
    const names = objectLayer("interactables").objects.map((object) => object.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((name) => name.length > 0)).toBe(true);
  });

  it("marks the ambient life the hub requires", () => {
    const names = objectLayer("ambient").objects.map((object) => object.name);
    expect(names).toContain("fountain_ripples");
    expect(names).toContain("flag");
    expect(names.filter((name) => name === "npc_patrol")).toHaveLength(NPC_PATROL.length);
    for (const object of objectLayer("ambient").objects) expect(object.point).toBe(true);
  });

  it("sizes every tile layer to the map", () => {
    for (const name of ["ground", "decor_below", "decor_above"]) {
      expect(tileLayer(name).data, name).toHaveLength(MAP_WIDTH * MAP_HEIGHT);
    }
  });

  it("leaves no holes in the ground layer", () => {
    expect(tileLayer("ground").data.every((value) => value > 0)).toBe(true);
  });

  it("uses only tile ids that exist in the declared tilesets", () => {
    const maxGid = map.tilesets.reduce((highest, tileset) => {
      const firstgid = Number(tileset.firstgid);
      const tilecount = Number(tileset.tilecount);
      return Math.max(highest, firstgid + tilecount - 1);
    }, 0);
    for (const name of ["ground", "decor_below", "decor_above"]) {
      for (const value of tileLayer(name).data) {
        expect(value >= 0 && value <= maxGid, `${name} gid ${value}`).toBe(true);
      }
    }
  });

  it("allocates non-overlapping gid ranges per tileset", () => {
    const ranges = map.tilesets.map((tileset) => ({
      start: Number(tileset.firstgid),
      end: Number(tileset.firstgid) + Number(tileset.tilecount) - 1,
    }));
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i]!.start).toBeGreaterThan(ranges[i - 1]!.end);
    }
  });

  it("rejects tile coordinates outside a tileset", () => {
    expect(() => gid("floor", 999, 0)).toThrow();
    expect(() => gid("nope", 0, 0)).toThrow();
  });

  it("gives every building and tree a collider, plus the four map edges", () => {
    const names = solids().map((solid) => solid.name);
    for (const building of BUILDINGS) expect(names).toContain(building.name);
    expect(names.filter((name) => name === "tree")).toHaveLength(TREE_POSITIONS.length);
    expect(names).toEqual(expect.arrayContaining(["edge-north", "edge-south", "edge-west", "edge-east", "fountain"]));
  });

  it("keeps every collider inside the map with a positive size", () => {
    for (const solid of solids()) {
      expect(solid.width, solid.name).toBeGreaterThan(0);
      expect(solid.height, solid.name).toBeGreaterThan(0);
      expect(solid.x, solid.name).toBeGreaterThanOrEqual(0);
      expect(solid.y, solid.name).toBeGreaterThanOrEqual(0);
      expect(solid.x + solid.width, solid.name).toBeLessThanOrEqual(MAP_WIDTH * TILE);
      expect(solid.y + solid.height, solid.name).toBeLessThanOrEqual(MAP_HEIGHT * TILE);
    }
  });

  it("spawns the player on walkable ground", () => {
    const spawn = objectLayer("spawns").objects.find((object) => object.name === "player_default");
    expect(spawn).toBeDefined();
    expect(spawn?.point).toBe(true);
    expect(spawn?.x).toBe(PLAYER_SPAWN.tileX * TILE + TILE / 2);
    // Spawning inside a wall is the classic map bug; assert it cannot happen.
    expect(isInsideSolid(spawn!.x, spawn!.y)).toBe(false);
  });

  it("routes the NPC patrol over walkable tiles", () => {
    for (const point of NPC_PATROL) {
      const pixelX = point.tileX * TILE + TILE / 2;
      const pixelY = point.tileY * TILE + TILE / 2;
      expect(isInsideSolid(pixelX, pixelY), `patrol ${point.tileX},${point.tileY}`).toBe(false);
    }
  });

  it("does not overlap buildings with each other", () => {
    for (let i = 0; i < BUILDINGS.length; i++) {
      for (let j = i + 1; j < BUILDINGS.length; j++) {
        const a = BUILDINGS[i]!;
        const b = BUILDINGS[j]!;
        const overlaps = a.x < b.x + 4 && b.x < a.x + 4 && a.y < b.y + 3 && b.y < a.y + 3;
        expect(overlaps, `${a.name} overlaps ${b.name}`).toBe(false);
      }
    }
  });

  it("paints the fountain with water tiles", () => {
    const ground = tileLayer("ground").data;
    expect(ground[14 * MAP_WIDTH + 19]).toBe(TILES.water);
  });
});
