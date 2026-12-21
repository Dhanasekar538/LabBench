import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { validateSlotShape } from "@/utils/quote-pricing";
import { quoteBodySchema } from "@/utils/quote-query";
import { getQuote, QuoteNotFoundError } from "@/utils/quote-service";
import { requireRole } from "@/utils/require-role";

// Read-only quote: no activity_log write, no balance write. Researchers only.
export async function POST(request: Request) {
  const guard = await requireRole(["Researcher"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    json = undefined;
  }
  const parsed = quoteBodySchema.safeParse(json);
  if (!parsed.success) {
    const fields = [
      ...new Set(parsed.error.issues.map((issue) => String(issue.path.join(".") || "body"))),
    ];
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request body is not valid",
      { fields },
      requestId,
    );
  }

  const { equipmentId, start, end } = parsed.data;
  const shape = validateSlotShape(start, end);
  if (!shape.ok) {
    return errorResponse(
      422,
      "INVALID_SLOT",
      "The requested slot is not valid",
      { rule: shape.rule, field: shape.field },
      requestId,
    );
  }

  try {
    const data = await getQuote({ userId: guard.user.userId, equipmentId, start, end });
    return successResponse(data, 200, requestId);
  } catch (error) {
    if (error instanceof QuoteNotFoundError) {
      return errorResponse(404, "NOT_FOUND", "Equipment not found", {}, requestId);
    }
    // Server-side trace only, linked by requestId. No user id, name, e-mail or token.
    const detail = error as { code?: unknown; message?: unknown } | null;
    console.error({
      requestId,
      code: detail?.code,
      message: detail?.message,
    });
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "The server could not complete the request",
      {},
      requestId,
    );
  }
}
