import { describe, expect, it } from "vitest";
import { countReportDays, parseReportQuery } from "@/utils/report-query";

const parse = (query: string) => parseReportQuery(new URLSearchParams(query));

describe("report query", () => {
  it("[TC-051][AC-051] accepts a single day and defaults groupBy=equipment, format=json", () => {
    expect(parse("from=2026-03-03&to=2026-03-03")).toEqual({
      ok: true,
      data: { from: "2026-03-03", to: "2026-03-03", groupBy: "equipment", format: "json" },
    });
  });

  it("[TC-051][AC-051] accepts an explicit groupBy=group and format=csv", () => {
    expect(parse("from=2026-03-03&to=2026-03-04&groupBy=group&format=csv")).toEqual({
      ok: true,
      data: { from: "2026-03-03", to: "2026-03-04", groupBy: "group", format: "csv" },
    });
  });

  it("[TC-051][AC-051] rejects from after to", () => {
    expect(parse("from=2026-03-04&to=2026-03-03")).toEqual({ ok: false, fields: ["from", "to"] });
  });

  it("[TC-051][AC-051] accepts exactly 92 days and rejects 93", () => {
    expect(countReportDays("2026-03-01", "2026-05-31")).toBe(92);
    expect(parse("from=2026-03-01&to=2026-05-31").ok).toBe(true);
    expect(countReportDays("2026-03-01", "2026-06-01")).toBe(93);
    expect(parse("from=2026-03-01&to=2026-06-01")).toEqual({ ok: false, fields: ["from", "to"] });
  });

  it.each([
    ["to=2026-03-03", "from"],
    ["from=2026-03-03", "to"],
    ["from=2026-02-30&to=2026-03-03", "from"],
    ["from=2026-03-03&to=03/04/2026", "to"],
    ["from=2026-03-03&to=2026-03-03&groupBy=user", "groupBy"],
    ["from=2026-03-03&to=2026-03-03&format=xml", "format"],
  ])("[TC-051][AC-051] rejects %s naming the field %s", (query, field) => {
    expect(parse(query)).toEqual({ ok: false, fields: [field] });
  });
});
