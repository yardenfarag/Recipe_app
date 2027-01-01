import { expect, test, type Page, type Route } from "@playwright/test";

import { productEvents } from "./activitySeed";
import { resetLibrary, resetTestUserLanguage } from "./admin";
import { createCreditsUser, FAKE_POLAR_CHECKOUT, grantPolarPurchase, stubCheckout } from "./creditsSeed";
import { stubSaveRecipeEdit } from "./editorSeed";
import { signInWithPassword } from "./helpers";
import { importedRecipe, PHOTO_PNG, SOURCE_LINKS, stubImports } from "./snapSeed";
import { TEST_USER } from "./testUser";
import { writeAccountPrefs } from "./prefsSeed";

// Every import here is answered by a stub (snapSeed.ts): a real one spends credits and calls paid models.

test.use({ viewport: { width: 1280, height: 900 } });

test.afterEach(async () => {
  await resetTestUserLanguage();
});

async function openSnap(page: Page) {
  await page.goto("/app/auth?mode=signin&next=%2Fadd");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.getByRole("heading", { level: 1, name: "Snap a recipe" })).toBeVisible();
  await expect(page).toHaveTitle("Snap · Pinch");
}

const linkField = (page: Page) => page.getByLabel("Recipe URL");
const snapButton = (page: Page) => page.getByRole("button", { name: "Snap", exact: true });
/** A Snap's recipe is saved for the cook as it comes in, and opens with this strip (PR #104). */
const savedStrip = (page: Page) => page.getByRole("status").filter({ hasText: "Saved to your Library" });
/** The recipe opened right after an automatic save. */
const JUST_SAVED = /\/app\/recipe\/[0-9a-f-]{36}\?justSaved=1$/;

test("a link from each supported source imports, is saved, and opens", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "extract-recipe": SOURCE_LINKS.map(({ platform, url }) => ({
      body: { status: "full", platform, recipe: importedRecipe(`Pasta from ${platform}`, { platform, original_url: url }) },
    })),
  });
  await openSnap(page);

  for (const { platform, url } of SOURCE_LINKS) {
    await page.goto("/app/add");
    await linkField(page).fill(url);
    await snapButton(page).click();
    // No Save to tap: it's already in the Library.
    await expect(page).toHaveURL(JUST_SAVED);
    await expect(page.locator("#main h1:visible")).toHaveText(`Pasta from ${platform}`);
    await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("spaghetti");
    await expect(savedStrip(page)).toBeVisible();
  }

  await page.goto("/app");
  for (const { platform } of SOURCE_LINKS) {
    await expect(page.getByRole("link", { name: `Pasta from ${platform}` })).toBeVisible();
  }

  // Each call carried its link and an idempotency key, and no guest id (the web needs an account).
  expect(calls.map((call) => call.body.url)).toEqual(SOURCE_LINKS.map((source) => source.url));
  for (const call of calls) {
    expect(typeof call.body.request_id).toBe("string");
    expect(call.body.guest_install_id).toBeUndefined();
  }
});

test("an import that reports its stages ends like any other, recipe or refusal", async ({ page }) => {
  await resetLibrary([]);
  const events = [
    { type: "stage", stage: "reading" },
    { type: "stage", stage: "checking" },
    { type: "stage", stage: "writing" },
    { type: "stage", stage: "finishing" },
    { type: "draft", title: "Leek Soup", ingredients: ["leek", "potato"] },
  ];
  await stubImports(page, {
    "extract-recipe": [
      { events: events.slice(0, 2), body: { status: "failed", platform: "web", code: "not_food", message: "Not food." } },
      { events, body: { status: "full", platform: "web", recipe: importedRecipe("Leek Soup", { platform: "web" }) } },
    ],
  });
  await openSnap(page);
  const asked = page.waitForRequest("**/functions/v1/extract-recipe");
  await linkField(page).fill("https://www.example-recipes.com/a-lamp");
  await snapButton(page).click();
  expect((await asked).headers().accept).toBe("text/event-stream");
  await expect(page.getByRole("alert").filter({ hasText: "food" })).toBeVisible();

  await linkField(page).fill("https://www.example-recipes.com/leek-soup");
  await snapButton(page).click();
  await expect(page).toHaveURL(JUST_SAVED);
  await expect(page.locator("#main h1:visible")).toHaveText("Leek Soup");
});

test.describe("a recipe in another language than the app's (PIN-252)", () => {
  const hebrew = importedRecipe("מרק עדשים כתומות", {
    platform: "web",
    source_language: "he",
    ingredients: [
      { name: "עדשים כתומות", quantity: 1, unit: "כוס" },
      { name: "בצל", quantity: 1, unit: "" },
    ],
    instructions: [
      { step: 1, text: "מטגנים את הבצל עד שהוא מזהיב." },
      { step: 2, text: "מוסיפים את העדשים ומבשלים עד שהן רכות." },
    ],
  });
  const english = {
    title: "Red Lentil Soup",
    ingredients: [
      { name: "red lentils", quantity: 1, unit: "cup" },
      { name: "onion", quantity: 1, unit: "" },
    ],
    instructions: [
      { step: 1, text: "Fry the onion until golden." },
      { step: 2, text: "Add the lentils and cook until soft." },
    ],
  };
  const events = [
    { type: "stage", stage: "reading" },
    { type: "stage", stage: "writing" },
    { type: "stage", stage: "finishing" },
    { type: "draft", title: hebrew.title, ingredients: ["עדשים כתומות", "בצל"] },
    { type: "translation", from: "he", to: "en" },
    { type: "stage", stage: "translating" },
  ];
  /** Every call to translate-recipe the page made: the recipe's own page used to make one, behind a second wait. */
  const translateCalls = (page: Page) => {
    const seen: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/functions/v1/translate-recipe")) seen.push(request.url());
    });
    return seen;
  };
  const snapIt = async (page: Page) => {
    await openSnap(page);
    await linkField(page).fill(SOURCE_LINKS[4].url);
    await snapButton(page).click();
  };

  test("comes translated on the same wait, and opens in the app's language with no second wait", async ({ page }) => {
    await resetLibrary([]);
    const translated = translateCalls(page);
    const calls = await stubImports(page, {
      "extract-recipe": {
        events,
        body: { status: "full", platform: "web", recipe: hebrew, translation: { status: "ok", language: "en", translation_version: 2, recipe: english } },
      },
    });
    await snapIt(page);
    await expect(page).toHaveURL(JUST_SAVED);
    await expect(page.locator("#main h1:visible")).toHaveText("Red Lentil Soup");
    await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("red lentils");
    await expect(savedStrip(page)).toBeVisible();
    expect(calls[0].body).toMatchObject({ app_language: "en", wait_for_translation: true });
    expect(translated).toHaveLength(0);

    // It is stored with the saved recipe: opening it again finds it, and translates nothing.
    await page.reload();
    await expect(page.locator("#main h1:visible")).toHaveText("Red Lentil Soup");
    expect(translated).toHaveLength(0);
  });

  test("opens in its own words, and says so, when the translation didn't make it: no second wait", async ({ page }) => {
    await resetLibrary([]);
    const translated = translateCalls(page);
    await stubImports(page, {
      "extract-recipe": {
        events,
        body: { status: "full", platform: "web", recipe: hebrew, translation: { status: "failed", language: "en", code: "translation_timeout" } },
      },
    });
    await snapIt(page);
    await expect(page).toHaveURL(JUST_SAVED);
    await expect(page.locator("#main h1:visible")).toHaveText(hebrew.title);
    await expect(page.getByText("The translation took too long. Try again in a moment.")).toBeVisible();
    await expect(savedStrip(page)).toBeVisible();
    expect(translated).toHaveLength(0);
  });

  test("is translated by the app on the same wait when the import didn't do it", async ({ page }) => {
    await resetLibrary([]);
    await stubImports(page, {
      // As a server from before this change answers, or after the cook's kitchen changed the words.
      "extract-recipe": { events: events.slice(0, 4), body: { status: "full", platform: "web", recipe: hebrew } },
    });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/functions/v1/translate-recipe", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback();
      await held;
      await route.fulfill({
        status: 200,
        headers: { "Access-Control-Allow-Origin": "*" },
        contentType: "application/json",
        body: JSON.stringify({ status: "ok", target_language: "en", translation_version: 2, recipe: english }),
      });
    });
    const asked = page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/functions/v1/translate-recipe"));
    await snapIt(page);
    await asked;
    // Still the Snap wait, on its last step, with the two languages.
    await expect(page).toHaveURL(/\/app\/add$/);
    await expect(page.locator('li[data-state="now"]')).toContainText("Translating the recipe");
    await expect(page.getByTestId("snap-translation")).toHaveText("HebrewEnglish");
    release();
    await expect(page).toHaveURL(JUST_SAVED);
    await expect(page.locator("#main h1:visible")).toHaveText("Red Lentil Soup");
  });
});

test("a photo chosen from the computer imports and saves", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "extract-recipe": { body: { status: "full", platform: "photo", recipe: importedRecipe("Grandma's Cake", { platform: "photo", extraction_source: "photo" }) } },
  });
  await openSnap(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "card.png", mimeType: "image/png", buffer: PHOTO_PNG });
  await expect(page.locator("#main h1:visible")).toHaveText("Grandma's Cake");
  await expect(page).toHaveURL(JUST_SAVED);
  await expect(savedStrip(page)).toBeVisible();
  expect(calls[0].body.image_mime).toBe("image/jpeg");
  expect(String(calls[0].body.image_base64).length).toBeGreaterThan(100);
  await page.goto("/app");
  await expect(page.getByRole("link", { name: "Grandma's Cake" })).toBeVisible();
});

test("a PDF chosen from the computer imports as is, and one with no recipe says so", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "extract-recipe": [
      { body: { status: "failed", platform: "photo", code: "pdf_no_recipe", message: "Couldn't find a recipe in this PDF." } },
      { body: { status: "full", platform: "photo", recipe: importedRecipe("Printed Lasagne", { platform: "photo", extraction_source: "photo" }) } },
    ],
  });
  await openSnap(page);
  const pdf = { name: "lasagne.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nLasagne\n%%EOF") };

  await page.locator('input[type="file"]').setInputFiles(pdf);
  await expect(page.getByRole("alert").filter({ hasText: "Couldn’t find a recipe in this PDF" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.locator('input[type="file"]').setInputFiles(pdf);
  await expect(page.locator("#main h1:visible")).toHaveText("Printed Lasagne");
  expect(calls[1].body.pdf_base64).toBe(pdf.buffer.toString("base64"));
  expect(calls[1].body.image_base64).toBeUndefined();
});

test("a photo dropped onto the page imports", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "extract-recipe": { body: { status: "full", platform: "photo", recipe: importedRecipe("Dropped Soup", { platform: "photo" }) } },
  });
  await openSnap(page);
  const data = await page.evaluateHandle((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "soup.png", { type: "image/png" }));
    return transfer;
  }, PHOTO_PNG.toString("base64"));
  await page.dispatchEvent("#main", "dragenter", { dataTransfer: data });
  await page.dispatchEvent("#main", "drop", { dataTransfer: data });
  await expect(page.locator("#main h1:visible")).toHaveText("Dropped Soup");
  expect(calls).toHaveLength(1);
});

test.describe("pasting", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("Ctrl+V anywhere on the page imports a copied link", async ({ page }) => {
    await resetLibrary([]);
    const { platform, url } = SOURCE_LINKS[0];
    const calls = await stubImports(page, {
      "extract-recipe": { body: { status: "full", platform, recipe: importedRecipe("Pasted Pasta", { platform, original_url: url }) } },
    });
    await openSnap(page);
    // Copied with a few words around it, as a share sheet does; then a real keyboard paste, outside any field.
    await page.evaluate((link) => navigator.clipboard.writeText(`Try this: ${link}`), url);
    await page.locator("#main h1:visible").click();
    await page.keyboard.press("Control+V");
    await expect(page.locator("#main h1:visible")).toHaveText("Pasted Pasta");
    expect(calls.map((call) => call.fn)).toEqual(["extract-recipe"]);
  });

  test("pasting a link already in the library opens it, without importing again", async ({ page }) => {
    const { url } = SOURCE_LINKS[0];
    await resetLibrary([{ title: "Saved Before", original_url: url, platform: "youtube" }]);
    const calls = await stubImports(page, {});
    await openSnap(page);
    await page.evaluate((link) => navigator.clipboard.writeText(link), url);
    await page.locator("#main h1:visible").click();
    await page.keyboard.press("Control+V");
    await expect(page).toHaveURL(/\/app\/recipe\/[0-9a-f-]{36}$/);
    await expect(page.locator("#main h1:visible")).toHaveText("Saved Before");
    expect(calls).toHaveLength(0);
  });
});

test("Guess the recipe guesses from a food link", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "invent-recipe": {
      body: { status: "full", platform: "instagram", recipe: importedRecipe("Guessed Ramen", { extraction_source: "invented", original_url: SOURCE_LINKS[1].url }) },
    },
  });
  await openSnap(page);
  // The radio itself is visually hidden inside its label, so click the label, as a person does.
  await page.locator("label").filter({ has: page.getByRole("radio", { name: "Guess the recipe" }) }).click();
  await expect(page.getByRole("radio", { name: "Guess the recipe" })).toBeChecked();
  await expect(page.getByRole("heading", { level: 1, name: "Guess the recipe" })).toBeVisible();
  await page.getByLabel("Food link").fill(SOURCE_LINKS[1].url);
  await page.getByRole("button", { name: "Guess the recipe", exact: true }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("Guessed Ramen");
  await expect(page.getByText("Guessed", { exact: true }).first()).toBeVisible();
  expect(calls[0]).toMatchObject({ fn: "invent-recipe", body: { url: SOURCE_LINKS[1].url, language: "en" } });
});

test("a dish without a written recipe offers Guess the recipe", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "extract-recipe": { body: { status: "failed", platform: "tiktok", code: "looks_like_dish", dish_guess: "pad thai" } },
    "invent-recipe": { body: { status: "full", platform: "tiktok", recipe: importedRecipe("Pad Thai", { extraction_source: "invented" }) } },
  });
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[2].url);
  await snapButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Guess the recipe?" });
  await expect(dialog).toContainText("This looks like pad thai");
  await expect(dialog.getByRole("button", { name: "It has a recipe — read it" })).toBeVisible();
  await dialog.getByRole("button", { name: "Guess the recipe" }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("Pad Thai");
  expect(calls[1]).toMatchObject({ fn: "invent-recipe", body: { already_gated: true } });
});

test("a body scrub: says it is not for eating, with no guess offered", async ({ page }) => {
  await resetLibrary([]);
  await stubImports(page, { "extract-recipe": { body: { status: "failed", platform: "tiktok", code: "not_food", not_eaten: true, message: "Server words." } } });
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[2].url);
  await snapButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "This is something to use, not to eat." })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert").getByRole("button", { name: "Guess the recipe" })).toHaveCount(0);
});

test("failures say what the mobile app says, and nothing opens", async ({ page }) => {
  await resetLibrary([]);
  await stubImports(page, {
    "extract-recipe": [
      { body: { status: "failed", platform: "web", code: "not_food" } },
      { status: 402, body: { status: "failed", platform: "web", code: "insufficient_credits", message: "No credits" } },
      { body: { status: "partial", platform: "web", recipe: importedRecipe("Half Soup", { instructions: [], extraction_status: "partial" }) } },
      { body: { status: "failed", platform: "web", message: "Couldn’t find a recipe on that page." } },
      // No answer (a gateway timeout): friendly words, never the client library's text.
      { status: 504, body: {} },
    ],
  });
  await openSnap(page);
  const url = SOURCE_LINKS[4].url;

  await linkField(page).fill(url);
  await snapButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "That doesn’t look like food or a recipe." })).toBeVisible();

  await linkField(page).fill(url);
  await snapButton(page).click();
  // The out-of-credits prompt opens by itself. Closed, the banner still says why, and opens it again.
  const prompt = page.getByRole("dialog", { name: "You’re out of credits" });
  await expect(prompt).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(prompt).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "You’ve used all 10 free recipe credits this month." })).toBeVisible();
  await page.getByRole("status").getByRole("button", { name: "Buy credits" }).click();
  await expect(prompt).toBeVisible();
  await page.keyboard.press("Escape");

  await linkField(page).fill(url);
  await snapButton(page).click();
  await expect(page.getByText("We couldn’t find the whole recipe")).toBeVisible();

  await linkField(page).fill(url);
  await snapButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn’t find a recipe on that page." })).toBeVisible();

  await linkField(page).fill(url);
  await snapButton(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Something went wrong. Try again." })).toBeVisible();
  await expect(page.getByText(/Edge Function/)).toHaveCount(0);
  await expect(page).toHaveURL(/\/app\/add$/);
});

test("with no credits an import never starts, and is kept for the admin Logs", async ({ page }) => {
  const since = new Date(Date.now() - 1000).toISOString();
  const user = await createCreditsUser({ freeUsed: 10 });
  const calls = await stubImports(page, {});
  await page.goto("/app/auth?mode=signin&next=%2Fadd");
  await signInWithPassword(page, user.email, user.password);
  await expect(page.getByRole("heading", { level: 1, name: "Snap a recipe" })).toBeVisible();

  await linkField(page).fill("https://www.facebook.com/reel/1234567890123456");
  await snapButton(page).click();

  // What happened, when the free credits come back, and packs to buy.
  const prompt = page.getByRole("dialog", { name: "You’re out of credits" });
  await expect(prompt).toContainText("wait for your 10 free credits on");
  await expect(prompt.getByRole("button", { name: /^Buy 10 recipe credits/ })).toBeVisible();
  expect(calls).toEqual([]);
  await expect
    .poll(async () => (await productEvents({ since, name: "import_out_of_credits" })).find((row) => row.user_id === user.id)?.properties)
    .toMatchObject({ mode: "extract", recipe_platform: "facebook" });
});

test("buying from the out-of-credits prompt opens the checkout, comes back to Snap with the link still there, and the import then runs", async ({ page }) => {
  const user = await createCreditsUser({ freeUsed: 10 });
  const checkouts = await stubCheckout(page);
  await page.goto("/app/auth?mode=signin&next=%2Fadd");
  await signInWithPassword(page, user.email, user.password);
  await expect(page.getByRole("heading", { level: 1, name: "Snap a recipe" })).toBeVisible();
  const url = SOURCE_LINKS[4].url;
  await linkField(page).fill(url);
  await snapButton(page).click();

  const prompt = page.getByRole("dialog", { name: "You’re out of credits" });
  await prompt.getByRole("button", { name: /^Buy 30 recipe credits/ }).click();
  await expect(page).toHaveURL(FAKE_POLAR_CHECKOUT);
  expect(checkouts).toEqual([{ pack_id: "pinch_credits_30", return_url: "http://localhost:3100/app/add" }]);

  // Polar takes the payment and sends the buyer back to Snap.
  await grantPolarPurchase(user.id, 30);
  await page.goto("/app/add?checkout_id=chk_e2e_prompt");
  await expect(page.getByText("30 credits were added to your account.")).toBeVisible();
  await page.getByRole("button", { name: "Great" }).click();
  await expect(prompt).toHaveCount(0);

  // The link they wanted is still there: one click gets the recipe.
  await expect(linkField(page)).toHaveValue(url);
  const calls = await stubImports(page, {
    "extract-recipe": { body: { status: "full", platform: "web", recipe: importedRecipe("Paid Pasta", { original_url: url }) } },
  });
  await snapButton(page).click();
  await expect(page).toHaveURL(JUST_SAVED);
  await expect(prompt).toHaveCount(0);
  expect(calls).toHaveLength(1);
});

test("a link that is already saved opens the saved recipe, without importing", async ({ page }) => {
  const [id] = await resetLibrary([{ title: "Saved Pasta", original_url: SOURCE_LINKS[4].url }]);
  const calls = await stubImports(page, {});
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[4].url);
  await expect(page.getByText("This link was already in your Library.")).toBeVisible();
  await snapButton(page).click();
  await expect(page).toHaveURL(new RegExp(`/app/recipe/${id}$`));
  await expect(page.locator("#main h1:visible")).toHaveText("Saved Pasta");
  expect(calls).toHaveLength(0);
});

test("Remove takes a recipe that was just saved back out, and goes back to Snap", async ({ page }) => {
  await resetLibrary([]);
  await stubImports(page, { "extract-recipe": { body: { status: "full", platform: "web", recipe: importedRecipe("Unwanted Stew") } } });
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[4].url);
  await snapButton(page).click();
  await expect(page).toHaveURL(JUST_SAVED);
  await savedStrip(page).getByRole("button", { name: "Remove" }).click();
  // It cost a credit, so it asks first and says the credit isn't given back.
  const confirm = page.getByRole("dialog", { name: "Remove this recipe?" });
  await expect(confirm).toContainText("the credit it used isn't given back");
  await confirm.getByRole("button", { name: "Remove" }).click();
  await expect(page).toHaveURL(/\/app\/add$/);
  await expect(page.getByText("Removed from your Library")).toBeVisible();
  await page.goto("/app");
  await expect(page.getByRole("link", { name: "Unwanted Stew" })).toHaveCount(0);
});

test("when the save fails, the preview keeps the recipe, and Discard drops it", async ({ page }) => {
  await resetLibrary([]);
  await stubImports(page, { "extract-recipe": { body: { status: "full", platform: "web", recipe: importedRecipe("Unwanted Stew") } } });
  // The automatic save can't reach the database: the paid import must not be lost.
  const failSaves = async (route: Route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 503, json: { message: "Service unavailable" } }) : route.fallback();
  const recipesTable = (url: URL) => url.pathname.endsWith("/rest/v1/recipes");
  await page.route(recipesTable, failSaves);
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[4].url);
  await snapButton(page).click();
  await expect(page).toHaveURL(/\/app\/recipe\/preview$/);
  await expect(page.locator("#main h1:visible")).toHaveText("Unwanted Stew");
  await expect(page.getByRole("button", { name: "Save recipe" })).toBeVisible();
  // A reload keeps it.
  await page.reload();
  await expect(page.locator("#main h1:visible")).toHaveText("Unwanted Stew");
  await page.unroute(recipesTable, failSaves);
  await page.getByRole("button", { name: /Discard|web\.snap\.discard/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /Discard|web\.snap\.discard/ }).click();
  await expect(page).toHaveURL(/\/app\/add$/);
  await page.goto("/app/recipe/preview");
  await expect(page.getByText("Nothing to preview yet. Snap a recipe first.")).toBeVisible();
});

test("a link that can't be read offers ways on, and Try again gets the recipe", async ({ page }) => {
  await resetLibrary([]);
  const calls = await stubImports(page, {
    "extract-recipe": [
      { body: { status: "failed", platform: "tiktok", code: "extraction_timeout" } },
      { body: { status: "full", platform: "tiktok", recipe: importedRecipe("Second Try Noodles", { platform: "tiktok", original_url: SOURCE_LINKS[2].url }) } },
    ],
  });
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[2].url);
  await snapButton(page).click();
  const alert = page.getByRole("alert").filter({ hasText: "took too long" });
  await expect(alert).toContainText("Other ways to get this recipe:");
  await expect(alert.getByRole("button", { name: "Use a screenshot" })).toBeVisible();
  await expect(alert.getByRole("button", { name: "Guess the recipe" })).toBeVisible();
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(page).toHaveURL(JUST_SAVED);
  await expect(page.locator("#main h1:visible")).toHaveText("Second Try Noodles");
  expect(calls.map((call) => call.body.url)).toEqual([SOURCE_LINKS[2].url, SOURCE_LINKS[2].url]);
});

test("a partial import opens in the editor to be finished, and saves (PIN-146)", async ({ page }) => {
  await resetLibrary([]);
  await stubImports(page, {
    "extract-recipe": { body: { status: "partial", platform: "web", recipe: importedRecipe("Half Soup", { instructions: [], extraction_status: "partial", original_url: SOURCE_LINKS[4].url }) } },
  });
  await stubSaveRecipeEdit(page, undefined, { othersFallBack: true });
  await openSnap(page);
  await linkField(page).fill(SOURCE_LINKS[4].url);
  await snapButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: "Want to add the steps yourself?" })).toBeVisible();
  await page.getByRole("link", { name: "Fill it in myself" }).click();
  await expect(page).toHaveURL(/\/app\/recipe\/edit\?from=import$/);
  await expect(page.getByRole("heading", { level: 1, name: "Finish the recipe" })).toBeVisible();
  await expect(page.getByText("The source left out the steps.")).toBeVisible();
  // The empty step the source left out has the focus.
  await page.keyboard.type("Simmer for 20 minutes.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("Half Soup");
  await expect(page.getByText("Simmer for 20 minutes.")).toBeVisible();
});

test.describe("phone, in Hebrew", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("reads right to left and nothing runs off the side", async ({ page }) => {
    await resetLibrary([]);
    await stubImports(page, {});
    await openSnap(page);
    await writeAccountPrefs({ locale: "he" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1, name: "שליפת מתכון" })).toBeVisible();
    await expect(page.getByLabel("קישור למתכון")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await writeAccountPrefs({ locale: "en" });
  });
});
