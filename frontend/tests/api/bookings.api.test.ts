import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";
import {
  balanceOf,
  createFixture,
  removeFixture,
  serviceClient,
  type Fixture,
} from "./helpers/fixtures";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const fx: Record<string, Fixture> = {};
const cookies: Record<string, string> = {};
const db = serviceClient();

async function signIn(email: string): Promise<string> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(URL_, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
}

async function book(
  body: unknown,
  cookie: string | undefined,
  key: string | null = crypto.randomUUID(),
): Promise<{ res: Response; body: Json }> {
  const headers: Record<string, string> = { "X-Test-Now": NOW, "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  if (key !== null) headers["Idempotency-Key"] = key;
  const res = await fetch(`${BASE}/api/bookings`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  return { res, body: await res.json() };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

async function ledgerRows(groupId: string) {
  const r = await db
    .from("credit_ledger")
    .select("entry_type, amount, booking_id, period")
    .eq("group_id", groupId);
  expect(r.error).toBeNull();
  return r.data ?? [];
}

async function bookingRows(userId: string) {
  const r = await db
    .from("bookings")
    .select("booking_id, equipment_id, group_id, start_at, end_at, status, credits")
    .eq("user_id", userId);
  expect(r.error).toBeNull();
  return r.data ?? [];
}

const range = (equipmentId: string, start: string, end: string) => ({ equipmentId, start, end });

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  const specs: Array<[string, number, number, string | null]> = [
    ["a017", 21, 340, "2027-01-14"],
    ["a018", 22, 340, "2027-01-14"],
    ["a019", 23, 340, "2027-01-14"],
    ["a021", 24, 340, "2026-01-31"],
    ["a023a", 25, 18, "2027-08-31"],
    ["a023b", 26, 18, "2027-08-31"],
    ["a024", 27, 340, "2027-01-14"],
    ["a025", 28, 340, "2027-01-14"],
    ["a026x", 29, 340, "2027-01-14"],
    ["a026y", 30, 340, "2027-01-14"],
    ["a020", 31, 340, "2027-01-14"],
    ["list", 41, 500, null],
    ["listOther", 42, 500, null],
  ];
  for (const [name, n, balance, imagingExpires] of specs) {
    fx[name] = await createFixture({ story: "US005", n, balance, imagingExpires });
  }
  // Seed users (read-only): Lab Manager and Auditor only sign in, nothing is changed.
  cookies.manager = await signIn("marcus.odum@labbench.test");
  cookies.auditor = await signIn("ivan.petrov@labbench.test");
}, 120000);

afterAll(async () => {
  for (const f of Object.values(fx)) await removeFixture(f);
}, 120000);

async function listMine(cookie: string): Promise<{ res: Response; body: Json }> {
  const res = await fetch(`${BASE}/api/bookings?mine=true`, {
    headers: { "X-Test-Now": NOW, cookie },
  });
  return { res, body: await res.json() };
}

describe("GET /api/bookings?mine=true", () => {
  it("[TC-017][AC-017] lists only the caller's bookings, each with the exact equipmentName from the seed, newest start first", async () => {
    const f = fx.list;
    const o = fx.listOther;
    const mk = (id: string, eq: string, user: Fixture, start: string, end: string) => ({
      booking_id: id,
      equipment_id: eq,
      user_id: user.userId,
      group_id: user.groupId,
      start_at: start,
      end_at: end,
      status: "Confirmed",
      credits: 6,
    });
    const ins = await db
      .from("bookings")
      .insert([
        mk("BK-US005-41", "E-101", f, "2026-06-01T10:00:00Z", "2026-06-01T11:00:00Z"),
        mk("BK-US005-42", "E-102", f, "2026-06-02T10:00:00Z", "2026-06-02T11:00:00Z"),
        mk("BK-US005-43", "E-101", o, "2026-06-03T10:00:00Z", "2026-06-03T11:00:00Z"),
      ]);
    expect(ins.error).toBeNull();

    const { res, body } = await listMine(f.cookie);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    const ids = body.data.map((b: Json) => b.bookingId);
    expect(ids).toEqual(["BK-US005-42", "BK-US005-41"]);
    expect(body.data[0].equipmentName).toBe("Fluorescence Microscope");
    expect(body.data[1].equipmentName).toBe("Confocal Microscope");
    expect(body.data[1].equipmentId).toBe("E-101");
    expect(body.data[1].status).toBe("Confirmed");
    expect(ids).not.toContain("BK-US005-43");
    expect(JSON.stringify(body)).not.toContain(o.userId);

    const other = await listMine(o.cookie);
    expect(other.body.data.map((b: Json) => b.bookingId)).toEqual(["BK-US005-43"]);
    expect(other.body.data[0].equipmentName).toBe("Confocal Microscope");
  });

  it("[TC-017][AC-017] the list is capped at 100 rows, newest start first (documented deviation: no paging in api_contract.yaml)", async () => {
    const f = fx.listOther;
    await db.from("bookings").delete().eq("user_id", f.userId);
    const rows = Array.from({ length: 101 }, (_, i) => {
      const day = new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10);
      return {
        booking_id: `BK-US005-${100 + i}`,
        equipment_id: "E-101",
        user_id: f.userId,
        group_id: f.groupId,
        start_at: `${day}T10:00:00Z`,
        end_at: `${day}T10:30:00Z`,
        status: "Confirmed",
        credits: 0,
      };
    });
    const ins = await db.from("bookings").insert(rows);
    expect(ins.error).toBeNull();

    const { res, body } = await listMine(f.cookie);
    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(100);
    expect(body.data[0].bookingId).toBe("BK-US005-200"); // newest start
    expect(body.data.map((b: Json) => b.bookingId)).not.toContain("BK-US005-100"); // oldest dropped
  });
});

describe("POST /api/bookings", () => {
  it("[TC-017][AC-017] Imaging-certified researcher (balance 340) books E-101 Wed 2026-03-04 10:00-12:00: 201 Confirmed, 36 credits, Debit -36, activity event, balance 304", async () => {
    const f = fx.a017;
    expect(await balanceOf(f.groupId)).toBe(340);
    const { res, body } = await book(
      range("E-101", "2026-03-04T10:00:00Z", "2026-03-04T12:00:00Z"),
      f.cookie,
    );
    expect(res.status).toBe(201);
    expectEnvelope(res, body);
    expect(body.data.status).toBe("Confirmed");
    expect(body.data.credits).toBe(36);
    expect(body.data.equipmentId).toBe("E-101");
    expect(Date.parse(body.data.start)).toBe(Date.parse("2026-03-04T10:00:00Z"));
    expect(Date.parse(body.data.end)).toBe(Date.parse("2026-03-04T12:00:00Z"));

    const rows = await bookingRows(f.userId);
    expect(rows).toHaveLength(1);
    expect(rows[0].booking_id).toBe(body.data.bookingId);
    expect(rows[0].status).toBe("Confirmed");
    expect(Number(rows[0].credits)).toBe(36);
    expect(rows[0].group_id).toBe(f.groupId);

    const debits = (await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit");
    expect(debits).toHaveLength(1);
    expect(debits[0].amount).toBe(-36);
    expect(debits[0].booking_id).toBe(body.data.bookingId);
    expect(debits[0].period).toBe("2026-03");

    const log = await db
      .from("activity_log")
      .select("actor_id, actor_role, action, entity_type, entity_id, request_id")
      .eq("entity_id", body.data.bookingId);
    expect(log.error).toBeNull();
    expect(log.data).toHaveLength(1);
    expect(log.data![0]).toMatchObject({
      actor_id: f.userId,
      actor_role: "Researcher",
      action: "booking.create",
      entity_type: "booking",
      request_id: body.meta.requestId,
    });

    expect(await balanceOf(f.groupId)).toBe(304);
  });

  it("[TC-018][AC-018] overlap with BK-1001 (E-101 2026-03-03 10:00-12:00) returns 409 SLOT_CONFLICT with the window, no identity, no debit", async () => {
    const f = fx.a018;
    const { res, body } = await book(
      range("E-101", "2026-03-03T11:00:00Z", "2026-03-03T12:30:00Z"),
      f.cookie,
    );
    expect(res.status).toBe(409);
    expect(body.error.code).toBe("SLOT_CONFLICT");
    expectEnvelope(res, body);
    expect(Date.parse(body.error.details.conflictStart)).toBe(Date.parse("2026-03-03T10:00:00Z"));
    expect(Date.parse(body.error.details.conflictEnd)).toBe(Date.parse("2026-03-03T12:00:00Z"));
    const text = JSON.stringify(body);
    expect(text).not.toMatch(/U-0\d/);
    expect(text).not.toMatch(/user_?id/i);
    expect(text).not.toContain("Rina Shah");
    expect(text).not.toContain("@labbench.test");
    expect(await bookingRows(f.userId)).toHaveLength(0);
    expect((await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit")).toHaveLength(0);
    expect(await balanceOf(f.groupId)).toBe(340);
  });

  it("[TC-019][AC-019] back-to-back: E-101 held until 12:00, a 12:00-13:00 request returns 201 Confirmed (end equal to start is not an overlap)", async () => {
    // Own holder booking on E-101 2026-03-10 10:00-12:00 (inserted with the service client) so
    // the shared 2026-03-03 availability grid used by other suites is not disturbed.
    const f = fx.a019;
    const hold = await db.from("bookings").insert({
      booking_id: "BK-US005-01",
      equipment_id: "E-101",
      user_id: f.userId,
      group_id: f.groupId,
      start_at: "2026-03-10T10:00:00Z",
      end_at: "2026-03-10T12:00:00Z",
      status: "Confirmed",
      credits: 36,
    });
    expect(hold.error).toBeNull();
    const { res, body } = await book(
      range("E-101", "2026-03-10T12:00:00Z", "2026-03-10T13:00:00Z"),
      f.cookie,
    );
    expect(res.status).toBe(201);
    expect(body.data.status).toBe("Confirmed");
    expect(Date.parse(body.data.start)).toBe(Date.parse("2026-03-10T12:00:00Z"));
    expectEnvelope(res, body);
    const saved = (await bookingRows(f.userId)).filter((r) => r.booking_id === body.data.bookingId);
    expect(saved).toHaveLength(1);
    // And a request that starts one slot earlier does overlap.
    const overlap = await book(
      range("E-101", "2026-03-10T11:30:00Z", "2026-03-10T12:30:00Z"),
      f.cookie,
    );
    expect(overlap.res.status).toBe(409);
    expect(overlap.body.error.code).toBe("SLOT_CONFLICT");
  });

  const invalidSlotCases: Array<[string, string, string, string, string, string]> = [
    [
      "start 10:15 (not on a 30-minute boundary)",
      "2026-03-04T10:15:00Z",
      "2026-03-04T11:00:00Z",
      "Start and end must be on a 30-minute boundary",
      "THIRTY_MINUTE_BOUNDARY",
      "start",
    ],
    [
      "a 20-minute booking 10:00-10:20",
      "2026-03-04T10:00:00Z",
      "2026-03-04T10:20:00Z",
      "Start and end must be on a 30-minute boundary",
      "THIRTY_MINUTE_BOUNDARY",
      "end",
    ],
    [
      "a 4 h 30 booking 09:00-13:30",
      "2026-03-04T09:00:00Z",
      "2026-03-04T13:30:00Z",
      "Maximum duration is 4 hours",
      "MAX_DURATION_4_HOURS",
      "end",
    ],
    [
      "outside operating hours 19:30-20:30",
      "2026-03-04T19:30:00Z",
      "2026-03-04T20:30:00Z",
      "Bookings must be within 08:00-20:00 UTC",
      "OPERATING_HOURS_08_00_20_00_UTC",
      "end",
    ],
    [
      "outside operating hours 07:30-08:30",
      "2026-03-04T07:30:00Z",
      "2026-03-04T08:30:00Z",
      "Bookings must be within 08:00-20:00 UTC",
      "OPERATING_HOURS_08_00_20_00_UTC",
      "start",
    ],
  ];

  for (const [label, start, end, message, rule, field] of invalidSlotCases) {
    it(`[TC-020][AC-020] ${label}: 422 INVALID_SLOT "${message}", rule ${rule} on ${field}, nothing saved`, async () => {
      const f = fx.a020;
      const ledgerBefore = (await ledgerRows(f.groupId)).length;
      const logBefore = await db
        .from("activity_log")
        .select("entity_id", { count: "exact", head: true })
        .eq("actor_id", f.userId);
      expect(logBefore.error).toBeNull();

      const { res, body } = await book(range("E-101", start, end), f.cookie);
      expect(res.status).toBe(422);
      expect(body.error.code).toBe("INVALID_SLOT");
      expect(body.error.message).toBe(message);
      expect(body.error.details.rule).toBe(rule);
      expect(body.error.details.field).toBe(field);
      expectEnvelope(res, body);

      expect(await bookingRows(f.userId)).toHaveLength(0);
      expect(await ledgerRows(f.groupId)).toHaveLength(ledgerBefore);
      expect((await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit")).toHaveLength(0);
      expect(await balanceOf(f.groupId)).toBe(340);
      const logAfter = await db
        .from("activity_log")
        .select("entity_id", { count: "exact", head: true })
        .eq("actor_id", f.userId);
      expect(logAfter.error).toBeNull();
      expect(logAfter.count).toBe(logBefore.count);
    });
  }

  it("[TC-021][AC-021] expired Imaging certification (2026-01-31) gets 422 CERT_REQUIRED on E-101 and nothing is saved; E-102 (no certification) still books", async () => {
    const f = fx.a021;
    const denied = await book(
      range("E-101", "2026-03-05T10:00:00Z", "2026-03-05T11:00:00Z"),
      f.cookie,
    );
    expect(denied.res.status).toBe(422);
    expect(denied.body.error.code).toBe("CERT_REQUIRED");
    expectEnvelope(denied.res, denied.body);
    expect(await bookingRows(f.userId)).toHaveLength(0);
    expect(await balanceOf(f.groupId)).toBe(340);

    const ok = await book(range("E-102", "2026-03-05T10:00:00Z", "2026-03-05T11:00:00Z"), f.cookie);
    expect(ok.res.status).toBe(201);
    expect(ok.body.data.equipmentId).toBe("E-102");
    expect(ok.body.data.credits).toBe(9); // 2 slots x 3 x 1.5 (peak)
    expect(await balanceOf(f.groupId)).toBe(331);
  });

  it("[TC-023][AC-023] balance 18 in 2026-03: a 1 h booking (cost 18) succeeds and leaves balance 0", async () => {
    const f = fx.a023a;
    expect(await balanceOf(f.groupId)).toBe(18);
    const { res, body } = await book(
      range("E-101", "2026-03-12T10:00:00Z", "2026-03-12T11:00:00Z"),
      f.cookie,
    );
    expect(res.status).toBe(201);
    expect(body.data.credits).toBe(18);
    expect(await balanceOf(f.groupId)).toBe(0);
    const debits = (await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit");
    expect(debits.map((d) => d.amount)).toEqual([-18]);
  });

  it("[TC-023][AC-023] fresh group with balance 18: a 1 h 30 booking (cost 27) returns 422 INSUFFICIENT_CREDITS and changes nothing", async () => {
    const f = fx.a023b;
    const { res, body } = await book(
      range("E-101", "2026-03-12T14:00:00Z", "2026-03-12T15:30:00Z"),
      f.cookie,
    );
    expect(res.status).toBe(422);
    expect(body.error.code).toBe("INSUFFICIENT_CREDITS");
    expectEnvelope(res, body);
    expect(await bookingRows(f.userId)).toHaveLength(0);
    expect((await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit")).toHaveLength(0);
    expect(await balanceOf(f.groupId)).toBe(18);
  });

  it("[TC-024][AC-024] booking Out of Service E-302 returns 409 EQUIPMENT_UNAVAILABLE and nothing is saved", async () => {
    const f = fx.a024;
    const { res, body } = await book(
      range("E-302", "2026-03-06T10:00:00Z", "2026-03-06T11:00:00Z"),
      f.cookie,
    );
    expect(res.status).toBe(409);
    expect(body.error.code).toBe("EQUIPMENT_UNAVAILABLE");
    expectEnvelope(res, body);
    expect(await bookingRows(f.userId)).toHaveLength(0);
    expect(await balanceOf(f.groupId)).toBe(340);
  });

  it("[TC-025][AC-025] same Idempotency-Key and payload replays: 200, same booking id, one booking and one debit; same key with a different range returns 422 IDEMPOTENCY_KEY_REUSED", async () => {
    const f = fx.a025;
    const key = "K-US005-AC025";
    const payload = range("E-101", "2026-03-09T10:00:00Z", "2026-03-09T11:00:00Z");
    const first = await book(payload, f.cookie, key);
    expect(first.res.status).toBe(201);
    const again = await book(payload, f.cookie, key);
    expect(again.res.status).toBe(200);
    expect(again.body.data.bookingId).toBe(first.body.data.bookingId);
    expectEnvelope(again.res, again.body);
    expect(await bookingRows(f.userId)).toHaveLength(1);
    const debits = (await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit");
    expect(debits).toHaveLength(1);
    expect(await balanceOf(f.groupId)).toBe(340 - first.body.data.credits);

    const changed = await book(
      range("E-101", "2026-03-09T12:00:00Z", "2026-03-09T13:00:00Z"),
      f.cookie,
      key,
    );
    expect(changed.res.status).toBe(422);
    expect(changed.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expectEnvelope(changed.res, changed.body);
    expect(await bookingRows(f.userId)).toHaveLength(1);
    expect((await ledgerRows(f.groupId)).filter((r) => r.entry_type === "Debit")).toHaveLength(1);
  });

  it("[TC-026][AC-026] two parallel requests for the same slot: exactly one 201 and one 409 SLOT_CONFLICT, one Debit row", async () => {
    const x = fx.a026x;
    const y = fx.a026y;
    const payload = range("E-101", "2026-03-11T10:00:00Z", "2026-03-11T11:00:00Z");
    const [r1, r2] = await Promise.all([book(payload, x.cookie), book(payload, y.cookie)]);
    const statuses = [r1.res.status, r2.res.status].sort();
    expect(statuses).toEqual([201, 409]);
    const loser = r1.res.status === 409 ? r1 : r2;
    expect(loser.body.error.code).toBe("SLOT_CONFLICT");
    expectEnvelope(r1.res, r1.body);
    expectEnvelope(r2.res, r2.body);

    const all = [...(await bookingRows(x.userId)), ...(await bookingRows(y.userId))];
    expect(all).toHaveLength(1);
    const debits = [...(await ledgerRows(x.groupId)), ...(await ledgerRows(y.groupId))].filter(
      (r) => r.entry_type === "Debit",
    );
    expect(debits).toHaveLength(1);
    expect(debits[0].amount).toBe(-all[0].credits);
  });

  it("[TC-017][AC-017] a Lab Manager gets 403 FORBIDDEN_ROLE and an Auditor gets 403 FORBIDDEN_ROLE, with the envelope", async () => {
    for (const key of ["manager", "auditor"]) {
      const { res, body } = await book(
        range("E-102", "2026-03-09T18:00:00Z", "2026-03-09T19:00:00Z"),
        cookies[key],
      );
      expect(res.status).toBe(403);
      expect(body.error.code).toBe("FORBIDDEN_ROLE");
      expectEnvelope(res, body);
    }
  });

  it("[TC-017][AC-017] signed out returns 401 UNAUTHENTICATED with the envelope", async () => {
    const { res, body } = await book(
      range("E-102", "2026-03-09T18:00:00Z", "2026-03-09T19:00:00Z"),
      undefined,
    );
    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHENTICATED");
    expectEnvelope(res, body);
  });

  it("[TC-017][AC-017] a missing Idempotency-Key returns 400 VALIDATION_ERROR naming the header; nothing is saved", async () => {
    const f = fx.a017;
    const before = (await bookingRows(f.userId)).length;
    const { res, body } = await book(
      range("E-102", "2026-03-09T18:00:00Z", "2026-03-09T19:00:00Z"),
      f.cookie,
      null,
    );
    expect(res.status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fields).toContain("Idempotency-Key");
    expectEnvelope(res, body);
    expect((await bookingRows(f.userId)).length).toBe(before);
  });
});
