import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { serviceClient } from "./helpers/fixtures";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;

// Fixed clock. Later steps are offsets of it, so each saved time is distinguishable.
const NOW = "2026-03-02T08:00:00Z";
const NOW_1 = "2026-03-02T09:00:00Z";
const NOW_2 = "2026-03-02T10:00:00Z";
const iso = (value: string) => new Date(value).toISOString();
const CREATED = "2026-03-01T09:00:00.000Z";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
type Status = "Reported" | "Triaged" | "InRepair" | "Resolved";
type Severity = "Minor" | "Major" | "Critical";

const db = serviceClient();
const cookies: Record<string, string> = {};

// Rows owned by this story (API tier). Seed rows are never touched.
const pad = (n: number) => String(n).padStart(2, "0");
const eq = (n: number) => `E-US009-${pad(n)}`;
const tk = (n: number) => `T-US009-${pad(n)}`;
const OWN_EQUIPMENT = Array.from({ length: 29 }, (_, i) => eq(i + 1));
// T-US009-49 is never created: it is the unknown id of the 404 case.
const OWN_TICKETS = Array.from({ length: 49 }, (_, i) => tk(i + 1));

async function client(email: string) {
  const jar = new Map<string, string>();
  const supabase = createServerClient(URL_, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
    },
  });
  const { error } = await supabase.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return { supabase, cookie: [...jar].map(([n, v]) => `${n}=${v}`).join("; ") };
}

async function removeOwnRows() {
  // ticket_events rows go with their ticket (on delete cascade).
  const steps = [
    await db
      .from("activity_log")
      .delete()
      .in("entity_id", [...OWN_EQUIPMENT, ...OWN_TICKETS]),
    await db.from("maintenance_tickets").delete().in("ticket_id", OWN_TICKETS),
    await db.from("equipment").delete().in("equipment_id", OWN_EQUIPMENT),
  ];
  for (const s of steps) if (s.error) throw new Error(`cleanup: ${s.error.message}`);
}

async function createEquipment(id: string, status: "Available" | "Out of Service") {
  const r = await db.from("equipment").insert({
    equipment_id: id,
    name: `US009 test rig ${id.slice(-2)}`,
    category: "Fabrication",
    location: "Test bay",
    credits_per_slot: 1,
    requires_cert: false,
    status,
  });
  expect(r.error, `insert ${id}`).toBeNull();
}

async function createTicket(
  ticketId: string,
  equipmentId: string,
  status: Status,
  severity: Severity,
) {
  const r = await db.from("maintenance_tickets").insert({
    ticket_id: ticketId,
    equipment_id: equipmentId,
    reported_by: "U-07",
    severity,
    status,
    description: `US009 synthetic fault ${ticketId}`,
    version: 1,
    created_at: CREATED,
    updated_at: CREATED,
  });
  expect(r.error, `insert ${ticketId}`).toBeNull();
}

interface PatchOptions {
  cookie?: string;
  ifMatch?: string;
  status?: unknown;
  now?: string;
}

async function patch(ticketId: string, o: PatchOptions) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "X-Test-Now": o.now ?? NOW,
  };
  if (o.cookie) headers.cookie = o.cookie;
  if (o.ifMatch !== undefined) headers["If-Match"] = o.ifMatch;
  const res = await fetch(`${BASE}/api/tickets/${ticketId}/status`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ status: o.status }),
  });
  return { res, body: (await res.json()) as Json };
}

async function list(cookie: string | undefined, query = "") {
  const res = await fetch(`${BASE}/api/tickets${query}`, {
    headers: cookie ? { cookie } : {},
  });
  return { res, body: (await res.json()) as Json };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

function expectError(r: { res: Response; body: Json }, status: number, code: string) {
  expect({ status: r.res.status, code: r.body.error?.code }).toEqual({ status, code });
  expectEnvelope(r.res, r.body);
}

async function ticketRow(id: string) {
  const r = await db
    .from("maintenance_tickets")
    .select("status, version, updated_at")
    .eq("ticket_id", id)
    .single();
  expect(r.error).toBeNull();
  return {
    status: r.data!.status as Status,
    version: Number(r.data!.version),
    updatedAt: iso(r.data!.updated_at),
  };
}

async function equipmentRow(id: string) {
  const r = await db.from("equipment").select("status, version").eq("equipment_id", id).single();
  expect(r.error).toBeNull();
  return { status: r.data!.status as string, version: Number(r.data!.version) };
}

async function stepRows(ticketId: string) {
  const r = await db
    .from("ticket_events")
    .select("from_status, to_status, actor_id, at")
    .eq("ticket_id", ticketId)
    .order("at");
  expect(r.error).toBeNull();
  return (r.data ?? []).map((e) => ({
    from: e.from_status as Status,
    to: e.to_status as Status,
    actorId: e.actor_id as string,
    at: iso(e.at),
  }));
}

async function activity(entityIds: string[]) {
  const r = await db
    .from("activity_log")
    .select("at, actor_id, actor_role, action, entity_type, entity_id, request_id")
    .in("entity_id", entityIds)
    .order("at");
  expect(r.error).toBeNull();
  return (r.data ?? []).map((e) => ({ ...e, at: iso(e.at) }));
}

async function expectUntouched(ticketId: string, status: Status) {
  expect(await ticketRow(ticketId)).toEqual({ status, version: 1, updatedAt: CREATED });
  expect(await stepRows(ticketId)).toEqual([]);
  expect(await activity([ticketId])).toEqual([]);
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.researcher = (await client("hana.ito@labbench.test")).cookie; // U-07, the reporter
  cookies.manager = (await client("marcus.odum@labbench.test")).cookie; // U-04
  cookies.technician = (await client("tessa.wu@labbench.test")).cookie; // U-05
  cookies.auditor = (await client("ivan.petrov@labbench.test")).cookie; // U-06
  await removeOwnRows();
}, 120000);

afterAll(async () => {
  await removeOwnRows();
}, 120000);

describe("PATCH /api/tickets/{ticketId}/status: lifecycle", () => {
  it("[TC-042][AC-042] Reported -> Triaged -> InRepair -> Resolved: each step is 200 and saves actor, time, version and one ticket.advance event", async () => {
    await createEquipment(eq(1), "Available");
    await createTicket(tk(1), eq(1), "Reported", "Minor");
    const steps = [
      { from: "Reported", to: "Triaged", now: NOW },
      { from: "Triaged", to: "InRepair", now: NOW_1 },
      { from: "InRepair", to: "Resolved", now: NOW_2 },
    ] as const;
    const history: Json[] = [];
    const requestIds: string[] = [];

    for (const [i, step] of steps.entries()) {
      const { res, body } = await patch(tk(1), {
        cookie: cookies.technician,
        ifMatch: String(i + 1),
        status: step.to,
        now: step.now,
      });
      expect(res.status, `${step.from} -> ${step.to}`).toBe(200);
      expectEnvelope(res, body);
      requestIds.push(body.meta.requestId);
      history.push({
        from: step.from,
        to: step.to,
        actorId: "U-05",
        actorName: "Tessa Wu",
        at: iso(step.now),
      });
      // toEqual: no reportedBy in a technician's response.
      expect(body.data).toEqual({
        ticket: {
          ticketId: tk(1),
          equipmentId: eq(1),
          equipmentName: "US009 test rig 01",
          severity: "Minor",
          status: step.to,
          description: `US009 synthetic fault ${tk(1)}`,
          version: i + 2,
          createdAt: CREATED,
          updatedAt: iso(step.now),
          history,
        },
        equipmentStatus: "Available",
      });
      expect(await ticketRow(tk(1))).toEqual({
        status: step.to,
        version: i + 2,
        updatedAt: iso(step.now),
      });
    }

    expect(await stepRows(tk(1))).toEqual(
      steps.map((s) => ({ from: s.from, to: s.to, actorId: "U-05", at: iso(s.now) })),
    );
    expect(await activity([tk(1)])).toEqual(
      steps.map((s, i) => ({
        at: iso(s.now),
        actor_id: "U-05",
        actor_role: "Lab Technician",
        action: "ticket.advance",
        entity_type: "ticket",
        entity_id: tk(1),
        request_id: requestIds[i],
      })),
    );
  });

  it("[TC-042][AC-042] Reported -> Resolved, Reported -> InRepair and Triaged -> Resolved give 409 INVALID_TRANSITION and write nothing", async () => {
    await createEquipment(eq(2), "Out of Service");
    await createTicket(tk(2), eq(2), "Reported", "Critical");
    await createTicket(tk(3), eq(2), "Triaged", "Critical");
    const cases = [
      { id: tk(2), status: "Resolved", current: "Reported" },
      { id: tk(2), status: "InRepair", current: "Reported" },
      { id: tk(3), status: "Resolved", current: "Triaged" },
      { id: tk(3), status: "Triaged", current: "Triaged" }, // repeat
    ] as const;
    for (const c of cases) {
      const r = await patch(c.id, {
        cookie: cookies.technician,
        ifMatch: "1",
        status: c.status,
      });
      expectError(r, 409, "INVALID_TRANSITION");
      await expectUntouched(c.id, c.current);
    }
    expect(await equipmentRow(eq(2))).toEqual({ status: "Out of Service", version: 1 });
  });
});

describe("PATCH /api/tickets/{ticketId}/status: equipment restore", () => {
  it("[TC-043][AC-043] resolving the only open Critical ticket returns Out of Service equipment to Available with one status-change event", async () => {
    await createEquipment(eq(3), "Out of Service");
    await createTicket(tk(4), eq(3), "InRepair", "Critical");
    // Neither an open non-Critical ticket nor a resolved Critical one blocks the restore.
    await createTicket(tk(5), eq(3), "Reported", "Major");
    await createTicket(tk(6), eq(3), "Resolved", "Critical");

    const { res, body } = await patch(tk(4), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "Resolved",
    });
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    expect(body.data.ticket.status).toBe("Resolved");
    expect(body.data.equipmentStatus).toBe("Available");
    expect(await equipmentRow(eq(3))).toEqual({ status: "Available", version: 2 });

    expect(await activity([eq(3)])).toEqual([
      {
        at: iso(NOW),
        actor_id: "U-05",
        actor_role: "Lab Technician",
        action: "equipment.status_change",
        entity_type: "equipment",
        entity_id: eq(3),
        request_id: body.meta.requestId,
      },
    ]);
  });

  it("[TC-043][AC-043] with a second open Critical ticket the equipment stays Out of Service until that one is resolved too", async () => {
    await createEquipment(eq(4), "Out of Service");
    await createTicket(tk(7), eq(4), "InRepair", "Critical");
    await createTicket(tk(8), eq(4), "InRepair", "Critical");

    const first = await patch(tk(7), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "Resolved",
    });
    expect(first.res.status).toBe(200);
    expect(first.body.data.equipmentStatus).toBe("Out of Service");
    expect(await equipmentRow(eq(4))).toEqual({ status: "Out of Service", version: 1 });
    expect(await activity([eq(4)])).toEqual([]);

    const second = await patch(tk(8), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "Resolved",
    });
    expect(second.res.status).toBe(200);
    expect(second.body.data.equipmentStatus).toBe("Available");
    expect(await equipmentRow(eq(4))).toEqual({ status: "Available", version: 2 });
  });

  it("[TC-043][AC-043] resolving a Major ticket does not restore Out of Service equipment", async () => {
    await createEquipment(eq(5), "Out of Service");
    await createTicket(tk(9), eq(5), "InRepair", "Major");
    const { res, body } = await patch(tk(9), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "Resolved",
    });
    expect(res.status).toBe(200);
    expect(body.data.equipmentStatus).toBe("Out of Service");
    expect(await equipmentRow(eq(5))).toEqual({ status: "Out of Service", version: 1 });
    expect(await activity([eq(5)])).toEqual([]);
  });

  it("[TC-043][AC-043] two open Critical tickets resolved in parallel: both 200, equipment Available, exactly one status change", async () => {
    // Several rounds on separate rows so that the two requests overlap in at least some.
    for (let round = 0; round < 4; round++) {
      const equipmentId = eq(10 + round);
      const a = tk(20 + round * 2);
      const b = tk(21 + round * 2);
      await createEquipment(equipmentId, "Out of Service");
      await createTicket(a, equipmentId, "InRepair", "Critical");
      await createTicket(b, equipmentId, "InRepair", "Critical");

      const results = await Promise.all(
        [a, b].map((id) =>
          patch(id, { cookie: cookies.technician, ifMatch: "1", status: "Resolved" }),
        ),
      );
      expect(results.map((r) => r.res.status)).toEqual([200, 200]);
      // The later one sees the other already resolved; the earlier one does not.
      expect(results.map((r) => r.body.data.equipmentStatus).sort()).toEqual([
        "Available",
        "Out of Service",
      ]);
      expect((await ticketRow(a)).status).toBe("Resolved");
      expect((await ticketRow(b)).status).toBe("Resolved");
      expect(await equipmentRow(equipmentId)).toEqual({ status: "Available", version: 2 });
      expect((await activity([equipmentId])).map((e) => e.action)).toEqual([
        "equipment.status_change",
      ]);
    }
  });

  it("[TC-043][AC-043] two parallel requests to resolve the same ticket: one 200, one refused, one step and one status change saved", async () => {
    await createEquipment(eq(6), "Out of Service");
    await createTicket(tk(10), eq(6), "InRepair", "Critical");
    const results = await Promise.all(
      [1, 2].map(() =>
        patch(tk(10), { cookie: cookies.technician, ifMatch: "1", status: "Resolved" }),
      ),
    );
    expect(results.map((r) => r.res.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.res.status === 409)!.body.error.code).toBe("TICKET_CLOSED");
    expect((await ticketRow(tk(10))).version).toBe(2);
    expect(await stepRows(tk(10))).toHaveLength(1);
    expect((await activity([tk(10), eq(6)])).map((e) => e.action).sort()).toEqual([
      "equipment.status_change",
      "ticket.advance",
    ]);
  });
});

describe("PATCH /api/tickets/{ticketId}/status: permissions and immutability", () => {
  it("[TC-044][AC-044] a researcher gets 403 FORBIDDEN_ROLE on an open and on a Resolved ticket; nothing is written", async () => {
    await createEquipment(eq(7), "Out of Service");
    await createTicket(tk(11), eq(7), "InRepair", "Critical");
    await createTicket(tk(12), eq(7), "Resolved", "Major");
    for (const id of [tk(11), tk(12)]) {
      const r = await patch(id, { cookie: cookies.researcher, ifMatch: "1", status: "Resolved" });
      expectError(r, 403, "FORBIDDEN_ROLE");
    }
    await expectUntouched(tk(11), "InRepair");
    await expectUntouched(tk(12), "Resolved");
    expect(await equipmentRow(eq(7))).toEqual({ status: "Out of Service", version: 1 });
  });

  it("[TC-044][AC-044] Lab Manager and Auditor get 403 FORBIDDEN_ROLE and no session gets 401; nothing is written", async () => {
    await createEquipment(eq(8), "Available");
    await createTicket(tk(13), eq(8), "Reported", "Minor");
    const opts = { ifMatch: "1", status: "Triaged" };
    for (const cookie of [cookies.manager, cookies.auditor]) {
      expectError(await patch(tk(13), { ...opts, cookie }), 403, "FORBIDDEN_ROLE");
    }
    expectError(await patch(tk(13), opts), 401, "UNAUTHENTICATED");
    await expectUntouched(tk(13), "Reported");
  });

  it("[TC-044][AC-044] a technician gets 409 TICKET_CLOSED on a Resolved ticket, also with a stale If-Match; nothing is written", async () => {
    await createEquipment(eq(9), "Available");
    await createTicket(tk(14), eq(9), "Resolved", "Major");
    for (const status of ["Triaged", "InRepair", "Resolved"]) {
      for (const ifMatch of ["1", "99"]) {
        const r = await patch(tk(14), { cookie: cookies.technician, ifMatch, status });
        expectError(r, 409, "TICKET_CLOSED");
      }
    }
    await expectUntouched(tk(14), "Resolved");
  });

  it("[TC-044][AC-044] a stale or non-numeric If-Match gives 412 VERSION_MISMATCH and writes nothing; the second use of a version is stale", async () => {
    await createEquipment(eq(15), "Available");
    await createTicket(tk(15), eq(15), "Reported", "Minor");
    for (const ifMatch of ["0", "2", "abc"]) {
      const r = await patch(tk(15), { cookie: cookies.technician, ifMatch, status: "Triaged" });
      expectError(r, 412, "VERSION_MISMATCH");
    }
    await expectUntouched(tk(15), "Reported");

    const ok = await patch(tk(15), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "Triaged",
    });
    expect(ok.res.status).toBe(200);
    const stale = await patch(tk(15), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "InRepair",
    });
    expectError(stale, 412, "VERSION_MISMATCH");
    expect((await ticketRow(tk(15))).status).toBe("Triaged");
    expect((await ticketRow(tk(15))).version).toBe(2);
    expect(await stepRows(tk(15))).toHaveLength(1);
  });

  it("[TC-044][AC-044] missing If-Match is 428, an invalid status is 400 on field status, an unknown ticket is 404; nothing is written", async () => {
    await createEquipment(eq(16), "Available");
    await createTicket(tk(16), eq(16), "Reported", "Minor");
    const cookie = cookies.technician;
    expectError(await patch(tk(16), { cookie, status: "Triaged" }), 428, "PRECONDITION_REQUIRED");
    for (const status of ["Reported", "Closed", undefined]) {
      const r = await patch(tk(16), { cookie, ifMatch: "1", status });
      expectError(r, 400, "VALIDATION_ERROR");
      expect(r.body.error.details.fields).toEqual(["status"]);
    }
    expectError(await patch(tk(49), { cookie, ifMatch: "1", status: "Triaged" }), 404, "NOT_FOUND");
    await expectUntouched(tk(16), "Reported");
  });

  it("[TC-044][AC-044] the database refuses a direct advance_ticket call and ticket_events read from a signed-in researcher or technician", async () => {
    await createEquipment(eq(17), "Available");
    await createTicket(tk(17), eq(17), "Reported", "Minor");
    for (const email of ["hana.ito@labbench.test", "tessa.wu@labbench.test"]) {
      const { supabase } = await client(email);
      const rpc = await supabase.rpc("advance_ticket", {
        p_ticket_id: tk(17),
        p_to_status: "Triaged",
        p_actor_id: "U-05",
        p_actor_role: "Lab Technician",
        p_if_match: 1,
        p_now: NOW,
      });
      expect(rpc.error?.code).toBe("42501");
      const read = await supabase.from("ticket_events").select("id").limit(1);
      expect(read.error?.code).toBe("42501");
    }
    await expectUntouched(tk(17), "Reported");
  });
});

describe("GET /api/tickets", () => {
  const own = (body: Json) =>
    (body.data.tickets as Json[]).filter((t) => [tk(40), tk(41)].includes(t.ticketId));

  beforeAll(async () => {
    await createEquipment(eq(20), "Available");
    await createTicket(tk(40), eq(20), "Reported", "Minor");
    await createTicket(tk(41), eq(20), "Resolved", "Major");
    const r = await patch(tk(40), {
      cookie: cookies.technician,
      ifMatch: "1",
      status: "Triaged",
    });
    expect(r.res.status).toBe(200);
  });

  const triaged = {
    ticketId: tk(40),
    equipmentId: eq(20),
    equipmentName: "US009 test rig 20",
    severity: "Minor",
    status: "Triaged",
    description: `US009 synthetic fault ${tk(40)}`,
    version: 2,
    createdAt: CREATED,
    updatedAt: iso(NOW),
    history: [
      { from: "Reported", to: "Triaged", actorId: "U-05", actorName: "Tessa Wu", at: iso(NOW) },
    ],
  };

  it("[TC-045][AC-045] a technician gets tickets with their history and no reporter id", async () => {
    const { res, body } = await list(cookies.technician);
    expect(res.status).toBe(200);
    expectEnvelope(res, body);
    const rows = own(body);
    expect(rows.map((t) => t.ticketId)).toEqual([tk(40), tk(41)]);
    expect(rows[0]).toEqual(triaged);
    expect(rows[1].history).toEqual([]);
    for (const t of body.data.tickets as Json[]) expect(t).not.toHaveProperty("reportedBy");
    expect(JSON.stringify(body)).not.toContain("U-07");
  });

  it("[TC-045][AC-045] Lab Manager and Auditor get the same list with reportedBy", async () => {
    for (const cookie of [cookies.manager, cookies.auditor]) {
      const { res, body } = await list(cookie);
      expect(res.status).toBe(200);
      expectEnvelope(res, body);
      expect(own(body)[0]).toEqual({ ...triaged, reportedBy: "U-07" });
    }
  });

  it("[TC-045][AC-045] the status filter returns only that status; an unknown status is 400", async () => {
    const filtered = await list(cookies.technician, "?status=Triaged");
    expect(filtered.res.status).toBe(200);
    expect(own(filtered.body).map((t) => t.ticketId)).toEqual([tk(40)]);
    for (const t of filtered.body.data.tickets as Json[]) expect(t.status).toBe("Triaged");

    const bad = await list(cookies.technician, "?status=Closed");
    expectError(bad, 400, "VALIDATION_ERROR");
  });

  it("[TC-044][AC-044] a researcher gets 403 FORBIDDEN_ROLE and no session gets 401, with no ticket data", async () => {
    const researcher = await list(cookies.researcher);
    expectError(researcher, 403, "FORBIDDEN_ROLE");
    expect(researcher.body.data?.tickets).toBeUndefined();
    const anon = await list(undefined);
    expectError(anon, 401, "UNAUTHENTICATED");
    expect(anon.body.data?.tickets).toBeUndefined();
  });
});
