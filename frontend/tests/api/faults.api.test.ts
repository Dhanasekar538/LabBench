import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServerClient } from "@supabase/ssr";
import { serviceClient } from "./helpers/fixtures";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";
const NOW_ISO = "2026-03-02T08:00:00.000Z";

const SEVERITY_MESSAGE = "Choose a severity: Minor, Major or Critical";
const SHORT_MESSAGE = "Describe the fault in at least 10 characters";
const LONG_MESSAGE = "Keep the description to 500 characters or fewer";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const db = serviceClient();
const cookies: Record<string, string> = {};

// Equipment owned by this story (API tier range E-US008-01..19). E-US008-19 is never
// created: it is the unknown id of the 404 case. Seed equipment is never touched.
const eq = (n: number) => `E-US008-${String(n).padStart(2, "0")}`;
const OWN_IDS = Array.from({ length: 19 }, (_, i) => eq(i + 1));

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

async function removeOwnRows() {
  const t = await db.from("maintenance_tickets").select("ticket_id").in("equipment_id", OWN_IDS);
  if (t.error) throw new Error(`cleanup read tickets: ${t.error.message}`);
  const entityIds = [...OWN_IDS, ...(t.data ?? []).map((r) => r.ticket_id as string)];
  const steps = [
    await db.from("activity_log").delete().in("entity_id", entityIds),
    await db.from("maintenance_tickets").delete().in("equipment_id", OWN_IDS),
    await db.from("equipment").delete().in("equipment_id", OWN_IDS),
  ];
  for (const s of steps) if (s.error) throw new Error(`cleanup: ${s.error.message}`);
}

async function createEquipment(id: string, status: "Available" | "Out of Service" = "Available") {
  const r = await db.from("equipment").insert({
    equipment_id: id,
    name: `US008 test rig ${id.slice(-2)}`,
    category: "Fabrication",
    location: "Test bay",
    credits_per_slot: 1,
    requires_cert: false,
    status,
  });
  expect(r.error, `insert ${id}`).toBeNull();
}

async function report(
  equipmentId: string,
  cookie: string | undefined,
  payload: unknown,
): Promise<{ res: Response; body: Json }> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "X-Test-Now": NOW,
  };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${BASE}/api/equipment/${equipmentId}/faults`, {
    method: "POST",
    headers,
    body: typeof payload === "string" ? payload : JSON.stringify(payload),
  });
  return { res, body: await res.json() };
}

function expectEnvelope(res: Response, body: Json) {
  const header = res.headers.get("x-request-id");
  expect(header).toBeTruthy();
  expect(body.meta.requestId).toBe(header);
}

async function tickets(equipmentId: string) {
  const r = await db
    .from("maintenance_tickets")
    .select(
      "ticket_id, equipment_id, reported_by, severity, status, description, version, created_at, updated_at",
    )
    .eq("equipment_id", equipmentId);
  expect(r.error).toBeNull();
  return r.data ?? [];
}

async function equipmentRow(id: string) {
  const r = await db.from("equipment").select("status, version").eq("equipment_id", id).single();
  expect(r.error).toBeNull();
  return r.data!;
}

async function events(entityIds: string[]) {
  const r = await db
    .from("activity_log")
    .select("at, actor_id, actor_role, action, entity_type, entity_id, request_id")
    .in("entity_id", entityIds);
  expect(r.error).toBeNull();
  return r.data ?? [];
}

async function expectNothingSaved(equipmentId: string) {
  expect(await tickets(equipmentId)).toHaveLength(0);
  expect(await events([equipmentId])).toHaveLength(0);
  expect(await equipmentRow(equipmentId)).toEqual({ status: "Available", version: 1 });
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.hana = await signIn("hana.ito@labbench.test"); // U-07
  cookies.manager = await signIn("marcus.odum@labbench.test"); // U-04
  cookies.technician = await signIn("tessa.wu@labbench.test"); // U-05
  cookies.auditor = await signIn("ivan.petrov@labbench.test"); // U-06
  await removeOwnRows();
}, 120000);

afterAll(async () => {
  await removeOwnRows();
}, 120000);

describe("POST /api/equipment/{equipmentId}/faults", () => {
  it("[TC-039][AC-039] U-07 reports a Minor fault on Available equipment: 201, ticket Reported is saved, equipment stays Available, one fault.report event", async () => {
    const id = eq(1);
    await createEquipment(id);
    const description = "Nozzle clogs after ten minutes of printing";
    const { res, body } = await report(id, cookies.hana, { severity: "Minor", description });

    expect(res.status).toBe(201);
    expectEnvelope(res, body);
    const ticketId = body.data.ticket.ticketId as string;
    expect(ticketId).toMatch(/^T-[0-9a-f-]{36}$/);
    expect(body.data).toEqual({
      ticket: {
        ticketId,
        equipmentId: id,
        reportedBy: "U-07",
        severity: "Minor",
        status: "Reported",
        description,
        version: 1,
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
      equipmentStatus: "Available",
      affectedBookings: [],
    });

    const saved = await tickets(id);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      ticket_id: ticketId,
      equipment_id: id,
      reported_by: "U-07",
      severity: "Minor",
      status: "Reported",
      description,
      version: 1,
    });
    expect(new Date(saved[0].created_at).toISOString()).toBe(NOW_ISO);
    expect(new Date(saved[0].updated_at).toISOString()).toBe(NOW_ISO);
    expect(await equipmentRow(id)).toEqual({ status: "Available", version: 1 });

    const ev = await events([ticketId, id]);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      action: "fault.report",
      entity_type: "ticket",
      entity_id: ticketId,
      actor_id: "U-07",
      actor_role: "Researcher",
      request_id: body.meta.requestId,
    });
  });

  it("[TC-039][AC-039] boundary: descriptions of exactly 10 and exactly 500 characters are accepted and saved trimmed", async () => {
    const id = eq(2);
    await createEquipment(id);
    const ten = "abcdefghij";
    const fiveHundred = "x".repeat(500);
    const a = await report(id, cookies.hana, { severity: "Minor", description: `   ${ten}   ` });
    expect(a.res.status).toBe(201);
    expect(a.body.data.ticket.description).toBe(ten);
    const b = await report(id, cookies.hana, { severity: "Minor", description: fiveHundred });
    expect(b.res.status).toBe(201);
    expect(b.body.data.ticket.description).toBe(fiveHundred);
    expect((await tickets(id)).map((t) => t.description).sort()).toEqual([ten, fiveHundred].sort());
    expect(await equipmentRow(id)).toEqual({ status: "Available", version: 1 });
  });

  it("[TC-039][AC-039] Lab Manager and Lab Technician may report: 201 with their own id as reportedBy and their role on the event", async () => {
    const id = eq(3);
    await createEquipment(id);
    const cases = [
      { cookie: cookies.manager, userId: "U-04", role: "Lab Manager" },
      { cookie: cookies.technician, userId: "U-05", role: "Lab Technician" },
    ];
    for (const c of cases) {
      const { res, body } = await report(id, c.cookie, {
        severity: "Minor",
        description: "Door latch is loose",
      });
      expect(res.status).toBe(201);
      expect(body.data.ticket.reportedBy).toBe(c.userId);
      const ev = await events([body.data.ticket.ticketId]);
      expect(ev).toHaveLength(1);
      expect(ev[0]).toMatchObject({ actor_id: c.userId, actor_role: c.role });
    }
    expect(await tickets(id)).toHaveLength(2);
  });

  it("[TC-039][AC-039] Auditor gets 403 FORBIDDEN_ROLE and no session gets 401; nothing is saved and the equipment is unchanged", async () => {
    const id = eq(4);
    await createEquipment(id);
    const payload = { severity: "Critical", description: "Smoke from the power supply" };

    const aud = await report(id, cookies.auditor, payload);
    expect(aud.res.status).toBe(403);
    expectEnvelope(aud.res, aud.body);
    expect(aud.body.error.code).toBe("FORBIDDEN_ROLE");

    const anon = await report(id, undefined, payload);
    expect(anon.res.status).toBe(401);
    expectEnvelope(anon.res, anon.body);
    expect(anon.body.error.code).toBe("UNAUTHENTICATED");

    await expectNothingSaved(id);
  });

  it("[TC-039][AC-039] unknown equipment gives 404 NOT_FOUND and saves no ticket or event", async () => {
    const id = eq(19);
    const { res, body } = await report(id, cookies.hana, {
      severity: "Critical",
      description: "Smoke from the power supply",
    });
    expect(res.status).toBe(404);
    expectEnvelope(res, body);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(await tickets(id)).toHaveLength(0);
    const ev = await db.from("activity_log").select("id").eq("request_id", body.meta.requestId);
    expect(ev.error).toBeNull();
    expect(ev.data).toHaveLength(0);
  });

  it("[TC-040][AC-040] a Critical fault on Available equipment saves the ticket and sets Out of Service in one transaction", async () => {
    const id = eq(5);
    await createEquipment(id);
    const description = "Vacuum pump is sparking, unsafe to run";
    const { res, body } = await report(id, cookies.hana, { severity: "Critical", description });

    expect(res.status).toBe(201);
    expectEnvelope(res, body);
    const ticketId = body.data.ticket.ticketId as string;
    expect(body.data.ticket).toMatchObject({
      equipmentId: id,
      severity: "Critical",
      status: "Reported",
      description,
    });
    expect(body.data.equipmentStatus).toBe("Out of Service");
    expect(body.data.affectedBookings).toEqual([]);

    const saved = await tickets(id);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      ticket_id: ticketId,
      severity: "Critical",
      status: "Reported",
      reported_by: "U-07",
    });
    expect(await equipmentRow(id)).toEqual({ status: "Out of Service", version: 2 });

    const ev = await events([ticketId, id]);
    expect(ev.map((e) => e.action).sort()).toEqual(["equipment.status_change", "fault.report"]);
    const change = ev.find((e) => e.action === "equipment.status_change")!;
    expect(change).toMatchObject({
      entity_type: "equipment",
      entity_id: id,
      actor_id: "U-07",
      actor_role: "Researcher",
    });
    for (const e of ev) expect(e.request_id).toBe(body.meta.requestId);
    // activity_log.at defaults to now(), the transaction timestamp: equal means one transaction.
    expect(ev[0].at).toBe(ev[1].at);
  });

  it("[TC-040][AC-040] a Major fault creates a ticket but leaves the equipment Available with no status-change event", async () => {
    const id = eq(6);
    await createEquipment(id);
    const { res, body } = await report(id, cookies.hana, {
      severity: "Major",
      description: "Display flickers during use",
    });
    expect(res.status).toBe(201);
    expect(body.data.equipmentStatus).toBe("Available");
    expect(await equipmentRow(id)).toEqual({ status: "Available", version: 1 });
    const ev = await events([body.data.ticket.ticketId, id]);
    expect(ev.map((e) => e.action)).toEqual(["fault.report"]);
  });

  it("[TC-040][AC-040] a Critical fault on equipment already Out of Service adds a ticket without changing status or version", async () => {
    const id = eq(7);
    await createEquipment(id, "Out of Service");
    const { res, body } = await report(id, cookies.hana, {
      severity: "Critical",
      description: "Second fault on the same instrument",
    });
    expect(res.status).toBe(201);
    expect(body.data.equipmentStatus).toBe("Out of Service");
    expect(await tickets(id)).toHaveLength(1);
    expect(await equipmentRow(id)).toEqual({ status: "Out of Service", version: 1 });
    const ev = await events([body.data.ticket.ticketId, id]);
    expect(ev.map((e) => e.action)).toEqual(["fault.report"]);
  });

  it("[TC-040][AC-040] two parallel Critical reports give two tickets and exactly one status change", async () => {
    const id = eq(8);
    await createEquipment(id);
    const results = await Promise.all([
      report(id, cookies.hana, { severity: "Critical", description: "Parallel report number one" }),
      report(id, cookies.technician, {
        severity: "Critical",
        description: "Parallel report number two",
      }),
    ]);
    expect(results.map((r) => r.res.status)).toEqual([201, 201]);
    for (const r of results) expect(r.body.data.equipmentStatus).toBe("Out of Service");
    const saved = await tickets(id);
    expect(saved).toHaveLength(2);
    expect(await equipmentRow(id)).toEqual({ status: "Out of Service", version: 2 });
    const ev = await events([id, ...saved.map((t) => t.ticket_id as string)]);
    expect(ev.filter((e) => e.action === "equipment.status_change")).toHaveLength(1);
    expect(ev.filter((e) => e.action === "fault.report")).toHaveLength(2);
  });

  it("[TC-041][AC-041] a 4-character description and severity 'Urgent' give 400 VALIDATION_ERROR listing both fields; nothing is saved", async () => {
    const id = eq(9);
    await createEquipment(id);
    const { res, body } = await report(id, cookies.hana, {
      severity: "Urgent",
      description: "Leak",
    });
    expect(res.status).toBe(400);
    expectEnvelope(res, body);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fields).toEqual(["severity", "description"]);
    expect(body.error.details.messages).toEqual([SEVERITY_MESSAGE, SHORT_MESSAGE]);
    await expectNothingSaved(id);
  });

  it("[TC-041][AC-041] boundary: 9 characters (also after trimming) and 501 characters are rejected on the description field only", async () => {
    const id = eq(10);
    await createEquipment(id);
    const cases = [
      { description: "abcdefghi", message: SHORT_MESSAGE },
      { description: "      abcdefghi      ", message: SHORT_MESSAGE },
      { description: "x".repeat(501), message: LONG_MESSAGE },
    ];
    for (const c of cases) {
      const { res, body } = await report(id, cookies.hana, {
        severity: "Critical",
        description: c.description,
      });
      expect(res.status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details.fields).toEqual(["description"]);
      expect(body.error.details.messages).toEqual([c.message]);
    }
    await expectNothingSaved(id);
  });

  it("[TC-041][AC-041] an empty body and unreadable JSON give 400 listing both fields; nothing is saved", async () => {
    const id = eq(11);
    await createEquipment(id);
    for (const payload of [{}, "{not json"]) {
      const { res, body } = await report(id, cookies.hana, payload);
      expect(res.status).toBe(400);
      expectEnvelope(res, body);
      expect(body.error.code).toBe("VALIDATION_ERROR");
      expect(body.error.details.fields).toEqual(["severity", "description"]);
      expect(body.error.details.messages).toEqual([SEVERITY_MESSAGE, SHORT_MESSAGE]);
    }
    await expectNothingSaved(id);
  });
});
