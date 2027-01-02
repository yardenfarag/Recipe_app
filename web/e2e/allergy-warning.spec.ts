import { expect, test, type Locator, type Page } from "@playwright/test";

import { resetLibrary, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { HUB_TITLE_PREFIX, resetHub, setKitchenDiets } from "./hubSeed";
import { resetTestUserSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

/** The allergy warning comes before every button that starts cooking, and nothing lies on top of it (PIN-259). */

const picture = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="orange"/></svg>')}`;
const NOODLES: SeedRecipe = {
  title: "Peanut noodles",
  servings: 2,
  estimated_time_minutes: 20,
  effort_level: "Easy",
  tags: ["dinner", "noodles", "quick", "asian", "vegetarian", "egg"],
  platform: "youtube",
  original_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  ingredients: [
    { name: "rice noodles", quantity: 200, unit: "g" },
    { name: "peanut butter", quantity: 3, unit: "tbsp" },
    { name: "onion", quantity: 1, unit: "" },
  ],
  instructions: [
    { step: 1, text: "Boil the noodles." },
    { step: 2, text: "Stir in the peanut butter." },
  ],
};

test.beforeEach(() => setKitchenDiets([], { allergies: ["peanuts"], dislikes: ["onion"] }));
test.afterEach(() => resetTestUserSettings());

async function signIn(page: Page) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

const warning = (page: Page) => page.getByTestId("allergy-warning");
const cookingButtons = (page: Page) =>
  page.locator('#main :is([data-track="recipe.cook_mode.open"], [data-track="recipe.video.toggle"], [data-track="recipe.cooked.toggle"])').filter({ visible: true });
const box = async (locator: Locator) => (await locator.boundingBox())!;

/** To the eye and in the page's own order, which is the one a screen reader and the Tab key take. */
async function expectWarningFirst(page: Page, buttons: number) {
  await expect(warning(page)).toBeVisible();
  await expect(cookingButtons(page)).toHaveCount(buttons);
  const warned = await box(warning(page));
  for (const button of await cookingButtons(page).all()) {
    const name = await button.innerText();
    expect((await box(button)).y, name).toBeGreaterThanOrEqual(warned.y + warned.height);
    const follows = await button.evaluate((element) => {
      const first = document.querySelector('[data-testid="allergy-warning"]')!;
      return Boolean(first.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(follows, name).toBe(true);
  }
}

for (const [size, viewport] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1280, height: 900 }]] as const) {
  test.describe(size, () => {
    test.use({ viewport });
    for (const [name, image_url] of [["with a photo", picture], ["without a photo", undefined]] as const) {
      test(`${name}, the warning is on the first screen and before every cooking button`, async ({ page }) => {
        const [id] = await resetLibrary([{ ...NOODLES, image_url }]);
        await signIn(page);
        await page.goto(`/app/recipe/${id}`);
        // Start cooking, Cook along and I cooked this; on a wide screen "Start cooking" is beside the steps too.
        await expectWarningFirst(page, size === "phone" ? 3 : 4);
        await expect(warning(page)).toContainText("Peanuts: peanut butter");
        const title = await box(page.locator("#main h1:visible"));
        const warned = await box(warning(page));
        expect(warned.y - (title.y + title.height)).toBeLessThan(40);
        expect(warned.y + warned.height).toBeLessThan(size === "phone" ? 844 - 90 : 900);
        // Foods they don't like stay lower.
        expect((await box(page.getByText("Has foods you don’t like"))).y).toBeGreaterThan(warned.y + warned.height);
      });
    }
  });
}

test("a Hub recipe warns before Add to library too; a guest, whose allergies Pinch doesn't know, sees none", async ({ page, browser }) => {
  const [card] = await resetHub([{ name: "Satay", platform: "web", ingredients: ["chicken", "peanut butter"], contains: ["peanuts"] }]);
  await signIn(page);
  await page.goto(`/app/hub/${card.id}`);
  await expect(page.locator("#main h1:visible")).toContainText(HUB_TITLE_PREFIX);
  await expectWarningFirst(page, 2);
  const add = page.getByRole("button", { name: "Add to library" });
  expect((await box(add)).y).toBeGreaterThan((await box(warning(page))).y);

  const guest = await browser.newPage();
  await guest.goto(`/app/hub/${card.id}`);
  await expect(guest.getByRole("button", { name: "Start cooking" }).first()).toBeVisible();
  await expect(warning(guest)).toHaveCount(0);
  await guest.close();
  await resetHub([]);
});

test("answers that arrive after the recipe bring the warning in, in a region a screen reader follows", async ({ page }) => {
  const [id] = await resetLibrary([{ ...NOODLES, image_url: picture }]);
  await signIn(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/rest/v1/profiles*", async (route) => {
    if (route.request().method() === "GET" && route.request().url().includes("kitchen")) await held;
    await route.fallback();
  });
  await page.goto(`/app/recipe/${id}`);
  // The recipe doesn't wait for them, and has no gap where the warning would be.
  await expect(page.locator("#main h1:visible")).toHaveText("Peanut noodles");
  await expect(cookingButtons(page).first()).toBeVisible();
  await expect(warning(page)).toHaveCount(0);
  const region = page.locator("#main h1 + [aria-live=polite]");
  await expect(region).toHaveCount(1);
  release();
  await expect(region.getByTestId("allergy-warning")).toBeVisible();
  await expectWarningFirst(page, 4);
});

test("allergies that can't be read: the recipe says it wasn't checked, and Try again brings the warning", async ({ page }) => {
  const [id] = await resetLibrary([{ ...NOODLES, image_url: picture }]);
  await signIn(page);
  let down = true;
  await page.route("**/rest/v1/profiles*", (route) =>
    down && route.request().method() === "GET" && route.request().url().includes("kitchen") ? route.abort() : route.fallback(),
  );
  await page.goto(`/app/recipe/${id}`);
  const unchecked = page.getByTestId("allergy-unchecked");
  await expect(unchecked).toBeVisible();
  await expect(warning(page)).toHaveCount(0);
  const notice = await box(unchecked);
  for (const button of await cookingButtons(page).all()) expect((await box(button)).y).toBeGreaterThanOrEqual(notice.y + notice.height);
  down = false;
  await unchecked.getByRole("button", { name: "Try again" }).click();
  await expect(unchecked).toHaveCount(0);
  await expectWarningFirst(page, 4);
});

test.describe("sent here to start cooking (PIN-265)", () => {
  const cookMode = (page: Page) => page.getByRole("dialog").filter({ hasText: "Boil the noodles." });
  const player = (page: Page) => page.locator("iframe[src*=youtube]");
  const PLAIN: SeedRecipe = { ...NOODLES, title: "Plain noodles", original_url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ", ingredients: [{ name: "rice noodles", quantity: 200, unit: "g" }] };

  test("a recipe with something from their allergies stays on its warning; another opens at once", async ({ page }) => {
    const [peanut, plain] = await resetLibrary([{ ...NOODLES, image_url: picture }, { ...PLAIN, image_url: picture }]);
    await signIn(page);
    for (const query of ["cook=1", "video=1"]) {
      await page.goto(`/app/recipe/${peanut}?${query}`);
      await expect(warning(page)).toBeInViewport();
      await page.waitForTimeout(500);
      await expect(cookMode(page)).toHaveCount(0);
      await expect(player(page)).toHaveCount(0);
      // A reload doesn't ask again.
      expect(new URL(page.url()).search).toBe("");
      await page.goto(`/app/recipe/${plain}?${query}`);
      await expect(query === "cook=1" ? cookMode(page) : player(page)).toBeVisible();
    }
    // The cook who read it can start.
    await page.goto(`/app/recipe/${peanut}?cook=1`);
    await expect(warning(page)).toBeVisible();
    await cookingButtons(page).first().click();
    await expect(cookMode(page)).toBeVisible();
  });

  test("started by hand before their allergies load: a match brings them back to the warning", async ({ page }) => {
    const [id] = await resetLibrary([{ ...NOODLES, image_url: picture }]);
    await signIn(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/rest/v1/profiles*", async (route) => {
      if (route.request().method() === "GET" && route.request().url().includes("kitchen")) await held;
      await route.fallback();
    });
    await page.goto(`/app/recipe/${id}`);
    await page.getByRole("button", { name: "Start cooking" }).filter({ visible: true }).first().click();
    await expect(cookMode(page)).toBeVisible();
    release();
    await expect(cookMode(page)).toHaveCount(0);
    await expect(warning(page)).toBeInViewport();
  });
});

test.describe("a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("tags look small, each with its own 44 px to tap", async ({ page }) => {
    const [id] = await resetLibrary([NOODLES]);
    await signIn(page);
    await page.goto(`/app/recipe/${id}`);
    const tags = page.getByRole("list", { name: "Tags" }).locator("a, button");
    await expect(tags).toHaveCount(7);
    await tags.first().evaluate((element) => element.scrollIntoView({ block: "center" }));
    const problems = await tags.evaluateAll((elements) =>
      elements.flatMap((element) => {
        const at = element.getBoundingClientRect();
        const name = element.textContent;
        const found: string[] = [];
        if (at.height > 30) found.push(`${name} is ${at.height} tall`);
        if (at.width < 43.5) found.push(`${name} is ${at.width} wide`);
        // The edges of 44 px around its middle belong to it, and not to the row above or below.
        for (const dy of [-21, 0, 21])
          for (const x of [at.left + 2, at.right - 2]) {
            const hit = document.elementFromPoint(x, at.top + at.height / 2 + dy);
            if (!element.contains(hit)) found.push(`${name} at ${dy} is ${hit?.textContent?.slice(0, 20)}`);
          }
        return found;
      }),
    );
    expect(problems).toEqual([]);
  });

  test("an error stands clear of the Start bar and of the page behind it", async ({ page }) => {
    const [id] = await resetLibrary([{ ...NOODLES, image_url: picture }]);
    await signIn(page);
    await page.goto(`/app/recipe/${id}`);
    await expect(warning(page)).toBeVisible();
    await page.route("**/rest/v1/recipes*", (route) => (route.request().method() === "PATCH" ? route.abort() : route.fallback()));
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.locator("[data-track='recipe.favorite']:visible").evaluate((button: HTMLElement) => button.click());
    const toast = page.locator("[data-kind=error]");
    await expect(toast).toBeVisible();
    const message = await box(toast);
    const start = await box(page.getByRole("button", { name: "Start cooking" }).filter({ visible: true }));
    expect(message.y + message.height).toBeLessThan(start.y);
    // The page fades out behind it, all the way down to the bar's buttons.
    const backing = await box(page.getByTestId("toast-backing"));
    expect(backing.y).toBeLessThan(message.y);
    expect(Math.abs(backing.y + backing.height - start.y)).toBeLessThanOrEqual(1);
    // And at the end of the page, nothing is left under it.
    const last = await box(page.getByRole("button", { name: "Add the missing ones to my list" }).filter({ visible: true }).first());
    expect(last.y + last.height).toBeLessThanOrEqual(message.y);
  });
});
