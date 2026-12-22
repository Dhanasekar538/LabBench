import { errorResponse, newRequestId, successResponse } from "@/utils/api-envelope";
import { toUtilizationCsv } from "@/utils/report-csv";
import { parseReportQuery } from "@/utils/report-query";
import { getUtilizationReport } from "@/utils/report-service";
import { requireRole } from "@/utils/require-role";

// Read-only: no activity_log write (reads are not logged).
export async function GET(request: Request) {
  const guard = await requireRole(["Lab Manager", "Auditor"]);
  if ("response" in guard) return guard.response;

  const requestId = newRequestId();
  const parsed = parseReportQuery(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "The request parameters are not valid",
      { fields: parsed.fields },
      requestId,
    );
  }

  try {
    const report = await getUtilizationReport(parsed.data);
    const { from, to, groupBy, format } = parsed.data;
    if (format === "json") return successResponse(report, 200, requestId);

    return new Response(toUtilizationCsv(report.rows, groupBy), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="utilization-${groupBy}-${from}-to-${to}.csv"`,
        "X-Request-Id": requestId,
      },
    });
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
