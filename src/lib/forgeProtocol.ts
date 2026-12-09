/**
 * The forge's wire protocol, shared by the SSE route and the client.
 *
 * Only `done` is authoritative, and only because the server sends it AFTER the
 * campaign is committed. `draft` events are unvalidated fragments for the
 * parchment animation and are typed `unvalidated: true` so no consumer can
 * mistake one for campaign data. Every event is validated on receipt: the
 * client trusts the server, but not the bytes on a flaky connection.
 */
import { z } from "zod";

export const FORGE_STAGES = ["QUEUED", "CLASSIFYING", "DRAFTING", "VALIDATING", "REPAIRING", "FALLBACK", "DONE", "FAILED"] as const;
export type ForgeWireStage = (typeof FORGE_STAGES)[number];

const text = z.string().max(400);

export const forgeEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("accepted"), generationId: z.string().max(64) }).strict(),
  z.object({ type: z.literal("pending"), generationId: z.string().max(64) }).strict(),
  z.object({ type: z.literal("stage"), stage: z.enum(FORGE_STAGES), message: text }).strict(),
  z.object({ type: z.literal("draft"), text: z.string().max(80), unvalidated: z.literal(true) }).strict(),
  z.object({ type: z.literal("diagnostic"), message: text }).strict(),
  z
    .object({
      type: z.literal("done"),
      generationId: z.string().max(64),
      campaignId: z.string().max(64),
      title: z.string().max(80),
      source: z.enum(["LLM", "TEMPLATE", "FIXTURE"]),
      fellBack: z.boolean(),
    })
    .strict(),
  z.object({ type: z.literal("failed"), generationId: z.string().max(64).nullable(), code: z.string().max(40), message: text }).strict(),
]);

export type ForgeWireEvent = z.infer<typeof forgeEventSchema>;

export function isTerminal(event: ForgeWireEvent): boolean {
  return event.type === "done" || event.type === "failed";
}

/** The sentence the Guild says for each failure code. No code ever shows raw. */
export const FORGE_ERROR_MESSAGES: Readonly<Record<string, string>> = Object.freeze({
  E_UNAUTHORIZED: "Sign in to speak with the Guild Master.",
  E_INVALID_AMBITION: "Describe your ambition in 8 to 280 characters.",
  E_NO_CHARACTER: "Awaken a character before visiting the Guild Master.",
  E_CAMPAIGN_ACTIVE: "You already carry an active campaign. See it through before forging another.",
  E_GENERATION_IN_PROGRESS: "The Guild is already forging a campaign for you.",
  E_QUOTA_EXCEEDED: "The forge must cool. The Guild drafts at most five campaigns a day for each adventurer.",
  E_INTERRUPTED: "The forge went cold before your campaign was finished. You may try again.",
  E_NO_VALID_CAMPAIGN: "The scribes could not produce a sound decree. Try describing your ambition differently.",
  E_PERSISTENCE: "The archive could not record your campaign. You may try again.",
  E_UNKNOWN: "The Guild could not be reached.",
});

export function forgeErrorMessage(code: string): string {
  return FORGE_ERROR_MESSAGES[code] ?? (FORGE_ERROR_MESSAGES.E_UNKNOWN as string);
}
