import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { createFixture, removeFixture, serviceClient, type Fixture } from "./helpers/fixtures";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const db = serviceClient();
const MANAGER = { id: "U-04", email: "marcus.odum@labbench.test" };
const AUDITOR = { id: "U-06", email: "ivan.petrov@labbench.test" };

let own: Fixture; // G-US007-01, researcher U-US007-01
let other: Fixture; // G-US007-02, researcher U-US007-02
let managerCookie = "";
let auditorCookie = "";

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

async function getCredits(groupId: string, query: string, cookie?: string) {
  const headers: Record<string, string> = { "X-Test-Now": NOW };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${BASE}/api/groups/${groupId}/credits${query}`, { headers });
  return { res, body: (await res.json()) as Json };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

const BOOKINGS = ["BK-US007-01", "BK-US007-02", "BK-US007-03"];

async function activityCount(): Promise<number> {
  const r = await db
    .from("activity_log")
    .select("entity_id", { count: "exact", head: true })
    .in("entity_id", [own.groupId, other.groupId, ...BOOKINGS]);
  expect(r.error).toBeNull();
  return r.count ?? 0;
}

async function insertLedger(rows: Record<string, unknown>[]) {
  const r = await db.from("credit_ledger").upsert(rows);
  expect(r.error, r.error?.message).toBeNull();
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  own = await createFixture({ story: "US007", n: 1, balance: 400 });
  other = await createFixture({ story: "US007", n: 2, balance: 100 });
  managerCookie = await signIn(MANAGER.email);
  auditorCookie = await signIn(AUDITOR.email);

  // Own group, 2026-03: allocation 400 (L-US007-01, from the fixture) and debits 36, 18, 6.
  const eq = await db.from("equipment").select("equipment_id").limit(1).single();
  expect(eq.error).toBeNull();
  const bk = await db.from("bookings").upsert(
    BOOKINGS.map((id, i) => ({
      booking_id: id,
      equipment_id: eq.data!.equipment_id,
      user_id: own.userId,
      group_id: own.groupId,
      start_at: `2026-03-1${i}T09:00:00Z`,
      end_at: `2026-03-1${i}T10:00:00Z`,
      status: "Confirmed",
      credits: [36, 18, 6][i],
    })),
  );
  expect(bk.error, bk.error?.message).toBeNull();

  const alloc = await db
    .from("credit_ledger")
    .update({ created_at: "2026-03-01T00:00:00Z" })
    .eq("entry_id", "L-US007-01");
  expect(alloc.error).toBeNull();
  await insertLedger([
    {
      entry_id: "L-US007-02",
      group_id: own.groupId,
      period: "2026-03",
      entry_type: "Debit",
      amount: -36,
      booking_id: "BK-US007-01",
      created_at: "2026-03-01T10:00:00Z",
    },
    {
      entry_id: "L-US007-03",
      group_id: own.groupId,
      period: "2026-03",
      entry_type: "Debit",
      amount: -18,
      booking_id: "BK-US007-02",
      created_at: "2026-03-01T11:00:00Z",
    },
    {
      entry_id: "L-US007-04",
      group_id: own.groupId,
      period: "2026-03",
      entry_type: "Debit",
      amount: -6,
      booking_id: "BK-US007-03",
      created_at: "2026-03-01T12:00:00Z",
    },
    // 2026-02 on the same group: allocation 100, debit 20, refund 5 (signed running balance).
    {
      entry_id: "L-US007-05",
      group_id: own.groupId,
      period: "2026-02",
      entry_type: "Allocation",
      amount: 100,
      booking_id: null,
      created_at: "2026-02-01T00:00:00Z",
    },
    {
      entry_id: "L-US007-06",
      group_id: own.groupId,
      period: "2026-02",
      entry_type: "Debit",
      amount: -20,
      booking_id: "BK-US007-01",
      created_at: "2026-02-02T10:00:00Z",
    },
    {
      entry_id: "L-US007-07",
      group_id: own.groupId,
      period: "2026-02",
      entry_type: "Refund",
      amount: 5,
      booking_id: "BK-US007-01",
      created_at: "2026-02-03T10:00:00Z",
    },
  ]);
}, 120_000);

afterAll(async () => {
  const ids = ["L-US007-02", "L-US007-03", "L-US007-04", "L-US007-05", "L-US007-06", "L-US007-07"];
  await db.from("credit_ledger").delete().in("entry_id", ids);
  await db.from("bookings").delete().in("booking_id", BOOKINGS);
  if (own) await removeFixture(own);
  if (other) await removeFixture(other);
}, 120_000);

describe("GET /api/groups/{groupId}/credits", () => {
  it("[TC-035][AC-035] researcher on own group gets allocated 400, used 60, balance 340 for 2026-03", async () => {
    const { res, body } = await getCredits(own.groupId, "?period=2026-03", own.cookie);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.groupId).toBe(own.groupId);
    expect(body.data.period).toBe("2026-03");
    expect(body.data.allocated).toBe(400);
    expect(body.data.used).toBe(60);
    expect(body.data.balance).toBe(340);
    expect(body.data.entries).toHaveLength(4);
  });

  it("[TC-035][AC-035] omitted period resolves to the current UTC month of the fixed clock (2026-03)", async () => {
    const { res, body } = await getCredits(own.groupId, "", own.cookie);
    expect(res.status).toBe(200);
    expect(body.data.period).toBe("2026-03");
    expect(body.data.balance).toBe(340);
  });

  it("[TC-036][AC-036] entries are newest first with type, signed amount, booking reference and running balance", async () => {
    const { res, body } = await getCredits(own.groupId, "?period=2026-03", own.cookie);
    expect(res.status).toBe(200);
    const e = body.data.entries as Json[];
    expect(e.map((x) => x.ledgerId)).toEqual([
      "L-US007-04",
      "L-US007-03",
      "L-US007-02",
      "L-US007-01",
    ]);
    expect(e.map((x) => x.type)).toEqual(["Debit", "Debit", "Debit", "Allocation"]);
    expect(e.map((x) => x.amount)).toEqual([-6, -18, -36, 400]);
    expect(e.map((x) => x.bookingId)).toEqual(["BK-US007-03", "BK-US007-02", "BK-US007-01", null]);
    expect(e.map((x) => x.balanceAfter)).toEqual([340, 346, 364, 400]);
    expect(e[0].balanceAfter).toBe(body.data.balance);
  });

  it("[TC-036][AC-036] balance equals allocation minus debits plus refunds (2026-02: 100 - 20 + 5 = 85)", async () => {
    const { res, body } = await getCredits(own.groupId, "?period=2026-02", own.cookie);
    expect(res.status).toBe(200);
    expect(body.data.allocated).toBe(100);
    expect(body.data.used).toBe(20);
    expect(body.data.balance).toBe(85);
    const e = body.data.entries as Json[];
    expect(e.map((x) => x.type)).toEqual(["Refund", "Debit", "Allocation"]);
    expect(e.map((x) => x.amount)).toEqual([5, -20, 100]);
    expect(e.map((x) => x.balanceAfter)).toEqual([85, 80, 100]);
  });

  it("[TC-036][AC-036] entries expose no user id or name, only ledger fields", async () => {
    const { body } = await getCredits(own.groupId, "?period=2026-03", own.cookie);
    for (const entry of body.data.entries as Json[]) {
      expect(Object.keys(entry).sort()).toEqual(
        ["amount", "balanceAfter", "bookingId", "createdAt", "ledgerId", "type"].sort(),
      );
    }
    const text = JSON.stringify(body);
    expect(text).not.toContain(own.userId);
    expect(text).not.toContain(`Test Researcher US007-01`);
    expect(text).not.toContain(own.email);
  });

  it("[TC-037][AC-037] researcher requesting another group gets 403 FORBIDDEN_GROUP", async () => {
    const { res, body } = await getCredits("G-CHEM", "?period=2026-03", own.cookie);
    expect(res.status).toBe(403);
    expect(body.error.code).toBe("FORBIDDEN_GROUP");
    expectEnvelope(res, body);
    const second = await getCredits(other.groupId, "?period=2026-03", own.cookie);
    expect(second.res.status).toBe(403);
    expect(second.body.error.code).toBe("FORBIDDEN_GROUP");
  });

  it("[TC-037][AC-037] seed researcher U-01 (G-BIO) requesting G-CHEM gets 403 FORBIDDEN_GROUP", async () => {
    const cookie = await signIn("rina.shah@labbench.test");
    const { res, body } = await getCredits("G-CHEM", "?period=2026-03", cookie);
    expect(res.status).toBe(403);
    expect(body.error.code).toBe("FORBIDDEN_GROUP");
    expectEnvelope(res, body);
  });

  it("[TC-037][AC-037] researcher on an unknown group gets 403 (group check precedes lookup)", async () => {
    const { res, body } = await getCredits("G-US007-NOPE", "?period=2026-03", own.cookie);
    expect(res.status).toBe(403);
    expect(body.error.code).toBe("FORBIDDEN_GROUP");
  });

  it("[TC-037][AC-037] Lab Manager gets 200 on any group with the same totals", async () => {
    const { res, body } = await getCredits(own.groupId, "?period=2026-03", managerCookie);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.allocated).toBe(400);
    expect(body.data.used).toBe(60);
    expect(body.data.balance).toBe(340);
    const chem = await getCredits("G-CHEM", "?period=2026-03", managerCookie);
    expect(chem.res.status).toBe(200);
    expect(chem.body.data.groupId).toBe("G-CHEM");
  });

  it("[TC-037][AC-037] Auditor gets 200 on any group", async () => {
    const { res, body } = await getCredits(own.groupId, "?period=2026-03", auditorCookie);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.balance).toBe(340);
    const chem = await getCredits("G-CHEM", "?period=2026-03", auditorCookie);
    expect(chem.res.status).toBe(200);
  });

  it("[TC-037][AC-037] unknown group for Lab Manager and Auditor is 404 NOT_FOUND", async () => {
    for (const cookie of [managerCookie, auditorCookie]) {
      const { res, body } = await getCredits("G-US007-NOPE", "?period=2026-03", cookie);
      expect(res.status).toBe(404);
      expect(body.error.code).toBe("NOT_FOUND");
      expectEnvelope(res, body);
    }
  });

  it("[TC-035][AC-035] bad period is 400 VALIDATION_ERROR", async () => {
    for (const bad of ["2026-13", "2026-00", "2026-3", "March", "2026-03-01"]) {
      const { res, body } = await getCredits(own.groupId, `?period=${bad}`, own.cookie);
      expect(res.status, bad).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expectEnvelope(res, body);
    }
  });

  it("[TC-037][AC-037] no session is 401 UNAUTHENTICATED with request id", async () => {
    const { res, body } = await getCredits(own.groupId, "?period=2026-03");
    expect(res.status).toBe(401);
    expect(body.error.code).toBe("UNAUTHENTICATED");
    expectEnvelope(res, body);
  });

  it("[TC-036][AC-036] reading credits writes no activity_log row and no ledger row", async () => {
    const beforeActivity = await activityCount();
    const beforeLedger = await db
      .from("credit_ledger")
      .select("entry_id", { count: "exact", head: true })
      .eq("group_id", own.groupId);
    await getCredits(own.groupId, "?period=2026-03", own.cookie);
    await getCredits(own.groupId, "?period=2026-03", managerCookie);
    await getCredits("G-CHEM", "?period=2026-03", own.cookie);
    expect(await activityCount()).toBe(beforeActivity);
    const afterLedger = await db
      .from("credit_ledger")
      .select("entry_id", { count: "exact", head: true })
      .eq("group_id", own.groupId);
    expect(afterLedger.count).toBe(beforeLedger.count);
  });
});
