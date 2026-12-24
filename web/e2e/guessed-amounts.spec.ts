import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { writeAccountPrefs } from "./prefsSeed";
import { resetTestUserSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

/** Amounts the source left out, guessed by Pinch (ADR 047): shown with "≈", scaled, and put on the shopping list. */

const guess = (metric: [number, string], spoons: [number, string]) => ({
  metric: { quantity: metric[0], unit: metric[1] },
  spoons: { quantity: spoons[0], unit: spoons[1] },
});
const COCOA: SeedRecipe = {
  title: "French hot chocolate",
  servings: 1,
  ingredients: [
    { name: "milk", quantity: 0, unit: "", guess: guess([180, "ml"], [0.75, "cup"]) },
    { name: "dark chocolate", quantity: 70, unit: "g" },
    { name: "marshmallows", quantity: 0, unit: "", guess: guess([6, ""], [6, ""]) },
    { name: "salt", quantity: 0, unit: "to taste" },
  ],
  instructions: [{ step: 1, text: "Warm the milk and melt the chocolate in it." }],
  // Saved without the guesses, as translations are.
  translations: {
    he: {
      title: "שוקו צרפתי",
      ingredients: [
        { name: "חלב", quantity: 0, unit: "" },
        { name: "שוקולד מריר", quantity: 70, unit: "g" },
        { name: "מרשמלו", quantity: 0, unit: "" },
        { name: "מלח", quantity: 0, unit: "לפי הטעם" },
      ],
      instructions: [{ step: 1, text: "מחממים את החלב וממיסים בו את השוקולד." }],
    },
  },
};
const OUT = process.env.SCREENSHOTS;

test.beforeEach(() => resetTestUserSettings());
test.afterAll(async () => {
  await writeAccountPrefs({ locale: "en", prefs: {} });
  await resetTestUserSettings();
});

async function open(page: Page, id: string) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.goto(`/app/recipe/${id}`);
}

test("a guess says so, follows the servings and goes on the shopping list", async ({ page }) => {
  await writeAccountPrefs({ locale: "en", prefs: { measurement: "metric" } });
  const [id] = await resetLibrary([COCOA]);
  await open(page, id);
  const ingredients = page.getByRole("region", { name: "Ingredients" });
  await expect(ingredients).toContainText("≈ 180 ml");
  await expect(ingredients).not.toContainText("≈ 70");
  await expect(ingredients).not.toContainText("not in the source");
  await expect(page.getByTestId("amounts-guessed")).toContainText("Pinch’s guess");

  await page.getByRole("button", { name: "Increase servings" }).click();
  await expect(ingredients).toContainText("≈ 360 ml");
  await page.getByRole("button", { name: "Decrease servings" }).click();

  await ingredients.getByRole("button", { name: "Add the missing ones to my list" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to list" });
  await dialog.getByRole("button", { name: /^Add \d+ items?$/ }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/app/list");
  await expect(page.locator("#main")).toContainText("180 ml");
});

test("screenshots of guessed amounts", async ({ browser }) => {
  test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");
  test.setTimeout(180_000);
  const [id] = await resetLibrary([COCOA]);
  const signedIn = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await open(await signedIn.newPage(), id);
  const storageState = await signedIn.storageState();
  await signedIn.close();
  for (const locale of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await writeAccountPrefs({ locale, prefs: { scheme, pack: "mist", measurement: "metric" } });
      for (const [name, viewport] of Object.entries({ phone: { width: 390, height: 844 }, tablet: { width: 820, height: 1100 }, desktop: { width: 1280, height: 900 } })) {
        const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport, storageState, colorScheme: scheme, reducedMotion: "reduce" });
        await context.addInitScript(
          ([lang, theme]) => {
            localStorage.setItem("pinch:appLanguage", lang);
            localStorage.setItem("pinch.themePreference", theme);
          },
          [locale, scheme],
        );
        const page = await context.newPage();
        await page.goto(`/app/recipe/${id}`);
        await page.getByTestId("amounts-guessed").waitFor();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${OUT}/guessed-${name}-${locale}-${scheme}.png`, fullPage: true });
        await context.close();
      }
    }
  }
});
