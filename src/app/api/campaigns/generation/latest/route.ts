import { getSessionUserId } from "@/server/authz";
import { getLatestGeneration, remainingQuota } from "@/server/services/generationService";

/**
 * GET /api/campaigns/generation/latest — the caller's most recent generation and
 * remaining daily allowance, so a reloaded page resumes the forge it left
 * rather than starting another.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const userId = await getSessionUserId();
  if (!userId) return Response.json({ code: "E_UNAUTHORIZED" }, { status: 401 });
  const [generation, remaining] = await Promise.all([getLatestGeneration(userId), remainingQuota(userId)]);
  return Response.json({ generation, remaining }, { headers: { "cache-control": "no-store" } });
}
