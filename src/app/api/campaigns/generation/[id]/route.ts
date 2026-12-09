import { getSessionUserId } from "@/server/authz";
import { getGenerationStatus } from "@/server/services/generationService";

/**
 * GET /api/campaigns/generation/:id — what a generation became.
 *
 * Owner-scoped: another user's id is indistinguishable from a missing one (404).
 * This is how a client that lost its stream recovers without re-generating.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const userId = await getSessionUserId();
  if (!userId) return Response.json({ code: "E_UNAUTHORIZED" }, { status: 401 });
  const { id } = await context.params;
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return Response.json({ code: "E_NOT_FOUND" }, { status: 404 });
  const status = await getGenerationStatus(userId, id);
  if (!status) return Response.json({ code: "E_NOT_FOUND" }, { status: 404 });
  return Response.json(status, { headers: { "cache-control": "no-store" } });
}
