import type { TicketStatus } from "@/types/ticket-type";
import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { getNow } from "@/utils/clock";
import { requireRole } from "@/utils/require-role";
import { TICKET_STATUSES } from "@/utils/ticket-rules";
import { advanceTicket, TicketServiceError } from "@/utils/ticket-service";

interface RouteContext {
  params: Promise<{ ticketId: string }>;
}

/** A ticket starts as Reported, so no request can move one to it. */
const TARGET_STATUSES = TICKET_STATUSES.slice(1);

function isTargetStatus(value: unknown): value is TicketStatus {
  return TARGET_STATUSES.some((status) => status === value);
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

// Advance a ticket one step (BR-013: Lab Technician only). The function saves the step, the
// activity_log events and any equipment restore in one transaction.
export async function PATCH(request: Request, context: RouteContext) {
  const guard = await requireRole(["Lab Technician"]);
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

  // The version may be sent bare or as a quoted entity tag; anything else counts as stale,
  // which the function reports after the ticket is found and not closed.
  const raw = header.trim().replace(/^"(.*)"$/, "$1");
  const ifMatch = /^\d+$/.test(raw) ? Number(raw) : null;

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    json = undefined;
  }
  const status = (json as { status?: unknown } | null | undefined)?.status;
  if (!isTargetStatus(status)) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request body is not valid",
      { fields: ["status"], messages: ["Choose a status: Triaged, InRepair or Resolved"] },
      requestId,
    );
  }

  const { ticketId } = await context.params;

  try {
    const result = await advanceTicket(
      ticketId,
      status,
      guard.user.userId,
      guard.user.role,
      ifMatch,
      getNow(request),
      requestId,
    );
    return successResponse(result, 200, requestId);
  } catch (error) {
    if (error instanceof TicketServiceError) {
      return errorResponse(error.status, error.code, error.message, {}, requestId);
    }
    return internalError(requestId, error);
  }
}
