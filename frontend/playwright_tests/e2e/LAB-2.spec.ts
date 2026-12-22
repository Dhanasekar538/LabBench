// LAB-2: Browse the equipment catalog. Bound HTML: docs/LAB-2/mockup.html
import { test, expect, type Page } from "@playwright/test";

const U01_EMAIL = "rina.shah@labbench.test"; // seed profiles U-01
const PASSWORD = process.env.SEED_USER_PASSWORD;

// Seed rows (equipment seed / mockup DATA): id, name, category, location, credits, cert, status
const SEED = [
  ["E-101", "Confocal Microscope", "Imaging", "Room B12", 6, true, "Available"],
  ["E-102", "Fluorescence Microscope", "Imaging", "Room B12", 3, false, "Available"],
  ["E-201", "HPLC System", "Chromatography", "Room C03", 4, true, "Available"],
  ["E-202", "Mass Spectrometer", "Spectrometry", "Room C05", 10, true, "Available"],
  ["E-301", "Ultracentrifuge", "Sample Prep", "Room A01", 1, false, "Available"],
  ["E-302", "PCR Thermocycler", "Sample Prep", "Room A02", 2, false, "Out of Service"],
  ["E-401", "3D Printer", "Fabrication", "Workshop W01", 1, false, "Available"],
  ["E-402", "Laser Cutter", "Fabrication", "Workshop W01", 2, true, "Available"],
] as const;

// Rows other stories' tests create (ids containing "-US") are ignored; only the seed rows count.
const seedItems = (page: Page) =>
  page
    .getByRole("list", { name: "Equipment list" })
    .locator(':scope > li:not([data-equipment-id*="-US"])');

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(U01_EMAIL);
  await page.getByLabel("Password").fill(PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/equipment$/);
}

test.beforeEach(async () => {
  test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
});

test.describe("AC-005 equipment list shows eight items", () => {
  test("[TC-005][AC-005] eight items with name, category, location, credits, status and certification badge", async ({
    page,
  }) => {
    await signIn(page);
    await expect(page.getByRole("heading", { name: "Equipment", level: 1 })).toBeVisible();
    const list = page.getByRole("list", { name: "Equipment list" });
    await expect(list).toBeVisible();
    const items = seedItems(page);
    await expect(items).toHaveCount(8);

    for (const [, name, category, location, credits, cert, status] of SEED) {
      const item = items.filter({ has: page.getByRole("heading", { name, exact: true }) });
      await expect(item).toHaveCount(1);
      await expect(item).toContainText(category);
      await expect(item).toContainText(location);
      await expect(item).toContainText(`${credits} credits per 30 min`);
      // non-colour status text (NFR-011)
      await expect(item).toContainText(`Status: ${status}`);
      const certBadge = item.getByText("Certification required", { exact: true });
      await expect(certBadge).toHaveCount(cert ? 1 : 0);
    }
    await expect(items.getByText("Certification required", { exact: true })).toHaveCount(4);
    await expect(items.getByText("Status: Out of Service")).toHaveCount(1);
  });
});

test.describe("AC-006 category filter", () => {
  test("[TC-006][AC-006] category Imaging shows only E-101 and E-102", async ({ page }) => {
    await signIn(page);
    await page.getByLabel("Category").selectOption("Imaging");
    await expect(page).toHaveURL(/\/equipment\?category=Imaging$/);
    const items = seedItems(page);
    await expect(items).toHaveCount(2);
    await expect(items.nth(0).getByRole("heading")).toHaveText("Confocal Microscope");
    await expect(items.nth(1).getByRole("heading")).toHaveText("Fluorescence Microscope");
    await expect(page.getByText("HPLC System")).toHaveCount(0);
    await expect(page.getByText("Laser Cutter")).toHaveCount(0);
  });
});

test.describe("AC-008 empty state", () => {
  test("[TC-008][AC-008] Imaging plus search 'laser' shows empty state, Clear filters restores all eight", async ({
    page,
  }) => {
    await signIn(page);
    await page.getByLabel("Category").selectOption("Imaging");
    await expect(page).toHaveURL(/category=Imaging/);
    const search = page.getByLabel(/^Search/);
    await search.fill("laser");
    await search.press("Enter");
    await expect(page).toHaveURL(/category=Imaging&q=laser$/);

    await expect(page.getByText("No equipment matches your filters")).toBeVisible();
    await expect(page.getByRole("list", { name: "Equipment list" })).toHaveCount(0);
    const clear = page.getByRole("button", { name: "Clear filters" });
    await expect(clear).toBeVisible();

    await clear.click();
    await expect(page).toHaveURL(/\/equipment$/);
    await expect(page.getByText("No equipment matches your filters")).toHaveCount(0);
    await expect(seedItems(page)).toHaveCount(8);
    await expect(page.getByLabel("Category")).toHaveValue("");
    await expect(search).toHaveValue("");
  });
});
