// LAB-3: See equipment availability for a day. Fixed clock 2026-03-02T08:00:00Z via X-Test-Now.
import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const U02_EMAIL = "omar.khan@labbench.test"; // seed profiles U-02, Researcher, G-BIO
const U04_EMAIL = "marcus.odum@labbench.test"; // seed profiles U-04, Lab Manager
const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";

async function signIn(page: Page, context: BrowserContext, email: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
  // Fixed clock for every later same-origin request (page and API). Set after sign-in so the
  // header does not reach the cross-origin auth host.
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
}

async function openDay(page: Page, equipmentId: string, date: string) {
  await page.goto(`/equipment/${equipmentId}/availability`);
  const picker = page.getByLabel("Date (UTC)");
  await expect(picker).toBeVisible();
  await picker.fill(date);
  await expect(page.getByRole("list", { name: `Slots on ${date}, all times UTC` })).toBeVisible();
}

const slotList = (page: Page, date: string) =>
  page.getByRole("list", { name: `Slots on ${date}, all times UTC` });

test.beforeEach(async () => {
  test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
});

test.describe("AC-009 slot grid for a day", () => {
  test("[TC-009][AC-009] E-101 on 2026-03-03 shows 24 slots, 6 booked and 18 free, labelled UTC", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    await openDay(page, "E-101", "2026-03-03");
    const slots = slotList(page, "2026-03-03").getByRole("listitem");
    await expect(slots).toHaveCount(24);
    await expect(slots.first()).toHaveAttribute("aria-label", "08:00 to 08:30, free");
    await expect(slots.last()).toHaveAttribute("aria-label", "19:30 to 20:00, free");
    await expect(slots.first()).toContainText("08:00 to 08:30 UTC");
    await expect(slots.first()).toContainText("Free");
    await expect(slots.filter({ hasText: "Booked by" })).toHaveCount(6);
    await expect(slots.filter({ hasText: "Free" })).toHaveCount(18);
    await expect(page.getByText("All times are UTC.")).toBeVisible();
    await expect(page.getByLabel("Date (UTC)")).toHaveValue("2026-03-03");
  });
});

test.describe("AC-010 booker identity masking", () => {
  test("[TC-010][AC-010] U-02 sees group code for others, You for own booking, and no other user's name", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    await openDay(page, "E-101", "2026-03-03");
    const list = slotList(page, "2026-03-03");

    // BK-1001 (U-01, G-BIO) 10:00-12:00 -> four slots, group code only
    for (const name of [
      "10:00 to 10:30, booked by group G-BIO",
      "10:30 to 11:00, booked by group G-BIO",
      "11:00 to 11:30, booked by group G-BIO",
      "11:30 to 12:00, booked by group G-BIO",
    ]) {
      const slot = list.getByRole("listitem", { name, exact: true });
      await expect(slot).toHaveCount(1);
      await expect(slot).toContainText("Booked by group G-BIO");
    }
    // BK-1002 (U-02) 14:00-15:00 -> two slots, "You"
    for (const name of ["14:00 to 14:30, booked by You", "14:30 to 15:00, booked by You"]) {
      const slot = list.getByRole("listitem", { name, exact: true });
      await expect(slot).toHaveCount(1);
      await expect(slot).toContainText("Booked by You");
    }
    await expect(list.getByRole("listitem", { name: /booked by You/ })).toHaveCount(2);
    await expect(list.getByRole("listitem", { name: /booked by group G-BIO/ })).toHaveCount(4);

    // No other user's name or id anywhere in the page
    const body = page.locator("body");
    await expect(body).not.toContainText("Rina Shah");
    await expect(body).not.toContainText("Marcus Odum");
    await expect(body).not.toContainText("U-01");
    await expect(body).not.toContainText("rina.shah@labbench.test");
    const html = await page.content();
    expect(html).not.toContain("Rina Shah");
    expect(html).not.toContain("U-01");
  });

  test("[TC-010][AC-010] Lab Manager U-04 sees booker names with the group code", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U04_EMAIL);
    await openDay(page, "E-101", "2026-03-03");
    const list = slotList(page, "2026-03-03");
    const first = list.getByRole("listitem", {
      name: /^10:00 to 10:30, booked by .*Rina Shah.*G-BIO/,
    });
    await expect(first).toHaveCount(1);
    await expect(first).toContainText("Rina Shah");
    await expect(
      list.getByRole("listitem", { name: /^14:00 to 14:30, booked by .*Omar Khan.*G-BIO/ }),
    ).toHaveCount(1);
    await expect(list.getByRole("listitem", { name: /Rina Shah/ })).toHaveCount(4);
    await expect(list.getByRole("listitem", { name: /Omar Khan/ })).toHaveCount(2);
  });

  test("[TC-010][AC-010] Lab Manager slot label does not call a person's name a group", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U04_EMAIL);
    await openDay(page, "E-101", "2026-03-03");
    const slot = slotList(page, "2026-03-03").getByRole("listitem", { name: /^10:00 to 10:30/ });
    await expect(slot).toHaveAttribute("aria-label", "10:00 to 10:30, booked by Rina Shah (G-BIO)");
    await expect(slot).toContainText("Booked by Rina Shah (G-BIO)");
  });
});

test.describe("AC-011 Out of Service equipment", () => {
  test("[TC-011][AC-011] E-302 shows the red banner with its text and no slot is interactive", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    await openDay(page, "E-302", "2026-03-03");
    const banner = page.getByRole("alert").filter({ hasText: "Out of Service" });
    await expect(banner).toBeVisible();
    await expect(banner.getByText("Out of Service", { exact: true })).toBeVisible();
    await expect(banner).toContainText(
      "- this instrument cannot be booked right now. EQUIPMENT_OUT_OF_SERVICE",
    );
    await expect(banner).toHaveCSS("background-color", "rgb(180, 35, 24)");

    const slots = slotList(page, "2026-03-03").getByRole("listitem");
    await expect(slots).toHaveCount(24);
    await expect(slots.first()).toHaveAttribute(
      "aria-label",
      "08:00 to 08:30, unavailable, EQUIPMENT_OUT_OF_SERVICE",
    );
    await expect(slots.first()).toContainText("Unavailable");
    await expect(slots.filter({ hasText: "Unavailable" })).toHaveCount(24);
    await expect(slots.filter({ hasText: "Free" })).toHaveCount(0);
    // nothing selectable: no buttons, links, checkboxes or tab stops inside the grid
    const grid = slotList(page, "2026-03-03");
    await expect(grid.getByRole("button")).toHaveCount(0);
    await expect(grid.getByRole("link")).toHaveCount(0);
    await expect(grid.locator("[tabindex], button, a, input")).toHaveCount(0);
  });

  test("[TC-011][AC-011] a fully past date shows no Out of Service banner", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    await openDay(page, "E-302", "2026-02-27");
    const slots = slotList(page, "2026-02-27").getByRole("listitem");
    await expect(slots).toHaveCount(24);
    await expect(slots.first()).toHaveAttribute("aria-label", "08:00 to 08:30, past");
    await expect(slots.filter({ hasText: "Past" })).toHaveCount(24);
    await expect(page.getByText("Out of Service")).toHaveCount(0);
    // Next's route announcer is an empty role=alert; only alerts with text count
    await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  });
});

test.describe("NFR-011 accessibility", () => {
  test("[TC-011][AC-011] slot status is text plus icon, legend lists all four states", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    await openDay(page, "E-101", "2026-03-03");
    const legend = page.getByRole("list", { name: "Legend" });
    for (const label of ["Free", "Booked", "Past", "Unavailable"]) {
      await expect(legend).toContainText(label);
    }
    const booked = slotList(page, "2026-03-03").getByRole("listitem", {
      name: "10:00 to 10:30, booked by group G-BIO",
      exact: true,
    });
    await expect(booked).toContainText("\u25CF");
    await expect(booked).toContainText("Booked by group G-BIO");
    const free = slotList(page, "2026-03-03").getByRole("listitem", {
      name: "08:00 to 08:30, free",
      exact: true,
    });
    await expect(free).toContainText("\u2713");
    await expect(free).toContainText("Free");
  });

  test("[TC-009][AC-009] date picker is reachable by keyboard and changes the day", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    await page.goto("/equipment/E-101/availability");
    const picker = page.getByLabel("Date (UTC)");
    await expect(picker).toBeVisible();
    await expect(picker).toHaveValue("2026-03-02");
    let reached = false;
    for (let i = 0; i < 15 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await picker.evaluate((el) => el === document.activeElement);
    }
    expect(reached).toBe(true);
    await expect(picker).toBeFocused();
    // Keyboard entry only: type mm dd yyyy into the focused date segments
    await page.keyboard.type("03032026");
    await expect(picker).toHaveValue("2026-03-03");
    await expect(slotList(page, "2026-03-03").getByRole("listitem")).toHaveCount(24);
  });

  test("[TC-009][AC-009] axe scan of the availability page", async ({ page, context }) => {
    let AxeBuilder: typeof import("@axe-core/playwright").default;
    try {
      AxeBuilder = (await import("@axe-core/playwright")).default;
    } catch {
      test.skip(true, "@axe-core/playwright not installed");
      return;
    }
    await signIn(page, context, U02_EMAIL);
    await openDay(page, "E-101", "2026-03-03");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});

test.describe("Navigation from the equipment list", () => {
  test("[TC-009][AC-009] equipment list item links to its availability page", async ({
    page,
    context,
  }) => {
    await signIn(page, context, U02_EMAIL);
    const item = page
      .getByRole("list", { name: "Equipment list" })
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "Confocal Microscope", exact: true }) });
    const link = item.getByRole("link").first();
    await expect(link).toHaveAttribute("href", "/equipment/E-101/availability");
    await link.click();
    await expect(page).toHaveURL(/\/equipment\/E-101\/availability$/);
    await expect(
      page.getByRole("heading", { name: "Confocal Microscope", level: 1 }),
    ).toBeVisible();
  });
});
