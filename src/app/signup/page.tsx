import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CredentialsForm } from "@/components/auth/CredentialsForm";
import { getSessionUserId } from "@/server/authz";

export const metadata: Metadata = { title: "Join the Guild — QuestCraft" };

export default async function SignUpPage() {
  if (await getSessionUserId()) redirect("/play");
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <CredentialsForm mode="signup" />
    </main>
  );
}
