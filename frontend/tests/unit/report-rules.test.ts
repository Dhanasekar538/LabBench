import { describe, expect, it } from "vitest";
import { buildUtilizationRows, type ReportBooking } from "@/utils/report-rules";

// Copies of the shared seed rows (LABBENCH_PACKAGE/seed), so the totals are pinned.
const equipment = [
  { equipment_id: "E-101", name: "Confocal Microscope" },
  { equipment_id: "E-102", name: "Fluorescence Microscope" },
  { equipment_id: "E-201", name: "HPLC System" },
  { equipment_id: "E-202", name: "Mass Spectrometer" },
  { equipment_id: "E-301", name: "Ultracentrifuge" },
  { equipment_id: "E-302", name: "PCR Thermocycler" },
  { equipment_id: "E-401", name: "3D Printer" },
  { equipment_id: "E-402", name: "Laser Cutter" },
];
const groups = [
  { group_id: "G-BIO", name: "Bio Imaging Group" },
  { group_id: "G-CHEM", name: "Analytical Chemistry Group" },
  { group_id: "G-PHYS", name: "Optics and Photonics Group" },
];

function booking(
  equipment_id: string,
  group_id: string,
  start_at: string,
  end_at: string,
  credits: number,
  status = "Confirmed",
): ReportBooking {
  return { equipment_id, group_id, start_at, end_at, credits, status };
}

const seed: ReportBooking[] = [
  booking("E-101", "G-BIO", "2026-03-03T10:00:00Z", "2026-03-03T12:00:00Z", 36),
  booking("E-101", "G-BIO", "2026-03-03T14:00:00Z", "2026-03-03T15:00:00Z", 18),
  booking("E-201", "G-CHEM", "2026-03-04T08:00:00Z", "2026-03-04T10:00:00Z", 20),
  booking("E-102", "G-BIO", "2026-03-02T18:00:00Z", "2026-03-02T19:00:00Z", 6),
  booking("E-301", "G-CHEM", "2026-02-27T09:00:00Z", "2026-02-27T10:00:00Z", 3),
  booking("E-401", "G-PHYS", "2026-03-09T10:00:00Z", "2026-03-09T14:00:00Z", 12),
  booking("E-202", "G-CHEM", "2026-03-05T09:00:00Z", "2026-03-05T10:00:00Z", 30),
  booking("E-202", "G-CHEM", "2026-03-06T13:00:00Z", "2026-03-06T14:00:00Z", 30),
  booking("E-202", "G-CHEM", "2026-03-02T07:30:00Z", "2026-03-02T08:30:00Z", 20),
];

const excluded: ReportBooking[] = [
  booking("E-101", "G-BIO", "2026-03-03T16:00:00Z", "2026-03-03T17:00:00Z", 18, "Cancelled"),
  booking("E-102", "G-PHYS", "2026-03-03T08:00:00Z", "2026-03-03T09:00:00Z", 3, "Needs Reschedule"),
];

function report(
  from: string,
  to: string,
  groupBy: "equipment" | "group",
  bookings: ReportBooking[] = [...seed, ...excluded],
) {
  return buildUtilizationRows({ from, to, groupBy, equipment, groups, bookings });
}

describe("utilization by equipment", () => {
  it("[TC-049][AC-049] returns eight rows: E-101 2 / 180 / 54 / 25.0, every other row zeros", () => {
    const expected = equipment.map((item) => {
      const used = item.equipment_id === "E-101";
      return {
        key: item.equipment_id,
        name: item.name,
        bookingCount: used ? 2 : 0,
        bookedMinutes: used ? 180 : 0,
        creditsSpent: used ? 54 : 0,
        utilizationPct: used ? 25 : 0,
      };
    });
    expect(report("2026-03-03", "2026-03-03", "equipment")).toEqual(expected);
  });

  it("[TC-049][AC-049] orders rows by key whatever the input order", () => {
    const rows = buildUtilizationRows({
      from: "2026-03-03",
      to: "2026-03-03",
      groupBy: "equipment",
      equipment: [...equipment].reverse(),
      groups,
      bookings: seed,
    });
    expect(rows.map((row) => row.key)).toEqual(equipment.map((item) => item.equipment_id));
  });

  it("[TC-049][AC-049] divides by 720 minutes per day of the range and rounds to 1 decimal", () => {
    // 180 of 1440 minutes = 12.5; 180 of 5040 minutes (7 days) = 3.571... -> 3.6
    expect(report("2026-03-03", "2026-03-04", "equipment")[0].utilizationPct).toBe(12.5);
    expect(report("2026-03-03", "2026-03-09", "equipment")[0].utilizationPct).toBe(3.6);
  });

  it("[TC-049][AC-049] counts a booking on the UTC date of its start, both range ends included", () => {
    const edges = [
      booking("E-101", "G-BIO", "2026-03-02T23:00:00Z", "2026-03-03T00:00:00Z", 1),
      booking("E-101", "G-BIO", "2026-03-03T00:00:00Z", "2026-03-03T01:00:00Z", 2),
      booking("E-101", "G-BIO", "2026-03-03T23:00:00Z", "2026-03-04T00:00:00Z", 4),
      booking("E-101", "G-BIO", "2026-03-04T00:00:00Z", "2026-03-04T01:00:00Z", 8),
    ];
    const row = report("2026-03-03", "2026-03-03", "equipment", edges)[0];
    expect([row.bookingCount, row.bookedMinutes, row.creditsSpent]).toEqual([2, 120, 6]);
  });
});

describe("utilization by group", () => {
  it("[TC-050][AC-050] G-BIO 180 / 54, G-CHEM 120 / 20, G-PHYS zeros, without utilizationPct", () => {
    expect(report("2026-03-03", "2026-03-04", "group")).toStrictEqual([
      {
        key: "G-BIO",
        name: "Bio Imaging Group",
        bookingCount: 2,
        bookedMinutes: 180,
        creditsSpent: 54,
      },
      {
        key: "G-CHEM",
        name: "Analytical Chemistry Group",
        bookingCount: 1,
        bookedMinutes: 120,
        creditsSpent: 20,
      },
      {
        key: "G-PHYS",
        name: "Optics and Photonics Group",
        bookingCount: 0,
        bookedMinutes: 0,
        creditsSpent: 0,
      },
    ]);
  });
});
