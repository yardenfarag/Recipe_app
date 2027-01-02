import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { resetHub } from "./hubSeed";
import { resetShoppingList, setPantryStaples } from "./listSeed";
import { resetPantry } from "./pantrySeed";
import { writeAccountPrefs } from "./prefsSeed";
import { resetShares, stubRecipeShare } from "./shareSeed";
import { SOURCE_LINKS, stubImports } from "./snapSeed";
import { TEST_USER } from "./testUser";

/**
 * Every page at phone, tablet and desktop width, in all five languages (PIN-146): nothing may stick out of the
 * window or make the page scroll sideways, and Hebrew and Arabic must run right to left. The phone pages are measured
 * at 320 px too, and the Library has a recipe with one very long word for a name (PIN-254). Screenshots
 * (screenshots.spec.ts) are for a person to look at; this is the check a machine can make in every language.
 */

const LANGUAGES = ["en", "es", "ru", "he", "ar"] as const;
type Language = (typeof LANGUAGES)[number];

const VIEWPORTS = {
  phone: { width: 360, height: 780 },
  tablet: { width: 820, height: 1100 },
  desktop: { width: 1280, height: 800 },
} as const;

// Long words and a long title, the content most likely to push a layout wider than the window.
const RECIPE: SeedRecipe = {
  title: "Grandmother's slow-roasted Mediterranean vegetable and chickpea traybake with tahini",
  servings: 4,
  calories: 2100,
  estimated_time_minutes: 75,
  effort_level: "Medium",
  cost_estimate: "$$",
  tags: ["vegetarian", "dinner", "meal-prep"],
  original_url: "https://www.example.com/recipes/grandmothers-slow-roasted-mediterranean-vegetable-traybake",
  ingredients: [
    { name: "chickpeas, drained and rinsed", quantity: 800, unit: "g", metric: { quantity: 800, unit: "g" }, spoons: { quantity: 28, unit: "oz" } },
    { name: "extra-virgin olive oil", quantity: 3, unit: "tbsp", metric: { quantity: 45, unit: "ml" }, spoons: { quantity: 3, unit: "tbsp" } },
    { name: "Worcestershire sauce", quantity: 1, unit: "tsp" },
    { name: "tahini", quantity: 0.25, unit: "cup", metric: { quantity: 60, unit: "ml" }, spoons: { quantity: 0.25, unit: "cup" } },
  ],
  instructions: [
    { step: 1, text: "Heat the oven to 220°C. Toss everything except the tahini with the oil and plenty of salt." },
    { step: 2, text: "Roast for 45 minutes, turning once, until the edges are deeply browned and crisp." },
  ],
};

/** The narrowest phone: each phone page is narrowed to this after it was measured, which is quicker than loading it again. */
const SMALL_PHONE = { width: 320, height: 640 };

/** One word, longer than a phone is wide. */
const LONG_WORD = "Pneumonoultramicroscopicsilicovolcanoconiosiscake";

const SIGNED_IN_PAGES = [
  "/app",
  "/app?view=list",
  "/app/hub",
  "/app/add",
  "/app/list",
  "/app/cookbook",
  "/app/settings",
  "/app/settings/account",
  "/app/settings/recipe",
  "/app/settings/appearance",
  "/app/settings/language",
  "/app/settings/emails",
  "/app/settings/credits",
  "/app/settings/support",
  "/app/settings/legal",
  "/app/recipe/edit",
];

let recipePath: string;
let longWordPath: string;
let hubPath: string;
let sharePath: string;

test.beforeAll(async () => {
  const ids = await resetLibrary([RECIPE, { title: "Miso soup", tags: ["soup"] }, { title: "Pad thai", is_favorite: true }, { title: LONG_WORD }]);
  recipePath = `/app/recipe/${ids[0]}`;
  longWordPath = `/app/recipe/${ids[3]}`;
  await resetShoppingList([{ name: "chickpeas", quantity: 800, unit: "g" }, { name: "tahini" }, { name: "lemons", checked: true }]);
  const [card] = await resetHub([{ name: "Roasted cauliflower with a very long name that needs to wrap", tags: ["dinner"] }]);
  hubPath = `/app/hub/${card.id}`;
  const [share] = await resetShares(["Shared traybake with a long name for wrapping"]);
  sharePath = `/app/s/${share.token}`;
});

test.afterAll(async () => {
  await resetTestUserLanguage();
  await resetHub([]);
});

async function newContext(browser: Browser, viewport: keyof typeof VIEWPORTS, language: Language) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: VIEWPORTS[viewport] });
  await context.addInitScript((lang: string) => localStorage.setItem("pinch:appLanguage", lang), language);
  return context;
}

/** Elements drawn outside the window (only the outermost of each, and none inside a box that scrolls or clips). */
async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const problems: string[] = [];
    if (document.documentElement.scrollWidth > width + 1) {
      problems.push(`the page scrolls sideways: ${document.documentElement.scrollWidth}px of content in a ${width}px window`);
    }
    const insideClippingBox = (element: Element) => {
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        if (getComputedStyle(parent).overflowX !== "visible") return true;
      }
      return false;
    };
    const outside: Element[] = [];
    for (const element of document.body.querySelectorAll("*")) {
      if (!(element instanceof HTMLElement) || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const box = element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0 || (box.right <= width + 1 && box.left >= -1)) continue;
      if (insideClippingBox(element) || outside.some((parent) => parent.contains(element))) continue;
      outside.push(element);
    }
    for (const element of outside.slice(0, 5)) {
      const box = element.getBoundingClientRect();
      const text = (element.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
      problems.push(`<${element.tagName.toLowerCase()} class="${element.className}"> "${text}" spans ${Math.round(box.left)}–${Math.round(box.right)}px`);
    }
    return problems;
  });
}

async function check(page: Page, path: string, language: Language) {
  await page.goto(path);
  const loaded = await page
    .locator("h1:visible")
    .first()
    .waitFor({ timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  if (!loaded) return [`${path}: no heading after 15 s`];
  // Let lists, photos and translated text arrive before measuring.
  await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => undefined);
  await page.waitForTimeout(250);
  await expect(page.locator("html"), path).toHaveAttribute("dir", language === "he" || language === "ar" ? "rtl" : "ltr");
  const problems = (await layoutProblems(page)).map((problem) => `${path}: ${problem}`);
  const size = page.viewportSize();
  if (size?.width === VIEWPORTS.phone.width) {
    await page.setViewportSize(SMALL_PHONE);
    await page.waitForTimeout(100);
    problems.push(...(await layoutProblems(page)).map((problem) => `${path} at ${SMALL_PHONE.width}px: ${problem}`));
    await page.setViewportSize(size);
  }
  return problems;
}

async function signIn(context: BrowserContext) {
  const page = await context.newPage();
  await page.goto("/app/auth?mode=signin");
  // By field name, not label: the page is already in the language under test.
  await page.locator('input[name="email"]').fill(TEST_USER.email);
  await page.locator('input[name="password"]').fill(TEST_USER.password);
  await page.locator('input[name="password"]').press("Enter");
  await page.locator("#main h1:visible").waitFor();
  return page;
}

for (const viewport of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
  for (const language of LANGUAGES) {
    test(`every page fits the window: ${viewport}, ${language}`, async ({ browser }) => {
      test.setTimeout(300_000);
      const problems: string[] = [];

      const guest = await newContext(browser, viewport, language);
      const guestPage = await guest.newPage();
      await stubRecipeShare(guestPage);
      for (const path of ["/app/welcome", "/app/auth?mode=signin", "/app/auth?mode=signup", hubPath, sharePath]) {
        problems.push(...(await check(guestPage, path, language)));
      }
      await guest.close();

      // The account's language wins over the browser's once signed in (PIN-154), so set it there too.
      await writeAccountPrefs({ locale: language, prefs: { scheme: "light", pack: "mist", measurement: "original" } });
      const context = await newContext(browser, viewport, language);
      const page = await signIn(context);
      for (const path of [...SIGNED_IN_PAGES, recipePath, `${recipePath}/edit`, longWordPath]) {
        problems.push(...(await check(page, path, language)));
      }
      await context.close();

      expect(problems, problems.join("\n")).toEqual([]);
    });
  }
}

/** A signed-in page in `language` at any size, for the checks of one thing below. */
async function openSignedIn(browser: Browser, viewport: { width: number; height: number }, language: Language) {
  await writeAccountPrefs({ locale: language, prefs: { scheme: "light", pack: "mist", measurement: "original" } });
  const context = await newContext(browser, "desktop", language);
  const page = await signIn(context);
  await page.setViewportSize(viewport);
  return { page, context };
}

/** Words that end in "…" for want of room, and examples in text boxes that are cut off. */
async function cutOffText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const cut: string[] = [];
    const canvas = document.createElement("canvas").getContext("2d")!;
    for (const element of document.querySelectorAll<HTMLElement>("#main *")) {
      // An email address is the cook's own, of any length.
      if (!element.checkVisibility() || element.textContent?.includes("@")) continue;
      const style = getComputedStyle(element);
      if (style.textOverflow === "ellipsis" && element.scrollWidth > element.clientWidth) cut.push(element.textContent ?? "");
      if (element instanceof HTMLInputElement && element.placeholder) {
        canvas.font = style.font;
        const room = element.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2;
        if (canvas.measureText(element.placeholder).width > room) cut.push(element.placeholder);
      }
    }
    return cut;
  });
}

test("no name, description or example is cut off on a small phone", async ({ browser }) => {
  test.setTimeout(120_000);
  await resetPantry([]);
  await setPantryStaples([]);
  // Russian has the longest names; Spanish the longest button beside a text box.
  for (const [language, width, paths] of [
    ["ru", 320, ["/app/settings", "/app/settings/appearance", "/app/settings/pantry", "/app/cookbook"]],
    ["es", 390, ["/app/settings", "/app/settings/pantry"]],
    ["en", 390, ["/app/settings", "/app/settings/pantry"]],
  ] as const) {
    const { page, context } = await openSignedIn(browser, { width, height: 780 }, language);
    for (const path of paths) {
      await page.goto(path);
      await page.locator("#main h1:visible").first().waitFor();
      if (path.endsWith("/pantry")) await page.locator("#main form input").first().waitFor();
      await expect.poll(() => cutOffText(page), `${language} ${path}`).toEqual([]);
    }
    if (language === "ru") {
      await page.goto("/app");
      const tab = page.locator('[data-track="library.tab.mine"] .truncate').first();
      await tab.waitFor();
      expect(await tab.evaluate((element) => element.scrollWidth <= element.clientWidth), "the My recipes tab").toBe(true);
    }
    await context.close();
  }
});

test("a dialog with three buttons keeps them inside", async ({ browser }) => {
  test.setTimeout(120_000);
  for (const language of ["en", "ru", "he"] as const) {
    const { page, context } = await openSignedIn(browser, VIEWPORTS.desktop, language);
    await stubImports(page, { "extract-recipe": { body: { status: "failed", platform: "tiktok", code: "looks_like_dish", dish_guess: "pad thai" } } });
    await page.goto("/app/add");
    const link = page.locator('#main input[type="url"], #main input[inputmode="url"]').first();
    await link.fill(SOURCE_LINKS[2].url);
    await link.press("Enter");
    const dialog = page.getByRole("dialog");
    // The close button and the three in the footer.
    await expect(dialog.getByRole("button")).toHaveCount(4);
    for (const viewport of [VIEWPORTS.desktop, VIEWPORTS.tablet, SMALL_PHONE]) {
      await page.setViewportSize(viewport);
      const outside = () =>
        dialog.evaluate((box) => {
          const frame = box.getBoundingClientRect();
          return [...box.querySelectorAll("button")]
            .filter((button) => {
              const rect = button.getBoundingClientRect();
              return rect.left < frame.left || rect.right > frame.right || rect.bottom > frame.bottom || button.scrollWidth > button.clientWidth;
            })
            .map((button) => button.textContent);
        });
      await expect.poll(outside, `${language} at ${viewport.width}px`).toEqual([]);
    }
    await context.close();
  }
});

test("the recipe's buttons stay on one line on a phone, without a photo", async ({ browser }) => {
  for (const language of ["en", "ru"] as const) {
    const { page, context } = await openSignedIn(browser, { width: 390, height: 844 }, language);
    await page.goto(recipePath);
    const buttons = page.locator('#main [data-track="recipe.back"]:visible, #main [data-track="recipe.share"]:visible, #main [data-track="recipe.more"]:visible');
    await expect(buttons).toHaveCount(3);
    for (const width of [390, 360, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const tops = await buttons.evaluateAll((all) => all.map((button) => Math.round(button.getBoundingClientRect().top)));
      expect(new Set(tops).size, `${language} at ${width}px: ${tops.join(", ")}`).toBe(1);
    }
    await context.close();
  }
});

test("the side menus in a short window", async ({ browser }) => {
  const { page, context } = await openSignedIn(browser, { width: 844, height: 390 }, "en");

  // A phone held sideways: every button keeps a finger's size and is on screen.
  const rail = page.locator("aside").first();
  const buttons = await rail.locator("a, button").evaluateAll((all) =>
    all.map((button) => ({ name: button.getAttribute("aria-label"), height: button.getBoundingClientRect().height, bottom: button.getBoundingClientRect().bottom })),
  );
  expect(buttons).toHaveLength(7);
  for (const { name, height, bottom } of buttons) {
    expect(height, `${name}: height`).toBeGreaterThanOrEqual(44);
    expect(bottom, `${name}: bottom`).toBeLessThanOrEqual(390);
  }

  // Settings on a squat desktop window: an arrow says the menu goes on, until its end is reached.
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/app/settings");
  const more = page.getByTestId("settings-menu-more");
  await expect(more).toHaveCSS("opacity", "1");
  await page.getByTestId("app-version").scrollIntoViewIfNeeded();
  await expect(more).toHaveCSS("opacity", "0");
  await page.setViewportSize({ width: 1280, height: 1100 });
  await expect(more).toHaveCSS("opacity", "0");
  await context.close();
});
