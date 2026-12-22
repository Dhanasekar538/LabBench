import type { UtilizationRow } from "@/types/report-type";
import { countReportDays, type ReportQuery } from "@/utils/report-query";

/** Operating hours are 12 h a day. */
const OPERATING_MINUTES_PER_DAY = 720;
const MINUTE_MS = 60 * 1000;

export interface ReportEquipment {
  equipment_id: string;
  name: string;
}

export interface ReportGroup {
  group_id: string;
  name: string;
}

export interface ReportBooking {
  equipment_id: string;
  group_id: string;
  start_at: string;
  end_at: string;
  status: string;
  credits: number;
}

export interface UtilizationInput {
  from: string;
  to: string;
  groupBy: ReportQuery["groupBy"];
  equipment: ReportEquipment[];
  groups: ReportGroup[];
  bookings: ReportBooking[];
}

/** One row per equipment or group (zeros included), ordered by key, over Confirmed bookings only. */
export function buildUtilizationRows(input: UtilizationInput): UtilizationRow[] {
  const { from, to, groupBy, equipment, groups, bookings } = input;
  const byEquipment = groupBy === "equipment";
  const subjects = byEquipment
    ? equipment.map((item) => ({ key: item.equipment_id, name: item.name }))
    : groups.map((item) => ({ key: item.group_id, name: item.name }));

  const rows = new Map<string, UtilizationRow>(
    subjects.map(({ key, name }) => [
      key,
      { key, name, bookingCount: 0, bookedMinutes: 0, creditsSpent: 0 },
    ]),
  );

  for (const booking of bookings) {
    if (booking.status !== "Confirmed") continue;
    const day = new Date(booking.start_at).toISOString().slice(0, 10);
    if (day < from || day > to) continue;
    const row = rows.get(byEquipment ? booking.equipment_id : booking.group_id);
    if (!row) continue;
    row.bookingCount += 1;
    row.bookedMinutes += (Date.parse(booking.end_at) - Date.parse(booking.start_at)) / MINUTE_MS;
    row.creditsSpent += booking.credits;
  }

  const availableMinutes = countReportDays(from, to) * OPERATING_MINUTES_PER_DAY;
  const sorted = [...rows.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  if (!byEquipment) return sorted;
  return sorted.map((row) => ({
    ...row,
    utilizationPct: Math.round((row.bookedMinutes * 1000) / availableMinutes) / 10,
  }));
}
