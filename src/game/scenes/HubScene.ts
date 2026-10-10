import * as Phaser from "phaser";
import { DEPTH } from "../objects/Player";
import { idleFrame, registerWalkAnimations, walkAnimationKey } from "../systems/animations";
import type { Direction } from "../systems/movement";
import { SCENE_KEYS } from "./BootScene";
import { BaseWorldScene } from "./BaseWorldScene";
import { MAP_KEYS, SPRITE_KEYS } from "./PreloadScene";

const AMBIENT_FRAME_RATE = 6;
const NPC_SPEED = 28;

/**
 * Guild Town. A static room with one sprite in it reads as a menu, so the hub
 * always has something moving: the fountain ripples, the guild flag, and a
 * villager walking a patrol.
 */
export class HubScene extends BaseWorldScene {
  protected readonly mapKey = MAP_KEYS.hub;

  constructor() {
    super(SCENE_KEYS.hub);
  }

  protected override createAmbientLife(): void {
    this.loopAnimation(SPRITE_KEYS.ripples);
    this.loopAnimation(SPRITE_KEYS.flag);

    for (const marker of this.ambientPoints("fountain_ripples")) {
      this.add
        .sprite(marker.x ?? 0, marker.y ?? 0, SPRITE_KEYS.ripples)
        .setDepth(DEPTH.decorBelow)
        .play(SPRITE_KEYS.ripples);
    }

    for (const marker of this.ambientPoints("flag")) {
      this.add
        .sprite(marker.x ?? 0, marker.y ?? 0, SPRITE_KEYS.flag)
        .setDepth(DEPTH.decorBelow)
        .play(SPRITE_KEYS.flag);
    }

    this.createPatrollingVillager();
  }

  private loopAnimation(key: string): void {
    if (this.anims.exists(key)) return;
    this.anims.create({
      key,
      frames: this.anims.generateFrameNumbers(key, { start: 0, end: 3 }),
      frameRate: AMBIENT_FRAME_RATE,
      repeat: -1,
    });
  }

  private createPatrollingVillager(): void {
    const route = this.ambientPoints("npc_patrol").map((point) => ({ x: point.x ?? 0, y: point.y ?? 0 }));
    if (route.length < 2) return;

    registerWalkAnimations(this.anims, SPRITE_KEYS.villager);
    const start = route[0]!;
    const villager = this.add.sprite(start.x, start.y, SPRITE_KEYS.villager, idleFrame("down"));
    villager.setDepth(DEPTH.actor);

    let leg = 0;
    const walkNextLeg = (): void => {
      const from = route[leg % route.length]!;
      const to = route[(leg + 1) % route.length]!;
      const distance = Phaser.Math.Distance.Between(from.x, from.y, to.x, to.y);
      villager.play(walkAnimationKey(SPRITE_KEYS.villager, headingOf(from, to)), true);
      this.tweens.add({
        targets: villager,
        x: to.x,
        y: to.y,
        duration: (distance / NPC_SPEED) * 1000,
        onComplete: () => {
          leg += 1;
          walkNextLeg();
        },
      });
    };
    walkNextLeg();
  }
}

function headingOf(from: { x: number; y: number }, to: { x: number; y: number }): Direction {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "down" : "up";
}
