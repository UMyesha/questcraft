import * as Phaser from "phaser";
import { gameCommands, gameEvents } from "../bridge/bus";
import { createTileThrottle, type TileThrottle } from "../bridge/timing";
import type { InteractableRef } from "../bridge/types";
import { worldStore } from "../bridge/worldStore";
import { DEPTH, Player } from "../objects/Player";
import { toColliderRects } from "../systems/collision";
import {
  DEFAULT_INTERACTION_RADIUS_PX,
  parseInteractables,
  pickNearest,
  refsEqual,
  toCandidates,
  type InteractionCandidate,
} from "../systems/interaction";
import type { DirectionalInput } from "../systems/movement";
import { SCENE_KEYS } from "./BootScene";
import type { UIScene } from "./UIScene";

/**
 * Everything a tile-based world scene needs, so later region maps are a subclass
 * rather than a copy/paste. The layer contract is enforced on load: a map that
 * is missing a layer fails loudly here instead of rendering half a world.
 *
 * This scene owns position, velocity, facing, camera and which interactable is
 * in range. It never calls `fetch`: discrete occurrences go out on `gameEvents`
 * and React does any I/O.
 */
const REQUIRED_TILE_LAYERS = ["ground", "decor_below", "decor_above"] as const;
const REQUIRED_OBJECT_LAYERS = ["collision", "spawns", "interactables"] as const;

type MovementKeys = Record<"W" | "A" | "S" | "D" | "UP" | "DOWN" | "LEFT" | "RIGHT", Phaser.Input.Keyboard.Key>;

export abstract class BaseWorldScene extends Phaser.Scene {
  protected abstract readonly mapKey: string;
  protected map!: Phaser.Tilemaps.Tilemap;
  protected player!: Player;
  private keys: MovementKeys | null = null;
  private candidates: InteractionCandidate[] = [];
  private focused: InteractableRef | null = null;
  private inputLocked = false;
  private tileThrottle: TileThrottle = createTileThrottle();
  private unsubscribers: Array<() => void> = [];

  create(): void {
    this.map = this.make.tilemap({ key: this.mapKey });
    const tilesets = this.map.tilesets.map((tileset) => {
      const added = this.map.addTilesetImage(tileset.name, tileset.name);
      if (!added) throw new Error(`Map "${this.mapKey}" needs a loaded image for tileset "${tileset.name}"`);
      return added;
    });

    for (const name of REQUIRED_TILE_LAYERS) {
      if (!this.map.getLayer(name)) throw new Error(`Map "${this.mapKey}" is missing tile layer "${name}"`);
    }
    for (const name of REQUIRED_OBJECT_LAYERS) {
      if (!this.map.getObjectLayer(name)) throw new Error(`Map "${this.mapKey}" is missing object layer "${name}"`);
    }

    this.createLayer("ground", tilesets, DEPTH.ground);
    this.createLayer("decor_below", tilesets, DEPTH.decorBelow);
    this.createLayer("decor_above", tilesets, DEPTH.decorAbove);

    const spawn = this.resolveSpawn();
    this.player = new Player(this, spawn.x, spawn.y);

    this.physics.world.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
    this.physics.add.collider(this.player.sprite, this.buildColliders());

    const camera = this.cameras.main;
    camera.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
    camera.setZoom(1);
    camera.startFollow(this.player.sprite, true, 0.15, 0.15);

    this.keys = this.input.keyboard?.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT") as MovementKeys | null;
    this.listenForInteract();

    this.candidates = toCandidates(
      parseInteractables(this.map.getObjectLayer("interactables")?.objects ?? []),
    );

    this.createAmbientLife();
    this.scene.launch(SCENE_KEYS.ui);
    this.listenForCommands();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.teardown());

    gameEvents.emit({ type: "game:scene-changed", scene: "Hub" });
    gameEvents.emit({ type: "game:ready" });
  }

  /** Subclass hook for scenery that moves. */
  protected createAmbientLife(): void {}

  protected ambientPoints(name: string): Phaser.Types.Tilemaps.TiledObject[] {
    return (this.map.getObjectLayer("ambient")?.objects ?? []).filter((object) => object.name === name);
  }

  private listenForCommands(): void {
    this.unsubscribers.push(
      gameCommands.on("ui:modal-opened", () => this.setInputLocked(true)),
      gameCommands.on("ui:modal-closed", () => this.setInputLocked(false)),
      gameCommands.on("camera:focus", (command) => {
        this.cameras.main.pan(
          command.tileX * 16 + 8,
          command.tileY * 16 + 8,
          command.durationMs ?? 600,
          "Sine.easeInOut",
        );
      }),
    );
  }

  /**
   * Keyboard isolation. While an overlay is open the gameplay keyboard plugin is
   * switched off entirely, so typing W/A/S/D or E into a form cannot walk or
   * interact — and the browser's own form handling is untouched.
   */
  private setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    const keyboard = this.input.keyboard;
    if (keyboard) {
      // resetKeys clears held state, so releasing a key behind a modal cannot
      // leave the character walking when input resumes.
      keyboard.resetKeys();
      keyboard.enabled = !locked;
    }
    this.player.freeze();
    this.uiScene()?.setPromptVisible(!locked);
  }

  private uiScene(): UIScene | undefined {
    return this.scene.get(SCENE_KEYS.ui) as UIScene | undefined;
  }

  override update(time: number): void {
    if (this.inputLocked) {
      this.snapCamera();
      return;
    }

    this.player.update(this.readInput());
    this.updateFocus();
    this.reportPosition(time);
    this.snapCamera();
  }

  private snapCamera(): void {
    // Lerped follow yields fractional scroll, which shears tilemaps even with
    // roundPixels on. Snapping here is what keeps the world crisp while moving.
    const camera = this.cameras.main;
    camera.scrollX = Math.round(camera.scrollX);
    camera.scrollY = Math.round(camera.scrollY);
  }

  private updateFocus(): void {
    const next = pickNearest(
      { x: this.player.sprite.x, y: this.player.sprite.y },
      this.candidates,
      DEFAULT_INTERACTION_RADIUS_PX,
    );
    if (refsEqual(next, this.focused)) return;
    this.focused = next;
    gameEvents.emit({ type: "game:interactable-focused", target: next });
  }

  /**
   * Interaction is event-driven rather than polled in `update`. Polling
   * `JustDown` loses a keypress that goes down and up inside a single frame —
   * Phaser clears the just-down flag on key release — so a quick tap, or any
   * press that straddles a dropped frame, would silently do nothing.
   *
   * The plugin only emits while it is enabled, which is how an open overlay
   * stops interaction; `event.repeat` filters the OS auto-repeat so holding E
   * cannot fire twice.
   */
  private listenForInteract(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) return;
    const onInteract = (event: KeyboardEvent) => {
      if (event.repeat || this.inputLocked || !this.focused) return;
      // Freeze first: the overlay opens over a stationary character.
      this.player.freeze();
      gameEvents.emit({ type: "game:interact", target: this.focused });
    };
    keyboard.on("keydown-E", onInteract);
    this.unsubscribers.push(() => keyboard.off("keydown-E", onInteract));
  }

  private reportPosition(time: number): void {
    const tileX = Math.floor(this.player.sprite.x / 16);
    const tileY = Math.floor(this.player.sprite.y / 16);
    const report = this.tileThrottle.update(time, tileX, tileY);
    if (report) gameEvents.emit({ type: "game:player-moved", ...report });
  }

  private teardown(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    this.tileThrottle.reset();
    this.focused = null;
  }

  private createLayer(name: string, tilesets: Phaser.Tilemaps.Tileset[], depth: number): void {
    const layer = this.map.createLayer(name, tilesets, 0, 0);
    if (!layer) throw new Error(`Map "${this.mapKey}" could not create layer "${name}"`);
    layer.setDepth(depth);
  }

  private buildColliders(): Phaser.Physics.Arcade.StaticGroup {
    const solids = this.physics.add.staticGroup();
    const objects = this.map.getObjectLayer("collision")?.objects ?? [];
    for (const rect of toColliderRects(objects)) {
      // Zones are invisible: collision geometry is independent of the artwork.
      const zone = this.add.zone(rect.centerX, rect.centerY, rect.width, rect.height);
      this.physics.add.existing(zone, true);
      solids.add(zone);
    }
    return solids;
  }

  /** The persisted hub position when there is one, else the map's spawn point. */
  private resolveSpawn(): { x: number; y: number } {
    const character = worldStore.getState().snapshot?.character;
    if (character) {
      return { x: character.hubTileX * 16 + 8, y: character.hubTileY * 16 + 8 };
    }
    const spawn = (this.map.getObjectLayer("spawns")?.objects ?? []).find(
      (object) => object.name === "player_default",
    );
    if (!spawn || spawn.x === undefined || spawn.y === undefined) {
      throw new Error(`Map "${this.mapKey}" is missing spawn point "player_default"`);
    }
    return { x: spawn.x, y: spawn.y };
  }

  private readInput(): DirectionalInput {
    const keys = this.keys;
    if (!keys) return { up: false, down: false, left: false, right: false };
    return {
      up: keys.W.isDown || keys.UP.isDown,
      down: keys.S.isDown || keys.DOWN.isDown,
      left: keys.A.isDown || keys.LEFT.isDown,
      right: keys.D.isDown || keys.RIGHT.isDown,
    };
  }
}
