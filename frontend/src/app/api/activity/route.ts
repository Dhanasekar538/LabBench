import { decodeActivityCursor } from "@/utils/activity-cursor";
import { getActivityFeed } from "@/utils/activity-service";
import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { requireRole } from "@/utils/require-role";

// Read-only: no activity_log write (reads are not logged).
export async function GET(request: Request) {
  const guard = await requireRole(["Lab Manager", "Auditor"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();
  // No cursor means the first page; a cursor that is present must decode.
  const cursor = new URL(request.url).searchParams.get("cursor");
  const after = cursor === null ? null : decodeActivityCursor(cursor);
  if (cursor !== null && after === null) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request parameters are not valid",
      { fields: ["cursor"] },
      requestId,
    );
  }

  try {
    const data = await getActivityFeed(after);
    return successResponse(data, 200, requestId);
  } catch (error) {
    // Server-side trace only, linked by requestId. No user id, name, e-mail or token.
    const detail = error as { message?: unknown } | null;
    console.error({ requestId, message: detail?.message });
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "The server could not complete the request",
      {},
      requestId,
    );
  }
}
