import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { getNow } from "@/utils/clock";
import { parseFaultReport } from "@/utils/fault-rules";
import { FaultServiceError, reportFault } from "@/utils/fault-service";
import { requireRole } from "@/utils/require-role";

interface RouteContext {
  params: Promise<{ equipmentId: string }>;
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

// Report a fault (BR-013: Researcher, Lab Manager or Lab Technician). The function saves the
// ticket, any equipment status change and the activity_log events in one transaction.
export async function POST(request: Request, context: RouteContext) {
  const guard = await requireRole(["Researcher", "Lab Manager", "Lab Technician"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    json = undefined;
  }
  const body = parseFaultReport(json);
  if (!body.ok) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request body is not valid",
      { fields: body.fields, messages: body.messages },
      requestId,
    );
  }

  const { equipmentId } = await context.params;

  try {
    const result = await reportFault(
      equipmentId,
      guard.user.userId,
      guard.user.role,
      body.data.severity,
      body.data.description,
      getNow(request),
      requestId,
    );
    return successResponse(result, 201, requestId);
  } catch (error) {
    if (error instanceof FaultServiceError) {
      return errorResponse(error.status, error.code, error.message, {}, requestId);
    }
    return internalError(requestId, error);
  }
}
