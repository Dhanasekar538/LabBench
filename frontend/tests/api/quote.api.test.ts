import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { createFixture, removeFixture, type Fixture } from "./helpers/fixtures";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";

// Synthetic seed users from LABBENCH_PACKAGE/seed/profiles.csv. U-03 is used because availability.api.test.ts signs U-02 out globally, which would revoke U-02 sessions in parallel files.
const RESEARCHER_U03 = "lena.fischer@labbench.test";
const MANAGER_U04 = "marcus.odum@labbench.test";
const AUDITOR_U06 = "ivan.petrov@labbench.test";

const cookies: Record<string, string> = {};
let ownGroup: Fixture;

async function signIn(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(URL_, KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function quote(
  body: unknown,
  cookie: string | undefined,
  raw = false,
): Promise<{ res: Response; body: Json }> {
  const headers: Record<string, string> = { "X-Test-Now": NOW, "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${BASE}/api/bookings/quote`, {
    method: "POST",
    headers,
    body: raw ? (body as string) : JSON.stringify(body),
  });
  return { res, body: await res.json() };
}

function expectEnvelope(res: Response, body: { meta: { requestId: string } }) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.u03 = await signIn(RESEARCHER_U03);
  cookies.u04 = await signIn(MANAGER_U04);
  cookies.u06 = await signIn(AUDITOR_U06);
  ownGroup = await createFixture({ story: "US004", n: 2, balance: 100 });
}, 60000);

afterAll(async () => {
  if (ownGroup) await removeFixture(ownGroup);
});

describe("POST /api/bookings/quote", () => {
  it("[TC-013][AC-013] E-102 Mon 2026-03-09 18:00-19:00 is 6 credits, two slots at multiplier 1.0, with balance and balanceAfter", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(6);
    expect(body.data.breakdown).toHaveLength(2);
    expect(body.data.breakdown.map((l: Json) => l.multiplier)).toEqual([1, 1]);
    expect(body.data.breakdown.map((l: Json) => l.rate)).toEqual([3, 3]);
    expect(body.data.breakdown.map((l: Json) => Date.parse(l.slotStart))).toEqual([
      Date.parse("2026-03-09T18:00:00Z"),
      Date.parse("2026-03-09T18:30:00Z"),
    ]);
    expect(typeof body.data.balance).toBe("number");
    expect(body.data.balanceAfter).toBe(body.data.balance - 6);
    expectEnvelope(res, body);
  });

  it("[TC-013][AC-013] a group with 100 credits in 2026-03 sees balance 100 and balanceAfter 94 for a 6-credit quote", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      ownGroup.cookie,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(6);
    expect(body.data.balance).toBe(100);
    expect(body.data.balanceAfter).toBe(94);
  });

  it("[TC-014][AC-014] E-101 Wed 2026-03-04 10:00-12:00 is 36 credits, four slots at multiplier 1.5, rate 6", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-101", start: "2026-03-04T10:00:00Z", end: "2026-03-04T12:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(36);
    expect(body.data.breakdown).toHaveLength(4);
    for (const line of body.data.breakdown) {
      expect(line.multiplier).toBe(1.5);
      expect(line.rate).toBe(6);
    }
    expect(body.data.balanceAfter).toBe(body.data.balance - 36);
  });

  it("[TC-015][AC-015] E-201 Thu 2026-03-05 08:00-10:00 is 20 credits (4+4+6+6)", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-201", start: "2026-03-05T08:00:00Z", end: "2026-03-05T10:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(20);
    expect(body.data.breakdown.map((l: Json) => l.multiplier)).toEqual([1, 1, 1.5, 1.5]);
  });

  it("[TC-015][AC-015] E-102 Mon 2026-03-09 16:00-17:30 is 12 credits, last peak slot 16:30 is 1.5 and 17:00 is 1.0", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T16:00:00Z", end: "2026-03-09T17:30:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(12);
    expect(body.data.breakdown.map((l: Json) => l.multiplier)).toEqual([1.5, 1.5, 1]);
  });

  it("[TC-016][AC-016] E-101 Sat 2026-03-07 10:00-11:00 has no peak: 12 credits", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-101", start: "2026-03-07T10:00:00Z", end: "2026-03-07T11:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(12);
    expect(body.data.breakdown.map((l: Json) => l.multiplier)).toEqual([1, 1]);
  });

  it("[TC-016][AC-016] E-102 Mon 2026-03-09 09:00-09:30 is 4.5 rounded up to 5 credits", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T09:00:00Z", end: "2026-03-09T09:30:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.credits).toBe(5);
    expect(body.data.breakdown).toHaveLength(1);
    expect(body.data.breakdown[0].multiplier).toBe(1.5);
  });

  it("[TC-013][AC-013] the 200 body exposes no user id, name or e-mail", async () => {
    const { body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      cookies.u03,
    );
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/U-0\d/);
    expect(text).not.toMatch(/auth_user_id|user_id|userId/i);
    expect(text).not.toContain("Lena Fischer");
    expect(text).not.toContain("@labbench.test");
  });

  for (const [label, key] of [
    ["Lab Manager", "u04"],
    ["Auditor", "u06"],
  ] as const) {
    it(`[TC-013][AC-013] ${label} gets 403 FORBIDDEN_ROLE`, async () => {
      const { res, body } = await quote(
        { equipmentId: "E-102", start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
        cookies[key],
      );
      expect(res.status).toBe(403);
      expect(body.error.code).toBe("FORBIDDEN_ROLE");
      expectEnvelope(res, body);
    });
  }

  it("[TC-013][AC-013] signed out returns 401 UNAUTHENTICATED with envelope", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      undefined,
    );
    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHENTICATED");
    expectEnvelope(res, body);
  });

  it("[TC-013][AC-013] unknown equipment returns 404 NOT_FOUND", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-999", start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expectEnvelope(res, body);
  });

  const invalidSlots: Array<[string, string, string, string, string]> = [
    [
      "start off the 30 minute boundary",
      "2026-03-09T18:15:00Z",
      "2026-03-09T19:00:00Z",
      "start",
      "THIRTY_MINUTE_BOUNDARY",
    ],
    [
      "end off the 30 minute boundary",
      "2026-03-09T18:00:00Z",
      "2026-03-09T19:10:00Z",
      "end",
      "THIRTY_MINUTE_BOUNDARY",
    ],
    [
      "shorter than 30 minutes",
      "2026-03-09T18:00:00Z",
      "2026-03-09T18:00:00Z",
      "end",
      "MIN_DURATION_30_MINUTES",
    ],
    [
      "longer than 4 hours (4 h 30 min)",
      "2026-03-09T10:00:00Z",
      "2026-03-09T14:30:00Z",
      "end",
      "MAX_DURATION_4_HOURS",
    ],
    [
      "start before 08:00 UTC",
      "2026-03-09T07:30:00Z",
      "2026-03-09T08:30:00Z",
      "start",
      "OPERATING_HOURS_08_00_20_00_UTC",
    ],
    [
      "end after 20:00 UTC",
      "2026-03-09T19:30:00Z",
      "2026-03-09T20:30:00Z",
      "end",
      "OPERATING_HOURS_08_00_20_00_UTC",
    ],
  ];
  for (const [label, start, end, field, rule] of invalidSlots) {
    it(`[TC-013][AC-013] ${label} returns 422 INVALID_SLOT with rule ${rule} and field '${field}'`, async () => {
      const { res, body } = await quote({ equipmentId: "E-102", start, end }, cookies.u03);
      expect(res.status).toBe(422);
      expect(body.error.code).toBe("INVALID_SLOT");
      expect(body.error.details.field).toBe(field);
      expect(body.error.details.rule).toBe(rule);
      expectEnvelope(res, body);
    });
  }

  it("[TC-013][AC-013] exactly 4 hours (10:00-14:00) is accepted: 8 slots", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-102", start: "2026-03-09T10:00:00Z", end: "2026-03-09T14:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expect(body.data.breakdown).toHaveLength(8);
  });

  const badBodies: Array<[string, unknown, string]> = [
    [
      "missing equipmentId",
      { start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      "equipmentId",
    ],
    ["missing start", { equipmentId: "E-102", end: "2026-03-09T19:00:00Z" }, "start"],
    ["missing end", { equipmentId: "E-102", start: "2026-03-09T18:00:00Z" }, "end"],
    [
      "start not a date",
      { equipmentId: "E-102", start: "garbage", end: "2026-03-09T19:00:00Z" },
      "start",
    ],
    [
      "equipmentId is a number",
      { equipmentId: 5, start: "2026-03-09T18:00:00Z", end: "2026-03-09T19:00:00Z" },
      "equipmentId",
    ],
  ];
  for (const [label, payload, field] of badBodies) {
    it(`[TC-013][AC-013] ${label} returns 400 VALIDATION_ERROR with details.fields containing '${field}'`, async () => {
      const { res, body } = await quote(payload, cookies.u03);
      expect(res.status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details.fields).toContain(field);
      expectEnvelope(res, body);
    });
  }

  it("[TC-013][AC-013] a non-JSON body returns 400 VALIDATION_ERROR", async () => {
    const { res, body } = await quote("not json{", cookies.u03, true);
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(body.error.details.fields)).toBe(true);
    expectEnvelope(res, body);
  });

  it("[TC-014][AC-014] 200 response carries X-Request-Id equal to meta.requestId", async () => {
    const { res, body } = await quote(
      { equipmentId: "E-101", start: "2026-03-04T10:00:00Z", end: "2026-03-04T12:00:00Z" },
      cookies.u03,
    );
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
  });
});
