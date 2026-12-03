import * as Phaser from "phaser";
import { FONT_KEY } from "../scenes/BootScene";

/**
 * `+120 XP` rising off the sprite, in the same 8x8 bitmap font as everything
 * else in the frame.
 *
 * This is the reward feedback the frozen plan insists on INSTEAD of a toast
 * library: a DOM notification sliding in from a corner would announce that this
 * is a web page with a game in it. It rises, fades, and destroys itself.
 */
const RISE_PIXELS = 14;
const DURATION_MS = 1100;

export function floatText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  message: string,
  tint: number,
): Phaser.GameObjects.BitmapText {
  const text = scene.add.bitmapText(Math.round(x), Math.round(y), FONT_KEY, message);
  text.setOrigin(0.5, 1);
  text.setTint(tint);
  // Above the HUD panel, which is the only other thing UIScene draws.
  text.setDepth(50);

  scene.tweens.add({
    targets: text,
    y: Math.round(y) - RISE_PIXELS,
    alpha: { from: 1, to: 0 },
    duration: DURATION_MS,
    ease: "Sine.easeOut",
    onComplete: () => text.destroy(),
  });

  return text;
}
