import { beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";

// Synthetic seed users from LABBENCH_PACKAGE/seed/profiles.csv.
const RESEARCHER_U02 = "omar.khan@labbench.test";
const MANAGER_U04 = "marcus.odum@labbench.test";
const AUDITOR_U06 = "ivan.petrov@labbench.test";

const cookies: Record<string, string> = {};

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

type Slot = { start: string; end: string; state: string; bookedBy?: string; reason?: string };

async function get(equipmentId: string, query: string, cookie: string | undefined) {
  const headers: Record<string, string> = { "X-Test-Now": NOW };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${BASE}/api/equipment/${equipmentId}/availability${query}`, { headers });
  const body = await res.json();
  return { res, body };
}

function expectedStarts(date: string): string[] {
  const base = Date.parse(`${date}T08:00:00Z`);
  return Array.from({ length: 24 }, (_, i) =>
    new Date(base + i * 30 * 60 * 1000).toISOString().replace(".000Z", "Z"),
  );
}

function expectEnvelope(res: Response, body: { meta: { requestId: string } }) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.u02 = await signIn(RESEARCHER_U02);
  cookies.u04 = await signIn(MANAGER_U04);
  cookies.u06 = await signIn(AUDITOR_U06);
});

describe("GET /api/equipment/{id}/availability", () => {
  it("[TC-009][AC-009] E-101 on 2026-03-03 has 24 slots 08:00-20:00 UTC, 6 booked and 18 free, exact times", async () => {
    const { res, body } = await get("E-101", "?date=2026-03-03", cookies.u02);
    expect(res.status).toBe(200);
    const slots: Slot[] = body.data.slots;
    expect(slots).toHaveLength(24);
    expect(slots.map((s) => s.start)).toEqual(expectedStarts("2026-03-03"));
    expect(slots[0].start).toBe("2026-03-03T08:00:00Z");
    expect(slots[23].end).toBe("2026-03-03T20:00:00Z");
    for (const s of slots) {
      expect(Date.parse(s.end) - Date.parse(s.start)).toBe(30 * 60 * 1000);
    }
    const booked = slots.filter((s) => s.state === "booked").map((s) => s.start);
    expect(booked).toEqual([
      "2026-03-03T10:00:00Z",
      "2026-03-03T10:30:00Z",
      "2026-03-03T11:00:00Z",
      "2026-03-03T11:30:00Z",
      "2026-03-03T14:00:00Z",
      "2026-03-03T14:30:00Z",
    ]);
    expect(slots.filter((s) => s.state === "free")).toHaveLength(18);
    expect(body.data.equipmentId).toBe("E-101");
    expect(body.data.date).toBe("2026-03-03");
  });

  it("[TC-009][AC-009] the slot ending exactly when a booking starts, and the one starting when it ends, are free", async () => {
    const { body } = await get("E-101", "?date=2026-03-03", cookies.u02);
    const byStart = new Map<string, Slot>(body.data.slots.map((s: Slot) => [s.start, s]));
    expect(byStart.get("2026-03-03T09:30:00Z")!.state).toBe("free");
    expect(byStart.get("2026-03-03T12:00:00Z")!.state).toBe("free");
    expect(byStart.get("2026-03-03T15:00:00Z")!.state).toBe("free");
  });

  it("[TC-010][AC-010] researcher U-02 sees group code for BK-1001 and 'You' for own BK-1002, no user id or name in the body", async () => {
    const { res, body } = await get("E-101", "?date=2026-03-03", cookies.u02);
    expect(res.status).toBe(200);
    const slots: Slot[] = body.data.slots;
    const at = (start: string) => slots.find((s) => s.start === start)!;
    expect(at("2026-03-03T10:00:00Z").bookedBy).toBe("G-BIO");
    expect(at("2026-03-03T11:30:00Z").bookedBy).toBe("G-BIO");
    expect(at("2026-03-03T14:00:00Z").bookedBy).toBe("You");
    expect(at("2026-03-03T14:30:00Z").bookedBy).toBe("You");
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/U-0\d/);
    expect(text).not.toMatch(/auth_user_id|user_id|userId/i);
    expect(text).not.toContain("Rina Shah");
    expect(text).not.toContain("Omar Khan");
    expect(text).not.toContain("@labbench.test");
  });

  for (const [label, key] of [
    ["Lab Manager U-04", "u04"],
    ["Auditor U-06", "u06"],
  ] as const) {
    it(`[TC-010][AC-010] ${label} sees booker names and no user id`, async () => {
      const { res, body } = await get("E-101", "?date=2026-03-03", cookies[key]);
      expect(res.status).toBe(200);
      const slots: Slot[] = body.data.slots;
      const at = (start: string) => slots.find((s) => s.start === start)!;
      expect(at("2026-03-03T10:00:00Z").bookedBy).toContain("Rina Shah");
      expect(at("2026-03-03T14:00:00Z").bookedBy).toContain("Omar Khan");
      expect(JSON.stringify(body)).not.toMatch(/U-0\d/);
    });
  }

  it("[TC-011][AC-011] E-302 Out of Service: every slot is unavailable with reason EQUIPMENT_OUT_OF_SERVICE", async () => {
    const { res, body } = await get("E-302", "?date=2026-03-03", cookies.u02);
    expect(res.status).toBe(200);
    const slots: Slot[] = body.data.slots;
    expect(slots).toHaveLength(24);
    for (const s of slots) {
      expect(s.state).toBe("unavailable");
      expect(s.reason).toBe("EQUIPMENT_OUT_OF_SERVICE");
    }
  });

  it("[TC-012][AC-012] 2026-03-16 (last allowed day) returns 200", async () => {
    const { res, body } = await get("E-101", "?date=2026-03-16", cookies.u02);
    expect(res.status).toBe(200);
    expect(body.data.slots).toHaveLength(24);
    expectEnvelope(res, body);
  });

  it("[TC-012][AC-012] 2026-03-17 returns 422 OUTSIDE_BOOKING_WINDOW", async () => {
    const { res, body } = await get("E-101", "?date=2026-03-17", cookies.u02);
    expect(res.status).toBe(422);
    expect(body.error.code).toBe("OUTSIDE_BOOKING_WINDOW");
    expectEnvelope(res, body);
  });

  it("[TC-012][AC-012] 2026-02-27 returns 200 with all 24 slots past", async () => {
    const { res, body } = await get("E-101", "?date=2026-02-27", cookies.u02);
    expect(res.status).toBe(200);
    const slots: Slot[] = body.data.slots;
    expect(slots).toHaveLength(24);
    expect(slots.every((s) => s.state === "past")).toBe(true);
  });

  it("[TC-012][AC-012] slot starting exactly at now (2026-03-02 08:00) is not past; 08:00 on E-202 is booked by BK-1009 for group G-CHEM", async () => {
    const { res, body } = await get("E-202", "?date=2026-03-02", cookies.u02);
    expect(res.status).toBe(200);
    const slots: Slot[] = body.data.slots;
    expect(slots[0].start).toBe("2026-03-02T08:00:00Z");
    expect(slots[0].state).toBe("booked");
    expect(slots[0].bookedBy).toBe("G-CHEM");
    expect(slots[1].start).toBe("2026-03-02T08:30:00Z");
    expect(slots[1].state).toBe("free");
    expect(slots.some((s) => s.state === "past")).toBe(false);
  });

  it("[TC-012][AC-012] slot starting exactly at now on a free instrument is free, not past", async () => {
    const { body } = await get("E-401", "?date=2026-03-02", cookies.u02);
    expect(body.data.slots[0].start).toBe("2026-03-02T08:00:00Z");
    expect(body.data.slots[0].state).toBe("free");
  });

  it("[TC-009][AC-009] signed out returns 401 UNAUTHENTICATED with envelope, even for an unknown id or bad date", async () => {
    for (const [id, q] of [
      ["E-101", "?date=2026-03-03"],
      ["E-NOPE", "?date=2026-03-03"],
      ["E-101", ""],
      ["E-101", "?date=garbage"],
    ]) {
      const { res, body } = await get(id, q, undefined);
      expect(res.status).toBe(401);
      expect(body.error.code).toBe("UNAUTHENTICATED");
      expectEnvelope(res, body);
    }
  });

  for (const q of [
    "",
    "?date=",
    "?date=03-03-2026",
    "?date=2026-3-3",
    "?date=2026-02-30",
    "?date=abc",
  ]) {
    it(`[TC-009][AC-009] date '${q}' returns 400 VALIDATION_ERROR`, async () => {
      const { res, body } = await get("E-101", q, cookies.u02);
      expect(res.status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expectEnvelope(res, body);
    });
  }

  it("[TC-009][AC-009] unknown equipment returns 404 NOT_FOUND", async () => {
    const { res, body } = await get("E-999", "?date=2026-03-03", cookies.u02);
    expect(res.status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expectEnvelope(res, body);
  });

  it("[TC-009][AC-009] 200 response carries X-Request-Id equal to meta.requestId", async () => {
    const { res, body } = await get("E-101", "?date=2026-03-03", cookies.u02);
    expectEnvelope(res, body);
  });
});

describe("bookings table row security", () => {
  it("[TC-010][AC-010] a researcher reading bookings directly with their own session sees only their own rows (bookings_select_own)", async () => {
    const supabase = createClient(URL_, KEY, { auth: { persistSession: false } });
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: RESEARCHER_U02,
      password: PASSWORD,
    });
    expect(signInError).toBeNull();

    const { data, error } = await supabase.from("bookings").select("booking_id, user_id, group_id");
    expect(error).toBeNull();
    const rows = data ?? [];
    expect(rows.length).toBeGreaterThan(0);
    // Own row visible (BK-1002 belongs to U-02), and every visible row is U-02's.
    expect(rows.map((r) => r.booking_id)).toContain("BK-1002");
    expect(rows.every((r) => r.user_id === "U-02")).toBe(true);
    // Other users' seed bookings are hidden, including the same-group BK-1001.
    const visible = rows.map((r) => r.booking_id);
    for (const hidden of ["BK-1001", "BK-1003", "BK-1004", "BK-1005", "BK-1006", "BK-1007"]) {
      expect(visible).not.toContain(hidden);
    }
    await supabase.auth.signOut();
  });

  it("[TC-010][AC-010] an unauthenticated (anon) client reads no bookings", async () => {
    const supabase = createClient(URL_, KEY, { auth: { persistSession: false } });
    const { data } = await supabase.from("bookings").select("booking_id");
    expect(data ?? []).toEqual([]);
  });
});
