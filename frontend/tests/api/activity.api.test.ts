import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serviceClient } from "./helpers/fixtures";
import { signIn } from "./helpers/session";

// LAB-11 (US-011): GET /api/activity. This file inserts its own activity_log rows (request ids
// req-US011-api-xx, late timestamps so they lead the feed) and deletes only those.
const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const db = serviceClient();
const KINDS = [
  { action: "booking.create", entity_type: "booking", prefix: "BK", role: "Researcher" },
  { action: "booking.cancel", entity_type: "booking", prefix: "BK", role: "Lab Manager" },
  { action: "ticket.advance", entity_type: "ticket", prefix: "T", role: "Lab Technician" },
  { action: "equipment.status_change", entity_type: "equipment", prefix: "E", role: null },
];

const pad = (n: number) => String(n).padStart(2, "0");

// 45 rows: more than two pages. Rows come in pairs sharing a timestamp, so a pair straddles
// the page boundary (positions 20 and 21 newest first) and paging must not lose or repeat one.
const OWN = Array.from({ length: 45 }, (_, i) => {
  const kind = KINDS[i % KINDS.length];
  const minute = Math.floor(i / 2);
  return {
    id: `0b011000-0000-4000-8000-0000000001${pad(i)}`,
    at: `2098-06-01T10:${pad(minute)}:00.123456Z`,
    actor_id: kind.role ? "U-04" : null,
    actor_role: kind.role,
    action: kind.action,
    entity_type: kind.entity_type,
    entity_id: `${kind.prefix}-US011-${pad(i + 1)}`,
    request_id: `req-US011-api-${pad(i + 1)}`,
  };
});
const OWN_REQUEST_IDS = OWN.map((r) => r.request_id);
// Newest first: later `at`, then higher id (ids rise with the index).
const NEWEST_FIRST = [...OWN].reverse();

const cookies = { manager: "", auditor: "", researcher: "", technician: "" };

async function call(cursor?: string, cookie?: string) {
  const headers: Record<string, string> = { "X-Test-Now": NOW };
  if (cookie) headers.cookie = cookie;
  const query = cursor === undefined ? "" : `?cursor=${encodeURIComponent(cursor)}`;
  const res = await fetch(`${BASE}/api/activity${query}`, { headers });
  return { res, body: (await res.json()) as Json };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

async function removeOwn() {
  const r = await db.from("activity_log").delete().in("request_id", OWN_REQUEST_IDS);
  if (r.error) throw new Error(`cleanup activity_log: ${r.error.message}`);
}

/** Follows the cursor from the first page until `done` says stop or there is no next page. */
async function readPages(cookie: string, done: (events: Json[]) => boolean) {
  const pages: Json[] = [];
  const events: Json[] = [];
  let cursor: string | undefined;
  do {
    const { res, body } = await call(cursor, cookie);
    expect(res.status).toBe(200);
    pages.push(body.data);
    events.push(...body.data.events);
    cursor = body.data.nextCursor ?? undefined;
    if (pages.length > 500) throw new Error("paging did not end after 500 pages");
  } while (cursor !== undefined && !done(events));
  return { pages, events };
}

const ownOf = (events: Json[]) => events.filter((e) => OWN_REQUEST_IDS.includes(e.requestId));

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.manager = await signIn("marcus.odum@labbench.test");
  cookies.auditor = await signIn("ivan.petrov@labbench.test");
  cookies.researcher = await signIn("rina.shah@labbench.test");
  cookies.technician = await signIn("tessa.wu@labbench.test");
  await removeOwn();
  const r = await db.from("activity_log").insert(OWN);
  expect(r.error, r.error?.message).toBeNull();
});

afterAll(async () => {
  await removeOwn();
});

describe("activity feed", () => {
  it("[TC-054][AC-054] the manager gets 20 events newest first with a cursor", async () => {
    const { res, body } = await call(undefined, cookies.manager);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.events).toHaveLength(20);
    expect(typeof body.data.nextCursor).toBe("string");

    const own = ownOf(body.data.events);
    expect(own.length).toBeGreaterThan(0);
    expect(own.map((e) => e.requestId)).toEqual(
      NEWEST_FIRST.slice(0, own.length).map((r) => r.request_id),
    );
  });

  it("[TC-054][AC-054] each event carries actor role, action, entity and requestId, and no actor id or name", async () => {
    const { events } = await readPages(cookies.manager, (all) => ownOf(all).length >= OWN.length);
    const own = ownOf(events);
    for (const row of NEWEST_FIRST.slice(0, 4)) {
      const event = own.find((e) => e.requestId === row.request_id);
      expect(event, row.request_id).toEqual({
        id: row.id,
        at: new Date(row.at).toISOString(),
        actorRole: row.actor_role,
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        requestId: row.request_id,
      });
    }
    expect(JSON.stringify(own)).not.toContain("U-04");
    expect(JSON.stringify(own)).not.toContain("Marcus");
  });

  it("[TC-054][AC-054] following the cursor returns own events once, in order, 20 per page", async () => {
    const { pages, events } = await readPages(
      cookies.manager,
      (all) => ownOf(all).length >= OWN.length,
    );
    // The last page read may be the end of the feed, so it can hold fewer than 20.
    for (const page of pages.slice(0, -1)) expect(page.events).toHaveLength(20);

    const own = ownOf(events);
    expect(new Set(own.map((e) => e.id)).size).toBe(own.length);
    expect(own.map((e) => e.requestId)).toEqual(NEWEST_FIRST.map((r) => r.request_id));
  });

  it("[TC-054][AC-054] the auditor gets 200 with the same own events", async () => {
    const { res, body } = await call(undefined, cookies.auditor);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.events).toHaveLength(20);
    expect(ownOf(body.data.events).length).toBeGreaterThan(0);
  });

  it("[TC-054][AC-054] researcher and technician get 403 FORBIDDEN_ROLE, anonymous gets 401", async () => {
    for (const cookie of [cookies.researcher, cookies.technician]) {
      const { res, body } = await call(undefined, cookie);
      expect(res.status).toBe(403);
      expect(body.error.code).toBe("FORBIDDEN_ROLE");
      expect(body.data).toBeUndefined();
      expectEnvelope(res, body);
    }
    expect((await call()).res.status).toBe(401);
  });

  it("[TC-054][AC-054] a malformed cursor returns 400 VALIDATION_ERROR naming the field", async () => {
    for (const cursor of ["not-a-cursor", ""]) {
      const { res, body } = await call(cursor, cookies.manager);
      expect(res.status, `cursor "${cursor}"`).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details.fields).toEqual(["cursor"]);
      expectEnvelope(res, body);
    }
  });

  it("[TC-054][AC-054] reading the feed writes no activity event", async () => {
    const { res, body } = await call(undefined, cookies.manager);
    expect(res.status).toBe(200);
    const logged = await db.from("activity_log").select("id").eq("request_id", body.meta.requestId);
    expect(logged.error).toBeNull();
    expect(logged.data).toEqual([]);
  });
});
