import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { readShoppingList, resetShoppingList, setPantryStaples } from "./listSeed";
import { resetPantry } from "./pantrySeed";
import { addPlanMeals, readMealPlan, resetMealPlan } from "./planSeed";
import { TEST_USER } from "./testUser";

/** The top of the Library (PIN-161): tonight's pick, the Snap bar, the list tile and "cooked this week". */

const KITCHEN: SeedRecipe[] = [
  { title: "Lemon Pasta", estimated_time_minutes: 25, effort_level: "Easy", servings: 4, tags: ["pasta", "vegetarian"], createdSecondsAgo: 1 },
  { title: "Miso Soup", estimated_time_minutes: 15, effort_level: "Easy", servings: 2, platform: "tiktok", original_url: "https://www.tiktok.com/@lazy.chef/video/7312345678901234567", createdSecondsAgo: 2 },
  { title: "Beef Ragu", estimated_time_minutes: 195, effort_level: "Medium", createdSecondsAgo: 3 },
  { title: "Banana Bread", estimated_time_minutes: 70, effort_level: "Easy", cookedDaysAgo: 2, createdSecondsAgo: 4 },
  { title: "Old Favourite", estimated_time_minutes: 20, effort_level: "Easy", cookedDaysAgo: 30, createdSecondsAgo: 5 },
];

test.use({ viewport: { width: 1280, height: 900 } });

test.afterEach(async () => {
  await resetTestUserLanguage();
  await resetShoppingList();
});

async function openLibrary(page: Page, recipes: SeedRecipe[] = KITCHEN) {
  await resetLibrary(recipes);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

const pick = (page: Page) => page.getByTestId("tonights-pick");
const cards = (page: Page) => page.locator("#main article:visible");

test("tonight's pick is a new, quick recipe that hasn't been cooked, and stays the same after a reload", async ({ page }) => {
  await openLibrary(page);
  // Only Lemon Pasta and Miso Soup are new, never cooked and fit "Cook tonight".
  const title = await pick(page).getByRole("heading").innerText();
  expect(["Lemon Pasta", "Miso Soup"]).toContain(title);
  await expect(pick(page)).toContainText("Tonight’s pick");
  await expect(pick(page).getByRole("link", { name: "Start cooking" })).toHaveAttribute("href", /\/app\/recipe\/[0-9a-f-]{36}\?cook=1$/);

  await page.reload();
  await expect(pick(page).getByRole("heading")).toHaveText(title);
});

test("show me another moves to the next pick, and that one is remembered", async ({ page }) => {
  await openLibrary(page);
  const first = await pick(page).getByRole("heading").innerText();
  await pick(page).getByRole("button", { name: "Show me another" }).click();
  const second = await pick(page).getByRole("heading").innerText();
  expect(second).not.toBe(first);
  expect(["Lemon Pasta", "Miso Soup"]).toContain(second);

  await page.reload();
  await expect(pick(page).getByRole("heading")).toHaveText(second);
});

test("the pick says where it was saved from, and the photo opens the recipe", async ({ page }) => {
  await openLibrary(page, [KITCHEN[1]]);
  await expect(pick(page)).toContainText("15 min · 2 servings · saved from TikTok @lazy.chef");
  // One recipe: nothing else to offer.
  await expect(pick(page).getByRole("button", { name: "Show me another" })).toHaveCount(0);
  await pick(page).getByRole("link", { name: "Open the recipe" }).click();
  await expect(page).toHaveURL(/\/app\/recipe\/[0-9a-f-]{36}$/);
  await expect(page.locator("#main h1:visible")).toHaveText("Miso Soup");
});

test("cooked this week counts what was cooked in the last seven days", async ({ page }) => {
  await openLibrary(page);
  await expect(page.getByTestId("cooked-this-week")).toContainText("1 cooked this week");
});

test("the one-tap filters narrow the list, and the address keeps them", async ({ page }) => {
  await openLibrary(page);
  await page.getByRole("button", { name: "Under 30 min" }).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(page).toHaveURL(/\?quick=under30$/);

  await page.getByRole("button", { name: "From TikTok" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Miso Soup");

  await page.reload();
  await expect(page.getByRole("button", { name: "From TikTok" })).toHaveAttribute("aria-pressed", "true");
  await expect(cards(page)).toHaveCount(1);

  await page.getByRole("group", { name: "Quick filters" }).getByRole("button", { name: "All", exact: true }).click();
  await expect(cards(page)).toHaveCount(5);
  await page.getByRole("button", { name: "Never cooked" }).click();
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Never cooked" }).click();
  await page.getByRole("button", { name: "Veggie" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Lemon Pasta");
});

test("a card says where its recipe came from", async ({ page }) => {
  await openLibrary(page);
  await expect(cards(page).filter({ hasText: "Miso Soup" })).toContainText("TikTok");
  await expect(cards(page).filter({ hasText: "Lemon Pasta" })).toContainText("Website");
});

test("the list tile shows what is left and ticks items off", async ({ page }) => {
  await resetShoppingList([{ name: "eggs" }, { name: "crushed tomatoes" }, { name: "feta" }, { name: "parsley" }, { name: "olive oil", checked: true }]);
  await openLibrary(page);
  const tile = page.getByTestId("list-tile");
  await expect(tile.getByRole("heading")).toContainText("List · 4 left");
  await expect(tile.getByRole("checkbox")).toHaveCount(3);
  await expect(tile.getByRole("link", { name: "+1 more" })).toHaveAttribute("href", "/app/list");

  await tile.getByRole("checkbox", { name: "eggs" }).check();
  await expect(tile.getByRole("heading")).toContainText("List · 3 left");
  // Still there, struck through, so the rows don't jump.
  await expect(tile.getByRole("checkbox", { name: "eggs" })).toBeChecked();
  await expect.poll(async () => (await readShoppingList()).find((row) => row.name === "eggs")?.checked).toBe(true);
});

test("Ctrl+K puts the cursor in the Snap bar, and the credit balance sits beside it", async ({ page }) => {
  await openLibrary(page);
  await page.locator("#main h1:visible").click();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("searchbox", { name: "Snap a recipe or search yours" })).toBeFocused();
  await expect(page.locator("#main").getByRole("link", { name: /credits available$/ })).toHaveAttribute("href", "/app/settings/credits");
});

test("away from the Library, Ctrl+K opens the Snap bar, and a search lands in the Library", async ({ page }) => {
  await openLibrary(page);
  await page.goto("/app/list");
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Snap or search" });
  await dialog.getByRole("searchbox").fill("pasta");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\?q=pasta$/);
  await expect(cards(page)).toHaveCount(1);
  // Searching puts the results right under the bar: the tiles step aside.
  await expect(pick(page)).toHaveCount(0);
});

test("a link in the Snap bar goes to Snap and starts the import", async ({ page }) => {
  await openLibrary(page);
  // The import never answers; what matters is that Snap took the link and began.
  await page.route("**/functions/v1/extract-recipe", () => new Promise(() => {}));
  const bar = page.getByRole("searchbox", { name: "Snap a recipe or search yours" });
  await bar.fill("https://www.tiktok.com/@cook/video/7399999999999999999");
  // A link isn't a search: the list stays whole.
  await expect(cards(page)).toHaveCount(5);
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/app\/add$/);
  await expect(page.getByRole("progressbar")).toBeVisible();
});

// ── PIN-195: what's at home, on the pick ─────────────────────────────────────

const ing = (names: string[]) => names.map((name) => ({ name, quantity: 1, unit: "" }));

const COOKABLE: SeedRecipe[] = [
  { title: "Saffron Risotto", estimated_time_minutes: 40, effort_level: "Easy", ingredients: ing(["arborio rice", "saffron", "parmesan", "white wine", "eggs"]), createdSecondsAgo: 1 },
  { title: "Pantry Omelette", estimated_time_minutes: 10, effort_level: "Easy", ingredients: ing(["eggs", "milk", "butter", "chives", "salt"]), createdSecondsAgo: 2 },
  { title: "Caprese Toast", estimated_time_minutes: 10, effort_level: "Easy", ingredients: ing(["bread", "tomato", "mozzarella", "basil"]), createdSecondsAgo: 3 },
];

const daysAgoIso = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/**
 * Signs in, then opens the Pantry page once, as a cook would have: the Library never reads the pantry itself, it
 * uses the copy the last read left on this browser. Today's pick is forgotten, so it is chosen with the pantry.
 */
async function openLibraryWithPantry(page: Page, recipes: SeedRecipe[] = COOKABLE) {
  await openLibrary(page, recipes);
  await page.goto("/app/settings/pantry");
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await expect(page.getByText("Eggs").first()).toBeVisible();
  await page.evaluate(() => window.localStorage.removeItem("pinch:tonightsPick"));
  await page.goto("/app");
  await expect(pick(page)).toBeVisible();
}

test.describe("with a pantry (PIN-195)", () => {
  test.beforeEach(async () => {
    await setPantryStaples([]);
  });
  test.afterEach(async () => {
    await resetPantry();
  });

  test("the pick is the one you can cook, says what's at home, and puts the rest on the list", async ({ page }) => {
    await resetPantry([
      { name: "Eggs", place: "fridge" },
      { name: "Milk", place: "fridge" },
      { name: "Butter", place: "fridge" },
    ]);
    await openLibraryWithPantry(page);

    await expect(pick(page).getByRole("heading")).toHaveText("Pantry Omelette");
    // Salt isn't counted.
    await expect(pick(page)).toContainText("3 of 4 at home");
    await pick(page).getByRole("button", { name: "Add 1 to the list" }).click();
    await expect(page.getByText("Added 1 item to your list")).toBeVisible();
    await expect(pick(page).getByRole("button", { name: "Add 1 to the list" })).toHaveCount(0);
    await expect(page.getByTestId("list-tile")).toContainText("chives");
    expect((await readShoppingList()).map((item) => item.name)).toEqual(["chives"]);
  });

  test("a stale pantry asks for a new scan instead of counting", async ({ page }) => {
    await resetPantry([
      { name: "Eggs", place: "fridge", last_seen_at: daysAgoIso(20) },
      { name: "Milk", place: "fridge", last_seen_at: daysAgoIso(20) },
    ]);
    await openLibraryWithPantry(page);
    await expect(pick(page).getByRole("link", { name: "Update your pantry" })).toHaveAttribute("href", "/app/pantry/scan");
    await expect(pick(page)).not.toContainText("at home");
  });

  test("without a pantry the pick looks as it always did", async ({ page }) => {
    await resetPantry();
    await openLibrary(page, COOKABLE);
    await expect(pick(page)).toBeVisible();
    await expect(pick(page)).not.toContainText("at home");
    await expect(pick(page).getByRole("link", { name: "Update your pantry" })).toHaveCount(0);
  });
});

// ── PIN-195: a new Snap fills a gap in the plan ──────────────────────────────

const planDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

test.describe("a new Snap and the plan (PIN-195)", () => {
  test.afterEach(async () => {
    await resetMealPlan();
  });

  // This week's Wednesday at 3 pm, so Thursday is always still to come, whichever day the week starts on.
  const wednesday = new Date();
  wednesday.setDate(wednesday.getDate() - wednesday.getDay() + 3);
  wednesday.setHours(15, 0, 0, 0);
  const thursday = new Date(wednesday);
  thursday.setDate(thursday.getDate() + 1);

  const RECIPES: SeedRecipe[] = [
    { title: "Weeknight Pasta", estimated_time_minutes: 25, effort_level: "Easy", tags: ["pasta"], createdSecondsAgo: 1 },
    { title: "Planned Curry", estimated_time_minutes: 30, effort_level: "Easy", tags: ["curry"], createdSecondsAgo: 2 },
  ];

  test("offers the next free dinner, and puts the recipe there", async ({ page }) => {
    await page.clock.install({ time: wednesday });
    const [pasta, curry] = await resetLibrary(RECIPES);
    await resetMealPlan();
    // Tonight is planned already.
    await addPlanMeals([{ plan_date: planDate(wednesday), meal: "dinner", recipe_id: curry }]);
    await page.goto("/app/auth?mode=signin");
    await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
    await expect(page.locator("#main h1:visible")).toBeVisible();

    await page.goto(`/app/recipe/${pasta}?justSaved=1`);
    const offer = page.getByRole("button", { name: "Add to Thursday · Dinner" }).filter({ visible: true });
    await offer.click();
    await expect(page.getByText("Added to your plan")).toBeVisible();
    await expect(offer).toHaveCount(0);
    expect(await readMealPlan()).toContainEqual(expect.objectContaining({ plan_date: planDate(thursday), meal: "dinner", recipe_id: pasta }));
  });

  test("offers nothing to a cook with nothing planned this week", async ({ page }) => {
    await page.clock.install({ time: wednesday });
    const [pasta] = await resetLibrary(RECIPES);
    await resetMealPlan();
    await page.goto("/app/auth?mode=signin");
    await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
    await expect(page.locator("#main h1:visible")).toBeVisible();

    await page.goto(`/app/recipe/${pasta}?justSaved=1`);
    await expect(page.getByRole("status").filter({ hasText: "Saved to your Library" })).toBeVisible();
    // Give the plan a moment to be read; still nothing to offer.
    await page.waitForTimeout(1_000);
    await expect(page.getByRole("button", { name: /^Add to / })).toHaveCount(0);
  });
});

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==";
const pictured = (id: string) => `data:image/png;name=${id};base64,${PNG}`;

test("the Cooked filter shows the cook's own photos, and takes turns with Never cooked (PIN-193)", async ({ page }) => {
  await openLibrary(page, [
    { title: "Lemon Pasta" },
    { title: "Shakshuka", image_url: pictured("original"), cookedDaysAgo: 10, cookPhoto: pictured("mine") },
    { title: "Banana Bread", image_url: pictured("bread"), cookedDaysAgo: 12 },
  ]);
  const shakshuka = page.locator("#main article:visible", { hasText: "Shakshuka" }).locator("img");
  await expect(shakshuka).toHaveAttribute("src", pictured("original"));
  await page.getByRole("button", { name: "Cooked", exact: true }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(shakshuka).toHaveAttribute("src", pictured("mine"));
  await expect(page.locator("#main article:visible", { hasText: "Banana Bread" }).locator("img")).toHaveAttribute("src", pictured("bread"));
  await page.getByRole("button", { name: "Never cooked" }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Cooked", exact: true })).toHaveAttribute("aria-pressed", "false");
});

test("how did it turn out: asked once, within three days of cooking (PIN-193)", async ({ page }) => {
  await openLibrary(page, [
    { title: "Too long ago", cookedDaysAgo: 4, askVerdict: true },
    { title: "Still eating", cookedDaysAgo: 0, askVerdict: true },
    { title: "Shakshuka", cookedDaysAgo: 1, askVerdict: true },
  ]);
  const card = page.getByTestId("cook-verdict");
  await expect(card).toContainText("How did it turn out?");
  await expect(card).toContainText("Shakshuka");
  const saved = page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes("/recipe_cooks"));
  await card.getByRole("button", { name: "It turned out well" }).click();
  await expect(card).toHaveCount(0);
  expect((await saved).ok()).toBe(true);
  expect((await saved).request().postDataJSON()).toEqual({ verdict: "up" });

  const asked = page.waitForResponse((response) => response.request().method() === "GET" && response.url().includes("/recipe_cooks"));
  await page.reload();
  expect(await (await asked).json()).toEqual([]);
  await expect(pick(page)).toBeVisible();
  await expect(card).toHaveCount(0);
});
