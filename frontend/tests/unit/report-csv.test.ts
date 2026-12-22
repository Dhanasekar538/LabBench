import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UtilizationRow } from "@/types/report-type";

const reportMock = vi.fn();
const requireRoleMock = vi.fn();

vi.mock("@/utils/require-role", () => ({
  requireRole: (...args: unknown[]) => requireRoleMock(...args),
}));
vi.mock("@/utils/report-service", () => ({
  getUtilizationReport: (...args: unknown[]) => reportMock(...args),
}));

import { GET } from "@/app/api/reports/utilization/route";
import { toUtilizationCsv } from "@/utils/report-csv";

const HEADER = "key,name,bookingCount,bookedMinutes,creditsSpent,utilizationPct";

function row(name: string, key = "E-US011-01"): UtilizationRow {
  return { key, name, bookingCount: 2, bookedMinutes: 180, creditsSpent: 54, utilizationPct: 25 };
}

const get = (query: string) =>
  GET(new Request(`http://localhost/api/reports/utilization?${query}`));

beforeEach(() => {
  reportMock.mockReset();
  requireRoleMock.mockReset();
  requireRoleMock.mockResolvedValue({ user: { userId: "U-US011-01", role: "Lab Manager" } });
});

describe("CSV text", () => {
  it.each(["=", "+", "-", "@"])(
    "[TC-052][AC-052] prefixes a cell starting with %s with an apostrophe",
    (start) => {
      const csv = toUtilizationCsv([row(`${start}SUM(A1)`)], "equipment");
      expect(csv.split("\r\n")).toEqual([HEADER, `E-US011-01,'${start}SUM(A1),2,180,54,25`]);
    },
  );

  it("[TC-052][AC-052] neutralises the key column too", () => {
    const csv = toUtilizationCsv([row("Scope", "=1+1")], "equipment");
    expect(csv.split("\r\n")[1]).toBe("'=1+1,Scope,2,180,54,25");
  });

  it("[TC-052][AC-052] leaves ordinary cells alone, including these characters mid text", () => {
    const csv = toUtilizationCsv([row("A=B+C-D@E")], "equipment");
    expect(csv.split("\r\n")[1]).toBe("E-US011-01,A=B+C-D@E,2,180,54,25");
  });

  it("[TC-052][AC-052] quotes commas and quotes after adding the apostrophe", () => {
    const csv = toUtilizationCsv([row('=HYPERLINK("x","y")')], "equipment");
    expect(csv.split("\r\n")[1]).toBe(`E-US011-01,"'=HYPERLINK(""x"",""y"")",2,180,54,25`);
  });

  it("[TC-052][AC-052] writes a header row only when there are no rows, without utilizationPct for groups", () => {
    expect(toUtilizationCsv([], "group")).toBe("key,name,bookingCount,bookedMinutes,creditsSpent");
  });
});

describe("CSV response", () => {
  it("[TC-052][AC-052] format=csv is a text/csv attachment with a header row and the same rows as the JSON", async () => {
    const rows = [row("Confocal Microscope", "E-101"), row("=cmd", "E-102")];
    reportMock.mockResolvedValue({ rows });

    const json = await get("from=2026-03-03&to=2026-03-03");
    const csv = await get("from=2026-03-03&to=2026-03-03&format=csv");

    expect(json.status).toBe(200);
    expect((await json.json()).data.rows).toEqual(rows);
    expect(csv.status).toBe(200);
    expect(csv.headers.get("Content-Type")).toBe("text/csv; charset=utf-8");
    expect(csv.headers.get("Content-Disposition")).toBe(
      'attachment; filename="utilization-equipment-2026-03-03-to-2026-03-03.csv"',
    );
    expect(csv.headers.get("X-Request-Id")).toBeTruthy();
    expect((await csv.text()).split("\r\n")).toEqual([
      HEADER,
      "E-101,Confocal Microscope,2,180,54,25",
      "E-102,'=cmd,2,180,54,25",
    ]);
  });

  it("[TC-051][AC-051] allows only Lab Manager and Auditor and reads nothing when the guard refuses", async () => {
    requireRoleMock.mockResolvedValue({ response: new Response(null, { status: 403 }) });
    const res = await get("from=2026-03-03&to=2026-03-03&format=csv");
    expect(res.status).toBe(403);
    expect(requireRoleMock).toHaveBeenCalledWith(["Lab Manager", "Auditor"]);
    expect(reportMock).not.toHaveBeenCalled();
  });

  it("[TC-051][AC-051] a bad range is 400 VALIDATION_ERROR with the request id, and reads nothing", async () => {
    const res = await get("from=2026-03-04&to=2026-03-03");
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details).toEqual({ fields: ["from", "to"] });
    expect(body.meta.requestId).toBe(res.headers.get("X-Request-Id"));
    expect(reportMock).not.toHaveBeenCalled();
  });
});
