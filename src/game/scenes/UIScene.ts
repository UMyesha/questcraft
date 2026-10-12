import * as Phaser from "phaser";
import { gameEvents } from "../bridge/bus";
import type { InteractableRef } from "../bridge/types";
import { worldStore } from "../bridge/worldStore";
import { levelFromXp } from "@/domain/xp/curve";
import { hexToPhaserColor, palette } from "../palette";
import { BASE_HEIGHT, BASE_WIDTH } from "../resolution";
import { FONT_KEY, SCENE_KEYS } from "./BootScene";

/**
 * The HUD and the interaction prompt, drawn on the same pixel grid as the world.
 *
 * Runs in parallel with the world scene and ignores the world camera, so the HUD
 * stays put while the map scrolls. A DOM overlay here would always look like a
 * web page with a game embedded in it — these indicators are game-native.
 *
 * Read-only in Phase 4: it reflects the world store and nothing else. XP, level
 * and rank-up celebrations belong to Phase 5.
 */
const HUD_MARGIN = 4;
const XP_BAR_WIDTH = 72;
const XP_BAR_HEIGHT = 5;
const PROMPT_BOB_PIXELS = 2;

export class UIScene extends Phaser.Scene {
  private focused: InteractableRef | null = null;
  private promptKey!: Phaser.GameObjects.BitmapText;
  private promptPanel!: Phaser.GameObjects.Graphics;
  private promptLabel!: Phaser.GameObjects.BitmapText;
  private levelLabel!: Phaser.GameObjects.BitmapText;
  private trackedLabel!: Phaser.GameObjects.BitmapText;
  private xpBar!: Phaser.GameObjects.Graphics;
  private unsubscribers: Array<() => void> = [];

  constructor() {
    super(SCENE_KEYS.ui);
  }

  create(): void {
    this.createHud();
    this.createPrompt();
    this.refreshHud();

    this.unsubscribers.push(
      gameEvents.on("game:interactable-focused", (event) => this.setFocused(event.target)),
      // Phaser reads the shared store directly; React is not in this path.
      worldStore.subscribe(() => this.refreshHud()),
    );

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.teardown());
  }

  private teardown(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers = [];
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
    const level = levelFromXp(snapshot.character.totalXp);
    this.levelLabel.setText(`LV ${level.level}`);

    const x = HUD_MARGIN;
    const y = HUD_MARGIN + 10;
    this.xpBar.clear();
    this.xpBar.fillStyle(hexToPhaserColor(palette.ui.border), 1);
    this.xpBar.fillRect(x, y, XP_BAR_WIDTH, XP_BAR_HEIGHT);
    this.xpBar.fillStyle(hexToPhaserColor(palette.accent.goldDark), 1);
    this.xpBar.fillRect(x + 1, y + 1, XP_BAR_WIDTH - 2, XP_BAR_HEIGHT - 2);
    const filled = Math.round((XP_BAR_WIDTH - 2) * Math.min(1, Math.max(0, level.progress)));
    if (filled > 0) {
      this.xpBar.fillStyle(hexToPhaserColor(palette.accent.gold), 1);
      this.xpBar.fillRect(x + 1, y + 1, filled, XP_BAR_HEIGHT - 2);
    }

    const trackedId = snapshot.character.trackedQuestId;
    const tracked = trackedId ? snapshot.quests.find((quest) => quest.questId === trackedId) : undefined;
    this.trackedLabel.setText(tracked ? tracked.title.toUpperCase() : "");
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
