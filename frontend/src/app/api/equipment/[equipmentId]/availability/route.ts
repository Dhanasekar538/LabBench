import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { availabilityQuerySchema, isInsideBookingWindow } from "@/utils/availability-query";
import { getAvailability } from "@/utils/availability-service";
import { getNow } from "@/utils/clock";
import { requireRole } from "@/utils/require-role";

// Read-only: any signed-in role may view availability. No activity_log write (reads are not logged).
export async function GET(request: Request, context: { params: Promise<{ equipmentId: string }> }) {
  const guard = await requireRole(["Researcher", "Lab Manager", "Lab Technician", "Auditor"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();
  const { equipmentId } = await context.params;
  const parsed = availabilityQuerySchema.safeParse({
    date: new URL(request.url).searchParams.get("date") ?? undefined,
  });
  if (!parsed.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request parameters are not valid",
      { fields: parsed.error.issues.map((issue) => String(issue.path.join(".") || "date")) },
      requestId,
    );
  }

  const now = getNow(request);
  const { date } = parsed.data;

  try {
    const data = await getAvailability(equipmentId, date, guard.user, now);
    if (!data) {
      return errorResponse(404, "NOT_FOUND", "Equipment not found", {}, requestId);
    }
    if (!isInsideBookingWindow(date, now)) {
      return errorResponse(
        422,
        "OUTSIDE_BOOKING_WINDOW",
        "The date is outside the 14-day booking window",
        {},
        requestId,
      );
    }
    return successResponse(data, 200, requestId);
  } catch {
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "The server could not complete the request",
      {},
      requestId,
    );
  }
}
