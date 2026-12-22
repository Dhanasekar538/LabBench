// LAB-8: Report an equipment fault. AC-039, AC-040, AC-041. Bound HTML: docs/LAB-8/mockup.html
// Fixed clock 2026-03-02T08:00:00Z via X-Test-Now. Reporter: seed user U-07 (hana.ito).
// Own rows only: equipment E-US008-20..39 (01..19 belong to the API tier) with their tickets and
// events, all deleted again. Seed equipment is never changed.
import { test, expect, type Page, type BrowserContext, type Locator } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";
const NOW_ISO = "2026-03-02T08:00:00.000Z";

const HANA = "hana.ito@labbench.test"; // U-07 Researcher
const IVAN = "ivan.petrov@labbench.test"; // U-06 Auditor

const SEVERITY_MESSAGE = "Choose a severity: Minor, Major or Critical";
const SHORT_MESSAGE = "Describe the fault in at least 10 characters";
const POLICY =
  "Choose Critical only if the instrument is unsafe or unusable. Critical faults take the instrument offline and refund future bookings.";

const OWN_IDS = Array.from({ length: 20 }, (_, i) => `E-US008-${20 + i}`);
const rigName = (id: string) => `US008 browser rig ${id.slice(-2)}`;

function service() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function cleanup() {
  const db = service();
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

async function createEquipment(id: string) {
  const { error } = await service()
    .from("equipment")
    .insert({
      equipment_id: id,
      name: rigName(id),
      category: "Fabrication",
      location: "Test bay",
      credits_per_slot: 1,
      requires_cert: false,
      status: "Available",
    });
  expect(error, `insert ${id}`).toBeNull();
}

async function tickets(equipmentId: string) {
  const { data, error } = await service()
    .from("maintenance_tickets")
    .select(
      "ticket_id, equipment_id, reported_by, severity, status, description, version, created_at, updated_at",
    )
    .eq("equipment_id", equipmentId);
  expect(error).toBeNull();
  return data ?? [];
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

async function events(entityIds: string[]) {
  const { data, error } = await service()
    .from("activity_log")
    .select("at, actor_id, actor_role, action, entity_type, entity_id")
    .in("entity_id", entityIds);
  expect(error).toBeNull();
  return data ?? [];
}

async function signIn(page: Page, context: BrowserContext, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

const card = (page: Page, id: string) => page.locator(`li[data-equipment-id="${id}"]`);

async function openDialog(page: Page, id: string): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name: `Report a fault for ${rigName(id)}` });
  const opener = card(page, id).getByRole("button", { name: `Report fault for ${rigName(id)}` });
  await expect(opener).toHaveText("Report fault");
  // A click before hydration does nothing, so retry until the dialog is there.
  await expect(async () => {
    await opener.click();
    await expect(dialog).toBeVisible({ timeout: 3000 });
  }).toPass();
  return dialog;
}

/** The message is the field's accessible description and is drawn directly under it. */
async function expectNextToDescription(dialog: Locator) {
  const field = dialog.getByLabel("Description");
  const message = dialog.getByText(SHORT_MESSAGE, { exact: true });
  await expect(message).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toHaveAccessibleDescription(`${SHORT_MESSAGE} ${POLICY}`);
  const f = (await field.boundingBox())!;
  const m = (await message.boundingBox())!;
  const gap = m.y - (f.y + f.height);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(16);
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

test.describe("AC-041 fault form validation", () => {
  test("[TC-041][AC-041] a 4-character description and no severity show a message next to each field and send nothing", async ({
    page,
    context,
  }) => {
    const id = "E-US008-20";
    await createEquipment(id);
    await signIn(page, context, HANA);
    let posts = 0;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().includes("/faults")) posts += 1;
    });
    const dialog = await openDialog(page, id);
    await dialog.getByLabel("Description").fill("fail");
    await dialog.getByRole("button", { name: "Submit report" }).click();

    await expectNextToDescription(dialog);
    await expect(dialog.getByText(SEVERITY_MESSAGE, { exact: true })).toBeVisible();
    await expect(dialog.getByRole("group", { name: "Severity" })).toHaveAccessibleDescription(
      SEVERITY_MESSAGE,
    );
    await expect(dialog.getByLabel("Description")).toHaveValue("fail");
    expect(posts).toBe(0);
    expect(await tickets(id)).toEqual([]);
    expect(await equipmentRow(id)).toEqual({ status: "Available", version: 1 });
  });

  test("[TC-041][AC-041] severity 'Urgent' with a 4-character description gets 400 VALIDATION_ERROR and the server's field errors are shown", async ({
    page,
    context,
  }) => {
    const id = "E-US008-21";
    await createEquipment(id);
    await signIn(page, context, HANA);
    // The form only offers valid severities, so the request body is rewritten on the way out.
    await page.route("**/api/equipment/*/faults", (route) =>
      route.continue({ postData: JSON.stringify({ severity: "Urgent", description: "fail" }) }),
    );
    const dialog = await openDialog(page, id);
    await dialog.getByRole("radio", { name: "Minor" }).check();
    await dialog.getByLabel("Description").fill("A valid description");
    const responsePromise = page.waitForResponse((r) => r.url().includes(`/${id}/faults`));
    await dialog.getByRole("button", { name: "Submit report" }).click();

    const response = await responsePromise;
    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details.fields).toEqual(["severity", "description"]);
    expect(body.error.details.messages).toEqual([SEVERITY_MESSAGE, SHORT_MESSAGE]);

    await expectNextToDescription(dialog);
    await expect(dialog.getByText(SEVERITY_MESSAGE, { exact: true })).toBeVisible();
    await expect(dialog.getByLabel("Description")).toHaveValue("A valid description");
    expect(await tickets(id)).toEqual([]);
    expect(await events([id])).toEqual([]);
  });

  test("[TC-041][AC-041] [HTML-FAULT-DIALOG] the form shows the mockup copy, and Escape and Cancel close it without saving", async ({
    page,
    context,
  }) => {
    const id = "E-US008-22";
    await createEquipment(id);
    await signIn(page, context, HANA);
    const opener = card(page, id).getByRole("button", { name: `Report fault for ${rigName(id)}` });
    const dialog = await openDialog(page, id);
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    const severity = dialog.getByRole("group", { name: "Severity" });
    await expect(severity.getByRole("radio")).toHaveCount(3);
    for (const [i, name] of ["Minor", "Major", "Critical"].entries()) {
      await expect(severity.getByRole("radio").nth(i)).toHaveAccessibleName(name);
      await expect(severity.getByRole("radio").nth(i)).not.toBeChecked();
    }
    await expect(dialog.getByLabel("Description")).toHaveValue("");
    await expect(dialog.getByText(POLICY, { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Submit report" })).toBeEnabled();

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();

    await openDialog(page, id);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(page.getByText("Fault reported", { exact: true })).toHaveCount(0);
    expect(await tickets(id)).toEqual([]);
  });
});

test.describe("AC-039 report a Minor fault", () => {
  test("[TC-039][AC-039] U-07 reports a Minor fault: 201, 'Fault reported', the ticket is Reported and the equipment stays Available", async ({
    page,
    context,
  }) => {
    const id = "E-US008-23";
    const description = "Nozzle clogs after ten minutes of printing";
    await createEquipment(id);
    await signIn(page, context, HANA);
    const dialog = await openDialog(page, id);
    await dialog.getByRole("radio", { name: "Minor" }).check();
    await dialog.getByLabel("Description").fill(description);
    const responsePromise = page.waitForResponse((r) => r.url().includes(`/${id}/faults`));
    await dialog.getByRole("button", { name: "Submit report" }).click();
    expect((await responsePromise).status()).toBe(201);

    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Fault reported" })).toHaveText(
      "Fault reported",
    );
    await expect(card(page, id).getByText("Status: Available", { exact: true })).toBeVisible();

    const saved = await tickets(id);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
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
    const ev = await events([id, saved[0].ticket_id]);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      action: "fault.report",
      entity_type: "ticket",
      actor_id: "U-07",
      actor_role: "Researcher",
    });
  });

  test("[TC-039][AC-039] the Report fault button is disabled for an Auditor", async ({
    page,
    context,
  }) => {
    const id = "E-US008-24";
    await createEquipment(id);
    await signIn(page, context, IVAN);
    const button = card(page, id).getByRole("button", { name: `Report fault for ${rigName(id)}` });
    await expect(button).toBeVisible();
    await expect(button).toBeDisabled();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});

test.describe("AC-040 report a Critical fault", () => {
  test("[TC-040][AC-040] a Critical fault saves the ticket and the card changes to Out of Service", async ({
    page,
    context,
  }) => {
    const id = "E-US008-25";
    const description = "Vacuum pump is sparking, unsafe to run";
    await createEquipment(id);
    await signIn(page, context, HANA);
    await expect(card(page, id).getByText("Status: Available", { exact: true })).toBeVisible();
    const dialog = await openDialog(page, id);
    await dialog.getByRole("radio", { name: "Critical" }).check();
    await dialog.getByLabel("Description").fill(description);
    await dialog.getByRole("button", { name: "Submit report" }).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Fault reported" })).toHaveText(
      "Fault reported",
    );
    await expect(card(page, id).getByText("Status: Out of Service", { exact: true })).toBeVisible();

    const saved = await tickets(id);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      reported_by: "U-07",
      severity: "Critical",
      status: "Reported",
      description,
    });
    expect(await equipmentRow(id)).toEqual({ status: "Out of Service", version: 2 });
    const ev = await events([id, saved[0].ticket_id]);
    expect(ev.map((e) => e.action).sort()).toEqual(["equipment.status_change", "fault.report"]);
    // activity_log.at is the transaction timestamp: equal means one transaction.
    expect(ev[0].at).toBe(ev[1].at);
  });
});
