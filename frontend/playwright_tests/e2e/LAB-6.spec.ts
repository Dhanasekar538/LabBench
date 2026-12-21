// LAB-6: Cancel a booking and get a refund. AC-034 (E2E). Fixed clock 2026-03-02T08:00:00Z via X-Test-Now.
// Own rows only: user U-US006-51, group G-US006-51, ledger L-US006-51, bookings BK-US006-51..53.
// BK-US006-01..09 belong to the API tier (frontend/tests/api/cancel.api.test.ts) and are never touched here.
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";

const ACTOR = {
  userId: "U-US006-51",
  authEmail: "e2e-us006-51@labbench.test",
  name: "Test Canceller US006",
  groupId: "G-US006-51",
  entryId: "L-US006-51",
  balance: 100,
};

const FULL = "BK-US006-51"; // 26 h away, cost 36 -> full refund
const HALF = "BK-US006-52"; // 12 h away, cost 6 -> refund 3
const STALE = "BK-US006-53"; // version bumped behind the page's back -> 412
const BOOKINGS = [
  { id: FULL, start: "2026-03-03T10:00:00Z", end: "2026-03-03T11:00:00Z", credits: 36 },
  // 12 h away (E-102 18:00 is taken by seed BK-1004, which is read-only)
  { id: HALF, start: "2026-03-02T20:00:00Z", end: "2026-03-02T21:00:00Z", credits: 6 },
  { id: STALE, start: "2026-03-05T10:00:00Z", end: "2026-03-05T11:00:00Z", credits: 9 },
];

function service() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function cleanup() {
  const db = service();
  // old rows this spec once left under the API tier's id range: remove by id AND own user_id only
  const legacy = ["BK-US006-01", "BK-US006-02", "BK-US006-03"];
  await db.from("activity_log").delete().in("entity_id", legacy).eq("actor_id", ACTOR.userId);
  await db.from("credit_ledger").delete().in("booking_id", legacy).eq("group_id", ACTOR.groupId);
  await db.from("bookings").delete().in("booking_id", legacy).eq("user_id", ACTOR.userId);
  const { data: bks } = await db.from("bookings").select("booking_id").eq("user_id", ACTOR.userId);
  const ids = (bks ?? []).map((b) => b.booking_id as string);
  if (ids.length) await db.from("activity_log").delete().in("entity_id", ids);
  await db.from("activity_log").delete().eq("actor_id", ACTOR.userId);
  await db.from("credit_ledger").delete().eq("group_id", ACTOR.groupId);
  await db.from("bookings").delete().eq("user_id", ACTOR.userId);
}

async function findAuthUserId(db: ReturnType<typeof service>, email: string) {
  for (let page = 1; page < 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const hit = data.users.find((u) => u.email === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return undefined;
  }
  return undefined;
}

async function seed() {
  const db = service();
  const a = ACTOR;
  const { error: gErr } = await db
    .from("lab_groups")
    .upsert({ group_id: a.groupId, name: `${a.name} group`, monthly_credits: a.balance });
  if (gErr) throw new Error(`group upsert: ${gErr.message}`);
  const { data: prof } = await db
    .from("profiles")
    .select("auth_user_id")
    .eq("user_id", a.userId)
    .maybeSingle();
  let authId =
    (prof?.auth_user_id as string | undefined) ?? (await findAuthUserId(db, a.authEmail));
  if (authId) {
    const { error } = await db.auth.admin.updateUserById(authId, {
      email: a.authEmail,
      password: PASSWORD!,
      email_confirm: true,
    });
    if (error) throw new Error(`auth user update: ${error.message}`);
  } else {
    const { data: created, error } = await db.auth.admin.createUser({
      email: a.authEmail,
      password: PASSWORD!,
      email_confirm: true,
    });
    if (error || !created.user) throw new Error(`auth user: ${error?.message}`);
    authId = created.user.id;
  }
  if (!prof) {
    const { error } = await db.from("profiles").insert({
      user_id: a.userId,
      auth_user_id: authId,
      email: a.authEmail,
      display_name: a.name,
      role: "Researcher",
      group_id: a.groupId,
    });
    if (error) throw new Error(`profile insert: ${error.message}`);
  }
  const { error: lErr } = await db.from("credit_ledger").insert({
    entry_id: a.entryId,
    group_id: a.groupId,
    period: "2026-03",
    entry_type: "Allocation",
    amount: a.balance,
    created_at: "2026-03-01T00:00:00Z",
  });
  if (lErr) throw new Error(`ledger insert: ${lErr.message}`);
  for (const b of BOOKINGS) {
    const { error } = await db.from("bookings").insert({
      booking_id: b.id,
      equipment_id: "E-102",
      user_id: a.userId,
      group_id: a.groupId,
      start_at: b.start,
      end_at: b.end,
      status: "Confirmed",
      credits: b.credits,
    });
    if (error) throw new Error(`booking insert ${b.id}: ${error.message}`);
  }
}

async function signIn(page: Page, context: BrowserContext) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(ACTOR.authEmail);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  if (!PASSWORD) return;
  await cleanup();
  await seed();
});

test.afterAll(async () => {
  if (!PASSWORD) return;
  await cleanup();
});

test.beforeEach(async () => {
  test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
});

test.describe("AC-034 cancel from My bookings", () => {
  test("[TC-034][AC-034] Cancel on a booking 26 h away says 'You will get 36 credits back' and confirming shows Cancelled without reload", async ({
    page,
    context,
  }) => {
    await signIn(page, context);
    await page.goto("/bookings");
    const row = page.locator(`tr[data-booking-id="${FULL}"]`);
    await expect(row).toBeVisible();
    await expect(row.locator("td").nth(4)).toContainText("Status: Confirmed");

    // a marker on window proves no full page reload happens
    await page.evaluate(() => {
      (window as unknown as { __noReload: boolean }).__noReload = true;
    });

    await row.getByRole("button", { name: `Cancel booking ${FULL}` }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel booking" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("You will get 36 credits back", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm cancel" }).click();

    await expect(dialog).toHaveCount(0);
    await expect(row.locator("td").nth(4)).toHaveText("Status: Cancelled");
    await expect(row.getByRole("button", { name: `Cancel booking ${FULL}` })).toHaveCount(0);
    expect(
      await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
    ).toBe(true);

    // saved data
    const db = service();
    const { data: bk } = await db
      .from("bookings")
      .select("status, version")
      .eq("booking_id", FULL)
      .single();
    expect(bk).toEqual({ status: "Cancelled", version: 2 });
    const { data: refunds } = await db
      .from("credit_ledger")
      .select("entry_type, amount, period, booking_id")
      .eq("group_id", ACTOR.groupId)
      .eq("entry_type", "Refund");
    expect(refunds).toEqual([
      { entry_type: "Refund", amount: 36, period: "2026-03", booking_id: FULL },
    ]);
  });

  test("[TC-034][AC-034] Cancel on a booking 12 h away says the 50% amount 'You will get 3 credits back'", async ({
    page,
    context,
  }) => {
    await signIn(page, context);
    await page.goto("/bookings");
    const row = page.locator(`tr[data-booking-id="${HALF}"]`);
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `Cancel booking ${HALF}` }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel booking" });
    await expect(dialog.getByText("You will get 3 credits back", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Confirm cancel" }).click();
    await expect(row.locator("td").nth(4)).toHaveText("Status: Cancelled");

    const { data: refunds } = await service()
      .from("credit_ledger")
      .select("amount")
      .eq("group_id", ACTOR.groupId)
      .eq("booking_id", HALF)
      .eq("entry_type", "Refund");
    expect(refunds).toEqual([{ amount: 3 }]);
  });

  test("[TC-034][AC-034] Keep booking closes the dialog and leaves the booking Confirmed", async ({
    page,
    context,
  }) => {
    await signIn(page, context);
    await page.goto("/bookings");
    const row = page.locator(`tr[data-booking-id="${STALE}"]`);
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `Cancel booking ${STALE}` }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel booking" });
    await expect(dialog.getByText("You will get 9 credits back", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Keep booking" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(row.locator("td").nth(4)).toContainText("Status: Confirmed");
  });

  test("[TC-034][AC-034] a stale version shows a role=alert message and reloads the list", async ({
    page,
    context,
  }) => {
    await signIn(page, context);
    await page.goto("/bookings");
    const row = page.locator(`tr[data-booking-id="${STALE}"]`);
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: `Cancel booking ${STALE}` }).click();
    const dialog = page.getByRole("dialog", { name: "Cancel booking" });
    await expect(dialog).toBeVisible();

    // someone else changes the booking after the page loaded
    const { error } = await service()
      .from("bookings")
      .update({ version: 7 })
      .eq("booking_id", STALE);
    expect(error).toBeNull();

    await dialog.getByRole("button", { name: "Confirm cancel" }).click();
    await expect(
      page.getByRole("alert").filter({
        hasText: "This booking was changed by someone else. The list has been reloaded.",
      }),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    // the list was refetched: the row is still Confirmed and its Cancel button works with version 7
    await expect(row.locator("td").nth(4)).toContainText("Status: Confirmed");
    const { data: bk } = await service()
      .from("bookings")
      .select("status, version")
      .eq("booking_id", STALE)
      .single();
    expect(bk).toEqual({ status: "Confirmed", version: 7 });
  });
});
