import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { checkBookingWindow, validateBookingSlot } from "@/utils/booking-rules";
import { parseBookingBody, requireIdempotencyKey } from "@/utils/booking-query";
import { BookingServiceError, createBooking, listMyBookings } from "@/utils/booking-service";
import { getNow } from "@/utils/clock";
import { requireRole } from "@/utils/require-role";

// One fixed sentence per slot rule, so the 422 message names the broken rule (AC-020).
const SLOT_RULE_MESSAGES: Record<string, string> = {
  VALID_DATETIME: "Start and end must be valid UTC date-times",
  THIRTY_MINUTE_BOUNDARY: "Start and end must be on a 30-minute boundary",
  MIN_DURATION_30_MINUTES: "Minimum duration is 30 minutes",
  MAX_DURATION_4_HOURS: "Maximum duration is 4 hours",
  SAME_UTC_DAY: "A booking must start and end on the same UTC day",
  OPERATING_HOURS_08_00_20_00_UTC: "Bookings must be within 08:00-20:00 UTC",
};

function slotMessage(rule: string): string {
  return SLOT_RULE_MESSAGES[rule] ?? "The requested slot is not valid";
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

// Create a booking. Researchers only (checked on the server). The service writes the
// booking, the Debit ledger row and the activity_log event in one transaction.
export async function POST(request: Request) {
  const guard = await requireRole(["Researcher"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();

  const key = requireIdempotencyKey(request);
  if (!key.ok) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request is not valid",
      { fields: key.fields },
      requestId,
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    json = undefined;
  }
  const body = parseBookingBody(json);
  if (!body.ok) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request body is not valid",
      { fields: body.fields },
      requestId,
    );
  }

  const { start, end } = body.data;

  const slot = validateBookingSlot(start, end);
  if (!slot.ok) {
    return errorResponse(
      422,
      slot.code,
      slotMessage(slot.rule),
      { rule: slot.rule, field: slot.field },
      requestId,
    );
  }

  const window = checkBookingWindow(start, getNow(request));
  if (!window.ok) {
    return errorResponse(
      422,
      window.code,
      "The booking start is outside the allowed booking window",
      { rule: window.rule, field: window.field },
      requestId,
    );
  }

  try {
    const result = await createBooking(guard.user.userId, body.data, key.data, requestId);
    return successResponse(result.booking, result.replay ? 200 : 201, requestId);
  } catch (error) {
    if (error instanceof BookingServiceError) {
      return errorResponse(
        error.status,
        error.code,
        error.message,
        { ...error.details },
        requestId,
      );
    }
    return internalError(requestId, error);
  }
}

// The caller's own bookings only (GET /bookings?mine=true).
export async function GET(request: Request) {
  const guard = await requireRole(["Researcher"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();

  const mine = new URL(request.url).searchParams.get("mine");
  if (mine !== "true") {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The query is not valid",
      { fields: ["mine"] },
      requestId,
    );
  }

  try {
    const bookings = await listMyBookings(guard.user.userId, getNow(request));
    return successResponse(bookings, 200, requestId);
  } catch (error) {
    return internalError(requestId, error);
  }
}
