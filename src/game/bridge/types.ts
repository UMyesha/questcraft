/**
 * The React↔Phaser contract.
 *
 * Deliberately imports nothing from Phaser or React: the contract outlives any
 * particular game instance, and both sides depend on it rather than on each
 * other.
 *
 * Two one-way buses, not one bidirectional one. A single bus invites feedback
 * loops and makes "who is allowed to cause what" unreadable at the import site.
 *   gameEvents   Phaser → React, things that HAPPENED (past tense)
 *   gameCommands React → Phaser, ORDERS (imperative mood)
 */
import type { WorldPatch, WorldSnapshot } from "@/domain/world/snapshot.types";

export const SCENE_KEYS_LIST = ["Boot", "Preload", "Hub", "UI"] as const;
export type SceneKey = (typeof SCENE_KEYS_LIST)[number];

/** The five hub locations from the frozen plan. */
export const INTERACTABLE_KINDS = [
  "QUEST_BOARD",
  "GUILD_MASTER",
  "ACADEMY_DOOR",
  "WORKSHOP_DOOR",
  "CHARACTER_MIRROR",
] as const;
export type InteractableKind = (typeof INTERACTABLE_KINDS)[number];

export interface InteractableRef {
  /** Stable id from the Tiled object layer; also the tie-break for focus. */
  readonly id: string;
  readonly kind: InteractableKind;
  /** Region/quest id for kinds that address one; unused in Phase 4. */
  readonly targetId?: string;
  readonly promptText: string;
  readonly tileX: number;
  readonly tileY: number;
}

export type FxKind =
  | "QUEST_COMPLETE"
  | "XP_GAIN"
  | "SKILL_RANK_UP"
  | "QUEST_READY"
  | "LEVEL_UP"
  | "CAMPAIGN_CLEARED"
  /** Reserved for the Phase 7 portal choreography; nothing plays it yet. */
  | "REGION_UNLOCK";

/** Phaser → React. Things that happened. */
export type GameEvent =
  | { readonly type: "game:ready" }
  | { readonly type: "game:scene-changed"; readonly scene: SceneKey }
  | { readonly type: "game:interactable-focused"; readonly target: InteractableRef | null }
  | { readonly type: "game:interact"; readonly target: InteractableRef }
  /** Throttled to ~4Hz — never per frame. */
  | { readonly type: "game:player-moved"; readonly tileX: number; readonly tileY: number }
  | { readonly type: "game:fx-finished"; readonly effect: FxKind }
  | { readonly type: "game:error"; readonly message: string };

/** React → Phaser. Orders. */
export type GameCommand =
  | { readonly type: "world:snapshot"; readonly snapshot: WorldSnapshot }
  | { readonly type: "world:patch"; readonly patch: WorldPatch }
  | { readonly type: "ui:modal-opened" }
  | { readonly type: "ui:modal-closed"; readonly refocus?: InteractableRef }
  | { readonly type: "camera:focus"; readonly tileX: number; readonly tileY: number; readonly durationMs?: number }
  | { readonly type: "scene:goto"; readonly scene: SceneKey }
  | { readonly type: "fx:play"; readonly effect: FxKind; readonly payload?: unknown };

export type GameEventType = GameEvent["type"];
export type GameCommandType = GameCommand["type"];
