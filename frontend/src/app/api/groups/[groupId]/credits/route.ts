import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { getNow } from "@/utils/clock";
import { parseCreditsQuery } from "@/utils/credits-query";
import { CreditsGroupNotFoundError, getGroupCredits } from "@/utils/credits-service";
import { requireRole } from "@/utils/require-role";
import { createServerClient } from "@/utils/supabase/server";

// Read-only: no activity_log write (reads are not logged). A researcher sees only
// their own group; Lab Manager and Auditor may read any group.
export async function GET(request: Request, context: { params: Promise<{ groupId: string }> }) {
  const guard = await requireRole(["Researcher", "Lab Manager", "Auditor"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();
  const { groupId } = await context.params;
  const period = new URL(request.url).searchParams.get("period");

  const parsed = parseCreditsQuery(groupId, period, getNow(request));
  if (!parsed.ok) {
    return errorResponse(400, "VALIDATION_ERROR", parsed.message, {}, requestId);
  }

  try {
    if (guard.user.role === "Researcher") {
      const supabase = await createServerClient();
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("group_id")
        .eq("user_id", guard.user.userId)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile?.group_id || profile.group_id !== parsed.data.groupId) {
        return errorResponse(
          403,
          "FORBIDDEN_GROUP",
          "You can only view your own group's credits",
          {},
          requestId,
        );
      }
    }

    const data = await getGroupCredits(parsed.data.groupId, parsed.data.period);
    return successResponse(data, 200, requestId);
  } catch (error) {
    if (error instanceof CreditsGroupNotFoundError) {
      return errorResponse(404, "NOT_FOUND", "Group not found", {}, requestId);
    }
    // Server-side trace only, linked by requestId. No user id, name, e-mail or token.
    const detail = error as { code?: unknown; message?: unknown } | null;
    console.error({ requestId, code: detail?.code, message: detail?.message });
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "The server could not complete the request",
      {},
      requestId,
    );
  }
}
