// LAB-5: Book equipment. AC-027 (E2E). Fixed clock 2026-03-02T08:00:00Z via X-Test-Now.
// Own rows only: users U-US005-51/52, groups G-US005-51/52, ledger L-US005-51/52. Profiles/auth users are reused; other rows reset before and after.
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";
const DAY = "2026-03-10"; // Tuesday inside the 14-day window, UTC
const EQUIPMENT = "E-102"; // Fluorescence Microscope, 3 credits per slot, no cert needed

const RICH = {
  userId: "U-US005-51",
  authEmail: "e2e-us005-51@labbench.test",
  name: "Test Rich US005",
  groupId: "G-US005-51",
  entryId: "L-US005-51",
  balance: 100,
};
const POOR = {
  userId: "U-US005-52",
  authEmail: "e2e-us005-52@labbench.test",
  name: "Test Poor US005",
  groupId: "G-US005-52",
  entryId: "L-US005-52",
  balance: 5,
};
const ACTORS = [RICH, POOR];

function service() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
}

// service_role cannot DELETE profiles, so the profile, its auth user and the group survive
// between runs and are reused. Everything the tests change (bookings, ledger, activity,
// certifications) is deleted and the ledger is re-seeded with the starting balance.
async function cleanup() {
  const db = service();
  for (const a of ACTORS) {
    const { data: bks } = await db.from("bookings").select("booking_id").eq("user_id", a.userId);
    const ids = (bks ?? []).map((b) => b.booking_id as string);
    if (ids.length) await db.from("activity_log").delete().in("entity_id", ids);
    await db.from("activity_log").delete().eq("actor_id", a.userId);
    await db.from("credit_ledger").delete().eq("group_id", a.groupId);
    await db.from("bookings").delete().eq("user_id", a.userId);
    await db.from("certifications").delete().eq("user_id", a.userId);
  }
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

async function seedActors() {
  const db = service();
  for (const a of ACTORS) {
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
      const { error: uErr } = await db.auth.admin.updateUserById(authId, {
        email: a.authEmail,
        password: PASSWORD!,
        email_confirm: true,
      });
      if (uErr) throw new Error(`auth user update: ${uErr.message}`);
    } else {
      const { data: created, error: uErr } = await db.auth.admin.createUser({
        email: a.authEmail,
        password: PASSWORD!,
        email_confirm: true,
      });
      if (uErr || !created.user) throw new Error(`auth user: ${uErr?.message}`);
      authId = created.user.id;
    }
    if (!prof) {
      const { error: pErr } = await db.from("profiles").insert({
        user_id: a.userId,
        auth_user_id: authId,
        email: a.authEmail,
        display_name: a.name,
        role: "Researcher",
        group_id: a.groupId,
      });
      if (pErr) throw new Error(`profile insert: ${pErr.message}`);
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
  }
}

async function signIn(page: Page, context: BrowserContext, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

async function pickTen(page: Page) {
  await page.goto(`/equipment/${EQUIPMENT}/availability`);
  const picker = page.getByLabel("Date (UTC)");
  await expect(picker).toBeVisible();
  await picker.fill(DAY);
  await expect(page.getByRole("list", { name: `Slots on ${DAY}, all times UTC` })).toBeVisible();
  await page.getByRole("button", { name: "Select 10:00 to 10:30 UTC" }).click();
  await page.getByRole("button", { name: "Select 10:30 to 11:00 UTC" }).click();
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  if (!PASSWORD) return;
  await cleanup(); // clear leftovers of an earlier aborted run (own rows only)
  await seedActors();
});

test.afterAll(async () => {
  if (!PASSWORD) return;
  await cleanup();
});

test.beforeEach(async () => {
  test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
});

test.describe("AC-027 booking from the grid", () => {
  test("[TC-027][AC-027] picking 10:00-11:00 shows a live quote and Balance after, Book is enabled", async ({
    page,
    context,
  }) => {
    await signIn(page, context, RICH.authEmail);
    await pickTen(page);
    const panel = page.getByRole("complementary", { name: "Booking panel" });
    await expect(panel).toContainText(
      "Fluorescence Microscope, 2026-03-10 10:00 UTC to 2026-03-10 11:00 UTC (2 slots)",
    );
    const quote = panel
      .getByRole("list", { name: "Quote" })
      .or(panel.locator("dl[aria-label='Quote']"));
    await expect(quote).toBeVisible();
    // 2 slots x 3 credits x 1.5 peak = 9
    await expect(quote.locator("dt").nth(0)).toHaveText("Credits");
    await expect(quote.locator("dd").nth(0)).toHaveText("9");
    await expect(quote.locator("dt").nth(1)).toHaveText("Balance now");
    await expect(quote.locator("dd").nth(1)).toHaveText("100");
    await expect(quote.locator("dt").nth(2)).toHaveText("Balance after");
    await expect(quote.locator("dd").nth(2)).toHaveText("91");
    await expect(page.getByRole("button", { name: "Book Fluorescence Microscope" })).toBeEnabled();
    await expect(panel.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  });

  test("[TC-027][AC-027] Book is disabled when the balance would go negative", async ({
    page,
    context,
  }) => {
    await signIn(page, context, POOR.authEmail);
    await pickTen(page);
    const panel = page.getByRole("complementary", { name: "Booking panel" });
    const quote = panel.locator("dl[aria-label='Quote']");
    await expect(quote).toBeVisible();
    await expect(quote.locator("dd").nth(0)).toHaveText("9");
    await expect(quote.locator("dd").nth(1)).toHaveText("5");
    await expect(quote.locator("dd").nth(2)).toHaveText("-4");
    await expect(
      panel.getByRole("alert").filter({
        hasText:
          "Not enough credits: this booking costs 9 and your balance is 5. Book is disabled.",
      }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Book Fluorescence Microscope" })).toBeDisabled();
  });

  test("[TC-027][AC-027] on success the toast Booking confirmed appears and the booking is listed in My bookings", async ({
    page,
    context,
  }) => {
    await signIn(page, context, RICH.authEmail);
    await pickTen(page);
    await page.getByRole("button", { name: "Book Fluorescence Microscope" }).click();
    const toast = page.getByRole("status").filter({ hasText: "Booking confirmed" });
    await expect(toast).toBeVisible();
    await expect(toast).toHaveText("Booking confirmed");

    // saved data: one Confirmed booking for this user, one Debit of -9 in March
    const db = service();
    const { data: rows } = await db
      .from("bookings")
      .select("booking_id, equipment_id, start_at, end_at, status, credits")
      .eq("user_id", RICH.userId);
    expect(rows).toHaveLength(1);
    const saved = rows![0];
    expect(saved.equipment_id).toBe(EQUIPMENT);
    expect(new Date(saved.start_at as string).toISOString()).toBe("2026-03-10T10:00:00.000Z");
    expect(new Date(saved.end_at as string).toISOString()).toBe("2026-03-10T11:00:00.000Z");
    expect(saved.status).toBe("Confirmed");
    expect(saved.credits).toBe(9);
    const { data: debits } = await db
      .from("credit_ledger")
      .select("entry_type, amount, period, booking_id")
      .eq("group_id", RICH.groupId)
      .eq("entry_type", "Debit");
    expect(debits).toEqual([
      { entry_type: "Debit", amount: -9, period: "2026-03", booking_id: saved.booking_id },
    ]);

    // My bookings lists it
    await page.goto("/bookings");
    await expect(page.getByRole("heading", { name: "My bookings", level: 1 })).toBeVisible();
    const row = page.locator(`tr[data-booking-id="${saved.booking_id}"]`);
    await expect(row).toBeVisible();
    const cells = row.locator("td");
    await expect(cells.nth(0)).toHaveText("Fluorescence Microscope (E-102)");
    await expect(cells.nth(1)).toHaveText("2026-03-10 10:00 UTC");
    await expect(cells.nth(2)).toHaveText("2026-03-10 11:00 UTC");
    await expect(cells.nth(3)).toHaveText("9");
    await expect(cells.nth(4)).toHaveText("Status: Confirmed");
  });
});
