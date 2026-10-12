import * as Phaser from "phaser";
import { hexToPhaserColor, palette } from "../palette";
import { FRAME_SIZE } from "../systems/animations";
import { BASE_HEIGHT, BASE_WIDTH } from "../resolution";
import { FONT_KEY, SCENE_KEYS } from "./BootScene";

/** Texture keys must match the tileset names inside hub.tmj. */
export const TILESET_KEYS = ["floor", "house", "nature", "water"] as const;

export const SPRITE_KEYS = {
  player: "player",
  villager: "villager",
  ripples: "water-ripples",
  flag: "flag",
} as const;

export const MAP_KEYS = { hub: "hub" } as const;

/**
 * Loads the world. The progress indicator is an in-world filling flask rather
 * than a progress bar — loading is part of the game frame, not a web page.
 */
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.preload);
  }

  preload(): void {
    this.drawFlask();

    this.load.tilemapTiledJSON(MAP_KEYS.hub, "/game/maps/hub.tmj");
    for (const key of TILESET_KEYS) this.load.image(key, `/game/tilesets/${key}.png`);

    const frame = { frameWidth: FRAME_SIZE, frameHeight: FRAME_SIZE };
    this.load.spritesheet(SPRITE_KEYS.player, "/game/sprites/player-walk.png", frame);
    this.load.spritesheet(SPRITE_KEYS.villager, "/game/sprites/villager-walk.png", frame);
    this.load.spritesheet(SPRITE_KEYS.ripples, "/game/props/water-ripples.png", frame);
    this.load.spritesheet(SPRITE_KEYS.flag, "/game/props/flag-red.png", frame);

    // Bitmap font, never a TTF: Phaser's Text object antialiases, which looks
    // wrong beside 16px tiles.
    this.load.bitmapFont(FONT_KEY, "/game/fonts/font8x8.png", "/game/fonts/font8x8.xml");
  }

  create(): void {
    this.scene.start(SCENE_KEYS.hub);
  }

  private drawFlask(): void {
    const width = 24;
    const height = 32;
    const x = Math.round(BASE_WIDTH / 2 - width / 2);
    const y = Math.round(BASE_HEIGHT / 2 - height / 2);

    const outline = this.add.graphics();
    outline.fillStyle(hexToPhaserColor(palette.ui.border), 1);
    outline.fillRect(x - 1, y - 1, width + 2, height + 2);
    outline.fillStyle(hexToPhaserColor(palette.ui.shadow), 1);
    outline.fillRect(x, y, width, height);

    const potion = this.add.graphics();
    this.load.on(Phaser.Loader.Events.PROGRESS, (value: number) => {
      const filled = Math.max(1, Math.round(height * value));
      potion.clear();
      potion.fillStyle(hexToPhaserColor(palette.accent.arcane), 1);
      potion.fillRect(x, y + height - filled, width, filled);
      potion.fillStyle(hexToPhaserColor(palette.accent.arcaneLight), 1);
      potion.fillRect(x, y + height - filled, width, 1);
    });
  }
}
