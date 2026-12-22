import type { UtilizationReport } from "../types/report-type";
import type { ReportQuery } from "./report-query";
import {
  buildUtilizationRows,
  type ReportBooking,
  type ReportEquipment,
  type ReportGroup,
} from "./report-rules";
import { createServiceClient } from "./supabase/service";

const PAGE_SIZE = 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface PageResult {
  data: unknown[] | null;
  error: { message: string } | null;
}

/**
 * Reads every row of a query, page by page. It advances by the rows received and stops only
 * on an empty page, so an API row limit below PAGE_SIZE cannot truncate the result.
 */
async function readAll<T>(readPage: (from: number, to: number) => PromiseLike<PageResult>) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await readPage(rows.length, rows.length + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return rows;
    rows.push(...(data as T[]));
  }
}

/** Utilization of every equipment or group between two UTC dates, inclusive. Reads only. */
export async function getUtilizationReport(query: ReportQuery): Promise<UtilizationReport> {
  const { from, to, groupBy } = query;
  const supabase = createServiceClient();
  const startsFrom = `${from}T00:00:00.000Z`;
  const startsBefore = new Date(Date.parse(to) + DAY_MS).toISOString();

  const [equipment, groups, bookings] = await Promise.all([
    groupBy === "equipment"
      ? readAll<ReportEquipment>((first, last) =>
          supabase
            .from("equipment")
            .select("equipment_id, name")
            .order("equipment_id")
            .range(first, last),
        )
      : [],
    groupBy === "group"
      ? readAll<ReportGroup>((first, last) =>
          supabase.from("lab_groups").select("group_id, name").order("group_id").range(first, last),
        )
      : [],
    readAll<ReportBooking>((first, last) =>
      supabase
        .from("bookings")
        .select("equipment_id, group_id, start_at, end_at, status, credits")
        .eq("status", "Confirmed")
        .gte("start_at", startsFrom)
        .lt("start_at", startsBefore)
        .order("booking_id")
        .range(first, last),
    ),
  ]);

  return { rows: buildUtilizationRows({ from, to, groupBy, equipment, groups, bookings }) };
}
