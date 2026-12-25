import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage } from "./admin";
import { signInWithPassword } from "./helpers";
import { creditState, HUB_TITLE_PREFIX, hubTitles, resetHub, setKitchenDiets, type SeedCard } from "./hubSeed";
import { TEST_USER } from "./testUser";
import { writeAccountPrefs } from "./prefsSeed";

// Five cards with known sources, saves, tags, diets and ages. Popular order: Ramen, Pancakes, Salad, Curry, Tacos.
const FIVE: SeedCard[] = [
  { name: "Ramen", platform: "youtube", save_count: 9, tags: ["e2e-soup", "e2e-dinner"], createdSecondsAgo: 50 },
  { name: "Pancakes", platform: "web", save_count: 7, tags: ["e2e-breakfast"], createdSecondsAgo: 40 },
  { name: "Salad", platform: "instagram", save_count: 5, tags: ["e2e-dinner"], diets: ["vegan"], createdSecondsAgo: 10 },
  { name: "Curry", platform: "youtube", save_count: 3, tags: ["e2e-dinner"], diets: ["vegan", "gluten_free"], createdSecondsAgo: 20 },
  { name: "Tacos", platform: "tiktok", save_count: 1, tags: ["e2e-dinner"], createdSecondsAgo: 30 },
];

const titles = (names: string[]) => names.map((name) => `${HUB_TITLE_PREFIX} ${name}`);

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async () => {
  await setKitchenDiets([]);
  await resetLibrary([]);
});

test.afterEach(async () => {
  await setKitchenDiets([]);
  await resetTestUserLanguage();
});

test.afterAll(async () => {
  await resetHub([]);
  await resetLibrary([]);
});

async function signIn(page: Page) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

/** Seeds the Hub, signs in and opens it, searched down to the seeded cards. */
async function openHub(page: Page, cards: SeedCard[] = FIVE, query = `?q=${encodeURIComponent(HUB_TITLE_PREFIX)}`) {
  const seeded = await resetHub(cards);
  await signIn(page);
  await page.goto(`/app/hub${query}`);
  await expect(page.locator("#main h1:visible")).toHaveText("Cooking Hub");
  return seeded;
}

const cardTitles = (page: Page) => page.locator("#main article:visible h3");
const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search the Hub" });

test("search and filters give the same recipes, in the same order, as the mobile app's query", async ({ page }) => {
  await openHub(page);
  await expect(page).toHaveTitle("Hub · Pinch");
  await expect(cardTitles(page)).toHaveText(await hubTitles({ search: HUB_TITLE_PREFIX }));
  await expect(cardTitles(page)).toHaveText(titles(["Ramen", "Pancakes", "Salad", "Curry", "Tacos"]));
  const filter = page.getByRole("button", { name: /^Filter/ });
  await filter.click();

  // Source.
  await page.getByRole("button", { name: "YouTube" }).click();
  await expect(page).toHaveURL(/source=youtube/);
  await expect(cardTitles(page)).toHaveText(await hubTitles({ search: HUB_TITLE_PREFIX, platform: "youtube" }));
  await expect(cardTitles(page)).toHaveText(titles(["Ramen", "Curry"]));

  // Sort. The chip over the list says the same.
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("button", { name: "Newest" }).click();
  await expect(page.getByRole("button", { name: "New", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/sort=newest/);
  await expect(cardTitles(page)).toHaveText(await hubTitles({ search: HUB_TITLE_PREFIX, sort: "newest" }));
  await expect(cardTitles(page)).toHaveText(titles(["Salad", "Curry", "Tacos", "Pancakes", "Ramen"]));

  // Tags (from the address: the popular-tag chips depend on every card in the database).
  await page.goto(`/app/hub?q=${encodeURIComponent(HUB_TITLE_PREFIX)}&tag=e2e-soup,e2e-breakfast`);
  await expect(filter).toContainText("2");
  await filter.click();
  await expect(page.getByRole("button", { name: /^e2e-soup$/i })).toHaveAttribute("aria-pressed", "true");
  await expect(cardTitles(page)).toHaveText(await hubTitles({ search: HUB_TITLE_PREFIX, tags: ["e2e-soup", "e2e-breakfast"] }));
  await expect(cardTitles(page)).toHaveText(titles(["Ramen", "Pancakes"]));
  await page.getByRole("button", { name: /^e2e-soup$/i }).click();
  await expect(cardTitles(page)).toHaveText(titles(["Pancakes"]));
  await expect(page).toHaveURL(/tag=e2e-breakfast$/);
});

test("the chips: Quick and Vegetarian leave out what doesn't fit, or wasn't checked", async ({ page }) => {
  await openHub(page, [
    { name: "Hummus", save_count: 4, minutes: 10, diets: ["vegan", "vegetarian"] },
    { name: "Lasagne", save_count: 3, minutes: 90, diets: ["vegetarian"] },
    { name: "Steak", save_count: 2, minutes: 20, diets: [] },
    { name: "Stew", save_count: 1, minutes: null },
  ]);
  await expect(cardTitles(page)).toHaveText(titles(["Hummus", "Lasagne", "Steak", "Stew"]));
  const chips = page.getByRole("group", { name: "Kinds of recipes" });
  await chips.getByRole("button", { name: "Quick" }).click();
  await expect(cardTitles(page)).toHaveText(titles(["Hummus", "Steak"]));
  await expect(page).toHaveURL(/quick=under30$/);
  await chips.getByRole("button", { name: "Vegetarian" }).click();
  await expect(cardTitles(page)).toHaveText(titles(["Hummus", "Lasagne"]));
  await chips.getByRole("button", { name: "Popular" }).click();
  await expect(cardTitles(page)).toHaveCount(4);
});

test("protein: the filter goes by one serving, and the sort puts the most first (PIN-166)", async ({ page }) => {
  await openHub(page, [
    { name: "Soup", save_count: 4, protein: 100, servings: 10 },
    { name: "Chicken", save_count: 3, protein: 80, servings: 2 },
    { name: "Steak", save_count: 2, protein: 60, servings: 1 },
    { name: "Stew", save_count: 1 },
  ]);
  await page.getByRole("button", { name: /^Filter/ }).click();
  await page.getByRole("button", { name: "Most protein" }).click();
  await expect(cardTitles(page)).toHaveText(titles(["Steak", "Chicken", "Soup", "Stew"]));
  await expect(page).toHaveURL(/sort=protein/);
  await page.getByRole("checkbox", { name: "30 g protein or more per serving" }).check();
  await expect(cardTitles(page)).toHaveText(titles(["Steak", "Chicken"]));
  await page.reload();
  await expect(cardTitles(page)).toHaveText(titles(["Steak", "Chicken"]));
});

test("a recipe is saved from its card, free, and the card then opens it", async ({ page }) => {
  await openHub(page);
  const before = await creditState();
  const name = `${HUB_TITLE_PREFIX} Pancakes`;
  await page.getByRole("button", { name: `Save ${name} to your Library` }).click();
  const saved = page.getByRole("link", { name: `${name} is in your Library. Open it` });
  await expect(saved).toBeVisible();
  await expect(page.getByRole("navigation", { name: "My Library or the Hub" })).toContainText("1 recipe");
  expect(await creditState()).toEqual(before);

  // Still saved after a reload.
  await page.reload();
  await saved.click();
  await expect(page).toHaveURL(/\/app\/recipe\/[0-9a-f-]{36}$/);
  await expect(page.locator("#main h1:visible")).toHaveText(name);
});

test("a save that fails is put back, with a message", async ({ page }) => {
  await openHub(page);
  await page.route("**/rest/v1/rpc/claim_recipe_card", (route) => route.abort());
  const save = page.getByRole("button", { name: `Save ${HUB_TITLE_PREFIX} Salad to your Library` });
  await save.click();
  await expect(page.getByText("Couldn’t save the recipe. Try again.")).toBeVisible();
  await expect(save).toBeVisible();
});

test("recipes that fit your diets come first", async ({ page }) => {
  await setKitchenDiets(["vegan", "gluten_free"]);
  await openHub(page);
  await expect(cardTitles(page)).toHaveText(await hubTitles({ search: HUB_TITLE_PREFIX, diets: ["gluten_free", "vegan"] }));
  // Curry fits both diets, Salad one, then the rest by popularity.
  await expect(cardTitles(page)).toHaveText(titles(["Curry", "Salad", "Ramen", "Pancakes", "Tacos"]));
  await page.getByRole("button", { name: /^Filter/ }).click();
  await expect(page.locator("#main")).toContainText("Recipes that fit Gluten-free and Vegan come first.", { ignoreCase: true });
});

test("recipes with your allergies come last and ones with foods you don't like lower, with a flag (PIN-180)", async ({ page }) => {
  await setKitchenDiets(["halal"], { allergies: ["peanuts"], dislikes: ["Onion"] });
  await openHub(page, [
    { name: "Satay", save_count: 9, ingredients: ["chicken", "peanut butter"], contains: ["peanuts"], diets: ["halal"] },
    { name: "Onion soup", save_count: 7, ingredients: ["onion", "stock"], contains: ["onion"], diets: ["halal"] },
    { name: "Rice bowl", save_count: 5, ingredients: ["rice", "egg"], contains: ["eggs"], diets: ["halal"] },
    { name: "Pork buns", save_count: 3, ingredients: ["pork", "flour"], contains: ["pork", "gluten"] },
  ]);
  await expect(cardTitles(page)).toHaveText(
    await hubTitles({ search: HUB_TITLE_PREFIX, diets: ["halal"], allergens: ["peanuts"], dislikes: ["onion"] }),
  );
  // Halal first, a disliked food lower among them, the peanut recipe last although it is halal and the most saved.
  await expect(cardTitles(page)).toHaveText(titles(["Rice bowl", "Onion soup", "Pork buns", "Satay"]));
  await expect(page.locator("#main article:visible").last()).toContainText("Has ingredients from your allergies: Peanuts");
  await expect(page.locator("#main article:visible").nth(1)).toContainText("Has foods you don’t like: Onion");
  await page.getByRole("button", { name: /^Filter/ }).click();
  await expect(page.locator("#main")).toContainText("Recipes with your allergies come last.");
  await expect(page.locator("#main")).toContainText("Halal");
});

test("'/' jumps to the search, Escape clears it, and no matches says so", async ({ page }) => {
  await openHub(page, FIVE, "");
  await page.keyboard.press("/");
  await expect(searchBox(page)).toBeFocused();

  await page.keyboard.type(`${HUB_TITLE_PREFIX} no such recipe`);
  await expect(page.getByRole("heading", { name: "No recipes match" })).toBeVisible();
  await page.locator("[data-track='hub.filters.clear']").click();
  await expect(searchBox(page)).toHaveValue("");
  await expect(page.getByRole("heading", { name: "No recipes match" })).toHaveCount(0);

  await searchBox(page).fill("Ramen");
  await searchBox(page).press("Escape");
  await expect(searchBox(page)).toHaveValue("");
});

test("adding a Hub recipe puts it in the library, free, and then it opens from there", async ({ page }) => {
  await openHub(page);
  const before = await creditState();

  await page.getByRole("link", { name: `${HUB_TITLE_PREFIX} Pancakes` }).click();
  await expect(page).toHaveURL(/\/app\/hub\/[0-9a-f-]{36}$/);
  const hubUrl = page.url();
  await expect(page.locator("#main h1:visible")).toHaveText(`${HUB_TITLE_PREFIX} Pancakes`);
  await expect(page.getByRole("region", { name: "Ingredients" })).toContainText("flour");
  // Read-only: no heart.
  await expect(page.getByRole("button", { name: /favorites/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Add to Library" }).click();
  await expect(page).toHaveURL(/\/app\/recipe\/[0-9a-f-]{36}$/);
  const recipeUrl = page.url();
  await expect(page.locator("#main h1:visible")).toHaveText(`${HUB_TITLE_PREFIX} Pancakes`);
  expect(await creditState()).toEqual(before);

  // It is in the Library now.
  await page.goto("/app");
  await expect(page.getByRole("link", { name: `${HUB_TITLE_PREFIX} Pancakes` })).toBeVisible();

  // And the Hub recipe now opens the saved copy.
  await page.goto(hubUrl);
  await expect(page.getByRole("button", { name: "Add to Library" })).toHaveCount(0);
  await page.getByRole("link", { name: "Open in Library" }).click();
  await expect(page).toHaveURL(recipeUrl);

  // Back to Hub keeps the search.
  await page.goto(hubUrl);
  await page.getByRole("link", { name: "Back to Hub" }).click();
  await expect(searchBox(page)).toHaveValue(HUB_TITLE_PREFIX);
});

test("the public page's link, /hub/<id> or /hub/<slug>, opens the Hub recipe", async ({ page }) => {
  const [ramen] = await resetHub(FIVE);
  await signIn(page);
  await page.goto(`/app/hub/${ramen.id}`);
  await expect(page.locator("#main h1:visible")).toHaveText(ramen.title);
  await page.goto(`/app/hub/${ramen.public_slug}`);
  await expect(page.locator("#main h1:visible")).toHaveText(ramen.title);
  await expect(page.getByRole("button", { name: "Add to Library" })).toBeVisible();
});

test("a Hub recipe that is gone says so, with a way back", async ({ page }) => {
  await resetHub([]);
  await signIn(page);
  await page.goto("/app/hub/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "This Hub recipe is no longer available." })).toBeVisible();
  await page.getByRole("link", { name: "Back to Hub" }).click();
  await expect(page).toHaveURL(/\/app\/hub$/);
});

test("more recipes load as you scroll", async ({ page }) => {
  const many: SeedCard[] = Array.from({ length: 45 }, (_, index) => ({ name: `Bulk ${String(index + 1).padStart(2, "0")}`, save_count: 100 - index }));
  await openHub(page, many, `?q=${encodeURIComponent(`${HUB_TITLE_PREFIX} Bulk`)}`);
  await expect(page.getByText("45 recipes", { exact: true })).toBeVisible();
  await expect(cardTitles(page)).toHaveCount(40);
  await cardTitles(page).last().scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 4000);
  await expect(cardTitles(page)).toHaveCount(45);
  await expect(cardTitles(page).last()).toHaveText(`${HUB_TITLE_PREFIX} Bulk 45`);
});

test("when the Hub can't load, it says so and tries again", async ({ page }) => {
  await resetHub(FIVE);
  await signIn(page);
  await page.route("**/rest/v1/rpc/hub_cards*", (route) => route.abort());
  await page.goto(`/app/hub?q=${encodeURIComponent(HUB_TITLE_PREFIX)}`);
  await expect(page.getByRole("heading", { name: "Couldn’t load the Hub" })).toBeVisible();

  await page.unroute("**/rest/v1/rpc/hub_cards*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(cardTitles(page)).toHaveCount(5);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("fits the screen in English and Hebrew, and opens a recipe", async ({ page }) => {
    await openHub(page);
    await expect(cardTitles(page)).toHaveCount(5);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);

    await writeAccountPrefs({ locale: "he" });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("searchbox", { name: "חיפוש ב־Hub" })).toHaveValue(HUB_TITLE_PREFIX);
    await expect(cardTitles(page)).toHaveCount(5);
    expect(await overflow()).toBeLessThanOrEqual(0);

    await page.getByRole("link", { name: `${HUB_TITLE_PREFIX} Ramen` }).click();
    await expect(page.getByRole("button", { name: "הוספה למתכונים שלי"})).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    await writeAccountPrefs({ locale: "en" });
  });
});
