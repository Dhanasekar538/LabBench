import type { TicketStatus } from "@/types/ticket-type";
import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { requireRole } from "@/utils/require-role";
import { TICKET_STATUSES } from "@/utils/ticket-rules";
import { listTickets } from "@/utils/ticket-service";

// Read-only: no activity_log write (reads are not logged).
export async function GET(request: Request) {
  const guard = await requireRole(["Lab Technician", "Lab Manager", "Auditor"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();
  // An empty status means no filter.
  const status = new URL(request.url).searchParams.get("status")?.trim() || undefined;
  if (status !== undefined && !TICKET_STATUSES.includes(status as TicketStatus)) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request parameters are not valid",
      { fields: ["status"] },
      requestId,
    );
  }

  try {
    const data = await listTickets(guard.user.role, status as TicketStatus | undefined);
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
