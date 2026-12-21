import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { writeAccountPrefs } from "./prefsSeed";
import { remixHandler, remixTakesHandler, repairHandler, stubFunctions, swapHandler, translateHandler } from "./recipeActionsSeed";
import { TEST_USER } from "./testUser";

/**
 * The recipe page's actions (PIN-135). Every Edge Function is stubbed (e2e/recipeActionsSeed.ts): swap, remix,
 * translate and repair call paid models, and CI has no edge runtime. Saves go to local Supabase, so each test
 * reloads to check the change stuck.
 */

const PANCAKES: SeedRecipe = {
  title: "Fluffy Pancakes",
  servings: 2,
  calories: 800,
  estimated_time_minutes: 20,
  tags: ["breakfast"],
  original_url: "https://example.com/pancakes",
  ingredients: [
    { name: "flour", quantity: 1, unit: "cup" },
    { name: "milk", quantity: 0.5, unit: "cup" },
    { name: "egg", quantity: 1, unit: "" },
  ],
  instructions: [
    { step: 1, text: "Whisk the flour and milk." },
    { step: 2, text: "Add the egg and cook on a hot pan." },
  ],
};

test.use({ viewport: { width: 1280, height: 900 } });

test.afterEach(async () => {
  await resetTestUserLanguage();
});

async function openRecipe(page: Page, recipes: SeedRecipe[]) {
  const ids = await resetLibrary(recipes);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.goto(`/app/recipe/${ids[0]}`);
  await expect(page.locator("#main h1:visible")).toHaveText(recipes[0].title);
  return ids;
}

const ingredients = (page: Page) => page.getByRole("region", { name: "Ingredients" });
const steps = (page: Page) => page.getByRole("region", { name: /Instructions/ });
const actionBar = (page: Page) => page.getByRole("group", { name: /^Actions for / });

test("swap an ingredient: the steps follow, and it is saved", async ({ page }) => {
  const calls = await stubFunctions(page, {
    "suggest-substitution": swapHandler({ name: "oat milk", quantity: 0.5, unit: "cup", reason: "Creamy and mild." }, [
      { step: 1, text: "Whisk the flour and oat milk." },
      { step: 2, text: "Add the egg and cook on a hot pan." },
    ]),
  });
  await openRecipe(page, [PANCAKES]);
  await ingredients(page).getByRole("button", { name: "Swap milk" }).click();
  const dialog = page.getByRole("dialog", { name: "Swap ingredient" });
  await expect(dialog).toContainText("Creamy and mild.");
  await dialog.getByRole("button", { name: "Use oat milk instead" }).click();
  await expect(dialog).toBeHidden();
  await expect(ingredients(page)).toContainText("oat milk");
  await expect(steps(page)).toContainText("Whisk the flour and oat milk.");
  expect(calls.map((call) => call.body.mode)).toEqual(["suggest", "rewrite_instructions"]);

  await page.reload();
  await expect(ingredients(page)).toContainText("oat milk");
  await expect(steps(page)).toContainText("Add the egg and cook on a hot pan.");
});

test("a swap that can't be saved leaves the recipe as it was and says why", async ({ page }) => {
  await stubFunctions(page, {
    "suggest-substitution": swapHandler({ name: "oat milk", quantity: 0.5, unit: "cup", reason: "Creamy." }, []),
  });
  await openRecipe(page, [PANCAKES]);
  await page.route("**/rest/v1/recipes**", (route) =>
    route.request().method() === "PATCH" ? route.fulfill({ status: 500, contentType: "application/json", body: '{"message":"down"}' }) : route.fallback(),
  );
  await ingredients(page).getByRole("button", { name: "Swap milk" }).click();
  const dialog = page.getByRole("dialog", { name: "Swap ingredient" });
  await dialog.getByRole("button", { name: "Use oat milk instead" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Couldn’t save the change");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(ingredients(page)).not.toContainText("oat milk");
});

test("remix to a style, then go back to the original", async ({ page }) => {
  const calls = await stubFunctions(page, {
    "transform-recipe": remixHandler({
      servings: 2,
      calories: 700,
      summary: "Swapped the milk and egg for plant-based ones.",
      ingredients: [
        { name: "flour", quantity: 1, unit: "cup" },
        { name: "soy milk", quantity: 0.5, unit: "cup" },
        { name: "flax egg", quantity: 1, unit: "" },
      ],
      instructions: [{ step: 1, text: "Whisk everything and cook." }],
    }),
  });
  await openRecipe(page, [PANCAKES]);
  await actionBar(page).getByRole("button", { name: "Remix" }).click();
  const sheet = page.getByRole("dialog", { name: "Remix this recipe" });
  await sheet.getByRole("button", { name: /^Vegan/ }).click();
  await expect(sheet).toContainText("Swapped the milk and egg for plant-based ones.");
  await sheet.getByRole("button", { name: "Use this one" }).click();
  await expect(sheet).toBeHidden();
  await expect(ingredients(page)).toContainText("soy milk");
  await expect(page.getByText("Vegan version")).toBeVisible();
  expect(calls[0].body).toMatchObject({ variant: "vegan", recipe_id: expect.any(String) });

  await page.getByRole("button", { name: "Revert to original" }).click();
  await expect(ingredients(page)).toContainText("egg");
  await expect(ingredients(page)).not.toContainText("soy milk");
  await page.reload();
  await expect(ingredients(page)).not.toContainText("soy milk");
});

test("remix into takes: open one, compare it with the original, and use it", async ({ page }) => {
  const takes = [
    {
      id: "t1",
      name: "Oat milk stack",
      summary: "Oat milk and a flax egg keep them fluffy.",
      key_swaps: [
        { old: "milk", new: "oat milk" },
        { old: "egg", new: "flax egg" },
      ],
      recipe: {
        servings: 2,
        summary: "Oat milk and a flax egg.",
        ingredients: [
          { name: "flour", quantity: 1, unit: "cup" },
          { name: "oat milk", quantity: 0.5, unit: "cup" },
          { name: "flax egg", quantity: 1, unit: "" },
        ],
        instructions: [{ step: 1, text: "Whisk the flour, oat milk and flax egg, then cook." }],
      },
    },
    {
      id: "t2",
      name: "Banana pancakes",
      summary: "Banana holds them together instead of the egg.",
      key_swaps: [{ old: "egg", new: "banana" }],
      recipe: {
        servings: 2,
        summary: "Banana for the egg.",
        ingredients: [
          { name: "flour", quantity: 1.5, unit: "cup" },
          { name: "milk", quantity: 0.5, unit: "cup" },
          { name: "banana", quantity: 1, unit: "" },
        ],
        instructions: [{ step: 1, text: "Mash the banana, whisk in the rest and cook." }],
      },
    },
  ];
  const calls = await stubFunctions(page, { "transform-recipe": remixTakesHandler(takes) });
  await openRecipe(page, [PANCAKES]);
  await actionBar(page).getByRole("button", { name: "Remix" }).click();
  const sheet = page.getByRole("dialog", { name: "Remix this recipe" });
  await sheet.getByRole("button", { name: /^Vegan/ }).click();
  await expect(sheet.getByRole("heading", { name: "Pick your take" })).toBeVisible();
  expect(calls[0].body).toMatchObject({ variant: "vegan", takes: 3 });
  await expect(sheet.getByRole("button", { name: /Oat milk stack/ })).toContainText("flax egg instead of egg");

  await sheet.getByRole("button", { name: /Banana pancakes/ }).click();
  await expect(sheet.getByRole("heading", { name: "Banana pancakes" })).toBeVisible();
  await sheet.getByRole("button", { name: "Compare with the original" }).click();
  await expect(sheet.getByRole("region", { name: "Original" })).toContainText("Whisk the flour and milk.");
  await expect(sheet.getByRole("region", { name: "This take" })).toContainText("Mash the banana");
  await sheet.getByRole("button", { name: "All takes" }).click();

  await sheet.getByRole("button", { name: /Oat milk stack/ }).click();
  await sheet.getByRole("button", { name: "Use this one" }).click();
  await expect(sheet).toBeHidden();
  await expect(ingredients(page)).toContainText("flax egg");
  await expect(page.getByText("Vegan version")).toBeVisible();
  await page.reload();
  await expect(ingredients(page)).toContainText("oat milk");
});

test("a remix that fails says why and changes nothing", async ({ page }) => {
  await stubFunctions(page, {
    "transform-recipe": () => ({ status: 429, body: { status: "failed", code: "recipe_limit", message: "limit" } }),
  });
  await openRecipe(page, [PANCAKES]);
  await actionBar(page).getByRole("button", { name: "Remix" }).click();
  const sheet = page.getByRole("dialog", { name: "Remix this recipe" });
  await sheet.getByRole("button", { name: /^Keto/ }).click();
  await expect(sheet.getByRole("alert")).toContainText("You’ve used all 5 free remixes for this recipe.");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(ingredients(page)).toContainText("milk");
});

test("translate into Hebrew, then show the original again", async ({ page }) => {
  const calls = await stubFunctions(page, {
    "translate-recipe": translateHandler({
      title: "פנקייק אוורירי",
      ingredients: [
        { name: "קמח", quantity: 1, unit: "cup" },
        { name: "חלב", quantity: 0.5, unit: "cup" },
        { name: "ביצה", quantity: 1, unit: "" },
      ],
      instructions: [
        { step: 1, text: "טורפים את הקמח והחלב." },
        { step: 2, text: "מוסיפים ביצה ומטגנים." },
      ],
    }),
  });
  await openRecipe(page, [PANCAKES]);
  await actionBar(page).getByRole("button", { name: "Translate" }).click();
  await page.getByRole("dialog", { name: "Translate recipe" }).getByRole("button", { name: /^עברית/ }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("פנקייק אוורירי");
  await expect(ingredients(page).getByRole("list")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("Showing Hebrew")).toBeVisible();
  expect(calls).toHaveLength(1);

  await page.getByRole("button", { name: "Show original language" }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("Fluffy Pancakes");

  // The translation was saved, so picking it again doesn't call the model.
  await actionBar(page).getByRole("button", { name: "Translate" }).click();
  await page.getByRole("dialog", { name: "Translate recipe" }).getByRole("button", { name: /^עברית/ }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("פנקייק אוורירי");
  expect(calls).toHaveLength(1);
});

test("a recipe in another language opens translated into the app's, as on mobile, and only once", async ({ page }) => {
  const calls = await stubFunctions(page, {
    "translate-recipe": translateHandler({
      title: "Shakshuka",
      ingredients: [
        { name: "eggs", quantity: 4, unit: "" },
        { name: "olive oil", quantity: 2, unit: "tbsp" },
      ],
      instructions: [{ step: 1, text: "Heat the oil and add the eggs." }],
    }),
  });
  const [id] = await resetLibrary([
    {
      title: "שקשוקה",
      source_language: "he",
      servings: 2,
      original_url: "https://example.com/shakshuka-auto",
      ingredients: [
        { name: "ביצים", quantity: 4, unit: "" },
        { name: "שמן זית", quantity: 2, unit: "tbsp" },
      ],
      instructions: [{ step: 1, text: "מחממים שמן ומוסיפים את הביצים." }],
    },
  ]);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();

  // Slow enough to see the wait: it stands in for the recipe, which never shows in Hebrew first.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/functions/v1/translate-recipe", async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(`/app/recipe/${id}`);
  const wait = page.getByRole("progressbar", { name: /^Translating/ });
  await expect(wait).toBeVisible();
  await expect(page.locator("#main")).toContainText("Hebrew");
  await expect(page.locator("#main h1:visible")).toHaveCount(0);
  if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/translating.png` });
  release();
  await expect(page.locator("#main h1:visible")).toHaveText("Shakshuka");
  await expect(wait).toBeHidden();
  await expect(steps(page)).toContainText("Heat the oil and add the eggs.");
  await expect(page.getByText("Showing English")).toBeVisible();
  expect(calls).toHaveLength(1);

  // Saved: opening it again shows the translation without asking the model.
  await page.reload();
  await expect(page.locator("#main h1:visible")).toHaveText("Shakshuka");
  expect(calls).toHaveLength(1);

  await page.getByRole("button", { name: "Show original language" }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("שקשוקה");
});

test("a translation that fails shows the recipe in its own words, with Translate to try again", async ({ page }) => {
  await stubFunctions(page, { "translate-recipe": () => ({ body: { status: "failed", code: "translation_timeout", message: "Timed out." } }) });
  const [id] = await resetLibrary([
    { title: "שקשוקה", source_language: "he", ingredients: [{ name: "ביצים", quantity: 4, unit: "" }], instructions: [{ step: 1, text: "מוסיפים את הביצים." }] },
  ]);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.goto(`/app/recipe/${id}`);
  await expect(page.locator("#main h1:visible")).toHaveText("שקשוקה");
  await expect(page.getByRole("button", { name: "Translate to English" })).toBeEnabled();
});

test("repair a partial import: says what it found, and applies it", async ({ page }) => {
  await stubFunctions(page, {
    "repair-recipe": repairHandler(
      {
        title: "Fluffy Pancakes",
        servings: 2,
        extraction_status: "full",
        ingredients: PANCAKES.ingredients,
        instructions: [
          { step: 1, text: "Whisk the flour and milk." },
          { step: 2, text: "Rest the batter for 5 minutes." },
        ],
      },
      "Added a resting step.",
    ),
  });
  await openRecipe(page, [{ ...PANCAKES, extraction_status: "partial", instructions: [{ step: 1, text: "Whisk the flour and milk." }] }]);
  await page.getByRole("button", { name: "Repair recipe" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Keep the repaired recipe?" });
  await expect(dialog).toContainText("Added a resting step.");
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(dialog).toBeHidden();
  await expect(steps(page)).toContainText("Rest the batter for 5 minutes.");
  await expect(page.getByText("The original left out some details")).toBeHidden();
});

test("share copies the recipe's Pinch link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // No share sheet, so the link is copied (as on a desktop browser without one).
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  await stubFunctions(page, { "recipe-share": () => ({ body: { status: "ok", token: "abc123" } }) });
  await openRecipe(page, [PANCAKES]);
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied to clipboard")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://pinch-app.io/s/abc123");
});

test("sharing your own version first shows what the link will say, with the name off", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined, configurable: true }));
  const created: unknown[] = [];
  await stubFunctions(page, {
    "recipe-share": (body) => {
      if (body.action === "status") return { body: { status: "ok", shared: false, version: { swaps: [{ from: "Milk", to: "Oat milk" }], choice: null } } };
      created.push(body.version);
      return { body: { status: "ok", token: "abc123" } };
    },
  });
  await openRecipe(page, [{ ...PANCAKES, adapted: { summary: "Swapped the milk.", ingredients: PANCAKES.ingredients } }]);
  await page.getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Share your version" });
  await expect(dialog.getByRole("listitem")).toContainText("oat milk");
  await expect(dialog.getByRole("switch", { name: "Add my first name" })).toHaveAttribute("aria-checked", "false");
  await dialog.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied to clipboard")).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(created).toEqual([{ swaps: true, name: null }]);
});

test("the very first cook is celebrated once, and can leave a note", async ({ page }) => {
  await stubFunctions(page, {});
  const ids = await openRecipe(page, [PANCAKES, { title: "Plain Rice" }]);
  await page.getByRole("button", { name: "I cooked this" }).click();
  const first = page.getByRole("dialog", { name: "Your first cook!" });
  await expect(first).toContainText("A recipe you saved just became a meal.");
  await first.getByRole("button", { name: "A note for next time" }).click();
  await expect(first).toBeHidden();
  const note = page.getByRole("dialog", { name: "A note for next time" });
  await note.getByRole("textbox").fill("more butter");
  await note.getByRole("button", { name: "Save" }).click();
  await expect(note).toBeHidden();
  await expect(page.locator("#main header")).toContainText("more butter");

  // The next recipe's first cook goes straight to the note.
  await page.goto(`/app/recipe/${ids[1]}`);
  await page.getByRole("button", { name: "I cooked this" }).click();
  await expect(page.getByRole("dialog", { name: "A note for next time" })).toBeVisible();
  await expect(first).toBeHidden();
});

test("cooking it again counts on the recipe", async ({ page }) => {
  await stubFunctions(page, {});
  await openRecipe(page, [{ ...PANCAKES, cookedDaysAgo: 3, cookCount: 3 }]);
  await expect(page.locator("#main header")).toContainText("Cooked 3 times · Last time,");
  await page.getByRole("button", { name: "Cooked it again" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cooked 4 times" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#main header")).toContainText("Cooked 4 times · Last time,");
  // A second tap straight after is the same cook.
  await page.getByRole("button", { name: "Cooked it again" }).click();
  await expect(page.locator("#main header")).toContainText("Cooked 4 times");
  await page.reload();
  await expect(page.locator("#main header")).toContainText("Cooked 4 times · Last time,");
});

test("I cooked this, with a note for next time", async ({ page }) => {
  await stubFunctions(page, {});
  await openRecipe(page, [PANCAKES, { title: "Cooked before", cookedDaysAgo: 5 }]);
  await page.getByRole("button", { name: "I cooked this" }).click();
  const note = page.getByRole("dialog", { name: "A note for next time" });
  await note.getByRole("textbox").fill("less sugar");
  await note.getByRole("button", { name: "Save" }).click();
  await expect(note).toBeHidden();
  await expect(page.locator("#main header")).toContainText("less sugar");
  await page.reload();
  await expect(page.locator("#main header")).toContainText("less sugar");
  await expect(page.getByRole("button", { name: "Cooked it again" })).toBeVisible();
});

/** A 1×1 picture, as a file to pick and as an address to show. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const pictured = (id: string) => `data:image/png;name=${id};base64,${PNG}`;
const dish = { name: "dish.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") };
const cover = (page: Page) => page.locator("[data-recipe-cover] img");

test("after cooking, a photo of the dish can be added from the note or the toast", async ({ page }) => {
  const calls = await stubFunctions(page, {
    "cook-photo": () => ({ body: { status: "ok", cook_photo_url: pictured("mine"), cook_photo_is_cover: false } }),
  });
  const ids = await openRecipe(page, [PANCAKES, { title: "Cooked before", cookedDaysAgo: 5 }]);
  await page.getByRole("button", { name: "I cooked this" }).click();
  const note = page.getByRole("dialog", { name: "A note for next time" });
  const picker = page.waitForEvent("filechooser");
  await note.getByRole("button", { name: "Add a photo of yours" }).click();
  await (await picker).setFiles(dish);
  await expect(note).toContainText("Your photo is on the recipe.");
  expect(calls.filter((call) => call.fn === "cook-photo").map((call) => [call.body.action, call.body.recipe_id])).toEqual([["add", ids[0]]]);
  // A JPEG, shrunk in the browser.
  expect(String(calls[0].body.image_base64)).toMatch(/^\/9j\//);
  await note.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByTestId("your-photo")).toContainText("Only you can see it.");

  // A recipe cooked before only gets a toast, with the same offer on it.
  await page.goto(`/app/recipe/${ids[1]}`);
  await page.getByRole("button", { name: "Cooked it again" }).click();
  const again = page.waitForEvent("filechooser");
  await page.getByRole("status").filter({ hasText: "Cooked 2 times" }).getByRole("button", { name: "Add photo" }).click();
  await (await again).setFiles(dish);
  await expect(page.getByTestId("your-photo")).toBeVisible();
});

test("a photo of what you cooked becomes a picture to send, and the link goes on its own (PIN-219)", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await stubFunctions(page, {
    "cook-photo": () => ({ body: { status: "ok", cook_photo_url: pictured("mine"), cook_photo_is_cover: false } }),
    "recipe-share": () => ({ body: { status: "ok", token: "abc123" } }),
  });
  await openRecipe(page, [{ ...PANCAKES, cookedDaysAgo: 1 }]);
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo of yours" }).click();
  await (await picker).setFiles(dish);
  // Offered right after the photo was saved, and beside it later.
  await page.getByRole("status").filter({ hasText: "Your photo is on the recipe." }).getByRole("button", { name: "Share" }).click();
  const dialog = page.getByRole("dialog", { name: "Share what you cooked" });
  const picture = dialog.getByTestId("dish-picture");
  await expect(picture).toBeVisible();
  expect(await picture.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([1080, 1920]);

  const saved = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download the picture" }).click();
  expect((await saved).suggestedFilename()).toMatch(/\.png$/);
  await dialog.getByRole("button", { name: "Copy the recipe link" }).click();
  await expect(page.getByText("Link copied to clipboard")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://pinch-app.io/s/abc123");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByTestId("your-photo").getByRole("button", { name: "Share" }).click();
  await expect(dialog).toBeVisible();
});

test("a photo that can't be saved says so and leaves the recipe as it was", async ({ page }) => {
  await stubFunctions(page, { "cook-photo": () => ({ status: 500, body: { status: "failed", code: "server_error", message: "no" } }) });
  await openRecipe(page, [{ ...PANCAKES, cookedDaysAgo: 1 }]);
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Add a photo of yours" }).click();
  await (await picker).setFiles(dish);
  await expect(page.getByText("Couldn’t save your photo. Try again.")).toBeVisible();
  await expect(page.getByTestId("your-photo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a photo of yours" })).toBeVisible();
});

test("your photo becomes the cover, and the original comes back", async ({ page }) => {
  await stubFunctions(page, { "cook-photo": () => ({ body: { status: "ok", cook_photo_url: null, cook_photo_is_cover: false } }) });
  await openRecipe(page, [{ ...PANCAKES, image_url: pictured("original"), cookedDaysAgo: 1, cookPhoto: pictured("mine") }]);
  await expect(cover(page)).toHaveAttribute("src", pictured("original"));
  await page.getByRole("button", { name: "Use as cover" }).click();
  await expect(cover(page)).toHaveAttribute("src", pictured("mine"));
  await expect(page.getByRole("button", { name: "Use the original" })).toBeVisible();
  await page.reload();
  await expect(cover(page)).toHaveAttribute("src", pictured("mine"));
  await page.getByRole("button", { name: "Use the original" }).click();
  await expect(cover(page)).toHaveAttribute("src", pictured("original"));

  await page.getByTestId("your-photo").getByRole("button", { name: "Remove photo" }).click();
  await page.getByRole("dialog", { name: "Remove your photo?" }).getByRole("button", { name: "Remove photo" }).click();
  await expect(page.getByTestId("your-photo")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a photo of yours" })).toBeVisible();
});

test("edit tags and add to a collection", async ({ page }) => {
  await stubFunctions(page, {});
  await openRecipe(page, [PANCAKES]);
  await page.getByRole("button", { name: "Edit tags" }).click();
  const tags = page.getByRole("dialog", { name: "Edit tags" });
  await tags.getByLabel("Add a tag").fill("weekend");
  await tags.getByLabel("Add a tag").press("Enter");
  await tags.getByRole("button", { name: "Save" }).click();
  await expect(tags).toBeHidden();
  await expect(page.getByRole("list", { name: "Tags" })).toContainText(/weekend/i);

  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Add to collection" }).click();
  const collection = page.getByRole("dialog", { name: "Add to collection" });
  await collection.getByLabel("New collection").fill("Sundays");
  await collection.getByRole("button", { name: "Create collection" }).click();
  await collection.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("link", { name: "Open collection Sundays" })).toBeVisible();
});

test("add the ingredients to the shopping list", async ({ page }) => {
  await stubFunctions(page, {});
  await openRecipe(page, [PANCAKES]);
  await ingredients(page).getByRole("button", { name: "Add the missing ones to my list" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to list" });
  await dialog.getByRole("button", { name: /^Add \d+ items?$/ }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/items? added/)).toBeVisible();
});

test("the More menu works from the keyboard, and Escape puts focus back", async ({ page }) => {
  await stubFunctions(page, {});
  await openRecipe(page, [PANCAKES]);
  const more = page.getByRole("button", { name: "More options" });
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await expect(more).toBeFocused();

  await actionBar(page).getByRole("button", { name: "Translate" }).click();
  await expect(page.getByRole("dialog", { name: "Translate recipe" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(actionBar(page).getByRole("button", { name: "Translate" })).toBeFocused();
});

test.describe("phone, in Hebrew", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the actions fit the screen and read right to left", async ({ page }) => {
    await stubFunctions(page, {});
    await openRecipe(page, [PANCAKES]);
    await writeAccountPrefs({ locale: "he" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("group", { name: /Fluffy Pancakes/ })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
