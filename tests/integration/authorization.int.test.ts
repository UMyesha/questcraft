import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ownedCharacterByIdWhere, ownedCharacterWhere } from "@/server/ownership";
import { createCharacter as createCharacterService, getOwnedCharacter, saveHubPosition } from "@/server/services/characterService";
import { buildWorldSnapshot } from "@/server/snapshot";
import { createCharacter, createTinyCampaign, createUser, db, resetDatabase } from "./helpers";

/**
 * Ownership comes from the session user id, never from a client-supplied id.
 * These tests try the attacks that matter: knowing someone else's character id
 * must buy nothing at all.
 */
describe("cross-user isolation", () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  const twoPlayers = async () => {
    const alice = await createUser();
    const bob = await createUser();
    const aliceCharacter = await createCharacter(alice.id, { name: "Alice" });
    const bobCharacter = await createCharacter(bob.id, { name: "Bob" });
    return { alice, bob, aliceCharacter, bobCharacter };
  };

  it("A cannot read B's character", async () => {
    const { alice, bobCharacter } = await twoPlayers();
    const seen = await getOwnedCharacter(alice.id);

    expect(seen?.id).not.toBe(bobCharacter.id);
    expect(seen?.name).toBe("Alice");
  });

  it("knowing B's character id does not grant access", async () => {
    const { alice, bobCharacter } = await twoPlayers();
    // The id is in the WHERE clause together with the owner, so it cannot match.
    const row = await db.character.findFirst({
      where: ownedCharacterByIdWhere(alice.id, bobCharacter.id),
    });
    expect(row).toBeNull();
  });

  it("A cannot mutate B's character", async () => {
    const { alice, bob, bobCharacter } = await twoPlayers();
    await saveHubPosition(alice.id, { tileX: 5, tileY: 5 });

    const bobsCharacter = await db.character.findUniqueOrThrow({
      where: { id: bobCharacter.id },
      select: { hubTileX: true, hubTileY: true },
    });
    expect([bobsCharacter.hubTileX, bobsCharacter.hubTileY]).toEqual([20, 18]);

    const alices = await getOwnedCharacter(alice.id);
    expect([alices?.hubTileX, alices?.hubTileY]).toEqual([5, 5]);
    expect(bob.id).not.toBe(alice.id);
  });

  it("A cannot obtain B's snapshot", async () => {
    const { alice, bob, bobCharacter } = await twoPlayers();
    await createTinyCampaign(bobCharacter.id);

    const aliceSnapshot = await buildWorldSnapshot(alice.id);
    const bobSnapshot = await buildWorldSnapshot(bob.id);

    expect(aliceSnapshot?.character.id).not.toBe(bobCharacter.id);
    expect(aliceSnapshot?.campaign).toBeNull();
    expect(aliceSnapshot?.quests).toEqual([]);
    expect(bobSnapshot?.quests.length).toBeGreaterThan(0);
  });

  it("a user with no character gets no snapshot rather than someone else's", async () => {
    const stranger = await createUser();
    expect(await buildWorldSnapshot(stranger.id)).toBeNull();
  });

  it("scopes every character query by owner", () => {
    expect(ownedCharacterWhere("user-1")).toEqual({ userId: "user-1" });
    expect(ownedCharacterByIdWhere("user-1", "char-9")).toEqual({ id: "char-9", userId: "user-1" });
  });
});

describe("character creation", () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.$disconnect();
  });

  it("creates exactly one character", async () => {
    const user = await createUser();
    const created = await createCharacterService(user.id, { name: "Nin", spriteKey: "ninja-green" });

    expect(created.ok).toBe(true);
    expect(await db.character.count({ where: { userId: user.id } })).toBe(1);
  });

  it("is safe under a double submit", async () => {
    const user = await createUser();
    const [first, second] = await Promise.all([
      createCharacterService(user.id, { name: "Nin", spriteKey: "ninja-green" }),
      createCharacterService(user.id, { name: "Nin", spriteKey: "ninja-blue" }),
    ]);

    expect(first.ok && second.ok).toBe(true);
    expect(await db.character.count({ where: { userId: user.id } })).toBe(1);
  });

  it("starts at level 1 with no XP at the hub spawn", async () => {
    const user = await createUser();
    const created = await createCharacterService(user.id, { name: "Nin", spriteKey: "ninja-red" });

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.value).toMatchObject({ level: 1, totalXp: 0, hubTileX: 20, hubTileY: 18 });
  });

  it("rejects an invalid name or an unapproved sprite", async () => {
    const user = await createUser();
    expect(await createCharacterService(user.id, { name: "x", spriteKey: "ninja-green" })).toEqual({
      ok: false,
      error: "E_INVALID_INPUT",
    });
    expect(
      await createCharacterService(user.id, { name: "Nin", spriteKey: "borrowed-from-elsewhere" as never }),
    ).toEqual({ ok: false, error: "E_INVALID_INPUT" });
    expect(await db.character.count()).toBe(0);
  });
});
