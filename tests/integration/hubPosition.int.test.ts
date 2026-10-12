import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getOwnedCharacter, saveHubPosition } from "@/server/services/characterService";
import { buildWorldSnapshot } from "@/server/snapshot";
import { HUB_MAP_HEIGHT, HUB_MAP_WIDTH } from "@/server/validation";
import { createCharacter, createUser, db, resetDatabase } from "./helpers";

/**
 * Hub position persistence. Coarse tiles only: Phaser owns movement at runtime,
 * and there is deliberately no per-frame write path.
 */
describe("hub position", () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  it("round-trips a written position", async () => {
    const user = await createUser();
    await createCharacter(user.id);

    const saved = await saveHubPosition(user.id, { tileX: 12, tileY: 7 });
    expect(saved.ok).toBe(true);

    const reloaded = await getOwnedCharacter(user.id);
    expect([reloaded?.hubTileX, reloaded?.hubTileY]).toEqual([12, 7]);
  });

  it("survives a reload through the snapshot the page receives", async () => {
    const user = await createUser();
    await createCharacter(user.id);
    await saveHubPosition(user.id, { tileX: 3, tileY: 25 });

    const snapshot = await buildWorldSnapshot(user.id);
    expect([snapshot?.character.hubTileX, snapshot?.character.hubTileY]).toEqual([3, 25]);
  });

  it("starts at the map's spawn tile", async () => {
    const user = await createUser();
    await createCharacter(user.id);
    expect(await getOwnedCharacter(user.id)).toMatchObject({ hubTileX: 20, hubTileY: 18 });
  });

  it.each([
    ["negative x", { tileX: -1, tileY: 5 }],
    ["negative y", { tileX: 5, tileY: -1 }],
    ["x past the east edge", { tileX: HUB_MAP_WIDTH, tileY: 5 }],
    ["y past the south edge", { tileX: 5, tileY: HUB_MAP_HEIGHT }],
    ["fractional", { tileX: 5.5, tileY: 5 }],
    ["not a number", { tileX: Number.NaN, tileY: 5 }],
  ])("rejects an out-of-map position: %s", async (_label, position) => {
    const user = await createUser();
    await createCharacter(user.id);

    expect(await saveHubPosition(user.id, position)).toEqual({ ok: false, error: "E_INVALID_POSITION" });
    // The stored position is untouched.
    expect(await getOwnedCharacter(user.id)).toMatchObject({ hubTileX: 20, hubTileY: 18 });
  });

  it("accepts the extreme in-bounds tiles", async () => {
    const user = await createUser();
    await createCharacter(user.id);

    expect((await saveHubPosition(user.id, { tileX: 0, tileY: 0 })).ok).toBe(true);
    expect(
      (await saveHubPosition(user.id, { tileX: HUB_MAP_WIDTH - 1, tileY: HUB_MAP_HEIGHT - 1 })).ok,
    ).toBe(true);
  });

  it("cannot be written by another user", async () => {
    const alice = await createUser();
    const bob = await createUser();
    await createCharacter(alice.id, { name: "Alice" });
    const bobCharacter = await createCharacter(bob.id, { name: "Bob" });

    await saveHubPosition(alice.id, { tileX: 1, tileY: 1 });

    const bobs = await db.character.findUniqueOrThrow({
      where: { id: bobCharacter.id },
      select: { hubTileX: true, hubTileY: true },
    });
    expect([bobs.hubTileX, bobs.hubTileY]).toEqual([20, 18]);
  });

  it("reports when the signed-in user has no character yet", async () => {
    const user = await createUser();
    expect(await saveHubPosition(user.id, { tileX: 4, tileY: 4 })).toEqual({
      ok: false,
      error: "E_NO_CHARACTER",
    });
  });
});
