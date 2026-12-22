import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFixture, removeFixture, serviceClient, type Fixture } from "./helpers/fixtures";
import { signIn } from "./helpers/session";

const BASE = process.env.API_BASE_URL ?? "http://localhost:3101";
const PASSWORD = process.env.SEED_USER_PASSWORD!;
const NOW = "2026-03-02T08:00:00Z";
const ROUNDS = 5;
// Head start of the racing requests over the fault report, so both orders get a chance.
const DELAYS_MS = [0, 25, 75, 150, 300];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const db = serviceClient();
const cookies: Record<string, string> = {};
let owner: Fixture;
let other: Fixture;

// Rows owned by this story (API tier). Seed rows are never read for writing or changed.
const eq = (n: number) => `E-US010-0${n}`;
const bk = (n: number) => `BK-US010-0${n}`;
const OWN_EQUIPMENT = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(eq);

/** Deletes everything hanging off one own equipment row, including bookings made through the API. */
async function removeEquipment(equipmentId: string) {
  const b = await db.from("bookings").select("booking_id").eq("equipment_id", equipmentId);
  const t = await db
    .from("maintenance_tickets")
    .select("ticket_id")
    .eq("equipment_id", equipmentId);
  if (b.error || t.error) throw new Error(`cleanup read: ${(b.error ?? t.error)!.message}`);
  const bookingIds = (b.data ?? []).map((r) => r.booking_id as string);
  const entityIds = [equipmentId, ...bookingIds, ...(t.data ?? []).map((r) => r.ticket_id)];
  const steps = [
    await db.from("activity_log").delete().in("entity_id", entityIds),
    bookingIds.length ? await db.from("credit_ledger").delete().in("booking_id", bookingIds) : null,
    await db.from("bookings").delete().eq("equipment_id", equipmentId),
    await db.from("maintenance_tickets").delete().eq("equipment_id", equipmentId),
    await db.from("equipment").delete().eq("equipment_id", equipmentId),
  ];
  for (const s of steps) if (s?.error) throw new Error(`cleanup: ${s.error.message}`);
}

async function createEquipment(id: string, status = "Available") {
  await removeEquipment(id);
  const r = await db.from("equipment").insert({
    equipment_id: id,
    name: `US010 test rig ${id.slice(-2)}`,
    category: "Fabrication",
    location: "Test bay",
    credits_per_slot: 1,
    requires_cert: false,
    status,
  });
  expect(r.error, `insert ${id}`).toBeNull();
}

interface OwnBooking {
  id: string;
  equipmentId: string;
  start: string;
  end: string;
  credits: number;
  userId: string;
  groupId: string;
  status?: "Confirmed" | "Cancelled";
  /** Ledger entry id of the Debit. Omit for a booking without a ledger row. */
  debit?: string;
}

async function insertBooking(o: OwnBooking) {
  const r = await db.from("bookings").insert({
    booking_id: o.id,
    equipment_id: o.equipmentId,
    user_id: o.userId,
    group_id: o.groupId,
    start_at: o.start,
    end_at: o.end,
    status: o.status ?? "Confirmed",
    credits: o.credits,
  });
  expect(r.error, `insert ${o.id}`).toBeNull();
  if (!o.debit) return;
  const l = await db.from("credit_ledger").insert({
    entry_id: o.debit,
    group_id: o.groupId,
    period: o.start.slice(0, 7),
    entry_type: "Debit",
    amount: -o.credits,
    booking_id: o.id,
  });
  expect(l.error, `insert ${o.debit}`).toBeNull();
}

async function send(
  path: string,
  method: string,
  cookie: string,
  headers: Record<string, string> = {},
  payload?: unknown,
): Promise<{ res: Response; body: Json }> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "content-type": "application/json", "X-Test-Now": NOW, cookie, ...headers },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  return { res, body: await res.json() };
}

const reportFault = (equipmentId: string, severity = "Critical") =>
  send(
    `/api/equipment/${equipmentId}/faults`,
    "POST",
    cookies.reporter,
    {},
    { severity, description: `US010 synthetic ${severity} fault on ${equipmentId}` },
  );

const book = (cookie: string, equipmentId: string, start: string, end: string, key: string) =>
  send("/api/bookings", "POST", cookie, { "Idempotency-Key": key }, { equipmentId, start, end });

const advance = (ticketId: string, status: string, version: number) =>
  send(
    `/api/tickets/${ticketId}/status`,
    "PATCH",
    cookies.technician,
    { "If-Match": String(version) },
    { status },
  );

const cancel = (bookingId: string, cookie: string, version: number) =>
  send(`/api/bookings/${bookingId}/cancel`, "POST", cookie, { "If-Match": String(version) });

async function bookingRow(id: string) {
  const r = await db.from("bookings").select("status, version").eq("booking_id", id).single();
  expect(r.error).toBeNull();
  return { status: r.data!.status as string, version: Number(r.data!.version) };
}

async function ledger(bookingId: string) {
  const r = await db
    .from("credit_ledger")
    .select("entry_type, amount, group_id, period, booking_id")
    .eq("booking_id", bookingId)
    .order("entry_type"); // Debit, then Refund
  expect(r.error).toBeNull();
  return (r.data ?? []).map((l) => ({ ...l, amount: Number(l.amount) }));
}

const debitRow = (bookingId: string, groupId: string, period: string, credits: number) => ({
  entry_type: "Debit",
  amount: -credits,
  group_id: groupId,
  period,
  booking_id: bookingId,
});
const refundRow = (bookingId: string, groupId: string, period: string, credits: number) => ({
  ...debitRow(bookingId, groupId, period, credits),
  entry_type: "Refund",
  amount: credits,
});

async function flagEvents(bookingId: string) {
  const r = await db
    .from("activity_log")
    .select("actor_id, actor_role, action, entity_type, entity_id, request_id")
    .eq("entity_id", bookingId)
    .eq("action", "booking.needs_reschedule");
  expect(r.error).toBeNull();
  return r.data ?? [];
}

const flagEvent = (bookingId: string, requestId: string) => ({
  actor_id: "U-07",
  actor_role: "Researcher",
  action: "booking.needs_reschedule",
  entity_type: "booking",
  entity_id: bookingId,
  request_id: requestId,
});

async function equipmentStatus(id: string) {
  const r = await db.from("equipment").select("status").eq("equipment_id", id).single();
  expect(r.error).toBeNull();
  return r.data!.status as string;
}

async function bookingsOn(equipmentId: string) {
  const r = await db
    .from("bookings")
    .select("booking_id, status, group_id, credits")
    .eq("equipment_id", equipmentId);
  expect(r.error).toBeNull();
  return r.data ?? [];
}

function expectReported(r: { res: Response; body: Json }) {
  expect(r.res.status, JSON.stringify(r.body)).toBe(201);
  expect(r.body.meta.requestId).toBe(r.res.headers.get("x-request-id"));
  expect(r.body.data.equipmentStatus).toBe("Out of Service");
}

beforeAll(async () => {
  expect(PASSWORD, "SEED_USER_PASSWORD must be set").toBeTruthy();
  cookies.reporter = await signIn("hana.ito@labbench.test"); // U-07
  cookies.lena = await signIn("lena.fischer@labbench.test"); // U-03, G-CHEM
  cookies.technician = await signIn("tessa.wu@labbench.test"); // U-05
  for (const id of OWN_EQUIPMENT) await removeEquipment(id);
  owner = await createFixture({ story: "US010", n: 91, balance: 500 });
  other = await createFixture({ story: "US010", n: 92, balance: 500 });
}, 180000);

afterAll(async () => {
  for (const id of OWN_EQUIPMENT) await removeEquipment(id);
  if (owner) await removeFixture(owner);
  if (other) await removeFixture(other);
}, 180000);

describe("Critical fault: future bookings are flagged and refunded (AC-046)", () => {
  // The dates sit in 2026-09 so that the G-CHEM March ledger other suites read is not touched.
  const chem = { userId: "U-03", groupId: "G-CHEM" };
  const flagged = [bk(1), bk(2)];
  const expectedLedger = (id: string) => [
    debitRow(id, "G-CHEM", "2026-09", 30),
    refundRow(id, "G-CHEM", "2026-09", 30),
  ];

  beforeAll(async () => {
    await createEquipment(eq(1));
    const base = { ...chem, equipmentId: eq(1), credits: 30 };
    // Inserted latest first, so the returned order is not the insert order.
    await insertBooking({
      ...base,
      id: bk(2),
      start: "2026-09-08T13:00:00Z",
      end: "2026-09-08T14:00:00Z",
      debit: "L-US010-A02",
    });
    await insertBooking({
      ...base,
      id: bk(1),
      start: "2026-09-07T09:00:00Z",
      end: "2026-09-07T10:00:00Z",
      debit: "L-US010-A01",
    });
    await insertBooking({
      ...base,
      id: bk(3),
      start: "2026-09-09T09:00:00Z",
      end: "2026-09-09T10:00:00Z",
      status: "Cancelled",
    });
  }, 60000);

  let firstRequestId = "";

  it("[TC-046][AC-046] both future Confirmed bookings become Needs Reschedule, each gets a Refund of +30 to G-CHEM and one activity event; a Cancelled booking is left alone", async () => {
    const r = await reportFault(eq(1));
    expectReported(r);
    firstRequestId = r.body.meta.requestId;
    expect(r.body.data.affectedBookings).toEqual(flagged);
    expect(await equipmentStatus(eq(1))).toBe("Out of Service");
    for (const id of flagged) {
      expect(await bookingRow(id)).toEqual({ status: "NeedsReschedule", version: 2 });
      expect(await ledger(id)).toEqual(expectedLedger(id));
      expect(await flagEvents(id)).toEqual([flagEvent(id, firstRequestId)]);
    }
    expect(await bookingRow(bk(3))).toEqual({ status: "Cancelled", version: 1 });
    expect(await ledger(bk(3))).toEqual([]);
    expect(await flagEvents(bk(3))).toEqual([]);
  });

  it("[TC-046][AC-046] repeating the call returns no affected bookings and does not refund or log twice", async () => {
    const r = await reportFault(eq(1));
    expectReported(r);
    expect(r.body.data.affectedBookings).toEqual([]);
    for (const id of flagged) {
      expect(await bookingRow(id)).toEqual({ status: "NeedsReschedule", version: 2 });
      expect(await ledger(id)).toEqual(expectedLedger(id));
      expect(await flagEvents(id)).toEqual([flagEvent(id, firstRequestId)]);
    }
  });

  it("[TC-046][AC-046] cancelling a flagged booking is refused with 409 ALREADY_CANCELLED and adds no second refund", async () => {
    const r = await cancel(bk(1), cookies.lena, 2);
    expect(r.res.status).toBe(409);
    expect(r.body.error.code).toBe("ALREADY_CANCELLED");
    expect(await bookingRow(bk(1))).toEqual({ status: "NeedsReschedule", version: 2 });
    expect(await ledger(bk(1))).toEqual(expectedLedger(bk(1)));
  });

  it("[TC-048][AC-048] U-03's booking list shows both as Needs Reschedule and not cancellable, and resolving the tickets does not restore them", async () => {
    const expectListed = async () => {
      const r = await send("/api/bookings?mine=true", "GET", cookies.lena);
      expect(r.res.status).toBe(200);
      for (const id of flagged) {
        const row = (r.body.data as Json[]).find((b) => b.bookingId === id);
        expect(row, id).toMatchObject({
          equipmentId: eq(1),
          status: "Needs Reschedule",
          cancellable: false,
          refundPreview: 0,
          version: 2,
        });
      }
    };
    await expectListed();

    const tickets = await db
      .from("maintenance_tickets")
      .select("ticket_id")
      .eq("equipment_id", eq(1));
    expect(tickets.data).toHaveLength(2); // the report and its repeat
    for (const t of tickets.data!) {
      for (const [i, status] of ["Triaged", "InRepair", "Resolved"].entries()) {
        const r = await advance(t.ticket_id as string, status, i + 1);
        expect(r.res.status, `${status}: ${JSON.stringify(r.body)}`).toBe(200);
      }
    }
    expect(await equipmentStatus(eq(1))).toBe("Available");

    await expectListed();
    for (const id of flagged) {
      expect(await bookingRow(id)).toEqual({ status: "NeedsReschedule", version: 2 });
      expect(await ledger(id)).toEqual(expectedLedger(id));
    }
  });

  it("[TC-048][AC-048] replaying POST /bookings for a flagged booking returns 200 with status Needs Reschedule and debits nothing again", async () => {
    await createEquipment(eq(9));
    const key = crypto.randomUUID();
    const args = [eq(9), "2026-03-05T10:00:00Z", "2026-03-05T11:00:00Z", key] as const;
    const first = await book(owner.cookie, ...args);
    expect(first.res.status, JSON.stringify(first.body)).toBe(201);
    const id = first.body.data.bookingId as string;

    const report = await reportFault(eq(9));
    expectReported(report);
    expect(report.body.data.affectedBookings).toEqual([id]);

    const replay = await book(owner.cookie, ...args);
    expect(replay.res.status, JSON.stringify(replay.body)).toBe(200);
    expect(replay.body.data.bookingId).toBe(id);
    expect(replay.body.data.status).toBe("Needs Reschedule");
    expect((await ledger(id)).map((l) => l.entry_type)).toEqual(["Debit", "Refund"]);
  });
});

describe("Critical fault: which bookings are touched", () => {
  const mine = () => ({ userId: owner.userId, groupId: owner.groupId });

  it("[TC-047][AC-047] a running booking stays Confirmed with no Refund, while the booking right after it is flagged", async () => {
    await createEquipment(eq(2));
    await insertBooking({
      ...mine(),
      id: bk(4),
      equipmentId: eq(2),
      start: "2026-03-02T07:30:00Z",
      end: "2026-03-02T08:30:00Z",
      credits: 20,
      debit: "L-US010-A04",
    });
    await insertBooking({
      ...mine(),
      id: bk(6),
      equipmentId: eq(2),
      start: "2026-03-02T08:30:00Z",
      end: "2026-03-02T09:30:00Z",
      credits: 10,
      debit: "L-US010-A06",
    });

    const r = await reportFault(eq(2));
    expectReported(r);
    expect(r.body.data.affectedBookings).toEqual([bk(6)]);
    expect(await bookingRow(bk(4))).toEqual({ status: "Confirmed", version: 1 });
    expect(await ledger(bk(4))).toEqual([debitRow(bk(4), owner.groupId, "2026-03", 20)]);
    expect(await flagEvents(bk(4))).toEqual([]);
    expect(await bookingRow(bk(6))).toEqual({ status: "NeedsReschedule", version: 2 });
    expect(await ledger(bk(6))).toEqual([
      debitRow(bk(6), owner.groupId, "2026-03", 10),
      refundRow(bk(6), owner.groupId, "2026-03", 10),
    ]);
  });

  it("[TC-047][AC-047] boundary: a booking that starts exactly at the report time counts as started and is not changed", async () => {
    await createEquipment(eq(3));
    await insertBooking({
      ...mine(),
      id: bk(5),
      equipmentId: eq(3),
      start: NOW,
      end: "2026-03-02T09:00:00Z",
      credits: 10,
      debit: "L-US010-A05",
    });
    const r = await reportFault(eq(3));
    expectReported(r);
    expect(r.body.data.affectedBookings).toEqual([]);
    expect(await bookingRow(bk(5))).toEqual({ status: "Confirmed", version: 1 });
    expect(await ledger(bk(5))).toEqual([debitRow(bk(5), owner.groupId, "2026-03", 10)]);
    expect(await flagEvents(bk(5))).toEqual([]);
  });

  it("[TC-046][AC-046] Minor and Major faults flag and refund nothing", async () => {
    await createEquipment(eq(4));
    await insertBooking({
      ...mine(),
      id: bk(7),
      equipmentId: eq(4),
      start: "2026-03-05T09:00:00Z",
      end: "2026-03-05T10:00:00Z",
      credits: 30,
      debit: "L-US010-A07",
    });
    for (const severity of ["Minor", "Major"]) {
      const r = await reportFault(eq(4), severity);
      expect(r.res.status).toBe(201);
      expect(r.body.data.affectedBookings).toEqual([]);
    }
    expect(await equipmentStatus(eq(4))).toBe("Available");
    expect(await bookingRow(bk(7))).toEqual({ status: "Confirmed", version: 1 });
    expect(await ledger(bk(7))).toEqual([debitRow(bk(7), owner.groupId, "2026-03", 30)]);
    expect(await flagEvents(bk(7))).toEqual([]);
  });

  it("[TC-046][AC-046] a Critical fault on equipment that is already Out of Service still flags and refunds its future booking", async () => {
    await createEquipment(eq(5), "Out of Service");
    await insertBooking({
      ...mine(),
      id: bk(8),
      equipmentId: eq(5),
      start: "2026-03-05T09:00:00Z",
      end: "2026-03-05T10:00:00Z",
      credits: 30,
      debit: "L-US010-A08",
    });
    const r = await reportFault(eq(5));
    expectReported(r);
    expect(r.body.data.affectedBookings).toEqual([bk(8)]);
    expect(await bookingRow(bk(8))).toEqual({ status: "NeedsReschedule", version: 2 });
    expect(await ledger(bk(8))).toEqual([
      debitRow(bk(8), owner.groupId, "2026-03", 30),
      refundRow(bk(8), owner.groupId, "2026-03", 30),
    ]);
    expect(await flagEvents(bk(8))).toEqual([flagEvent(bk(8), r.body.meta.requestId)]);
  });
});

describe("Critical fault in parallel with other writes", () => {
  const slot = (h: number) => [`2026-03-05T${h}:00:00Z`, `2026-03-05T${h + 1}:00:00Z`] as const;

  /** No Confirmed booking is left, and every booking was debited once and refunded once. */
  async function expectAllFlaggedAndRefunded(equipmentId: string, affected: string[]) {
    const rows = await bookingsOn(equipmentId);
    expect(rows.filter((b) => b.status === "Confirmed")).toEqual([]);
    for (const b of rows) {
      expect(b.status).toBe("NeedsReschedule");
      const l = await ledger(b.booking_id as string);
      expect(l.map((x) => [x.entry_type, x.amount])).toEqual([
        ["Debit", -Number(b.credits)],
        ["Refund", Number(b.credits)],
      ]);
      expect(await flagEvents(b.booking_id as string)).toHaveLength(1);
    }
    expect([...affected].sort()).toEqual(rows.map((b) => b.booking_id as string).sort());
  }

  it("[TC-046][AC-046] bookings made while a Critical fault is reported are refused or flagged and refunded once; none stays Confirmed", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await createEquipment(eq(6));
      const requests = [
        [owner, 10],
        [other, 12],
        [owner, 14],
        [other, 16],
      ] as const;
      const bookings = requests.map(([f, h]) =>
        book(f.cookie, eq(6), ...slot(h), crypto.randomUUID()),
      );
      const report = sleep(DELAYS_MS[round]).then(() => reportFault(eq(6)));
      const [fault, ...results] = await Promise.all([report, ...bookings]);

      expectReported(fault);
      const created: string[] = [];
      for (const r of results) {
        if (r.res.status === 201) created.push(r.body.data.bookingId);
        else {
          expect({ status: r.res.status, code: r.body.error?.code }).toEqual({
            status: 409,
            code: "EQUIPMENT_UNAVAILABLE",
          });
        }
      }
      expect((await bookingsOn(eq(6))).map((b) => b.booking_id).sort()).toEqual(created.sort());
      await expectAllFlaggedAndRefunded(eq(6), fault.body.data.affectedBookings);
    }
  }, 180000);

  it("[TC-046][AC-046] a booking, a Critical report and a ticket resolve at the same time end without a server error and leave no Confirmed booking", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await createEquipment(eq(7), "Out of Service");
      const ticketId = `T-US010-API-${round}`;
      const t = await db.from("maintenance_tickets").insert({
        ticket_id: ticketId,
        equipment_id: eq(7),
        reported_by: "U-07",
        severity: "Critical",
        status: "InRepair",
        description: `US010 synthetic fault ${ticketId}`,
        version: 1,
        created_at: NOW,
        updated_at: NOW,
      });
      expect(t.error).toBeNull();

      const [booking, resolved, fault] = await Promise.all([
        sleep(DELAYS_MS[round]).then(() =>
          book(owner.cookie, eq(7), ...slot(10), crypto.randomUUID()),
        ),
        advance(ticketId, "Resolved", 1),
        sleep(DELAYS_MS[round] / 2).then(() => reportFault(eq(7))),
      ]);

      expect(resolved.res.status, JSON.stringify(resolved.body)).toBe(200);
      expectReported(fault);
      expect([201, 409], JSON.stringify(booking.body)).toContain(booking.res.status);
      if (booking.res.status === 409) {
        expect(booking.body.error.code).toBe("EQUIPMENT_UNAVAILABLE");
      }
      expect(await equipmentStatus(eq(7))).toBe("Out of Service");
      expect(await bookingsOn(eq(7))).toHaveLength(booking.res.status === 201 ? 1 : 0);
      await expectAllFlaggedAndRefunded(eq(7), fault.body.data.affectedBookings);
    }
  }, 180000);

  it("[TC-046][AC-046] a cancel racing a Critical report writes exactly one Refund", async () => {
    for (let round = 0; round < ROUNDS; round++) {
      await createEquipment(eq(8));
      await insertBooking({
        userId: owner.userId,
        groupId: owner.groupId,
        id: bk(9),
        equipmentId: eq(8),
        start: "2026-03-05T09:00:00Z",
        end: "2026-03-05T10:00:00Z",
        credits: 30,
        debit: "L-US010-A09",
      });
      const [cancelled, fault] = await Promise.all([
        sleep(DELAYS_MS[round] / 2).then(() => cancel(bk(9), owner.cookie, 1)),
        sleep(DELAYS_MS[ROUNDS - 1 - round] / 2).then(() => reportFault(eq(8))),
      ]);

      expectReported(fault);
      expect(await ledger(bk(9))).toEqual([
        debitRow(bk(9), owner.groupId, "2026-03", 30),
        refundRow(bk(9), owner.groupId, "2026-03", 30),
      ]);
      if (cancelled.res.status === 200) {
        expect(fault.body.data.affectedBookings).toEqual([]);
        expect(await bookingRow(bk(9))).toEqual({ status: "Cancelled", version: 2 });
        expect(await flagEvents(bk(9))).toEqual([]);
      } else {
        expect([409, 412], JSON.stringify(cancelled.body)).toContain(cancelled.res.status);
        expect(["ALREADY_CANCELLED", "VERSION_MISMATCH"]).toContain(cancelled.body.error.code);
        expect(fault.body.data.affectedBookings).toEqual([bk(9)]);
        expect(await bookingRow(bk(9))).toEqual({ status: "NeedsReschedule", version: 2 });
        expect(await flagEvents(bk(9))).toHaveLength(1);
      }
    }
  }, 180000);
});
