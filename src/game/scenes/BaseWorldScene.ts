import * as Phaser from "phaser";
import { DEPTH, Player } from "../objects/Player";
import { toColliderRects } from "../systems/collision";
import type { DirectionalInput } from "../systems/movement";

/**
 * Everything a tile-based world scene needs, so later region maps are a subclass
 * rather than a copy/paste. The layer contract is enforced on load: a map that
 * is missing a layer fails loudly here instead of rendering half a world.
 */
const REQUIRED_TILE_LAYERS = ["ground", "decor_below", "decor_above"] as const;
const REQUIRED_OBJECT_LAYERS = ["collision", "spawns", "interactables"] as const;

type MovementKeys = Record<"W" | "A" | "S" | "D" | "UP" | "DOWN" | "LEFT" | "RIGHT", Phaser.Input.Keyboard.Key>;

export abstract class BaseWorldScene extends Phaser.Scene {
  protected abstract readonly mapKey: string;
  protected map!: Phaser.Tilemaps.Tilemap;
  protected player!: Player;
  private keys: MovementKeys | null = null;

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

    const spawn = this.spawnPoint("player_default");
    this.player = new Player(this, spawn.x, spawn.y);

    this.physics.world.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
    this.physics.add.collider(this.player.sprite, this.buildColliders());

    const camera = this.cameras.main;
    camera.setBounds(0, 0, this.map.widthInPixels, this.map.heightInPixels);
    camera.setZoom(1);
    camera.startFollow(this.player.sprite, true, 0.15, 0.15);

    this.keys = this.input.keyboard?.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT") as MovementKeys | null;

    this.createAmbientLife();
  }

  /** Subclass hook for scenery that moves. */
  protected createAmbientLife(): void {}

  protected ambientPoints(name: string): Phaser.Types.Tilemaps.TiledObject[] {
    return (this.map.getObjectLayer("ambient")?.objects ?? []).filter((object) => object.name === name);
  }

  override update(): void {
    this.player.update(this.readInput());

    // Lerped follow yields fractional scroll, which shears tilemaps even with
    // roundPixels on. Snapping here is what keeps the world crisp while moving.
    const camera = this.cameras.main;
    camera.scrollX = Math.round(camera.scrollX);
    camera.scrollY = Math.round(camera.scrollY);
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

  private spawnPoint(name: string): { x: number; y: number } {
    const spawn = (this.map.getObjectLayer("spawns")?.objects ?? []).find((object) => object.name === name);
    if (!spawn || spawn.x === undefined || spawn.y === undefined) {
      throw new Error(`Map "${this.mapKey}" is missing spawn point "${name}"`);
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
