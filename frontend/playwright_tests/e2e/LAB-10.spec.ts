// LAB-10: Be protected when equipment goes out of service. AC-048. Bound HTML: docs/LAB-10/mockup.html
// Fixed clock 2026-03-02T08:00:00Z via X-Test-Now. Booker and reporter: seed user U-03 (lena.fischer).
// Own rows only: equipment E-US010-11..19, bookings BK-US010-11..19 and ledger L-US010-11..19, dated
// in September 2026, all deleted again. Seed E-202 and BK-1007..1009 are never changed, so the AC's
// two flagged bookings are own rows with the same cost (30) and group (G-CHEM).
import { test, expect, type Page, type BrowserContext, type Browser } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";

const LENA = "lena.fischer@labbench.test"; // U-03 Researcher, G-CHEM
const TESSA = "tessa.wu@labbench.test"; // U-05 Lab Technician

const FLAGGED_TEXT = "Needs reschedule - equipment out of service";

interface Rig {
  equipmentId: string;
  bookings: [Slot, Slot];
}
interface Slot {
  bookingId: string;
  entryId: string;
  day: string;
}

const slot = (n: number, day: string): Slot => ({
  bookingId: `BK-US010-${n}`,
  entryId: `L-US010-${n}`,
  day,
});

const RIG_FLAG: Rig = {
  equipmentId: "E-US010-11",
  bookings: [slot(11, "2026-09-07"), slot(12, "2026-09-08")],
};
const RIG_LINK: Rig = {
  equipmentId: "E-US010-12",
  bookings: [slot(13, "2026-09-09"), slot(14, "2026-09-10")],
};
const RIG_RESOLVE: Rig = {
  equipmentId: "E-US010-13",
  bookings: [slot(15, "2026-09-11"), slot(16, "2026-09-14")],
};
const RIGS = [RIG_FLAG, RIG_LINK, RIG_RESOLVE];

const rigName = (id: string) => `US010 browser rig ${id.slice(-2)}`;

function service() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function cleanup() {
  const db = service();
  const equipmentIds = RIGS.map((r) => r.equipmentId);
  const bookingIds = RIGS.flatMap((r) => r.bookings.map((b) => b.bookingId));
  const t = await db
    .from("maintenance_tickets")
    .select("ticket_id")
    .in("equipment_id", equipmentIds);
  if (t.error) throw new Error(`cleanup read tickets: ${t.error.message}`);
  const ticketIds = (t.data ?? []).map((r) => r.ticket_id as string);
  const steps = [
    await db
      .from("activity_log")
      .delete()
      .in("entity_id", [...equipmentIds, ...bookingIds, ...ticketIds]),
    await db.from("credit_ledger").delete().in("booking_id", bookingIds),
    await db.from("bookings").delete().in("booking_id", bookingIds),
    // ticket_events rows go with their ticket (on delete cascade).
    await db.from("maintenance_tickets").delete().in("equipment_id", equipmentIds),
    await db.from("equipment").delete().in("equipment_id", equipmentIds),
  ];
  for (const s of steps) if (s.error) throw new Error(`cleanup: ${s.error.message}`);
}

async function createRig(rig: Rig) {
  const db = service();
  const e = await db.from("equipment").insert({
    equipment_id: rig.equipmentId,
    name: rigName(rig.equipmentId),
    category: "Fabrication",
    location: "Test bay",
    credits_per_slot: 15,
    requires_cert: false,
    status: "Available",
  });
  expect(e.error, `insert ${rig.equipmentId}`).toBeNull();
  for (const b of rig.bookings) {
    const inserted = await db.from("bookings").insert({
      booking_id: b.bookingId,
      equipment_id: rig.equipmentId,
      user_id: "U-03",
      group_id: "G-CHEM",
      start_at: `${b.day}T09:00:00Z`,
      end_at: `${b.day}T10:00:00Z`,
      status: "Confirmed",
      credits: 30,
    });
    expect(inserted.error, `insert ${b.bookingId}`).toBeNull();
    const debit = await db.from("credit_ledger").insert({
      entry_id: b.entryId,
      group_id: "G-CHEM",
      period: "2026-09",
      entry_type: "Debit",
      amount: -30,
      booking_id: b.bookingId,
      created_at: "2026-03-01T10:00:00Z",
    });
    expect(debit.error, `insert ${b.entryId}`).toBeNull();
  }
}

async function bookingStatuses(rig: Rig) {
  const { data, error } = await service()
    .from("bookings")
    .select("booking_id, status")
    .in(
      "booking_id",
      rig.bookings.map((b) => b.bookingId),
    )
    .order("booking_id");
  expect(error).toBeNull();
  return data;
}

const flaggedRows = (rig: Rig) =>
  rig.bookings.map((b) => ({ booking_id: b.bookingId, status: "NeedsReschedule" }));

async function refunds(rig: Rig) {
  const { data, error } = await service()
    .from("credit_ledger")
    .select("booking_id, group_id, period, amount")
    .eq("entry_type", "Refund")
    .in(
      "booking_id",
      rig.bookings.map((b) => b.bookingId),
    )
    .order("booking_id");
  expect(error).toBeNull();
  return data;
}

async function signIn(page: Page, context: BrowserContext, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

/** Reports a Critical fault through the API with the signed-in user's session. */
async function reportCritical(page: Page, rig: Rig) {
  const res = await page.request.post(`/api/equipment/${rig.equipmentId}/faults`, {
    headers: { "X-Test-Now": NOW },
    data: { severity: "Critical", description: `US010 synthetic browser fault ${rig.equipmentId}` },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  expect(body.data.affectedBookings).toEqual(rig.bookings.map((b) => b.bookingId));
}

const row = (page: Page, bookingId: string) => page.locator(`tr[data-booking-id="${bookingId}"]`);
const statusCell = (page: Page, bookingId: string) =>
  row(page, bookingId).locator('td[data-label="Status"]');
const rebookLink = (page: Page, bookingId: string) =>
  row(page, bookingId).getByRole("link", { name: `Rebook booking ${bookingId}`, exact: true });

async function openMyBookings(page: Page) {
  await page.goto("/bookings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My bookings");
}

async function expectFlagged(page: Page, rig: Rig) {
  for (const { bookingId } of rig.bookings) {
    await expect(statusCell(page, bookingId)).toHaveText(FLAGGED_TEXT);
    await expect(rebookLink(page, bookingId)).toHaveText("Rebook");
    await expect(rebookLink(page, bookingId)).toHaveAttribute(
      "href",
      `/equipment/${rig.equipmentId}/availability`,
    );
    await expect(row(page, bookingId).getByRole("button")).toHaveCount(0);
  }
}

/** A Lab Technician advances the rig's ticket on the board from Reported to Resolved. */
async function resolveTicket(browser: Browser, rig: Rig) {
  const { data, error } = await service()
    .from("maintenance_tickets")
    .select("ticket_id")
    .eq("equipment_id", rig.equipmentId)
    .single();
  expect(error).toBeNull();
  const ticketId = data!.ticket_id as string;

  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, context, TESSA);
  await page.goto("/tickets");
  const card = page.getByRole("listitem").filter({
    has: page.getByRole("heading", { name: new RegExp(`^${ticketId}:`) }),
  });
  for (const status of ["Triaged", "InRepair", "Resolved"]) {
    await page.getByRole("button", { name: `Advance ticket ${ticketId}`, exact: true }).click();
    await expect(card.getByText(`Status: ${status}`, { exact: true })).toBeVisible();
  }
  await context.close();
}

test.beforeAll(async () => {
  if (!PASSWORD) return;
  await cleanup();
});

test.afterAll(async () => {
  if (!PASSWORD) return;
  await cleanup();
});

test.beforeEach(async () => {
  test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
});

test.describe("AC-048 flagged bookings on My bookings", () => {
  test("[TC-048][AC-048] after a Critical fault both bookings show the out-of-service status with a Rebook link and no Cancel button", async ({
    page,
    context,
  }) => {
    await createRig(RIG_FLAG);
    await signIn(page, context, LENA);

    // Before the fault the same rows are ordinary Confirmed bookings.
    await openMyBookings(page);
    for (const { bookingId } of RIG_FLAG.bookings) {
      await expect(statusCell(page, bookingId)).toHaveText("Status: Confirmed");
      await expect(
        row(page, bookingId).getByRole("button", { name: `Cancel booking ${bookingId}` }),
      ).toBeVisible();
      await expect(row(page, bookingId).getByRole("link", { name: /^Rebook/ })).toHaveCount(0);
    }

    await reportCritical(page, RIG_FLAG);
    await openMyBookings(page);
    await expectFlagged(page, RIG_FLAG);

    expect(await bookingStatuses(RIG_FLAG)).toEqual(flaggedRows(RIG_FLAG));
    expect(await refunds(RIG_FLAG)).toEqual(
      RIG_FLAG.bookings.map((b) => ({
        booking_id: b.bookingId,
        group_id: "G-CHEM",
        period: "2026-09",
        amount: 30,
      })),
    );
    await row(page, RIG_FLAG.bookings[1].bookingId).scrollIntoViewIfNeeded();
  });

  test("[TC-048][AC-048] the Rebook link opens the equipment's page", async ({ page, context }) => {
    await createRig(RIG_LINK);
    await signIn(page, context, LENA);
    await reportCritical(page, RIG_LINK);
    await openMyBookings(page);
    await expectFlagged(page, RIG_LINK);

    await rebookLink(page, RIG_LINK.bookings[0].bookingId).click();
    await expect(page).toHaveURL(new RegExp(`/equipment/${RIG_LINK.equipmentId}/availability$`));
    await expect(page.getByText(rigName(RIG_LINK.equipmentId)).first()).toBeVisible();
  });

  test("[TC-048][AC-048] resolving the ticket does not turn the flagged bookings back into Confirmed", async ({
    page,
    context,
    browser,
  }) => {
    await createRig(RIG_RESOLVE);
    await signIn(page, context, LENA);
    await reportCritical(page, RIG_RESOLVE);
    await openMyBookings(page);
    await expectFlagged(page, RIG_RESOLVE);

    await resolveTicket(browser, RIG_RESOLVE);
    const equipment = await service()
      .from("equipment")
      .select("status")
      .eq("equipment_id", RIG_RESOLVE.equipmentId)
      .single();
    expect(equipment.error).toBeNull();
    expect(equipment.data).toEqual({ status: "Available" });

    await page.reload();
    await expectFlagged(page, RIG_RESOLVE);
    expect(await bookingStatuses(RIG_RESOLVE)).toEqual(flaggedRows(RIG_RESOLVE));
    expect(await refunds(RIG_RESOLVE)).toHaveLength(2);
    await row(page, RIG_RESOLVE.bookings[1].bookingId).scrollIntoViewIfNeeded();
  });
});
