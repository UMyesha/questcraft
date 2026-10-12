import { INTERACTABLE_KINDS, type InteractableKind, type InteractableRef } from "../bridge/types";

/**
 * Interaction selection — the pure half, testable without Phaser.
 *
 * Two adjacent interactables producing a flickering prompt is a real bug, so
 * selection is deterministic: nearest wins, and an exact tie is broken by the
 * stable object id rather than by iteration order.
 */

export const DEFAULT_INTERACTION_RADIUS_PX = 24;

export interface InteractionCandidate {
  readonly ref: InteractableRef;
  /** World pixel position of the interactable. */
  readonly x: number;
  readonly y: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Distances are compared squared; this absorbs float noise on exact ties. */
const EPSILON = 1e-6;

export function pickNearest(
  player: Point,
  candidates: readonly InteractionCandidate[],
  radiusPx: number = DEFAULT_INTERACTION_RADIUS_PX,
): InteractableRef | null {
  const radiusSquared = radiusPx * radiusPx;
  let best: InteractionCandidate | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const dx = candidate.x - player.x;
    const dy = candidate.y - player.y;
    const distance = dx * dx + dy * dy;
    if (distance > radiusSquared) continue;

    if (best === null || distance < bestDistance - EPSILON) {
      best = candidate;
      bestDistance = distance;
      continue;
    }
    // Exact tie: the stable id decides, so focus never flickers.
    if (Math.abs(distance - bestDistance) <= EPSILON && candidate.ref.id < best.ref.id) {
      best = candidate;
      bestDistance = distance;
    }
  }

  return best?.ref ?? null;
}

/** The parts of a Tiled object this needs. */
export interface TiledInteractableLike {
  readonly id?: number;
  readonly name?: string;
  readonly type?: string;
  readonly x?: number;
  readonly y?: number;
  readonly properties?: ReadonlyArray<{ name: string; value: unknown }> | Record<string, unknown>;
}

function propertyOf(object: TiledInteractableLike, key: string): string | undefined {
  const properties = object.properties;
  if (!properties) return undefined;
  // Tiled JSON uses an array; some Phaser versions hand back a plain object.
  if (Array.isArray(properties)) {
    const found = properties.find((property) => property.name === key);
    return typeof found?.value === "string" ? found.value : undefined;
  }
  const value = (properties as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

function isInteractableKind(value: string | undefined): value is InteractableKind {
  return value !== undefined && (INTERACTABLE_KINDS as readonly string[]).includes(value);
}

/**
 * Turns the map's `interactables` object layer into typed refs. Objects without
 * a recognised kind are skipped rather than guessed at: generated content can
 * never invent an interaction the game does not implement.
 */
export function parseInteractables(
  objects: readonly TiledInteractableLike[],
  tileSize = 16,
): InteractableRef[] {
  const refs: InteractableRef[] = [];
  for (const object of objects) {
    const kind = propertyOf(object, "kind") ?? object.type;
    if (!isInteractableKind(kind)) continue;

    const x = object.x ?? 0;
    const y = object.y ?? 0;
    const targetId = propertyOf(object, "targetId");
    refs.push({
      id: object.name && object.name !== "" ? object.name : `interactable-${object.id ?? refs.length}`,
      kind,
      ...(targetId ? { targetId } : {}),
      promptText: propertyOf(object, "promptText") ?? "Interact",
      tileX: Math.floor(x / tileSize),
      tileY: Math.floor(y / tileSize),
    });
  }
  return refs;
}

/** Candidate list for `pickNearest`, from parsed refs. */
export function toCandidates(refs: readonly InteractableRef[], tileSize = 16): InteractionCandidate[] {
  return refs.map((ref) => ({
    ref,
    x: ref.tileX * tileSize + tileSize / 2,
    y: ref.tileY * tileSize + tileSize / 2,
  }));
}

export function refsEqual(a: InteractableRef | null, b: InteractableRef | null): boolean {
  if (a === null || b === null) return a === b;
  return a.id === b.id;
}
