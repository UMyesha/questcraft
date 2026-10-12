import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GameShell } from "@/game/GameShell";
import { getSessionUserId } from "@/server/authz";
import { buildWorldSnapshot } from "@/server/snapshot";

export const metadata: Metadata = {
  title: "Guild Town — QuestCraft",
  description: "Walk the guild town.",
};

/**
 * Server Component: the snapshot is built on the server from PostgreSQL and
 * handed to the game shell. Phase 4 adds the React↔Phaser bridge that feeds it
 * into the running scene.
 */
export default async function PlayPage() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  const snapshot = await buildWorldSnapshot(userId);
  if (!snapshot) redirect("/awaken");

  return <GameShell snapshot={snapshot} />;
}
