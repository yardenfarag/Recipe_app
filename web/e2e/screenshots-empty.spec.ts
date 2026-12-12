import { test, type Browser, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { localSupabase } from "./env.mjs";
import { signInWithPassword } from "./helpers";
import { signInTestUser } from "./hubSeed";
import { resetShoppingList } from "./listSeed";
import { resetPantry } from "./pantrySeed";
import { resetMealPlan } from "./planSeed";
import { writeAccountPrefs } from "./prefsSeed";
import { TEST_USER } from "./testUser";

/**
 * Screenshots of every empty place (PIN-197) and of every page while it loads (PIN-198), in English and Hebrew.
 * Only when asked: SCREENSHOTS=<folder> npm run test:e2e -- screenshots-empty
 */
const OUT = process.env.SCREENSHOTS;
test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");

const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 860 } } as const;
const LANGUAGES = ["en", "he"] as const;

let storageState: Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>;

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await page.locator("#main").waitFor();
  storageState = await context.storageState();
  await context.close();
});

test.afterAll(async () => {
  await resetTestUserLanguage();
});

/** One picture per language and screen size. `before` runs ahead of the page, `then` once it is showing. */
async function shoot(
  browser: Browser,
  name: string,
  path: string,
  { before, then, fullPage = false }: { before?: (page: Page) => Promise<void>; then?: (page: Page) => Promise<void>; fullPage?: boolean } = {},
  scheme: "light" | "dark" = process.env.SCREENSHOT_SCHEME === "dark" ? "dark" : "light",
) {
  for (const language of LANGUAGES) {
    await writeAccountPrefs({ locale: language, prefs: { scheme, pack: "mist", measurement: "original" } });
    for (const viewport of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
      const context = await browser.newContext({
        baseURL: test.info().project.use.baseURL,
        viewport: VIEWPORTS[viewport],
        storageState,
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      await context.addInitScript(
        ([lang, theme]) => {
          localStorage.setItem("pinch:appLanguage", lang);
          localStorage.setItem("pinch.themePreference", theme);
          localStorage.setItem("pinch.themePack", "mist");
        },
        [language, scheme],
      );
      const page = await context.newPage();
      await before?.(page);
      await page.goto(path);
      await page.locator("#main").waitFor();
      await page.waitForTimeout(1500);
      await then?.(page);
      await page.screenshot({ path: `${OUT}/${name}-${viewport}-${language}.png`, fullPage });
      await context.close();
    }
  }
}

const ONE: SeedRecipe[] = [{ title: "Lemon pasta", estimated_time_minutes: 25, effort_level: "Easy", tags: ["dinner"] }];

async function addCollection(name: string): Promise<string> {
  const { url, anonKey } = localSupabase();
  const { id, token } = await signInTestUser();
  const response = await fetch(`${url}/rest/v1/collections?select=id`, {
    method: "POST",
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ user_id: id, name }),
  });
  if (!response.ok) throw new Error(`Could not add a collection (${response.status}): ${await response.text()}`);
  return (await response.json())[0].id;
}

const NOT_A_RECIPE = "00000000-0000-4000-8000-000000000000";

test("nothing saved yet", async ({ browser }) => {
  test.setTimeout(300_000);
  await resetLibrary([]);
  await resetShoppingList([]);
  await resetPantry([]);
  await resetMealPlan();
  await shoot(browser, "empty-library", "/app");
  await shoot(browser, "empty-cookbook-no-recipes", "/app/cookbook");
  await shoot(browser, "empty-list", "/app/list");
  await shoot(browser, "empty-plan", "/app/plan");
  await shoot(browser, "empty-pantry", "/app/settings/pantry");
  await shoot(browser, "empty-household", "/app/settings/household");
  await shoot(browser, "empty-hub-filters", "/app/hub?q=zzzzqqq&source=tiktok");
  await shoot(browser, "recipe-not-found", `/app/recipe/${NOT_A_RECIPE}`);
  await shoot(browser, "editor-not-found", `/app/recipe/edit?id=${NOT_A_RECIPE}`);
});

test("a Library with nothing that matches", async ({ browser }) => {
  test.setTimeout(300_000);
  await resetLibrary(ONE);
  const collection = await addCollection("Weeknights");
  await shoot(browser, "empty-search", "/app?q=ramen");
  await shoot(browser, "empty-collection", `/app?collection=${collection}`, { fullPage: true });
  await shoot(browser, "empty-cooked", "/app?quick=cooked", { fullPage: true });
  await shoot(browser, "empty-favorites", "/app?favorites=1", { fullPage: true });
  await shoot(browser, "empty-cookbook", "/app/cookbook");
  await resetPantry([{ name: "kiwi", place: "fridge" }]);
  await shoot(browser, "empty-what-can-i-cook", "/app", {
    then: async (page) => {
      await page.locator("[data-track='library.what_can_i_cook']:visible").first().click();
      await page.waitForTimeout(700);
    },
  });
});

test("while loading", async ({ browser }) => {
  test.setTimeout(300_000);
  const [recipe] = await resetLibrary(ONE);
  /** The page's own data never arrives, so what shows meanwhile holds still for the picture. */
  const before = async (page: Page) => {
    await page.route(/\/rest\/v1\/(recipes|recipe_cards|shopping_list_items|meal_plan_entries|pantry_items|rpc\/hub_)/, () => undefined);
  };
  for (const [name, path] of [
    ["library", "/app"],
    ["recipe", `/app/recipe/${recipe}`],
    ["hub", "/app/hub"],
    ["list", "/app/list"],
    ["plan", "/app/plan"],
    ["pantry", "/app/settings/pantry"],
    ["cookbook", "/app/cookbook"],
  ] as const) {
    await shoot(browser, `loading-${name}`, path, { before });
  }
});
