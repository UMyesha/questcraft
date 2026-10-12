import type * as PhaserNamespace from "phaser";
import { hexToPhaserColor, palette } from "./palette";
import { BASE_HEIGHT, BASE_WIDTH } from "./resolution";
import { BootScene } from "./scenes/BootScene";
import { HubScene } from "./scenes/HubScene";
import { PreloadScene } from "./scenes/PreloadScene";
import { UIScene } from "./scenes/UIScene";

/**
 * Phaser configuration implementing the pixel-perfect contract (docs/PLAN.md §E).
 *
 * `Scale.NONE` keeps the backing store at exactly 320x180 forever; GameCanvas
 * upscales the canvas with CSS by a whole number. Scale.FIT would pick a
 * fractional zoom and shimmer on every tilemap seam.
 */
export function createGameConfig(
  Phaser: typeof PhaserNamespace,
  parent: HTMLElement,
): PhaserNamespace.Types.Core.GameConfig {
  return {
    type: Phaser.WEBGL,
    parent,
    width: BASE_WIDTH,
    height: BASE_HEIGHT,
    backgroundColor: hexToPhaserColor(palette.ui.ground),
    pixelArt: true,
    render: {
      antialias: false,
      pixelArt: true,
      roundPixels: true,
      powerPreference: "high-performance",
    },
    scale: {
      mode: Phaser.Scale.NONE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    physics: {
      default: "arcade",
      arcade: {
        debug: false,
        fps: 60,
        fixedStep: true,
        gravity: { x: 0, y: 0 },
      },
    },
    input: {
      // Keyboard is bound to the game container, not window, so typing in a form
      // elsewhere on the page cannot walk the character (and vice versa).
      keyboard: { target: parent },
      gamepad: false,
    },
    // UIScene is launched in parallel by the world scene, not started in sequence.
    scene: [BootScene, PreloadScene, HubScene, UIScene],
  };
}
