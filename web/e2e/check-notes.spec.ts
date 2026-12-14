import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { writeAccountPrefs } from "./prefsSeed";
import { resetTestUserSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

/** Notes on a recipe that looks wrong (PIN-231): shown above the ingredients, put away with "Got it". */

const CHICKEN: SeedRecipe = {
  title: "Roast Chicken",
  servings: 4,
  ingredients: [
    { name: "chicken", quantity: 1.5, unit: "kg" },
    { name: "salt", quantity: 6, unit: "tbsp" },
  ],
  instructions: [{ step: 1, text: "Rub the chicken with the salt." }, { step: 2, text: "Roast it in the oven for 80 minutes." }],
  checkNotes: [
    {
      kind: "missing_heat",
      message: "The recipe doesn't say how hot the oven should be.",
      translations: { en: "The recipe doesn't say how hot the oven should be.", he: "במתכון לא מצוין לאיזו טמפרטורה לחמם את התנור." },
    },
    {
      kind: "amount",
      message: "6 tablespoons of salt looks like a lot for 1.5 kg of chicken.",
      translations: { en: "6 tablespoons of salt looks like a lot for 1.5 kg of chicken.", he: "6 כפות מלח נראות כמו הרבה בשביל 1.5 ק״ג עוף." },
    },
  ],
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

const notes = (page: Page) => page.getByTestId("check-notes");

test("the notes show until the cook puts them away, and stay away", async ({ page }) => {
  const [id] = await resetLibrary([CHICKEN]);
  await open(page, id);
  await expect(notes(page).getByRole("listitem")).toHaveText([CHICKEN.checkNotes![0].message, CHICKEN.checkNotes![1].message]);

  // Offline for a moment: they go at once, and come back with a message.
  await page.route("**/rest/v1/recipes?*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
  await notes(page).getByRole("button", { name: "Got it" }).click();
  await expect(page.getByText("Couldn’t save")).toBeVisible();
  await expect(notes(page)).toBeVisible();
  await page.unroute("**/rest/v1/recipes?*");

  const saved = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes("/rest/v1/recipes"));
  await notes(page).getByRole("button", { name: "Got it" }).click();
  await expect(notes(page)).toHaveCount(0);
  expect((await saved).ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Roast Chicken" })).toBeVisible();
  await expect(notes(page)).toHaveCount(0);
});

test("screenshots of the notes", async ({ browser }) => {
  test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");
  test.setTimeout(180_000);
  const [id] = await resetLibrary([CHICKEN]);
  const signedIn = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await open(await signedIn.newPage(), id);
  const storageState = await signedIn.storageState();
  await signedIn.close();
  for (const locale of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      await writeAccountPrefs({ locale, prefs: { scheme, pack: "mist", measurement: "original" } });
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
        await notes(page).scrollIntoViewIfNeeded();
        await page.waitForTimeout(800);
        await page.screenshot({ path: `${OUT}/check-notes-${name}-${locale}-${scheme}.png`, fullPage: true });
        await context.close();
      }
    }
  }
});
