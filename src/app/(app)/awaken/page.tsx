import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AwakenForm } from "@/components/character/AwakenForm";
import { getSessionUserId } from "@/server/authz";
import { getOwnedCharacter } from "@/server/services/characterService";

export const metadata: Metadata = { title: "Awaken — QuestCraft" };

export default async function AwakenPage() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");

  // One character per user: if they already have one, there is nothing to do here.
  if (await getOwnedCharacter(userId)) redirect("/play");

  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <AwakenForm />
    </main>
  );
}
