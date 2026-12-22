import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serviceClient } from "./helpers/fixtures";
import { signIn } from "./helpers/session";

// LAB-11 (US-011): GET /api/reports/utilization. The database is shared, so assertions are on
// seed-keyed rows (and this file's own group), never on whole-table totals.
const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const SEED_EQUIPMENT = ["E-101", "E-102", "E-201", "E-202", "E-301", "E-302", "E-401", "E-402"];
const SEED_GROUPS = ["G-BIO", "G-CHEM", "G-PHYS"];
const OWN_GROUP = "G-US011-01";

const cookies: Record<"manager" | "auditor" | "researcher" | "technician", string> = {
  manager: "",
  auditor: "",
  researcher: "",
  technician: "",
};

async function call(query: string, cookie?: string) {
  const headers: Record<string, string> = { "X-Test-Now": NOW };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${BASE}/api/reports/utilization?${query}`, { headers });
  const text = await res.text();
  const isJson = (res.headers.get("content-type") ?? "").includes("application/json");
  return { res, text, body: (isJson ? JSON.parse(text) : null) as Json };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

const byKey = (rows: Json[], keys: string[]) => rows.filter((r) => keys.includes(r.key));

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.manager = await signIn("marcus.odum@labbench.test");
  cookies.auditor = await signIn("ivan.petrov@labbench.test");
  cookies.researcher = await signIn("rina.shah@labbench.test");
  cookies.technician = await signIn("tessa.wu@labbench.test");
});

describe("utilization report", () => {
  it("[TC-049][AC-049] by equipment for 2026-03-03: eight seed rows, E-101 used, the rest zero", async () => {
    const { res, body } = await call(
      "from=2026-03-03&to=2026-03-03&groupBy=equipment",
      cookies.manager,
    );
    expect(res.status).toBe(200);
    expectEnvelope(res, body);

    const rows = byKey(body.data.rows, SEED_EQUIPMENT);
    expect(rows.map((r) => r.key)).toEqual(SEED_EQUIPMENT);
    expect(rows[0]).toEqual({
      key: "E-101",
      name: "Confocal Microscope",
      bookingCount: 2,
      bookedMinutes: 180,
      creditsSpent: 54,
      utilizationPct: 25,
    });
    for (const row of rows.slice(1)) {
      expect(row, row.key).toMatchObject({
        bookingCount: 0,
        bookedMinutes: 0,
        creditsSpent: 0,
        utilizationPct: 0,
      });
    }
  });

  it("[TC-049][AC-049] omitted groupBy and format default to equipment rows as JSON", async () => {
    const { res, body } = await call("from=2026-03-03&to=2026-03-03", cookies.manager);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const rows = byKey(body.data.rows, SEED_EQUIPMENT);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ key: "E-101", bookedMinutes: 180, utilizationPct: 25 });
  });

  it("[TC-050][AC-050] by group for 2026-03-03 to 2026-03-04: G-BIO, G-CHEM and zero G-PHYS", async () => {
    const { res, body } = await call(
      "from=2026-03-03&to=2026-03-04&groupBy=group",
      cookies.manager,
    );
    expect(res.status).toBe(200);
    expectEnvelope(res, body);

    const rows = byKey(body.data.rows, SEED_GROUPS);
    expect(rows.map((r) => r.key)).toEqual(SEED_GROUPS);
    expect(rows[0]).toMatchObject({ bookedMinutes: 180, creditsSpent: 54, bookingCount: 2 });
    expect(rows[1]).toMatchObject({ bookedMinutes: 120, creditsSpent: 20, bookingCount: 1 });
    expect(rows[2]).toMatchObject({ bookedMinutes: 0, creditsSpent: 0, bookingCount: 0 });
    for (const row of rows) expect(row).not.toHaveProperty("utilizationPct");
  });

  it("[TC-051][AC-051] from after to returns 400 VALIDATION_ERROR", async () => {
    const { res, body } = await call("from=2026-03-04&to=2026-03-03", cookies.manager);
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expectEnvelope(res, body);
  });

  it("[TC-051][AC-051] a 92 day range returns 200 and a 93 day range returns 400", async () => {
    const ok = await call("from=2026-03-01&to=2026-05-31", cookies.manager);
    expect(ok.res.status).toBe(200);
    expect(byKey(ok.body.data.rows, SEED_EQUIPMENT)).toHaveLength(8);

    const over = await call("from=2026-03-01&to=2026-06-01", cookies.manager);
    expect(over.res.status).toBe(400);
    expect(over.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("[TC-051][AC-051] a missing or malformed date returns 400 VALIDATION_ERROR", async () => {
    for (const query of ["to=2026-03-03", "from=2026-03-03", "from=03/03/2026&to=2026-03-03"]) {
      const { res, body } = await call(query, cookies.manager);
      expect(res.status, query).toBe(400);
      expect(body.error.code, query).toBe("VALIDATION_ERROR");
    }
  });

  it("[TC-051][AC-051] researcher and technician get 403, auditor gets 200, anonymous gets 401", async () => {
    const query = "from=2026-03-03&to=2026-03-03";
    for (const cookie of [cookies.researcher, cookies.technician]) {
      const denied = await call(query, cookie);
      expect(denied.res.status).toBe(403);
      expect(denied.body.error.code).toBe("FORBIDDEN_ROLE");
      expect(denied.body.data).toBeUndefined();
      expectEnvelope(denied.res, denied.body);
    }
    const csv = await call(`${query}&format=csv`, cookies.researcher);
    expect(csv.res.status).toBe(403);

    const auditor = await call(query, cookies.auditor);
    expect(auditor.res.status).toBe(200);
    expect(byKey(auditor.body.data.rows, SEED_EQUIPMENT)).toHaveLength(8);

    const anonymous = await call(query);
    expect(anonymous.res.status).toBe(401);
  });
});

describe("utilization report CSV", () => {
  const db = serviceClient();

  afterAll(async () => {
    const r = await db.from("lab_groups").delete().eq("group_id", OWN_GROUP);
    expect(r.error, r.error?.message).toBeNull();
  });

  it("[TC-052][AC-052] format=csv returns text/csv with a header row and the same rows as JSON", async () => {
    const query = "from=2026-03-03&to=2026-03-03";
    const json = await call(query, cookies.manager);
    const csv = await call(`${query}&format=csv`, cookies.manager);
    expect(csv.res.status).toBe(200);
    expect(csv.res.headers.get("content-type")).toContain("text/csv");
    expect(csv.res.headers.get("x-request-id")).toBeTruthy();

    const lines = csv.text.trim().split(/\r?\n/);
    expect(lines[0]).toBe("key,name,bookingCount,bookedMinutes,creditsSpent,utilizationPct");
    expect(lines).toContain("E-101,Confocal Microscope,2,180,54,25");
    // Seed names hold no comma or quote, so each seed line is the JSON row joined by commas.
    for (const r of byKey(json.body.data.rows, SEED_EQUIPMENT)) {
      expect(lines).toContain(
        [r.key, r.name, r.bookingCount, r.bookedMinutes, r.creditsSpent, r.utilizationPct].join(
          ",",
        ),
      );
    }
  });

  it("[TC-052][AC-052] a stored name starting with = is prefixed with an apostrophe", async () => {
    const insert = await db
      .from("lab_groups")
      .upsert({ group_id: OWN_GROUP, name: "=1+1 US011", monthly_credits: 0 });
    expect(insert.error, insert.error?.message).toBeNull();

    const { res, text } = await call(
      "from=2026-03-03&to=2026-03-03&groupBy=group&format=csv",
      cookies.auditor,
    );
    expect(res.status).toBe(200);
    const lines = text.trim().split(/\r?\n/);
    expect(lines[0]).toBe("key,name,bookingCount,bookedMinutes,creditsSpent");
    expect(lines).toContain(`${OWN_GROUP},'=1+1 US011,0,0,0`);
  });
});
