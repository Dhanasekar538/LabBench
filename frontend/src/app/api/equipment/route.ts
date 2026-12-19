import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { equipmentQuerySchema } from "@/utils/equipment-query";
import { listEquipment } from "@/utils/equipment-service";
import { requireRole } from "@/utils/require-role";

// Read-only: any signed-in role may list equipment. No activity_log write (reads are not logged).
export async function GET(request: Request) {
  const guard = await requireRole(["Researcher", "Lab Manager", "Lab Technician", "Auditor"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();
  const params = new URL(request.url).searchParams;
  const parsed = equipmentQuerySchema.safeParse({
    category: params.get("category") ?? undefined,
    status: params.get("status") ?? undefined,
    q: params.get("q") ?? undefined,
  });
  if (!parsed.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request parameters are not valid",
      { fields: parsed.error.issues.map((issue) => issue.path.join(".")) },
      requestId,
    );
  }

  try {
    const data = await listEquipment(parsed.data);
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
