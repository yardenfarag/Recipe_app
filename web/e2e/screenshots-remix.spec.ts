import { test, type Browser, type Page, type Route } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { writeAccountPrefs } from "./prefsSeed";
import { TEST_USER } from "./testUser";

/**
 * Screenshots of Remix 2.0 (PIN-204) for review: the wait, the first take while more are coming (PIN-206), the takes,
 * one take in full, and the comparison with the original, on phone, tablet and desktop, in English and Hebrew, light
 * and dark. `transform-recipe` is answered here (it calls a paid model), held back until the wait has been taken, and
 * the read of the takes so far (`remix_results`) brings the first take when asked.
 * Only when asked: SCREENSHOTS=<folder> npm run test:e2e -- screenshots-remix
 */
const OUT = process.env.SCREENSHOTS;
test.skip(!OUT, "Set SCREENSHOTS=<folder> to take screenshots.");

const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1100 },
  desktop: { width: 1440, height: 900 },
} as const;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const PASTA: SeedRecipe = {
  title: "Creamy lemon pasta with garlic and parmesan",
  servings: 4,
  estimated_time_minutes: 25,
  effort_level: "Easy",
  tags: ["pasta", "dinner"],
  original_url: "https://example.com/lemon-pasta",
  ingredients: [
    { name: "spaghetti", quantity: 400, unit: "g" },
    { name: "butter", quantity: 3, unit: "tbsp" },
    { name: "garlic cloves, finely chopped", quantity: 4, unit: "" },
    { name: "heavy cream", quantity: 0.75, unit: "cup" },
    { name: "lemon, zest and juice", quantity: 1, unit: "" },
    { name: "parmesan, grated", quantity: 0.5, unit: "cup" },
    { name: "salt", quantity: 1, unit: "pinch" },
  ],
  instructions: [
    { step: 1, text: "Cook the spaghetti in well-salted water until just tender. Keep 1 cup of the pasta water." },
    { step: 2, text: "Melt 3 tbsp butter in a wide pan and soften the garlic for a minute, without letting it brown." },
    { step: 3, text: "Add the cream, lemon zest and juice, and simmer for 2 minutes." },
    { step: 4, text: "Toss in the pasta and parmesan, loosening with pasta water until glossy. Season and serve." },
  ],
};

const TAKES = [
  {
    id: "t1",
    name: "Cashew cream",
    summary: "Blended cashews stand in for the cream, and nutritional yeast for the parmesan. Still silky and lemony.",
    key_swaps: [
      { old: "heavy cream", new: "cashew cream" },
      { old: "parmesan", new: "nutritional yeast" },
      { old: "butter", new: "olive oil" },
    ],
    recipe: {
      servings: 4,
      summary: "Cashew cream and nutritional yeast.",
      ingredients: [
        { name: "spaghetti", quantity: 400, unit: "g" },
        { name: "olive oil", quantity: 3, unit: "tbsp" },
        { name: "garlic cloves, finely chopped", quantity: 4, unit: "" },
        { name: "cashew cream", quantity: 1, unit: "cup" },
        { name: "lemon, zest and juice", quantity: 1, unit: "" },
        { name: "nutritional yeast", quantity: 3, unit: "tbsp" },
        { name: "salt", quantity: 2, unit: "pinch" },
      ],
      instructions: [
        { step: 1, text: "Cook the spaghetti in well-salted water until just tender. Keep 1 cup of the pasta water." },
        { step: 2, text: "Warm the olive oil in a wide pan and soften the garlic for a minute." },
        { step: 3, text: "Stir in the cashew cream, lemon zest and juice, and simmer for 2 minutes." },
        { step: 4, text: "Toss in the pasta and nutritional yeast, loosening with pasta water until glossy." },
      ],
    },
  },
  {
    id: "t2",
    name: "White bean sauce",
    summary: "Puréed white beans make the sauce creamy and add protein.",
    key_swaps: [
      { old: "heavy cream", new: "white beans" },
      { old: "parmesan", new: "toasted breadcrumbs" },
    ],
    recipe: {
      servings: 4,
      summary: "White beans.",
      ingredients: [
        { name: "spaghetti", quantity: 400, unit: "g" },
        { name: "white beans, drained", quantity: 1, unit: "can" },
        { name: "garlic cloves, finely chopped", quantity: 4, unit: "" },
        { name: "lemon, zest and juice", quantity: 1, unit: "" },
        { name: "toasted breadcrumbs", quantity: 0.5, unit: "cup" },
      ],
      instructions: [
        { step: 1, text: "Cook the spaghetti. Blend the beans with garlic, lemon and a splash of pasta water." },
        { step: 2, text: "Toss together and top with breadcrumbs." },
      ],
    },
  },
  {
    id: "t3",
    name: "Silken tofu",
    summary: "Silken tofu whisked with lemon gives a light, tangy sauce.",
    key_swaps: [{ old: "heavy cream", new: "silken tofu" }],
    recipe: {
      servings: 4,
      summary: "Silken tofu.",
      ingredients: [
        { name: "spaghetti", quantity: 400, unit: "g" },
        { name: "silken tofu", quantity: 300, unit: "g" },
        { name: "lemon, zest and juice", quantity: 1, unit: "" },
      ],
      instructions: [{ step: 1, text: "Blend the tofu with lemon, then toss with the pasta." }],
    },
  },
];

type Prefs = { language: "en" | "he"; scheme: "light" | "dark" };

let storageState: Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>;
let recipeId = "";

test.beforeAll(async ({ browser }) => {
  [recipeId] = await resetLibrary([PASTA]);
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

async function open(browser: Browser, viewport: keyof typeof VIEWPORTS, prefs: Prefs) {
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
  await writeAccountPrefs({ locale: prefs.language, prefs: { scheme: prefs.scheme, pack: "mist", measurement: "original" } });
  const page = await context.newPage();
  return { page, context };
}

/**
 * Answers `transform-recipe` with the takes once `release` is called; every other function fails loudly. After
 * `showFirst`, the read of the takes so far brings the first one (PIN-206).
 */
async function holdRemix(page: Page) {
  let release: () => void = () => undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  let first = false;
  await page.route("**/rest/v1/remix_results**", (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(first ? [{ response: null, partial_takes: [TAKES[0]] }] : []),
    }),
  );
  await page.route("**/functions/v1/**", async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const fn = new URL(request.url()).pathname.split("/functions/v1/")[1] ?? "";
    if (fn !== "transform-recipe") {
      return route.fulfill({ status: 500, headers: CORS, contentType: "application/json", body: JSON.stringify({ error: `${fn} is not stubbed` }) });
    }
    await released;
    return route.fulfill({
      status: 200,
      headers: CORS,
      contentType: "application/json",
      body: JSON.stringify({ status: "ok", takes: TAKES, recipe: TAKES[0].recipe }),
    });
  });
  return Object.assign(release, { showFirst: () => (first = true) });
}

for (const viewport of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
  for (const language of ["en", "he"] as const) {
    for (const scheme of ["light", "dark"] as const) {
      test(`remix ${viewport} ${language} ${scheme}`, async ({ browser }) => {
        test.setTimeout(120_000);
        const { page, context } = await open(browser, viewport, { language, scheme });
        const release = await holdRemix(page);
        await page.goto(`/app/recipe/${recipeId}`);
        await page.locator("#main h1:visible").waitFor();
        const name = (state: string) => `${OUT}/remix-${state}-${viewport}-${language}-${scheme}.png`;

        await page.locator('[data-track="recipe.remix.open"]:visible').first().click();
        const sheet = page.getByRole("dialog");
        await sheet.locator('[data-track="recipe.remix.vegan"]').click();
        await sheet.getByRole("progressbar").waitFor();
        await page.waitForTimeout(2500);
        await page.screenshot({ path: name("wait") });

        release.showFirst();
        await sheet.locator('[data-track="recipe.remix.open_take"]').first().waitFor();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: name("arriving") });

        release();
        await sheet.getByText("Silken tofu").first().waitFor();
        await sheet.locator('[data-track="recipe.remix.open_take"]').first().waitFor();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: name("takes") });

        await sheet.locator('[data-track="recipe.remix.open_take"]').first().click();
        await sheet.locator('[data-track="recipe.remix.compare"]').waitFor();
        await page.waitForTimeout(300);
        await page.screenshot({ path: name("detail") });

        await sheet.locator('[data-track="recipe.remix.compare"]').click();
        await page.waitForTimeout(400);
        await page.screenshot({ path: name("compare") });
        if (viewport === "phone") {
          await sheet.locator('[data-track="recipe.remix.compare_original"]').click();
          await page.waitForTimeout(200);
          await page.screenshot({ path: name("compare-original") });
        }
        await context.close();
      });
    }
  }
}

test("remix ready toast, after closing the sheet while it works", async ({ browser }) => {
  for (const [language, scheme] of [["en", "light"], ["he", "dark"]] as const) {
    const { page, context } = await open(browser, "desktop", { language, scheme });
    const release = await holdRemix(page);
    await page.goto(`/app/recipe/${recipeId}`);
    await page.locator("#main h1:visible").waitFor();
    await page.locator('[data-track="recipe.remix.open"]:visible').first().click();
    const sheet = page.getByRole("dialog");
    await sheet.locator('[data-track="recipe.remix.vegan"]').click();
    await sheet.locator('[data-track="recipe.remix.leave"]').click();
    await sheet.waitFor({ state: "hidden" });
    release();
    await page.getByRole("status").filter({ hasText: language === "en" ? "Your remix is ready" : /./ }).first().waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/remix-ready-toast-${language}-${scheme}.png` });
    await context.close();
  }
});
