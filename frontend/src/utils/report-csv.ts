import type { UtilizationRow } from "@/types/report-type";

const BASE_COLUMNS = ["key", "name", "bookingCount", "bookedMinutes", "creditsSpent"] as const;

const FORMULA_START = /^[=+\-@]/;
const NEEDS_QUOTES = /[",\r\n]/;

/** Neutralises spreadsheet formulas (NFR-007), then quotes the cell when CSV requires it. */
function toCsvCell(value: string | number): string {
  const text = String(value);
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return NEEDS_QUOTES.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** Header row plus one line per report row, in the order given. */
export function toUtilizationCsv(rows: UtilizationRow[], groupBy: "equipment" | "group"): string {
  const columns: (keyof UtilizationRow)[] =
    groupBy === "equipment" ? [...BASE_COLUMNS, "utilizationPct"] : [...BASE_COLUMNS];
  const lines = rows.map((row) => columns.map((column) => toCsvCell(row[column] ?? "")).join(","));
  return [columns.join(","), ...lines].join("\r\n");
}
