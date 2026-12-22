// LAB-11: Review utilization and activity. AC-053 (/reports), AC-054 (/activity).
// Bound HTML: docs/LAB-11/mockup.html
// Own rows only: equipment E-US011-40, booking BK-US011-40 (2031-05-06, a date no one else uses) and
// activity_log rows for BK-US011-60..84, all deleted again. The seed E-101 row is only read.
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";

const MARCUS = "marcus.odum@labbench.test"; // Lab Manager
const IVAN = "ivan.petrov@labbench.test"; // Auditor
const HANA = "hana.ito@labbench.test"; // Researcher

const RIG = "E-US011-40";
const RIG_NAME = "US011 browser rig 40";
const BOOKING = "BK-US011-40";
const DAY = "2031-05-06";

// 25 events: more than one page. Later than real rows, so they are near the top of the feed.
const EVENTS = Array.from({ length: 25 }, (_, i) => {
  const n = 60 + i;
  return {
    at: `2027-06-01T10:${String(i).padStart(2, "0")}:00.000Z`,
    actor_id: i === 24 ? null : "U-04",
    actor_role: i === 24 ? null : "Lab Manager",
    action: "booking.cancel",
    entity_type: "booking",
    entity_id: `BK-US011-${n}`,
    request_id: `req-US011-e2e-${n}`,
  };
});

function service() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

async function cleanup() {
  const db = service();
  const steps = [
    await db
      .from("activity_log")
      .delete()
      .in(
        "entity_id",
        EVENTS.map((e) => e.entity_id),
      ),
    await db.from("bookings").delete().eq("booking_id", BOOKING),
    await db.from("equipment").delete().eq("equipment_id", RIG),
  ];
  for (const s of steps) if (s.error) throw new Error(`cleanup: ${s.error.message}`);
}

async function signIn(page: Page, context: BrowserContext, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

async function runReport(page: Page, from: string, to: string) {
  await page.getByLabel("From (UTC date)").fill(from);
  await page.getByLabel("To (UTC date)").fill(to);
  await page.getByRole("button", { name: "Run report", exact: true }).click();
}

const reportRow = (page: Page, id: string) =>
  page.getByRole("row").filter({ has: page.getByRole("cell", { name: id, exact: true }) });

const chartValues = (page: Page) =>
  page.getByRole("heading", { name: "Chart values" }).locator("xpath=following-sibling::ul[1]/li");

/** Width of a bar's fill as a share of its track, in the horizontal chart. */
async function barShare(page: Page, label: string) {
  const fill = page.locator("#chart > div").filter({ hasText: label }).locator("div > div");
  return fill.evaluate(
    (el) =>
      el.getBoundingClientRect().width /
      (el.parentElement as HTMLElement).getBoundingClientRect().width,
  );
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

test.describe("AC-053 utilization report page", () => {
  // One worker runs this block in order, so the own rows are created once.
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    if (!PASSWORD) return;
    const db = service();
    await db.from("bookings").delete().eq("booking_id", BOOKING);
    await db.from("equipment").delete().eq("equipment_id", RIG);
    const e = await db.from("equipment").insert({
      equipment_id: RIG,
      name: RIG_NAME,
      category: "Fabrication",
      location: "Test bay",
      credits_per_slot: 7,
      requires_cert: false,
      status: "Available",
    });
    expect(e.error).toBeNull();
    const b = await db.from("bookings").insert({
      booking_id: BOOKING,
      equipment_id: RIG,
      user_id: "U-01",
      group_id: "G-BIO",
      start_at: `${DAY}T09:00:00Z`,
      end_at: `${DAY}T12:00:00Z`,
      status: "Confirmed",
      credits: 42,
    });
    expect(b.error).toBeNull();
  });

  test("[TC-053][AC-053] a manager sets a date range, presses 'Run report' and gets a table, a horizontal bar chart, its text values and 'Download CSV'", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MARCUS);
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Utilization report");
    await expect(page.getByText("Choose a date range and press 'Run report'.")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);

    await runReport(page, DAY, DAY);

    const table = page.getByRole("table", {
      name: `Utilization by equipment, ${DAY} to ${DAY} (UTC)`,
    });
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText([
      "Equipment id",
      "Name",
      "Bookings",
      "Booked minutes",
      "Credits spent",
      "Utilization %",
    ]);
    await expect(reportRow(page, RIG).getByRole("cell")).toHaveText([
      RIG,
      RIG_NAME,
      "1",
      "180",
      "42",
      "25.0",
    ]);
    await expect(
      page.getByRole("heading", { name: "Utilization percent per equipment" }),
    ).toBeVisible();

    // The text alternative lists one value per equipment row of the table.
    const rows = await table.locator("tbody tr").all();
    const expected: string[] = [];
    for (const row of rows) {
      const cells = await row.getByRole("cell").allTextContents();
      expected.push(`${cells[1]} (${cells[0]}): ${cells[5]}%`);
    }
    expect(expected).toContain(`${RIG_NAME} (${RIG}): 25.0%`);
    await expect(chartValues(page)).toHaveText(expected);

    // Horizontal bars: 25 percent of the track for the used rig, none for an unused one.
    expect(await barShare(page, `(${RIG})`)).toBeCloseTo(0.25, 1);
    expect(await barShare(page, "(E-101)")).toBe(0);

    await expect(page.getByRole("link", { name: "Download CSV", exact: true })).toBeVisible();
  });

  test("[TC-053][AC-053] 'Download CSV' saves a CSV with a header row and the rows of the chosen range", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MARCUS);
    await page.goto("/reports");
    await runReport(page, DAY, "2031-05-07");
    await expect(reportRow(page, RIG).getByRole("cell").nth(5)).toHaveText("12.5");

    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download CSV", exact: true }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
    const lines = (await readFile(await download.path(), "utf8")).split(/\r?\n/);
    expect(lines[0]).toBe("key,name,bookingCount,bookedMinutes,creditsSpent,utilizationPct");
    expect(lines).toContain(`${RIG},${RIG_NAME},1,180,42,12.5`);
  });

  test("[TC-053][AC-053] the auditor runs the report for 2026-03-03 and sees the seed values for E-101", async ({
    page,
    context,
  }) => {
    await signIn(page, context, IVAN);
    await page.getByRole("link", { name: "Reports", exact: true }).click();
    await runReport(page, "2026-03-03", "2026-03-03");

    const cells = reportRow(page, "E-101").getByRole("cell");
    await expect(cells.nth(2)).toHaveText("2");
    await expect(cells.nth(3)).toHaveText("180");
    await expect(cells.nth(4)).toHaveText("54");
    await expect(cells.nth(5)).toHaveText("25.0");
    await expect(chartValues(page).filter({ hasText: "(E-101)" })).toHaveText(/: 25\.0%$/);
    await expect(page.getByRole("link", { name: "Download CSV", exact: true })).toBeVisible();
  });

  test("[TC-053][AC-053] [HTML-REPORTS] a range with From after To shows the validation alert and no results", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MARCUS);
    await page.goto("/reports");
    await runReport(page, "2026-03-04", "2026-03-03");
    const alert = page.getByRole("alert").filter({ hasText: "VALIDATION_ERROR" });
    await expect(alert).toContainText(
      "The date range is not valid. Check From and To: From must not be after To, and the range can be at most 92 days.",
    );
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Download CSV" })).toHaveCount(0);
  });

  test("[TC-053][AC-053] [HTML-REPORTS] a researcher has no Reports or Activity link and /reports shows the refusal with no data", async ({
    page,
    context,
  }) => {
    await signIn(page, context, HANA);
    await expect(page.getByRole("link", { name: "My bookings" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Reports", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Activity", exact: true })).toHaveCount(0);

    await page.goto("/reports");
    const alert = page.getByRole("alert").filter({ hasText: "FORBIDDEN_ROLE" });
    await expect(alert).toContainText("Your role is not allowed to do this");
    await expect(page.getByRole("button", { name: "Run report" })).toHaveCount(0);
    await expect(page.getByRole("table")).toHaveCount(0);
  });
});

test.describe("AC-054 activity page", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    if (!PASSWORD) return;
    const db = service();
    await db
      .from("activity_log")
      .delete()
      .in(
        "entity_id",
        EVENTS.map((e) => e.entity_id),
      );
    const { error } = await db.from("activity_log").insert(EVENTS);
    expect(error).toBeNull();
  });

  for (const [role, email] of [
    ["manager", MARCUS],
    ["auditor", IVAN],
  ] as const) {
    test(`[TC-054][AC-054] the ${role} sees events newest first, 20 per page, and 'Load more' appends the next page`, async ({
      page,
      context,
    }) => {
      await signIn(page, context, email);
      await page.getByRole("link", { name: "Activity", exact: true }).click();
      await expect(page).toHaveURL(/\/activity$/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Activity");

      const table = page.getByRole("table", { name: "Changes in the lab, newest first" });
      await expect(table.getByRole("columnheader")).toHaveText([
        "Time (UTC)",
        "Actor role",
        "Action",
        "Entity",
        "Request id",
      ]);
      const rows = table.locator("tbody tr");
      await expect(rows).toHaveCount(20);
      await expect(page.getByRole("status").filter({ hasText: "events shown" })).toHaveText(
        "20 events shown",
      );

      // 25 own events cannot fit one page. Other suites may add newer ones, so page until found.
      const own = rows.filter({ hasText: "req-US011-e2e-" });
      const more = page.getByRole("button", { name: "Load more", exact: true });
      let shown = 20;
      for (let i = 0; i < 6 && (await own.count()) < EVENTS.length; i += 1) {
        await more.click();
        await expect.poll(() => rows.count()).toBeGreaterThan(shown);
        expect((await rows.count()) - shown).toBeLessThanOrEqual(20);
        shown = await rows.count();
      }
      await expect(own).toHaveCount(EVENTS.length);
      await expect(own.locator("td:last-child")).toHaveText(
        EVENTS.map((e) => e.request_id).reverse(),
      );

      await expect(own.filter({ hasText: "req-US011-e2e-83" }).getByRole("cell")).toHaveText([
        "2027-06-01 10:23 UTC",
        "Lab Manager",
        "booking.cancel",
        "booking BK-US011-83",
        "req-US011-e2e-83",
      ]);
      await expect(own.first().getByRole("cell").nth(1)).toHaveText("System");
      // No user id of the actor is shown.
      await expect(own.filter({ hasText: "U-04" })).toHaveCount(0);
    });
  }

  test("[TC-054][AC-054] [HTML-ACTIVITY] on the last page 'Load more' is gone and the page says there are no more events", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MARCUS);
    // The shared log has no predictable end, so the two pages are stubbed.
    await page.route("**/api/activity**", (route) => {
      const second = new URL(route.request().url()).searchParams.get("cursor") === "next";
      const events = Array.from({ length: second ? 6 : 20 }, (_, i) => ({
        id: `${second ? "b" : "a"}${i}`,
        at: "2026-03-02T08:00:00.000Z",
        actorRole: "Researcher",
        action: "booking.create",
        entityType: "booking",
        entityId: `BK-stub-${i}`,
        requestId: `req-stub-${i}`,
      }));
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: { events, nextCursor: second ? null : "next" },
          meta: { requestId: "stub" },
        }),
      });
    });
    await page.goto("/activity");
    await page.getByRole("button", { name: "Load more", exact: true }).click();
    await expect(page.getByRole("table").locator("tbody tr")).toHaveCount(26);
    await expect(page.getByRole("status").filter({ hasText: "events shown" })).toHaveText(
      "26 events shown. No more events.",
    );
    await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
  });

  test("[TC-054][AC-054] [HTML-ACTIVITY] a researcher who types /activity sees the refusal and no events", async ({
    page,
    context,
  }) => {
    await signIn(page, context, HANA);
    await page.goto("/activity");
    const alert = page.getByRole("alert").filter({ hasText: "FORBIDDEN_ROLE" });
    await expect(alert).toContainText("Your role is not allowed to do this");
    await expect(page.getByRole("table")).toHaveCount(0);
  });
});
