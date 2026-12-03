import * as Phaser from "phaser";
import { gameCommands, gameEvents } from "../bridge/bus";
import type { InteractableRef } from "../bridge/types";
import { worldStore } from "../bridge/worldStore";
import { levelFromXp } from "@/domain/xp/curve";
import { floatText } from "../objects/FloatingText";
import { hexToPhaserColor, palette } from "../palette";
import { BASE_HEIGHT, BASE_WIDTH } from "../resolution";
import { planFx, type FxStep } from "../systems/patchApply";
import { FONT_KEY, SCENE_KEYS } from "./BootScene";

/**
 * The HUD and the interaction prompt, drawn on the same pixel grid as the world.
 *
 * Runs in parallel with the world scene and ignores the world camera, so the HUD
 * stays put while the map scrolls. A DOM overlay here would always look like a
 * web page with a game embedded in it — these indicators are game-native.
 *
 * It also plays the payoff. The DECISION of what to celebrate is not taken
 * here: `planFx` reads the patch and returns an ordered list of steps, and this
 * scene only performs them, one at a time through a queue so a rank-up can
 * never land on top of a level-up. A replayed completion plans nothing, which
 * is how a double-submit stays silent.
 */
const HUD_MARGIN = 4;
const XP_BAR_WIDTH = 72;
const XP_BAR_HEIGHT = 5;
const PROMPT_BOB_PIXELS = 2;
const BANNER_MS = 900;
const LEVEL_UP_MS = 1800;
const SHAKE_MS = 220;

export class UIScene extends Phaser.Scene {
  private focused: InteractableRef | null = null;
  private promptKey!: Phaser.GameObjects.BitmapText;
  private promptPanel!: Phaser.GameObjects.Graphics;
  private promptLabel!: Phaser.GameObjects.BitmapText;
  private levelLabel!: Phaser.GameObjects.BitmapText;
  private trackedLabel!: Phaser.GameObjects.BitmapText;
  private xpBar!: Phaser.GameObjects.Graphics;
  private bannerPanel!: Phaser.GameObjects.Graphics;
  private bannerLabel!: Phaser.GameObjects.BitmapText;
  private takeover!: Phaser.GameObjects.Graphics;
  private takeoverLabel!: Phaser.GameObjects.BitmapText;
  /** Drawn fill of the XP bar, tweened rather than snapped. */
  private xpFill = 0;
  private queue: FxStep[] = [];
  private playing = false;
  private unsubscribers: Array<() => void> = [];

  constructor() {
    super(SCENE_KEYS.ui);
  }

  create(): void {
    this.createHud();
    this.createPrompt();
    this.createCelebrationLayer();
    this.refreshHud();
    this.xpFill = this.targetXpFill();
    this.drawXpBar();

    this.unsubscribers.push(
      gameEvents.on("game:interactable-focused", (event) => this.setFocused(event.target)),
      // Phaser reads the shared store directly; React is not in this path.
      worldStore.subscribe(() => this.refreshHud()),
      // The patch has already been applied to the store by the time this fires,
      // so the HUD is showing the new truth and the FX only dress it.
      gameCommands.on("world:patch", (command) => this.enqueue(planFx(command.patch))),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.teardown());
  }

  private teardown(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
    this.queue = [];
    this.playing = false;
  }

  private createHud(): void {
    const panel = this.add.graphics();
    panel.fillStyle(hexToPhaserColor(palette.ui.shadow), 0.85);
    panel.fillRect(HUD_MARGIN - 2, HUD_MARGIN - 2, XP_BAR_WIDTH + 24, 20);

    this.levelLabel = this.add.bitmapText(HUD_MARGIN, HUD_MARGIN, FONT_KEY, "LV 1");
    this.levelLabel.setTint(hexToPhaserColor(palette.ui.panel));

    this.xpBar = this.add.graphics();

    this.trackedLabel = this.add.bitmapText(BASE_WIDTH - HUD_MARGIN, HUD_MARGIN, FONT_KEY, "");
    this.trackedLabel.setOrigin(1, 0);
    this.trackedLabel.setTint(hexToPhaserColor(palette.accent.gold));
  }

  private createPrompt(): void {
    this.promptKey = this.add.bitmapText(0, 0, FONT_KEY, "[E]");
    this.promptKey.setOrigin(0.5, 1);
    this.promptKey.setTint(hexToPhaserColor(palette.accent.gold));
    this.promptKey.setVisible(false);

    this.promptPanel = this.add.graphics();
    this.promptLabel = this.add.bitmapText(BASE_WIDTH / 2, BASE_HEIGHT - 12, FONT_KEY, "");
    this.promptLabel.setOrigin(0.5, 0);
    this.promptLabel.setTint(hexToPhaserColor(palette.ui.panel));

    // A small bob, so the prompt reads as an affordance rather than furniture.
    this.tweens.add({
      targets: this.promptKey,
      y: `-=${PROMPT_BOB_PIXELS}`,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  }

  private setFocused(target: InteractableRef | null): void {
    this.focused = target;
    const visible = target !== null;
    this.promptKey.setVisible(visible);
    this.promptLabel.setText(target?.promptText ?? "");
    this.promptPanel.clear();

    if (!target) return;
    const width = Math.max(40, this.promptLabel.width + 10);
    const x = Math.round(BASE_WIDTH / 2 - width / 2);
    this.promptPanel.fillStyle(hexToPhaserColor(palette.ui.shadow), 0.85);
    this.promptPanel.fillRect(x, BASE_HEIGHT - 15, width, 13);
    this.promptPanel.lineStyle(1, hexToPhaserColor(palette.ui.border), 1);
    this.promptPanel.strokeRect(x + 0.5, BASE_HEIGHT - 14.5, width - 1, 12);
  }

  /** Hidden while an overlay is open, restored when it closes. */
  setPromptVisible(visible: boolean): void {
    this.promptKey.setVisible(visible && this.focused !== null);
    this.promptLabel.setVisible(visible);
    this.promptPanel.setVisible(visible);
  }

  private refreshHud(): void {
    const snapshot = worldStore.getState().snapshot;
    if (!snapshot) return;

    // The DOMAIN decides the level and the progress within it; this only draws.
    this.levelLabel.setText(`LV ${levelFromXp(snapshot.character.totalXp).level}`);

    const trackedId = snapshot.character.trackedQuestId;
    const tracked = trackedId ? snapshot.quests.find((quest) => quest.questId === trackedId) : undefined;
    this.trackedLabel.setText(tracked ? tracked.title.toUpperCase() : "");

    // Outside a celebration the bar snaps; during one, the XP_GAIN step tweens
    // it so the fill is something you watch rather than something you missed.
    if (!this.playing) {
      this.xpFill = this.targetXpFill();
      this.drawXpBar();
    }
  }

  /** The fill the ledger-backed total implies, in [0, 1]. */
  private targetXpFill(): number {
    const snapshot = worldStore.getState().snapshot;
    if (!snapshot) return 0;
    const { progress } = levelFromXp(snapshot.character.totalXp);
    return Math.min(1, Math.max(0, progress));
  }

  private drawXpBar(): void {
    const x = HUD_MARGIN;
    const y = HUD_MARGIN + 10;
    this.xpBar.clear();
    this.xpBar.fillStyle(hexToPhaserColor(palette.ui.border), 1);
    this.xpBar.fillRect(x, y, XP_BAR_WIDTH, XP_BAR_HEIGHT);
    this.xpBar.fillStyle(hexToPhaserColor(palette.accent.goldDark), 1);
    this.xpBar.fillRect(x + 1, y + 1, XP_BAR_WIDTH - 2, XP_BAR_HEIGHT - 2);
    const filled = Math.round((XP_BAR_WIDTH - 2) * this.xpFill);
    if (filled > 0) {
      this.xpBar.fillStyle(hexToPhaserColor(palette.accent.gold), 1);
      this.xpBar.fillRect(x + 1, y + 1, filled, XP_BAR_HEIGHT - 2);
    }
  }

  /* ── Celebrations ──────────────────────────────────────────────────── */

  private createCelebrationLayer(): void {
    this.bannerPanel = this.add.graphics();
    this.bannerPanel.setDepth(40);
    this.bannerLabel = this.add.bitmapText(BASE_WIDTH / 2, 30, FONT_KEY, "");
    this.bannerLabel.setOrigin(0.5, 0);
    this.bannerLabel.setDepth(41);
    this.bannerLabel.setTint(hexToPhaserColor(palette.accent.gold));
    this.bannerLabel.setVisible(false);

    // The level-up takeover: above everything, hidden until it is earned.
    this.takeover = this.add.graphics();
    this.takeover.setDepth(60);
    this.takeover.setVisible(false);
    this.takeoverLabel = this.add.bitmapText(BASE_WIDTH / 2, BASE_HEIGHT / 2 - 4, FONT_KEY, "");
    this.takeoverLabel.setOrigin(0.5, 0.5);
    this.takeoverLabel.setDepth(61);
    this.takeoverLabel.setVisible(false);
  }

  /**
   * One step at a time. Overlapping celebrations is the fastest way to make a
   * payoff feel broken, so the queue is strictly sequential and each step
   * reports completion on the bus — which is what React waits for before it
   * takes the overlay down.
   */
  private enqueue(steps: readonly FxStep[]): void {
    if (steps.length === 0) return;
    this.queue.push(...steps);
    if (!this.playing) void this.drain();
  }

  private async drain(): Promise<void> {
    this.playing = true;
    while (this.queue.length > 0) {
      const step = this.queue.shift() as FxStep;
      try {
        await this.play(step);
      } finally {
        gameEvents.emit({ type: "game:fx-finished", effect: step.kind });
      }
    }
    this.playing = false;
    // Whatever the celebration showed, the bar ends where the ledger says.
    this.xpFill = this.targetXpFill();
    this.drawXpBar();
  }

  private async play(step: FxStep): Promise<void> {
    switch (step.kind) {
      case "QUEST_COMPLETE":
        return this.banner("QUEST CLEARED");
      case "XP_GAIN":
        return this.playXpGain(step.amount);
      case "SKILL_RANK_UP":
        return this.playRankUp(step.skillId, step.rank);
      case "QUEST_READY":
        return this.banner(
          step.questIds.length === 1 ? "A NEW PATH OPENS" : `${step.questIds.length} NEW PATHS OPEN`,
        );
      case "LEVEL_UP":
        return this.playLevelUp(step.level);
      case "CAMPAIGN_CLEARED":
        return this.banner("THE CAMPAIGN IS CLEARED");
    }
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  /** Where the player is on screen, so text floats off the sprite itself. */
  private playerScreenPosition(): { x: number; y: number } {
    const world = this.scene.get(SCENE_KEYS.hub) as
      | { player?: { sprite: { x: number; y: number } }; cameras: { main: Phaser.Cameras.Scene2D.Camera } }
      | undefined;
    const sprite = world?.player?.sprite;
    const camera = world?.cameras?.main;
    if (!sprite || !camera) return { x: BASE_WIDTH / 2, y: BASE_HEIGHT / 2 };
    return { x: sprite.x - camera.scrollX, y: sprite.y - camera.scrollY - 6 };
  }

  private async playXpGain(amount: number): Promise<void> {
    const { x, y } = this.playerScreenPosition();
    floatText(this, x, y, `+${amount} XP`, hexToPhaserColor(palette.accent.gold));

    // The bar fills while the number rises, rather than after it.
    const target = this.targetXpFill();
    await new Promise<void>((resolve) => {
      this.tweens.addCounter({
        from: this.xpFill,
        // A level-up resets progress toward the next level, so the bar would
        // tween backwards; run it to full instead and let the takeover reset it.
        to: target < this.xpFill ? 1 : target,
        duration: 700,
        ease: "Sine.easeOut",
        onUpdate: (tween) => {
          this.xpFill = tween.getValue() ?? this.xpFill;
          this.drawXpBar();
        },
        onComplete: () => resolve(),
      });
    });
  }

  private async playRankUp(skillId: string, rank: string): Promise<void> {
    const snapshot = worldStore.getState().snapshot;
    const name = snapshot?.skills.find((skill) => skill.id === skillId)?.name ?? "SKILL";
    this.banner(`${name.toUpperCase()} — ${rank}`);
    // A short, sharp shake: earned, not punishing.
    this.cameras.main.shake(SHAKE_MS, 0.004);
    await this.wait(BANNER_MS);
    this.hideBanner();
  }

  private async playLevelUp(level: number): Promise<void> {
    this.takeover.clear();
    this.takeover.fillStyle(hexToPhaserColor(palette.ui.textInverse), 1);
    this.takeover.fillRect(0, 0, BASE_WIDTH, BASE_HEIGHT);
    this.takeover.setAlpha(0);
    this.takeover.setVisible(true);
    this.takeoverLabel.setText(`LEVEL ${level}`);
    this.takeoverLabel.setTint(hexToPhaserColor(palette.ui.shadow));
    this.takeoverLabel.setAlpha(0);
    this.takeoverLabel.setVisible(true);

    await new Promise<void>((resolve) => {
      this.tweens.add({
        targets: [this.takeover, this.takeoverLabel],
        alpha: { from: 0, to: 1 },
        duration: 220,
        yoyo: true,
        hold: LEVEL_UP_MS - 440,
        onComplete: () => resolve(),
      });
    });

    this.takeover.setVisible(false);
    this.takeoverLabel.setVisible(false);
  }

  private banner(message: string): Promise<void> {
    this.bannerLabel.setText(message);
    this.bannerLabel.setVisible(true);
    const width = Math.max(60, this.bannerLabel.width + 12);
    const x = Math.round(BASE_WIDTH / 2 - width / 2);
    this.bannerPanel.clear();
    this.bannerPanel.fillStyle(hexToPhaserColor(palette.ui.shadow), 0.85);
    this.bannerPanel.fillRect(x, 26, width, 14);
    this.bannerPanel.lineStyle(1, hexToPhaserColor(palette.accent.gold), 1);
    this.bannerPanel.strokeRect(x + 0.5, 26.5, width - 1, 13);

    return this.wait(BANNER_MS).then(() => this.hideBanner());
  }

  private hideBanner(): void {
    this.bannerLabel.setVisible(false);
    this.bannerPanel.clear();
  }

  override update(): void {
    if (!this.focused) return;
    // UIScene does not scroll, so convert the world position by hand.
    const world = this.scene.get(SCENE_KEYS.hub);
    const camera = world?.cameras?.main;
    if (!camera) return;
    this.promptKey.x = Math.round(this.focused.tileX * 16 + 8 - camera.scrollX);
    const baseY = Math.round(this.focused.tileY * 16 - camera.scrollY);
    if (Math.abs(this.promptKey.y - baseY) > PROMPT_BOB_PIXELS + 1) this.promptKey.y = baseY;
  }
}
