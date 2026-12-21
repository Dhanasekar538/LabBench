// LAB-7: See group credit balance and ledger. AC-038 (E2E). Fixed clock 2026-03-02T08:00:00Z via X-Test-Now.
// Read only: uses shared seed rows (manager U-04, group G-CHEM ledger L-02, L-08..L-11 in 2026-03; L-04, L-12 in 2026-02).
import { test, expect, type Page, type BrowserContext } from "@playwright/test";

const PASSWORD = process.env.SEED_USER_PASSWORD;
const NOW = "2026-03-02T08:00:00Z";
const MANAGER_EMAIL = "marcus.odum@labbench.test"; // seed profiles U-04, Lab Manager

async function signIn(page: Page, context: BrowserContext, email: string) {
  await context.setExtraHTTPHeaders({ "X-Test-Now": NOW });
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
}

async function openCredits(page: Page) {
  await page.getByRole("link", { name: "Credits" }).click();
  await expect(page).toHaveURL(/\/credits$/);
  await expect(page.getByRole("heading", { name: "Credits", level: 1 })).toBeVisible();
}

test.beforeEach(async () => {
  test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
});

test.describe("AC-038 credits page", () => {
  test("[TC-038][AC-038] signed-in user sees the Credits header link that opens /credits", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MANAGER_EMAIL);
    const link = page.getByRole("link", { name: "Credits" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", "/credits");
    await link.click();
    await expect(page).toHaveURL(/\/credits$/);
  });

  test("[TC-038][AC-038] manager picks G-CHEM 2026-03: balance card 150 of 250 and five ledger rows, times in UTC", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MANAGER_EMAIL);
    await openCredits(page);

    await page.getByRole("combobox", { name: "Group" }).selectOption("G-CHEM");
    await page.getByRole("combobox", { name: "Period" }).selectOption("2026-03");

    const balance = page.getByTestId("credits-balance");
    await expect(balance).toHaveText("150 of 250");
    await expect(balance).toHaveAttribute("aria-label", "Balance 150 of 250 credits");
    const card = page.getByRole("status").filter({ hasText: "Allocated" });
    await expect(card).toContainText("Allocated 250");
    await expect(card).toContainText("Used 100");
    await expect(card).toContainText("Balance 150");
    await expect(card).toContainText("Period 2026-03 (UTC)");

    const table = page.getByRole("table", {
      name: "Credit ledger for G-CHEM, 2026-03, newest first",
    });
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText([
      "Time (UTC)",
      "Type",
      "Amount",
      "Booking",
      "Balance after",
    ]);
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(5);

    // newest first; type is shown as text (non-color status); running balance after each entry
    const expected = [
      ["L-11", "2026-03-01 10:07 UTC", "Debit", "-20", "BK-1009", "150"],
      ["L-10", "2026-03-01 10:06 UTC", "Debit", "-30", "BK-1008", "170"],
      ["L-09", "2026-03-01 10:05 UTC", "Debit", "-30", "BK-1007", "200"],
      ["L-08", "2026-03-01 10:00 UTC", "Debit", "-20", "BK-1003", "230"],
      ["L-02", "2026-03-01 00:00 UTC", "Allocation", "+250", "none", "250"],
    ];
    for (let i = 0; i < expected.length; i++) {
      const [id, time, type, amount, booking, after] = expected[i];
      const row = rows.nth(i);
      await expect(row).toHaveAttribute("data-ledger-id", id);
      await expect(row.locator("td")).toHaveText([time, type, amount, booking, after]);
    }
    await expect(table.getByText("Debit", { exact: true })).toHaveCount(4);
    await expect(table.getByText("Allocation", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Ledger, newest first (5 entries)")).toBeVisible();
  });

  test("[TC-038][AC-038] changing the period reloads the data for the same group", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MANAGER_EMAIL);
    await openCredits(page);
    await page.getByRole("combobox", { name: "Group" }).selectOption("G-CHEM");
    await page.getByRole("combobox", { name: "Period" }).selectOption("2026-03");
    await expect(page.getByTestId("credits-balance")).toHaveText("150 of 250");

    const reload = page.waitForResponse(
      (r) => r.url().includes("/api/groups/G-CHEM/credits?period=2026-02") && r.status() === 200,
    );
    await page.getByRole("combobox", { name: "Period" }).selectOption("2026-02");
    await reload;

    // February: Allocation 250 (L-04) and one Debit of 3 (L-12, BK-1005)
    await expect(page.getByTestId("credits-balance")).toHaveText("247 of 250");
    const table = page.getByRole("table", {
      name: "Credit ledger for G-CHEM, 2026-02, newest first",
    });
    await expect(table).toBeVisible();
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute("data-ledger-id", "L-12");
    await expect(rows.nth(0).locator("td")).toHaveText([
      "2026-02-20 10:00 UTC",
      "Debit",
      "-3",
      "BK-1005",
      "247",
    ]);
    await expect(rows.nth(1)).toHaveAttribute("data-ledger-id", "L-04");
    await expect(rows.nth(1).locator("td")).toHaveText([
      "2026-02-01 00:00 UTC",
      "Allocation",
      "+250",
      "none",
      "250",
    ]);

    // back to March reloads the March rows
    await page.getByRole("combobox", { name: "Period" }).selectOption("2026-03");
    await expect(page.getByTestId("credits-balance")).toHaveText("150 of 250");
    await expect(
      page
        .getByRole("table", { name: "Credit ledger for G-CHEM, 2026-03, newest first" })
        .locator("tbody tr"),
    ).toHaveCount(5);
  });

  test("[TC-038][AC-038] selectors have accessible names and the picker offers the three groups", async ({
    page,
    context,
  }) => {
    await signIn(page, context, MANAGER_EMAIL);
    await openCredits(page);
    const group = page.getByRole("combobox", { name: "Group" });
    await expect(group.locator("option")).toHaveText(["G-BIO", "G-CHEM", "G-PHYS"]);
    const period = page.getByRole("combobox", { name: "Period" });
    await expect(period).toBeVisible();
    await expect(period.locator("option").first()).toHaveText("2026-03");
  });
});
