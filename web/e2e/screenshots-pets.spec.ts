import { test, type Browser, type Page } from "@playwright/test";

import { createUser, resetLibrary, uniqueEmail, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { resetHub, type SeedCard } from "./hubSeed";
import { resetTestUserPrefs, writeAccountPrefs } from "./prefsSeed";
import { remixTakesHandler, stubFunctions } from "./recipeActionsSeed";
import { resetTestUserSettings, writeProfileSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

/**
 * Screenshots of the pet features (PIN-241, PIN-243) for review: the remixes and a take, the offer after one, the warning
 * on a recipe, Settings, the first-run question, the way into the Hub's treats, their page and a treat's recipe. Phone and
 * desktop, English and Hebrew, light and dark. `transform-recipe` is answered here (it calls a paid model).
 * Only when asked: SCREENSHOTS=<folder> npm run test:e2e -- screenshots-pets
 */
const OUT = process.env.SCREENSHOTS;
test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");

const VIEWPORTS = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
type Viewport = keyof typeof VIEWPORTS;
type Prefs = { language: "en" | "he"; scheme: "light" | "dark" };
type State = Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>;

const SOUP: SeedRecipe = {
  title: "Roast chicken with onions",
  servings: 4,
  estimated_time_minutes: 60,
  effort_level: "Easy",
  original_url: "https://example.com/roast-chicken",
  ingredients: [
    { name: "chicken thighs", quantity: 8, unit: "" },
    { name: "red onions, quartered", quantity: 2, unit: "" },
    { name: "garlic", quantity: 4, unit: "clove" },
    { name: "peanut butter", quantity: 1, unit: "tbsp" },
    { name: "chicken stock", quantity: 1, unit: "cup" },
  ],
  instructions: [{ step: 1, text: "Roast everything together until golden." }],
};

const TAKE = {
  id: "t1",
  name: "Plain roast chicken",
  summary: "No onion, garlic or stock. Take the dog's piece out before you season the rest.",
  key_swaps: [{ old: "red onions", new: "carrots" }],
  recipe: {
    servings: 4,
    summary: "No onion, garlic or stock.",
    ingredients: [
      { name: "chicken thighs", quantity: 8, unit: "" },
      { name: "carrots", quantity: 3, unit: "" },
    ],
    instructions: [{ step: 1, text: "Roast the chicken and carrots, then set a small piece aside, without skin or bones." }],
  },
};

const TREATS: SeedCard[] = [
  { name: "Pumpkin biscuits", treat_for: ["dog"], ingredients: ["oat flour", "pumpkin", "peanut butter"], save_count: 9, servings: 20 },
  { name: "Salmon bites", treat_for: ["cat"], save_count: 8 },
  { name: "Chicken chews", treat_for: ["dog", "cat"], save_count: 7 },
  { name: "Carrot coins", treat_for: ["dog"], save_count: 6 },
  { name: "Sardine crunch", treat_for: ["cat"], save_count: 5 },
  { name: "Apple rings", treat_for: ["dog"], save_count: 4 },
];

let cook: State;
let newcomer: State;
const NEWCOMER = { email: uniqueEmail("e2e-pets"), password: "first-visit-123" };
let recipeId = "";
let treatId = "";

async function signedIn(browser: Browser, email: string, password: string): Promise<State> {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, email, password);
  await page.locator("#main").waitFor();
  const state = await context.storageState();
  await context.close();
  return state;
}

test.beforeAll(async ({ browser }) => {
  await resetTestUserSettings();
  [treatId] = (await resetHub([...TREATS, { name: "Ramen", save_count: 3 }, { name: "Pancakes", save_count: 2 }])).map((card) => card.id);
  cook = await signedIn(browser, TEST_USER.email, TEST_USER.password);
  await createUser(NEWCOMER.email, NEWCOMER.password);
  newcomer = await signedIn(browser, NEWCOMER.email, NEWCOMER.password);
});

test.afterAll(async () => {
  await resetHub([]);
  await resetLibrary([]);
  await resetTestUserSettings();
  await resetTestUserPrefs();
});

async function open(browser: Browser, storageState: State, viewport: Viewport, prefs: Prefs) {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: VIEWPORTS[viewport],
    deviceScaleFactor: viewport === "desktop" ? 1 : 2,
    storageState,
    colorScheme: prefs.scheme,
  });
  await context.addInitScript((p: Prefs) => {
    localStorage.setItem("pinch:appLanguage", p.language);
    localStorage.setItem("pinch.themePreference", p.scheme);
    localStorage.setItem("pinch.themePack", "mist");
  }, prefs);
  return { page: await context.newPage(), context };
}

async function go(page: Page, path: string) {
  await page.goto(path);
  await page.locator("#main h1:visible").first().waitFor();
  await page.waitForTimeout(600);
}

for (const viewport of Object.keys(VIEWPORTS) as Viewport[]) {
  for (const language of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      test(`pets ${viewport} ${language} ${scheme}`, async ({ browser }) => {
        test.setTimeout(180_000);
        const prefs = { language, scheme };
        const name = (shot: string) => `${OUT}/pets-${shot}-${viewport}-${language}-${scheme}.png`;
        await writeAccountPrefs({ locale: language, prefs: { scheme, pack: "mist", measurement: "original" } });
        await writeProfileSettings({ kitchen: { allergies: ["peanuts"], allergyNoticeAcceptedAt: new Date().toISOString(), pets: ["dog", "cat"] } });
        [recipeId] = await resetLibrary([SOUP]);
        const { page, context } = await open(browser, cook, viewport, prefs);
        await stubFunctions(page, { "transform-recipe": remixTakesHandler([TAKE]) });

        await go(page, `/app/recipe/${recipeId}`);
        await page.getByTestId("pet-warning").waitFor();
        await page.screenshot({ path: name("warning"), fullPage: true });
        const [plain] = await resetLibrary([{ ...SOUP, ingredients: [{ name: "rice", quantity: 1, unit: "cup" }] }]);
        await go(page, `/app/recipe/${plain}`);
        await page.getByTestId("pet-nothing-found").waitFor();
        await page.screenshot({ path: name("nothing-found"), fullPage: true });
        [recipeId] = await resetLibrary([SOUP]);


        await go(page, "/app/settings/recipe");
        await page.locator('[data-track="settings.kitchen.pet.dog"]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: name("settings") });

        // The treats, and one of them.
        await go(page, "/app/hub");
        await page.locator('[data-track="hub.treats.open"]').waitFor();
        await page.screenshot({ path: name("hub") });
        await page.locator('[data-track="hub.treats.open"]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: name("hub-entry") });
        await go(page, "/app/hub/treats");
        await page.locator("#main article:visible").first().waitFor();
        await page.screenshot({ path: name("treats") });
        await go(page, `/app/hub/${treatId}`);
        await page.screenshot({ path: name("treat"), fullPage: true });

        // A dog-friendly remix, and the offer once it is saved, for a cook who hasn't said they have a pet.
        await writeProfileSettings({ kitchen: { allergies: ["peanuts"], allergyNoticeAcceptedAt: new Date().toISOString() } });
        await go(page, `/app/recipe/${recipeId}`);
        await page.locator('[data-track="recipe.remix.open"]:visible').first().click();
        const sheet = page.getByRole("dialog");
        await sheet.locator('[data-track="recipe.remix.cat_friendly"]').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
        await page.screenshot({ path: name("remixes") });
        await sheet.locator('[data-track="recipe.remix.dog_friendly"]').click();
        await sheet.locator('[data-track="recipe.remix.open_take"], [data-track="recipe.remix.compare"]').first().waitFor();
        const tile = sheet.locator('[data-track="recipe.remix.open_take"]');
        if (await tile.count()) await tile.first().click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: name("take") });
        await sheet.locator('[data-track="recipe.remix.apply"]').click();
        await page.locator('[data-track^="recipe.pet_offer"]').first().waitFor();
        await page.waitForTimeout(400);
        await page.screenshot({ path: name("offer") });
        await context.close();

        await writeAccountPrefs({ locale: language, prefs: { scheme, pack: "mist", measurement: "original" } }, NEWCOMER.email, NEWCOMER.password);
        const first = await open(browser, newcomer, viewport, prefs);
        await go(first.page, "/app/onboarding?step=avoid");
        await first.page.locator('[data-track="onboarding.avoid.pet.dog"]').scrollIntoViewIfNeeded();
        await first.page.waitForTimeout(300);
        await first.page.screenshot({ path: name("onboarding") });
        await first.context.close();
      });
    }
  }
}
