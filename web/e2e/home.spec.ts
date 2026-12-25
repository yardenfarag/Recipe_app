import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { resetHub } from "./hubSeed";
import { setPantryStaples } from "./listSeed";
import { resetPantry } from "./pantrySeed";
import { addPlanMeals, readMealPlan, resetMealPlan } from "./planSeed";
import { TEST_USER } from "./testUser";

/** The home page (PIN-226): the My Library / Hub switch, the search field, the chips and the Filter panel. */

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
});

async function openLibrary(page: Page, recipes: SeedRecipe[] = KITCHEN) {
  await resetLibrary(recipes);
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

const cards = (page: Page) => page.locator("#main article:visible");

const switcher = (page: Page) => page.getByRole("navigation", { name: "My Library or the Hub" });
const search = (page: Page) => page.getByRole("searchbox", { name: "Snap a recipe or search yours" });

test("the switch says how many recipes you have and how many the Hub has, and moves between them", async ({ page }) => {
  await resetHub([{ name: "Ramen", save_count: 3 }, { name: "Curry" }]);
  await openLibrary(page);
  await expect(switcher(page).getByRole("link", { name: /My Library/ })).toHaveAttribute("aria-current", "page");
  await expect(switcher(page).getByRole("link", { name: /My Library/ })).toContainText("5 recipes");
  await expect(switcher(page).getByRole("link", { name: /Hub/ })).toContainText("to try");
  await switcher(page).getByRole("link", { name: /Hub/ }).click();
  await expect(page).toHaveURL(/\/app\/hub$/);
  await expect(switcher(page).getByRole("link", { name: /Hub/ })).toHaveAttribute("aria-current", "page");
  // Opened on its own, the Hub asks how many recipes there are.
  await page.reload();
  await expect(switcher(page).getByRole("link", { name: /My Library/ })).toContainText("5 recipes");
  await resetHub([]);
});

test("the filters narrow the list, the button counts them, and the address keeps them", async ({ page }) => {
  await openLibrary(page);
  const filter = page.getByRole("button", { name: /^Filter/ });
  await filter.click();
  await page.getByRole("checkbox", { name: "Ready in 30 minutes" }).check();
  await expect(cards(page)).toHaveCount(3);
  await expect(page).toHaveURL(/\?quick=under30$/);
  await page.getByRole("checkbox", { name: "Vegetarian" }).check();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Lemon Pasta");
  await expect(filter).toContainText("2");

  await page.reload();
  await expect(filter).toContainText("2");
  await expect(cards(page)).toHaveCount(1);

  await filter.click();
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(cards(page)).toHaveCount(5);
  await page.getByRole("checkbox", { name: "Not cooked yet" }).check();
  await expect(cards(page)).toHaveCount(3);
  await page.getByRole("checkbox", { name: "Not cooked yet" }).uncheck();
  await page.getByRole("button", { name: "Quickest" }).click();
  await expect(cards(page).first()).toContainText("Miso Soup");
});

test("the filter for your versions keeps the marked cards, and says how to get one when there is none", async ({ page }) => {
  await openLibrary(page, [
    ...KITCHEN,
    { title: "Oat Pancakes", adapted: { summary: "Dairy-free", ingredients: [{ name: "milk", quantity: 1, unit: "cup" }] }, createdSecondsAgo: 6 },
  ]);
  await page.getByRole("button", { name: /^Filter/ }).click();
  await page.getByRole("checkbox", { name: "Your versions" }).check();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).first()).toContainText("Oat Pancakes");
  await expect(cards(page).first()).toContainText("Your version");
  await expect(page).toHaveURL(/\?quick=ownVersion$/);

  await resetLibrary(KITCHEN);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Make a recipe yours" })).toBeVisible();
  await page.locator("#main").getByRole("button", { name: "Show all recipes" }).click();
  await expect(cards(page)).toHaveCount(5);
});

test("a card has the name and the time, and not where it came from or what it costs", async ({ page }) => {
  await openLibrary(page);
  const soup = cards(page).filter({ hasText: "Miso Soup" });
  await expect(soup).toContainText("15 min");
  await expect(soup).not.toContainText(/TikTok|Easy/);
  // Every card is the same size, a long name or a short one.
  const heights = await cards(page).evaluateAll((all) => [...new Set(all.map((card) => Math.round(card.getBoundingClientRect().height)))]);
  expect(heights).toHaveLength(1);
});

test("Ctrl+K puts the cursor in the search field", async ({ page }) => {
  await openLibrary(page);
  await page.keyboard.press("Control+k");
  await expect(search(page)).toBeFocused();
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
});

test("a link in the Snap bar goes to Snap and starts the import", async ({ page }) => {
  await openLibrary(page);
  // The import never answers; what matters is that Snap took the link and began.
  await page.route("**/functions/v1/extract-recipe", () => new Promise(() => {}));
  const bar = search(page);
  // The button to snap it is there only for a link.
  await expect(page.getByTestId("snap-bar").getByRole("button")).toHaveCount(0);
  await bar.fill("https://www.tiktok.com/@cook/video/7399999999999999999");
  // A link isn't a search: the list stays whole.
  await expect(cards(page)).toHaveCount(5);
  await bar.press("Enter");
  await expect(page).toHaveURL(/\/app\/add$/);
  await expect(page.getByRole("progressbar")).toBeVisible();
});

// ── "I have most of it at home" ──────────────────────────────────────────────

const ing = (names: string[]) => names.map((name) => ({ name, quantity: 1, unit: "" }));

const COOKABLE: SeedRecipe[] = [
  { title: "Saffron Risotto", ingredients: ing(["arborio rice", "saffron", "parmesan", "white wine", "eggs"]), createdSecondsAgo: 1 },
  { title: "Pantry Omelette", ingredients: ing(["eggs", "milk", "butter", "chives", "salt"]), createdSecondsAgo: 2 },
];

test.describe("with a pantry", () => {
  test.beforeEach(async () => {
    await setPantryStaples([]);
  });
  test.afterEach(async () => {
    await resetPantry();
  });

  test("the filter keeps what is mostly at home", async ({ page }) => {
    await resetPantry([
      { name: "Eggs", place: "fridge" },
      { name: "Milk", place: "fridge" },
      { name: "Butter", place: "fridge" },
    ]);
    await openLibrary(page, COOKABLE);
    await page.getByRole("button", { name: /^Filter/ }).click();
    await page.getByRole("checkbox", { name: "I have most of it at home" }).check();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText("Pantry Omelette");
  });

  test("with an empty pantry it says so, and leads there", async ({ page }) => {
    await resetPantry();
    await openLibrary(page, COOKABLE);
    await page.goto("/app?quick=atHome");
    await expect(page.getByRole("heading", { name: "Your pantry is empty" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Add to your pantry" })).toHaveAttribute("href", /\/app\/settings\/pantry$/);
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

  const asked = page.waitForResponse((response) => response.request().method() === "GET" && response.url().includes("/recipe_cooks") && response.url().includes("verdict=is.null"));
  await page.reload();
  expect(await (await asked).json()).toEqual([]);
  await expect(cards(page)).toHaveCount(3);
  await expect(card).toHaveCount(0);
});
