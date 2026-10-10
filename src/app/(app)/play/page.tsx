import type { Metadata } from "next";
import { GameShell } from "@/game/GameShell";

export const metadata: Metadata = {
  title: "Guild Town — QuestCraft",
  description: "Walk the guild town.",
};

/**
 * Server Component. From Phase 3 this builds the player's WorldSnapshot and
 * passes it down; in Phase 1 the hub needs no server state.
 */
export default function PlayPage() {
  return <GameShell />;
}
