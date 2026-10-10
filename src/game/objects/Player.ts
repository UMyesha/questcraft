import * as Phaser from "phaser";
import {
  idleFrame,
  registerWalkAnimations,
  walkAnimationKey,
} from "../systems/animations";
import {
  PLAYER_SPEED,
  resolveMovement,
  type Direction,
  type DirectionalInput,
} from "../systems/movement";

export const PLAYER_TEXTURE = "player";

/** Draw order: ground 0, decor_below 1, actors 10, decor_above 20. */
export const DEPTH = { ground: 0, decorBelow: 1, actor: 10, decorAbove: 20 } as const;

/**
 * The player sprite. All movement decisions come from the pure
 * `resolveMovement`; this class only applies them to a Phaser body.
 */
export class Player {
  readonly sprite: Phaser.Physics.Arcade.Sprite;
  private facing: Direction = "down";

  constructor(scene: Phaser.Scene, x: number, y: number, textureKey: string = PLAYER_TEXTURE) {
    registerWalkAnimations(scene.anims, textureKey);
    this.sprite = scene.physics.add.sprite(x, y, textureKey, idleFrame("down"));
    this.sprite.setDepth(DEPTH.actor);

    const body = this.sprite.body as Phaser.Physics.Arcade.Body;
    // A short body around the feet: the character's head may overlap scenery
    // above it, which reads correctly in a top-down view.
    body.setSize(10, 7);
    body.setOffset(3, 9);
    body.setCollideWorldBounds(true);
  }

  get facingDirection(): Direction {
    return this.facing;
  }

  update(input: DirectionalInput): void {
    const movement = resolveMovement(input, PLAYER_SPEED, this.facing);
    this.sprite.setVelocity(movement.vx, movement.vy);
    if (movement.facing !== null) this.facing = movement.facing;

    if (movement.moving) {
      this.sprite.anims.play(walkAnimationKey(this.sprite.texture.key, this.facing), true);
    } else {
      this.sprite.anims.stop();
      this.sprite.setFrame(idleFrame(this.facing));
    }
  }

  freeze(): void {
    this.sprite.setVelocity(0, 0);
    this.sprite.anims.stop();
    this.sprite.setFrame(idleFrame(this.facing));
  }
}
