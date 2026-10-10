import * as Phaser from "phaser";

export const SCENE_KEYS = {
  boot: "Boot",
  preload: "Preload",
  hub: "Hub",
} as const;

/** Hands straight to Preload; exists so later phases have a place for pre-load setup. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENE_KEYS.boot);
  }

  create(): void {
    this.scene.start(SCENE_KEYS.preload);
  }
}
