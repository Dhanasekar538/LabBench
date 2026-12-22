// LAB-9: Work a maintenance ticket through its lifecycle. AC-044, AC-045.
// Bound HTML: docs/LAB-9/mockup.html
// Fixed clock 2026-03-02T08:00:00Z via X-Test-Now.
// Own rows only: equipment E-US009-40..59 and tickets T-US009-60..89 (the API tier uses equipment
// 01..29 and tickets 01..49), all deleted again. Seed tickets and equipment are never changed, so
// the AC's "T-1" is an own ticket with the same starting state (Critical, InRepair, equipment Out of
// Service).
import { test, expect, type Page, type BrowserContext, type Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";
const NOW_ISO = "2026-03-02T08:00:00.000Z";
const NOW_UTC = "2026-03-02 08:00 UTC";
const CREATED = "2026-03-01T09:00:00.000Z";
const CREATED_UTC = "2026-03-01 09:00 UTC";
const ACTOR = "Tessa Wu (U-05)";

const TESSA = "tessa.wu@labbench.test"; // U-05 Lab Technician
const MARCUS = "marcus.odum@labbench.test"; // U-04 Lab Manager
const IVAN = "ivan.petrov@labbench.test"; // U-06 Auditor
const HANA = "hana.ito@labbench.test"; // U-07 Researcher

const COLUMNS = ["Reported", "Triaged", "InRepair", "Resolved"] as const;
type Status = (typeof COLUMNS)[number];

const OWN_EQUIPMENT = Array.from({ length: 20 }, (_, i) => `E-US009-${40 + i}`);
const OWN_TICKETS = Array.from({ length: 30 }, (_, i) => `T-US009-${60 + i}`);
const rigName = (id: string) => `US009 browser rig ${id.slice(-2)}`;
const fault = (id: string) => `US009 synthetic browser fault ${id}`;

function service() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function cleanup() {
  const db = service();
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

async function createRows(
  equipmentId: string,
  ticketId: string,
  status: Status,
  severity: "Minor" | "Major" | "Critical",
  equipmentStatus: "Available" | "Out of Service" = "Available",
) {
  const db = service();
  const e = await db.from("equipment").insert({
    equipment_id: equipmentId,
    name: rigName(equipmentId),
    category: "Fabrication",
    location: "Test bay",
    credits_per_slot: 1,
    requires_cert: false,
    status: equipmentStatus,
  });
  expect(e.error, `insert ${equipmentId}`).toBeNull();
  const t = await db.from("maintenance_tickets").insert({
    ticket_id: ticketId,
    equipment_id: equipmentId,
    reported_by: "U-07",
    severity,
    status,
    description: fault(ticketId),
    version: 1,
    created_at: CREATED,
    updated_at: CREATED,
  });
  expect(t.error, `insert ${ticketId}`).toBeNull();
}

async function ticketRow(id: string) {
  const { data, error } = await service()
    .from("maintenance_tickets")
    .select("status, version")
    .eq("ticket_id", id)
    .single();
  expect(error).toBeNull();
  return data;
}

async function equipmentRow(id: string) {
  const { data, error } = await service()
    .from("equipment")
    .select("status, version")
    .eq("equipment_id", id)
    .single();
  expect(error).toBeNull();
  return data;
}

async function stepRows(ticketId: string) {
  const { data, error } = await service()
    .from("ticket_events")
    .select("from_status, to_status, actor_id, at")
    .eq("ticket_id", ticketId);
  expect(error).toBeNull();
  return (data ?? []).map((e) => ({
    from: e.from_status as string,
    to: e.to_status as string,
    actorId: e.actor_id as string,
    at: new Date(e.at as string).toISOString(),
  }));
}

async function signIn(page: Page, context: BrowserContext, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

const column = (page: Page, status: Status) =>
  page.getByRole("region", { name: status, exact: true });

// The `has` locator is relative to each list item, so it must not be built from the column.
const cardIn = (scope: Page | Locator, ticketId: string) =>
  scope.getByRole("listitem").filter({
    has: ("page" in scope ? scope.page() : scope).getByRole("heading", {
      name: new RegExp(`^${ticketId}:`),
    }),
  });

const advanceButton = (page: Page, ticketId: string) =>
  page.getByRole("button", { name: `Advance ticket ${ticketId}`, exact: true });

const historySteps = (card: Locator) => card.getByRole("list").getByRole("listitem");

async function expectOnlyIn(page: Page, ticketId: string, status: Status) {
  await expect(cardIn(column(page, status), ticketId)).toHaveCount(1);
  for (const other of COLUMNS.filter((c) => c !== status)) {
    await expect(cardIn(column(page, other), ticketId)).toHaveCount(0);
  }
}

/** Marks the document, so a full reload or a navigation is detected. */
async function markDocument(page: Page) {
  await page.evaluate(() => {
    (window as unknown as { noReload?: boolean }).noReload = true;
  });
}

async function expectNotReloaded(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { noReload?: boolean }).noReload)).toBe(
    true,
  );
  await expect(page).toHaveURL(/\/tickets$/);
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

test.describe("AC-045 ticket board", () => {
  test("[TC-045][AC-045] a technician opens the board from the header, presses Advance on a Critical InRepair ticket and it moves to Resolved without a reload, with the step in its history", async ({
    page,
    context,
  }) => {
    const equipmentId = "E-US009-40";
    const id = "T-US009-60";
    await createRows(equipmentId, id, "InRepair", "Critical", "Out of Service");
    await signIn(page, context, TESSA);
    await page.getByRole("link", { name: "Tickets", exact: true }).click();
    await expect(page).toHaveURL(/\/tickets$/);

    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Maintenance tickets");
    // Exactly these four lists, in this order: three columns, then Resolved.
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([...COLUMNS]);
    for (const status of COLUMNS) await expect(column(page, status)).toBeVisible();

    await expectOnlyIn(page, id, "InRepair");
    const card = cardIn(page, id);
    await expect(card.getByRole("heading", { level: 3 })).toHaveText(
      `${id}: ${rigName(equipmentId)} (${equipmentId})`,
    );
    await expect(card.getByText(fault(id), { exact: true })).toBeVisible();
    await expect(card.getByText(`Reported at ${CREATED_UTC}`, { exact: true })).toBeVisible();
    await expect(card.getByText("Severity: Critical", { exact: true })).toBeVisible();
    await expect(card.getByText("Status: InRepair", { exact: true })).toBeVisible();
    await expect(card.getByText("No steps recorded yet", { exact: true })).toBeVisible();
    await expect(advanceButton(page, id)).toHaveText("Advance");

    await markDocument(page);
    await advanceButton(page, id).click();

    await expectOnlyIn(page, id, "Resolved");
    await expect(card.getByText("Status: Resolved", { exact: true })).toBeVisible();
    await expect(historySteps(card)).toHaveText([`InRepair to Resolved by ${ACTOR} at ${NOW_UTC}`]);
    await expect(card.getByText("No steps recorded yet", { exact: true })).toHaveCount(0);
    await expect(advanceButton(page, id)).toHaveCount(0);
    await expect(card).toBeFocused();
    await expectNotReloaded(page);

    expect(await ticketRow(id)).toEqual({ status: "Resolved", version: 2 });
    expect(await stepRows(id)).toEqual([
      { from: "InRepair", to: "Resolved", actorId: "U-05", at: NOW_ISO },
    ]);
    expect(await equipmentRow(equipmentId)).toEqual({ status: "Available", version: 2 });
  });

  test("[TC-045][AC-045] each Advance moves a Reported ticket exactly one column and adds a history step that is still there after a reload", async ({
    page,
    context,
  }) => {
    const id = "T-US009-61";
    await createRows("E-US009-41", id, "Reported", "Minor");
    await signIn(page, context, TESSA);
    await page.goto("/tickets");
    await expectOnlyIn(page, id, "Reported");
    const card = cardIn(page, id);
    await markDocument(page);

    const expected: string[] = [];
    for (const [from, to] of [
      ["Reported", "Triaged"],
      ["Triaged", "InRepair"],
      ["InRepair", "Resolved"],
    ] as const) {
      await advanceButton(page, id).click();
      await expectOnlyIn(page, id, to);
      expected.push(`${from} to ${to} by ${ACTOR} at ${NOW_UTC}`);
      await expect(historySteps(card)).toHaveText(expected);
      await expect(card.getByText(`Status: ${to}`, { exact: true })).toBeVisible();
    }
    await expect(advanceButton(page, id)).toHaveCount(0);
    await expectNotReloaded(page);
    expect(await ticketRow(id)).toEqual({ status: "Resolved", version: 4 });

    await page.reload();
    await expectOnlyIn(page, id, "Resolved");
    await expect(historySteps(card)).toHaveText(expected);
  });

  test("[TC-045][AC-045] [HTML-TICKET-BOARD] loading, then a load error with Retry, then the list", async ({
    page,
    context,
  }) => {
    const id = "T-US009-62";
    await createRows("E-US009-42", id, "Triaged", "Major");
    await signIn(page, context, TESSA);

    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let fail = true;
    await page.route("**/api/tickets", async (route) => {
      if (!fail) return route.continue();
      await gate;
      await route.fulfill({ status: 500, contentType: "application/json", body: "{}" });
    });
    await page.goto("/tickets");
    await expect(page.getByRole("status").filter({ hasText: "Loading tickets..." })).toBeVisible();
    release();

    await expect(page.getByRole("alert").filter({ hasText: "Could not load tickets" })).toHaveText(
      "Could not load tickets",
    );
    fail = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expectOnlyIn(page, id, "Triaged");
    await expect(page.getByText("Could not load tickets")).toHaveCount(0);
  });

  test("[TC-045][AC-045] [HTML-TICKET-BOARD] with no tickets the board says 'No maintenance tickets'", async ({
    page,
    context,
  }) => {
    await signIn(page, context, TESSA);
    // The database holds seed tickets, so the empty list is stubbed.
    await page.route("**/api/tickets", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: { tickets: [] }, meta: { requestId: "stub" } }),
      }),
    );
    await page.goto("/tickets");
    await expect(
      page.getByRole("status").filter({ hasText: "No maintenance tickets" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Advance/ })).toHaveCount(0);
  });

  test("[TC-045][AC-045] [HTML-TICKET-BOARD] a failed Advance shows an alert and leaves the card where it is", async ({
    page,
    context,
  }) => {
    const id = "T-US009-63";
    await createRows("E-US009-43", id, "Reported", "Minor");
    await signIn(page, context, TESSA);
    await page.route("**/api/tickets/*/status", (route) =>
      route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
    );
    await page.goto("/tickets");
    await advanceButton(page, id).click();

    const message = `Could not advance ticket ${id}. Try again.`;
    await expect(page.getByRole("alert").filter({ hasText: message })).toHaveText(message);
    await expectOnlyIn(page, id, "Reported");
    await expect(advanceButton(page, id)).toBeEnabled();
    expect(await ticketRow(id)).toEqual({ status: "Reported", version: 1 });
    expect(await stepRows(id)).toEqual([]);
  });
});

test.describe("AC-044 board permissions and stale tickets", () => {
  test("[TC-044][AC-044] Advance on a ticket changed by someone else gets 412, says so and reloads the list", async ({
    page,
    context,
  }) => {
    const id = "T-US009-64";
    await createRows("E-US009-44", id, "Reported", "Minor");
    await signIn(page, context, TESSA);
    await page.goto("/tickets");
    await expectOnlyIn(page, id, "Reported");
    const changed = await service()
      .from("maintenance_tickets")
      .update({ status: "Triaged", version: 2 })
      .eq("ticket_id", id);
    expect(changed.error).toBeNull();

    await markDocument(page);
    const responsePromise = page.waitForResponse((r) => r.url().includes(`/${id}/status`));
    await advanceButton(page, id).click();
    const response = await responsePromise;
    expect(response.status()).toBe(412);
    expect((await response.json()).error.code).toBe("VERSION_MISMATCH");

    const notice = "The ticket changed. The list has been reloaded.";
    await expect(page.getByRole("status").filter({ hasText: notice })).toHaveText(notice);
    await expectOnlyIn(page, id, "Triaged");
    await expectNotReloaded(page);
    expect(await ticketRow(id)).toEqual({ status: "Triaged", version: 2 });
    expect(await stepRows(id)).toEqual([]);
  });

  for (const [role, email] of [
    ["Lab Manager", MARCUS],
    ["Auditor", IVAN],
  ] as const) {
    test(`[TC-044][AC-044] [HTML-TICKET-BOARD] ${role} sees the board with Advance disabled`, async ({
      page,
      context,
    }) => {
      const suffix = role === "Auditor" ? 66 : 65;
      const id = `T-US009-${suffix}`;
      await createRows(`E-US009-${suffix - 20}`, id, "Triaged", "Minor");
      await signIn(page, context, email);
      await page.getByRole("link", { name: "Tickets", exact: true }).click();
      await expectOnlyIn(page, id, "Triaged");
      await expect(advanceButton(page, id)).toBeDisabled();
      const buttons = page.getByRole("button", { name: /^Advance ticket / });
      for (const button of await buttons.all()) await expect(button).toBeDisabled();
    });
  }

  test("[TC-044][AC-044] [HTML-TICKET-BOARD] a researcher has no Tickets link and /tickets shows 'not allowed' with no ticket data", async ({
    page,
    context,
  }) => {
    const id = "T-US009-67";
    await createRows("E-US009-47", id, "Reported", "Minor");
    await signIn(page, context, HANA);
    await expect(page.getByRole("link", { name: "My bookings" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Tickets", exact: true })).toHaveCount(0);

    let listRequests = 0;
    page.on("request", (r) => {
      if (new URL(r.url()).pathname.startsWith("/api/tickets")) listRequests += 1;
    });
    await page.goto("/tickets");
    await expect(
      page.getByText("You are not allowed to view maintenance tickets.", { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /^Advance/ })).toHaveCount(0);
    await expect(page.getByText(fault(id))).toHaveCount(0);
    expect(listRequests).toBe(0);
  });
});
