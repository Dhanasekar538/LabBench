import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { CancelServiceError, cancelBooking } from "@/utils/cancel-service";
import { getNow } from "@/utils/clock";
import { requireRole } from "@/utils/require-role";

interface RouteContext {
  params: Promise<{ bookingId: string }>;
}

function internalError(requestId: string, error: unknown): Response {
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

// Cancel a booking. Researcher (owner, checked in the function) or Lab Manager only.
// The function changes the booking, writes the Refund ledger row and the activity_log
// event in one transaction.
export async function POST(request: Request, context: RouteContext) {
  const guard = await requireRole(["Researcher", "Lab Manager"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();

  const header = request.headers.get("If-Match");
  if (header === null || header.trim() === "") {
    return errorResponse(
      428,
      "PRECONDITION_REQUIRED",
      "The If-Match header is required",
      { header: "If-Match" },
      requestId,
    );
  }

  // The version may be sent bare or as a quoted entity tag; anything else cannot match.
  const raw = header.trim().replace(/^"(.*)"$/, "$1");
  if (!/^\d{1,9}$/.test(raw)) {
    return errorResponse(
      412,
      "VERSION_MISMATCH",
      "Booking was changed by someone else; reload and try again",
      {},
      requestId,
    );
  }

  const { bookingId } = await context.params;

  try {
    const result = await cancelBooking(
      bookingId,
      guard.user.userId,
      guard.user.role,
      Number(raw),
      getNow(request),
      requestId,
    );
    return successResponse(result, 200, requestId);
  } catch (error) {
    if (error instanceof CancelServiceError) {
      return errorResponse(error.status, error.code, error.message, {}, requestId);
    }
    return internalError(requestId, error);
  }
}
