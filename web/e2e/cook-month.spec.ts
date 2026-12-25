import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { TEST_USER } from "./testUser";

/** "This month: 2 meals cooked" in the Library, and last month's numbers early in a new one (PIN-194). */

test.afterEach(async () => {
  await resetTestUserLanguage();
});
test.afterAll(async () => {
  await resetLibrary([]);
});

const card = (page: Page) => page.getByTestId("cook-month");
const sheet = (page: Page) => page.getByTestId("cook-month-sheet");

async function openLibrary(page: Page, recipes: SeedRecipe[]) {
  await resetLibrary(recipes);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main article:visible").first()).toBeVisible();
}

test("nothing shows until something was cooked", async ({ page }) => {
  await openLibrary(page, [{ title: "Lemon Pasta" }]);
  await page.waitForLoadState("networkidle");
  await expect(card(page)).toHaveCount(0);
});

test("this month's meals, and the dishes behind them", async ({ page }) => {
  await openLibrary(page, [{ title: "Lemon Pasta", cookedDaysAgo: 0 }, { title: "Miso Soup", cookedDaysAgo: 0 }, { title: "Beef Ragu" }]);
  await expect(card(page)).toContainText("This month: 2 meals cooked");
  await expect(card(page)).toContainText("2 for the first time");
  await card(page).getByRole("button").click();
  await expect(sheet(page)).toContainText("Best week");
  await expect(sheet(page).getByRole("listitem")).toHaveCount(2);
  await sheet(page).getByRole("link", { name: /Miso Soup/ }).click();
  await expect(page).toHaveURL(/\/app\/recipe\//);
});

test("early in a month, last month's numbers until they are closed", async ({ page }) => {
  // The browser believes it is the 2nd of next month; the recipe was cooked today.
  const now = new Date();
  await page.clock.setFixedTime(new Date(now.getFullYear(), now.getMonth() + 1, 2, 12));
  await openLibrary(page, [{ title: "Lemon Pasta", cookedDaysAgo: 0 }]);
  const name = now.toLocaleDateString("en", { month: "long" });
  await expect(card(page)).toContainText(`${name}: 1 meal cooked`);
  await card(page).getByRole("button", { name: "Close last month" }).click();
  await expect(card(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#main article:visible").first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(card(page)).toHaveCount(0);
});
