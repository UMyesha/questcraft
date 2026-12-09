import type { WorldSnapshot } from "@/domain/world/snapshot.types";
import type { InteractableKind } from "@/game/bridge/types";
import { ForgePanel } from "../forge/ForgePanel";
import { QuestLogPanel, type QuestControls } from "./QuestLogPanel";
import {
  BossTrialsPanel,
  CampaignStatusPanel,
  CharacterSheetPanel,
  SkillsPanel,
} from "./panels";

/**
 * What each interactable in the world opens. Pure presentation, deliberately
 * kept out of GameEventBridge so that testing the overlays does not drag in a
 * server action — and so that the mapping from "what you walked up to" to "what
 * you see" is readable in one place.
 */
export const OVERLAY_TITLES: Readonly<Record<InteractableKind, string>> = {
  QUEST_BOARD: "Quest Board",
  GUILD_MASTER: "The Guild Master",
  ACADEMY_DOOR: "The Academy",
  WORKSHOP_DOOR: "The Workshop",
  CHARACTER_MIRROR: "Character",
};

export function OverlayBody({
  kind,
  snapshot,
  controls,
  onForged,
}: {
  kind: InteractableKind;
  snapshot: WorldSnapshot;
  /** Absent in a read-only render; the Quest Board is the only mutable view. */
  controls?: QuestControls;
  /** Called when the player leaves the forge after a campaign is sealed. */
  onForged?: () => void;
}) {
  switch (kind) {
    case "QUEST_BOARD":
      return (
        <QuestLogPanel
          quests={snapshot.quests}
          regions={snapshot.regions}
          {...(controls ? { controls } : {})}
        />
      );
    case "GUILD_MASTER":
      // INV-CAMPAIGN-3: an ACTIVE campaign shows its standing, never a form.
      // With none, or once it is COMPLETED, the Guild Master offers the forge.
      if (snapshot.campaign?.status !== "ACTIVE")
        return <ForgePanel campaign={snapshot.campaign} {...(onForged ? { onReturn: onForged } : {})} />;
      return (
        <CampaignStatusPanel
          campaign={snapshot.campaign}
          quests={snapshot.quests}
          regions={snapshot.regions}
        />
      );
    case "ACADEMY_DOOR":
      return <SkillsPanel skills={snapshot.skills} mastery={snapshot.mastery} />;
    case "WORKSHOP_DOOR":
      return <BossTrialsPanel quests={snapshot.quests} />;
    case "CHARACTER_MIRROR":
      return (
        <CharacterSheetPanel
          character={snapshot.character}
          mastery={snapshot.mastery}
          skills={snapshot.skills}
          quests={snapshot.quests}
        />
      );
  }
}
