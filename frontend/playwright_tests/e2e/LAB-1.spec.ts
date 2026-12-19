// LAB-1: Sign in with a lab role. Bound HTML: docs/LAB-1/mockup.html
import { test, expect, type Page } from "@playwright/test";

const U01_EMAIL = "rina.shah@labbench.test"; // ../LABBENCH_PACKAGE/seed/profiles.csv U-01
const PASSWORD = process.env.SEED_USER_PASSWORD;

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.describe("AC-001 signed-out visit to /equipment", () => {
  test("[TC-001][AC-001] signed-out visit to /equipment redirects to /login with no equipment data", async ({
    page,
  }) => {
    await page.goto("/equipment");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in to LabBench" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Equipment" })).toHaveCount(0);
    await expect(page.getByTestId("header-display-name")).toHaveCount(0);
  });
});

test.describe("AC-002 sign in as U-01", () => {
  test("[TC-002][AC-002][HTML-LOGIN-FORM] default state shows heading, labelled fields and button", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in to LabBench" })).toBeVisible();
    await expect(page.getByLabel("E-mail")).toHaveAttribute("type", "email");
    await expect(page.getByLabel("E-mail")).toHaveAttribute("autocomplete", "username");
    await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");
    await expect(page.getByLabel("Password")).toHaveAttribute("autocomplete", "current-password");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeEnabled();
  });

  test("[TC-002][AC-002] U-01 signs in, lands on /equipment, header shows Rina Shah and Researcher", async ({
    page,
  }) => {
    test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
    await signIn(page, U01_EMAIL, PASSWORD!);
    await expect(page).toHaveURL(/\/equipment$/);
    await expect(page.getByTestId("header-display-name")).toHaveText("Rina Shah");
    await expect(page.getByTestId("header-role")).toHaveText("Researcher");
  });

  test("[TC-002][AC-002][HTML-LOGIN-ERROR] invalid credentials show the generic alert", async ({
    page,
  }) => {
    await signIn(page, U01_EMAIL, "definitely-wrong-password");
    const alert = page.locator('#login-error[role="alert"]');
    await expect(alert).toBeVisible();
    await expect(alert).toHaveText("Error: Invalid e-mail or password");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("[TC-002][AC-002][HTML-LOGIN-VALIDATION] empty fields show both field messages", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Enter a valid e-mail address")).toBeVisible();
    await expect(page.getByText("Enter your password")).toBeVisible();
    await expect(page.getByLabel("E-mail")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Password")).toHaveAttribute("aria-invalid", "true");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("[TC-002][AC-002][HTML-LOGIN-VALIDATION] malformed e-mail shows the e-mail message only", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByLabel("E-mail").fill("rina.shah");
    await page.getByLabel("Password").fill("x");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByText("Enter a valid e-mail address")).toBeVisible();
    await expect(page.getByText("Enter your password")).toHaveCount(0);
  });

  test("[TC-002][AC-002] signed-in visit to /login redirects to /equipment", async ({ page }) => {
    test.skip(!PASSWORD, "SEED_USER_PASSWORD not set");
    await signIn(page, U01_EMAIL, PASSWORD!);
    await expect(page).toHaveURL(/\/equipment$/);
    await page.goto("/login");
    await expect(page).toHaveURL(/\/equipment$/);
    await expect(page.getByTestId("header-display-name")).toHaveText("Rina Shah");
  });
});
