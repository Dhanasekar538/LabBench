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

const db = serviceClient();
let owner: Fixture;
let other: Fixture;
const cookies: Record<string, string> = {};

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

async function cancel(
  bookingId: string,
  cookie: string | undefined,
  ifMatch: string | null,
): Promise<{ res: Response; body: Json }> {
  const headers: Record<string, string> = { "X-Test-Now": NOW };
  if (cookie) headers.cookie = cookie;
  if (ifMatch !== null) headers["If-Match"] = ifMatch;
  const res = await fetch(`${BASE}/api/bookings/${bookingId}/cancel`, {
    method: "POST",
    headers,
  });
  return { res, body: await res.json() };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

async function insertBooking(
  id: string,
  user: Fixture,
  equipmentId: string,
  start: string,
  end: string,
  credits: number,
) {
  const r = await db.from("bookings").insert({
    booking_id: id,
    equipment_id: equipmentId,
    user_id: user.userId,
    group_id: user.groupId,
    start_at: start,
    end_at: end,
    status: "Confirmed",
    credits,
  });
  expect(r.error, `insert ${id}`).toBeNull();
}

async function refundRows(bookingId: string) {
  const r = await db
    .from("credit_ledger")
    .select("entry_type, amount, group_id, booking_id, period")
    .eq("booking_id", bookingId)
    .eq("entry_type", "Refund");
  expect(r.error).toBeNull();
  return r.data ?? [];
}

async function bookingRow(id: string) {
  const r = await db.from("bookings").select("status, version").eq("booking_id", id).single();
  expect(r.error).toBeNull();
  return r.data!;
}

async function events(bookingId: string) {
  const r = await db
    .from("activity_log")
    .select("action, actor_role, entity_type, entity_id, request_id")
    .eq("entity_id", bookingId)
    .eq("action", "booking.cancel");
  expect(r.error).toBeNull();
  return r.data ?? [];
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  owner = await createFixture({ story: "US006", n: 1, balance: 100 });
  other = await createFixture({ story: "US006", n: 2, balance: 100 });
  cookies.manager = await signIn("marcus.odum@labbench.test");
  cookies.auditor = await signIn("ivan.petrov@labbench.test");
  // Rows owned by this story: BK-US006-01..09 (distinct E-401 slots; seed BK-1006 is 03-09).
  await insertBooking(
    "BK-US006-01",
    owner,
    "E-401",
    "2026-03-03T10:00:00Z",
    "2026-03-03T12:00:00Z",
    36,
  );
  await insertBooking(
    "BK-US006-02",
    owner,
    "E-401",
    "2026-03-02T18:00:00Z",
    "2026-03-02T19:00:00Z",
    6,
  );
  // In-progress booking (started 07:00, now 08:00). On E-301, not E-401: E-401 08:00 on 03-02
  // is asserted free by availability.api.test.ts. Remove any earlier-run copy of this own row.
  await db.from("bookings").delete().eq("booking_id", "BK-US006-03");
  await insertBooking(
    "BK-US006-03",
    owner,
    "E-301",
    "2026-03-02T07:00:00Z",
    "2026-03-02T09:00:00Z",
    8,
  );
  await insertBooking(
    "BK-US006-04",
    owner,
    "E-401",
    "2026-02-27T09:00:00Z",
    "2026-02-27T10:00:00Z",
    3,
  );
  await insertBooking(
    "BK-US006-05",
    owner,
    "E-401",
    "2026-03-04T10:00:00Z",
    "2026-03-04T12:00:00Z",
    36,
  );
  await insertBooking(
    "BK-US006-06",
    owner,
    "E-401",
    "2026-03-03T08:00:00Z",
    "2026-03-03T09:00:00Z",
    9,
  );
  await insertBooking(
    "BK-US006-07",
    owner,
    "E-401",
    "2026-03-05T10:00:00Z",
    "2026-03-05T11:00:00Z",
    12,
  );
  await insertBooking(
    "BK-US006-08",
    owner,
    "E-401",
    "2026-03-06T10:00:00Z",
    "2026-03-06T11:00:00Z",
    12,
  );
  await insertBooking(
    "BK-US006-09",
    owner,
    "E-401",
    "2026-03-03T07:59:00Z",
    "2026-03-03T08:00:00Z",
    9,
  );
}, 120000);

afterAll(async () => {
  await db.from("bookings").delete().eq("booking_id", "BK-US006-03");
  await removeFixture(owner);
  await removeFixture(other);
}, 120000);

describe("POST /api/bookings/{bookingId}/cancel", () => {
  it("[TC-028][AC-028] owner cancels a booking 26 h away costing 36: 200, status Cancelled, Refund +36 in the booking month, balance +36, booking.cancel event", async () => {
    const before = await balanceOf(owner.groupId);
    expect(before).toBe(100);
    const { res, body } = await cancel("BK-US006-01", owner.cookie, "1");
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.booking.bookingId).toBe("BK-US006-01");
    expect(body.data.booking.status).toBe("Cancelled");
    expect(body.data.booking.version).toBe(2);
    expect(body.data.refund).toEqual({ credits: 36 });

    const rows = await refundRows("BK-US006-01");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount)).toBe(36);
    expect(rows[0].group_id).toBe(owner.groupId);
    expect(rows[0].period).toBe("2026-03");
    expect(await balanceOf(owner.groupId)).toBe(136);

    const saved = await bookingRow("BK-US006-01");
    expect(saved.status).toBe("Cancelled");
    expect(saved.version).toBe(2);

    const ev = await events("BK-US006-01");
    expect(ev).toHaveLength(1);
    expect(ev[0].entity_type).toBe("booking");
    expect(ev[0].actor_role).toBe("Researcher");
    expect(ev[0].request_id).toBe(body.meta.requestId);
  });

  it("[TC-029][AC-029] booking 10 h away costing 6 refunds 3 (50% rounded down) and the balance rises by 3", async () => {
    const before = await balanceOf(owner.groupId);
    const { res, body } = await cancel("BK-US006-02", owner.cookie, "1");
    expect(res.status).toBe(200);
    expect(body.data.booking.status).toBe("Cancelled");
    expect(body.data.refund).toEqual({ credits: 3 });
    const rows = await refundRows("BK-US006-02");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount)).toBe(3);
    expect(await balanceOf(owner.groupId)).toBe(before + 3);
  });

  it("[TC-029][AC-029] boundary: a booking starting exactly 24 h from now refunds the full 9; one starting 23h59 refunds 4", async () => {
    const full = await cancel("BK-US006-06", owner.cookie, "1");
    expect(full.res.status).toBe(200);
    expect(full.body.data.refund).toEqual({ credits: 9 });
    expect(Number((await refundRows("BK-US006-06"))[0].amount)).toBe(9);

    const half = await cancel("BK-US006-09", owner.cookie, "1");
    expect(half.res.status).toBe(200);
    expect(half.body.data.refund).toEqual({ credits: 4 });
    expect(Number((await refundRows("BK-US006-09"))[0].amount)).toBe(4);
  });

  it("[TC-031][AC-031] an in-progress booking and an ended booking both give 409 BOOKING_STARTED, stay Confirmed and write no ledger row", async () => {
    const before = await balanceOf(owner.groupId);
    const beforePrev = await balanceOf(owner.groupId, "2026-02");
    for (const id of ["BK-US006-03", "BK-US006-04"]) {
      const { res, body } = await cancel(id, owner.cookie, "1");
      expect(res.status).toBe(409);
      expectEnvelope(res, body);
      expect(body.error.code).toBe("BOOKING_STARTED");
      expect(await refundRows(id)).toHaveLength(0);
      expect((await bookingRow(id)).status).toBe("Confirmed");
      expect(await events(id)).toHaveLength(0);
    }
    expect(await balanceOf(owner.groupId)).toBe(before);
    expect(await balanceOf(owner.groupId, "2026-02")).toBe(beforePrev);
  });

  it("[TC-032][AC-032] a researcher who is not the owner gets 403 FORBIDDEN_NOT_OWNER, then the Lab Manager cancels and succeeds", async () => {
    const denied = await cancel("BK-US006-05", other.cookie, "1");
    expect(denied.res.status).toBe(403);
    expectEnvelope(denied.res, denied.body);
    expect(denied.body.error.code).toBe("FORBIDDEN_NOT_OWNER");
    expect((await bookingRow("BK-US006-05")).status).toBe("Confirmed");
    expect(await refundRows("BK-US006-05")).toHaveLength(0);

    const ok = await cancel("BK-US006-05", cookies.manager, "1");
    expect(ok.res.status).toBe(200);
    expectEnvelope(ok.res, ok.body);
    expect(ok.body.data.booking.status).toBe("Cancelled");
    expect(ok.body.data.refund).toEqual({ credits: 36 });
    const rows = await refundRows("BK-US006-05");
    expect(rows).toHaveLength(1);
    expect(rows[0].group_id).toBe(owner.groupId);
    const ev = await events("BK-US006-05");
    expect(ev).toHaveLength(1);
    expect(ev[0].actor_role).toBe("Lab Manager");
  });

  it("[TC-032][AC-032] Auditor gets 403 FORBIDDEN_ROLE; no session gets 401", async () => {
    const aud = await cancel("BK-US006-07", cookies.auditor, "1");
    expect(aud.res.status).toBe(403);
    expect(aud.body.error.code).toBe("FORBIDDEN_ROLE");
    const anon = await cancel("BK-US006-07", undefined, "1");
    expect(anon.res.status).toBe(401);
    expect((await bookingRow("BK-US006-07")).status).toBe("Confirmed");
  });

  it("[TC-033][AC-033] no If-Match gives 428, a stale version 412, the current version 200, then a repeat gives 409 ALREADY_CANCELLED with no second refund", async () => {
    const none = await cancel("BK-US006-07", owner.cookie, null);
    expect(none.res.status).toBe(428);
    expectEnvelope(none.res, none.body);
    expect(none.body.error.code).toBe("PRECONDITION_REQUIRED");

    const stale = await cancel("BK-US006-07", owner.cookie, "99");
    expect(stale.res.status).toBe(412);
    expectEnvelope(stale.res, stale.body);
    expect(stale.body.error.code).toBe("VERSION_MISMATCH");
    expect((await bookingRow("BK-US006-07")).status).toBe("Confirmed");
    expect(await refundRows("BK-US006-07")).toHaveLength(0);

    const ok = await cancel("BK-US006-07", owner.cookie, "1");
    expect(ok.res.status).toBe(200);
    expect(ok.body.data.booking.status).toBe("Cancelled");
    expect(ok.body.data.refund).toEqual({ credits: 12 });

    const again = await cancel("BK-US006-07", owner.cookie, "1");
    expect(again.res.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_CANCELLED");
    const rows = await refundRows("BK-US006-07");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount)).toBe(12);
    expect(await events("BK-US006-07")).toHaveLength(1);
  });

  it("[TC-033][AC-033] two parallel cancels of the same booking give exactly one 200, one 409 ALREADY_CANCELLED and one Refund row", async () => {
    const results = await Promise.all([
      cancel("BK-US006-08", owner.cookie, "1"),
      cancel("BK-US006-08", owner.cookie, "1"),
    ]);
    const statuses = results.map((r) => r.res.status).sort();
    expect(statuses).toEqual([200, 409]);
    const loser = results.find((r) => r.res.status === 409)!;
    expect(loser.body.error.code).toBe("ALREADY_CANCELLED");
    const rows = await refundRows("BK-US006-08");
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount)).toBe(12);
    expect(await events("BK-US006-08")).toHaveLength(1);
  });

  it("[TC-033][AC-033] an unknown booking id gives 404 NOT_FOUND", async () => {
    const { res, body } = await cancel("BK-US006-99", owner.cookie, "1");
    expect(res.status).toBe(404);
    expectEnvelope(res, body);
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
