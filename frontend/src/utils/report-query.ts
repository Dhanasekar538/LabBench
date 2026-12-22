import { z } from "zod";
import type { ParseResult } from "@/utils/booking-query";

const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_REPORT_DAYS = 92;

export const reportQuerySchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  groupBy: z.enum(["equipment", "group"]).default("equipment"),
  format: z.enum(["json", "csv"]).default("json"),
});

export type ReportQuery = z.infer<typeof reportQuerySchema>;

/** Number of UTC days from `from` to `to`, both inclusive (both YYYY-MM-DD). */
export function countReportDays(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
}

/** Validates the report query. On failure `fields` goes into details.fields of a 400 VALIDATION_ERROR. */
export function parseReportQuery(params: URLSearchParams): ParseResult<ReportQuery> {
  const parsed = reportQuerySchema.safeParse({
    from: params.get("from"),
    to: params.get("to"),
    groupBy: params.get("groupBy") ?? undefined,
    format: params.get("format") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
  }
  const days = countReportDays(parsed.data.from, parsed.data.to);
  if (days < 1 || days > MAX_REPORT_DAYS) return { ok: false, fields: ["from", "to"] };
  return { ok: true, data: parsed.data };
}
