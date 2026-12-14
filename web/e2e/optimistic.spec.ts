import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { readShoppingList, resetShoppingList } from "./listSeed";
import { readPantry, resetPantry } from "./pantrySeed";
import { addPlanMeals, readMealPlan, resetMealPlan } from "./planSeed";
import { TEST_USER } from "./testUser";

/**
 * PIN-199: a tap changes the screen at once, and the server catches up. Each change is tried with a server that takes
 * three seconds to answer (it shows long before that, and stays) and with no connection (it is put back, and a
 * message says so).
 */

test.use({ viewport: { width: 1440, height: 1000 } });
// Three seconds an answer adds up.
test.setTimeout(90_000);

const SLOW_MS = 3_000;
/** Far less than the server takes, with room for a busy machine. */
const AT_ONCE = { timeout: 1_000 };

test.afterEach(async ({ context }) => {
  await context.setOffline(false);
  await resetTestUserLanguage();
  await resetMealPlan();
  await resetPantry([]);
});

/** Runs `during` with every answer from the database three seconds late. Returns once the last one has arrived. */
async function slowly(page: Page, during: () => Promise<void>) {
  let waiting = 0;
  const database = "**/rest/v1/**";
  await page.route(database, async (route) => {
    waiting += 1;
    await new Promise((resolve) => setTimeout(resolve, SLOW_MS));
    await route.continue().catch(() => undefined);
    waiting -= 1;
  });
  const started = Date.now();
  await during();
  expect(Date.now() - started, "the screen must not wait for the server").toBeLessThan(SLOW_MS);
  await expect.poll(() => waiting, { timeout: 30_000 }).toBe(0);
  await page.waitForLoadState("networkidle");
  await page.unroute(database);
}

const toast = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();

async function signIn(page: Page, path: string) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  if (path !== "/app") await page.goto(path);
  await expect(page.locator("#main h1:visible")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

const THREE: SeedRecipe[] = [
  { title: "Lemon Pasta", tags: ["pasta"], createdSecondsAgo: 1 },
  { title: "Chocolate Cake", tags: ["dessert"], createdSecondsAgo: 2 },
  { title: "Green Salad", tags: ["salad"], createdSecondsAgo: 3 },
];
const cards = (page: Page) => page.locator("#main article:visible");
const card = (page: Page, title: string) => cards(page).filter({ hasText: title });
const collections = (page: Page) => page.getByRole("group", { name: "Collections" });

async function recipeMenu(page: Page, title: string, item: string) {
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

async function nameIn(page: Page, dialogName: string, label: string, name: string, button: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.getByLabel(label).fill(name);
  await dialog.getByRole("button", { name: button, exact: true }).click();
  await expect(dialog).toBeHidden(AT_ONCE);
}

test("Library, slow: heart, rename, collections and delete show at once and stay", async ({ page }) => {
  await resetLibrary(THREE);
  await signIn(page, "/app");

  await slowly(page, async () => {
    await page.getByRole("button", { name: "Add Green Salad to favorites" }).click();
    await expect(page.getByRole("button", { name: "Remove Green Salad from favorites" })).toBeVisible(AT_ONCE);
    // On and off again before the first one is saved.
    await page.getByRole("button", { name: "Add Lemon Pasta to favorites" }).click();
    await page.getByRole("button", { name: "Remove Lemon Pasta from favorites" }).click(AT_ONCE);
    await expect(page.getByRole("button", { name: "Add Lemon Pasta to favorites" })).toBeVisible(AT_ONCE);
  });
  await expect(page.getByRole("button", { name: "Remove Green Salad from favorites" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Lemon Pasta to favorites" })).toBeVisible();

  await slowly(page, async () => {
    await recipeMenu(page, "Green Salad", "Rename");
    await nameIn(page, "Rename recipe", "Recipe name", "Crunchy Salad", "Save");
    await expect(card(page, "Crunchy Salad")).toBeVisible(AT_ONCE);
  });

  await slowly(page, async () => {
    await collections(page).getByRole("button", { name: "New collection" }).click();
    await nameIn(page, "New collection", "Collection name", "Weeknight", "New");
    await expect(collections(page).getByRole("button", { name: "Weeknight", exact: true })).toHaveAttribute("aria-pressed", "true", AT_ONCE);
    // A recipe goes in before the collection itself is saved.
    await page.getByRole("button", { name: "Add recipes" }).click();
    const dialog = page.getByRole("dialog", { name: "Add to “Weeknight”" });
    await dialog.getByRole("checkbox", { name: /Crunchy Salad/ }).click();
    await dialog.getByRole("button", { name: "Add recipes" }).click();
    await expect(card(page, "Crunchy Salad")).toBeVisible(AT_ONCE);
  });

  await slowly(page, async () => {
    await recipeMenu(page, "Crunchy Salad", "Delete");
    await page.getByRole("dialog", { name: "Delete this recipe?" }).getByRole("button", { name: "Delete" }).click();
    await expect(card(page, "Crunchy Salad")).toHaveCount(0, AT_ONCE);
  });

  // All of it was saved.
  await page.goto("/app");
  await expect(cards(page)).toHaveCount(2);
  await expect(collections(page).getByRole("button", { name: "Weeknight", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Lemon Pasta to favorites" })).toBeVisible();
});

test("Library, offline: heart, rename, collections and delete are put back, with a message", async ({ page, context }) => {
  await resetLibrary(THREE);
  await signIn(page, "/app");
  // Saved, not only on screen: one still on its way when the connection goes is put back too.
  const saved = page.waitForResponse((res) => res.url().includes("/rest/v1/collections") && res.request().method() === "POST" && res.ok());
  await collections(page).getByRole("button", { name: "New collection" }).click();
  await nameIn(page, "New collection", "Collection name", "Weeknight", "New");
  await saved;
  await page.waitForLoadState("networkidle");
  await collections(page).getByRole("button", { name: "All", exact: true }).click();

  await context.setOffline(true);
  await page.getByRole("button", { name: "Add Green Salad to favorites" }).click();
  await expect(toast(page, /Couldn.t update favorite/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Green Salad to favorites" })).toBeVisible();

  await recipeMenu(page, "Chocolate Cake", "Rename");
  await nameIn(page, "Rename recipe", "Recipe name", "Carrot Cake", "Save");
  await expect(toast(page, /Couldn.t save/)).toBeVisible();
  await expect(card(page, "Chocolate Cake")).toBeVisible();

  await recipeMenu(page, "Chocolate Cake", "Delete");
  await page.getByRole("dialog", { name: "Delete this recipe?" }).getByRole("button", { name: "Delete" }).click();
  await expect(toast(page, /Couldn.t delete/)).toBeVisible();
  // Back, and where it was.
  await expect(cards(page).nth(1)).toContainText("Chocolate Cake");

  await recipeMenu(page, "Chocolate Cake", "Add to collection");
  const dialog = page.getByRole("dialog", { name: "Add to collection" });
  await dialog.getByRole("checkbox", { name: /Weeknight/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(toast(page, /Couldn.t update your collections/)).toBeVisible();

  await collections(page).getByRole("button", { name: "New collection" }).click();
  await nameIn(page, "New collection", "Collection name", "Soups", "New");
  await expect(toast(page, /Couldn.t create the collection/)).toBeVisible();
  await expect(collections(page).getByRole("button", { name: "Soups", exact: true })).toHaveCount(0);
  await expect(cards(page)).toHaveCount(3);
});

const item = (page: Page, name: string) => page.getByRole("checkbox", { name: new RegExp(`^${name}(,|$)`) });
const LIST = [{ name: "onion" }, { name: "milk" }, { name: "salt" }];

test("List, slow: tick, add and remove show at once, and the last tap wins", async ({ page }) => {
  await resetShoppingList(LIST);
  await signIn(page, "/app/list");
  await slowly(page, async () => {
    await item(page, "milk").click();
    await expect(item(page, "milk")).toHaveAttribute("aria-checked", "true", AT_ONCE);
    await item(page, "onion").click();
    await item(page, "onion").click();
    await expect(item(page, "onion")).toHaveAttribute("aria-checked", "false", AT_ONCE);
    await page.getByRole("button", { name: "Remove salt" }).click();
    await expect(item(page, "salt")).toHaveCount(0, AT_ONCE);
    await page.getByRole("textbox", { name: "Item name" }).fill("garlic");
    await page.keyboard.press("Enter");
    await expect(item(page, "garlic")).toBeVisible(AT_ONCE);
    // Ticked while it is still being added.
    await item(page, "garlic").click();
    await expect(item(page, "garlic")).toHaveAttribute("aria-checked", "true", AT_ONCE);
  });
  await expect
    .poll(async () => (await readShoppingList()).map((row) => `${row.name}:${row.checked}`).sort())
    .toEqual(["garlic:true", "milk:true", "onion:false"]);
  await expect(item(page, "garlic")).toHaveAttribute("aria-checked", "true");
  await expect(item(page, "onion")).toHaveAttribute("aria-checked", "false");
  await expect(item(page, "salt")).toHaveCount(0);
});

test("List, offline: each change is put back, with a message, and the others stay", async ({ page, context }) => {
  await resetShoppingList(LIST);
  await signIn(page, "/app/list");
  await context.setOffline(true);
  await item(page, "milk").click();
  await expect(toast(page, /Couldn.t/)).toBeVisible();
  await expect(item(page, "milk")).toHaveAttribute("aria-checked", "false");
  await page.getByRole("button", { name: "Remove salt" }).click();
  await expect(item(page, "salt")).toBeVisible();
  await page.getByRole("textbox", { name: "Item name" }).fill("garlic");
  await page.keyboard.press("Enter");
  await expect(item(page, "garlic")).toHaveCount(0);
  // What was typed isn't lost.
  await expect(page.getByRole("textbox", { name: "Item name" })).toHaveValue("garlic");
  await expect(page.locator("#main").getByRole("checkbox")).toHaveCount(3);

  // Connected again, the same tap works.
  await context.setOffline(false);
  await item(page, "milk").click();
  await expect.poll(async () => (await readShoppingList()).find((row) => row.name === "milk")?.checked).toBe(true);
});

const place = (page: Page, name: string) => page.getByRole("region", { name });
async function addToFreezer(page: Page, name: string) {
  const freezer = place(page, "Freezer");
  const open = freezer.getByRole("button", { name: "Add an item" });
  if (await open.isVisible()) await open.click();
  await freezer.getByRole("textbox").fill(name);
  await freezer.getByRole("button", { name: "Add to Freezer" }).click();
}

test("Pantry, slow and offline: adding and removing", async ({ page, context }) => {
  await resetPantry([
    { name: "Milk", place: "fridge", aisle: "dairy" },
    { name: "Butter", place: "fridge", aisle: "dairy" },
  ]);
  await signIn(page, "/app/settings/pantry");
  await slowly(page, async () => {
    await place(page, "Fridge").getByRole("button", { name: "Remove Milk" }).click();
    await expect(place(page, "Fridge").getByText("Milk", { exact: true })).toHaveCount(0, AT_ONCE);
    await addToFreezer(page, "Frozen peas");
    await expect(place(page, "Freezer").getByText("Frozen peas")).toBeVisible(AT_ONCE);
  });
  await expect.poll(async () => (await readPantry()).map((row) => row.name).sort()).toEqual(["Butter", "Frozen peas"]);
  await expect(place(page, "Freezer").getByText("Frozen peas")).toHaveCount(1);

  await context.setOffline(true);
  await place(page, "Fridge").getByRole("button", { name: "Remove Butter" }).click();
  await expect(toast(page, /Couldn.t save your pantry/)).toBeVisible();
  await expect(place(page, "Fridge").getByText("Butter", { exact: true })).toBeVisible();
  await addToFreezer(page, "Ice");
  await expect(place(page, "Freezer").getByText("Ice", { exact: true })).toHaveCount(0);
});

/** Enough dinners for the Library to carry the plan alone, so a swap doesn't need the Hub. */
const DINNERS: SeedRecipe[] = Array.from({ length: 16 }, (_, index) => ({
  title: `Dinner ${index + 1}`,
  tags: ["dinner"],
  estimated_time_minutes: 20,
  servings: 2,
  ingredients: [{ name: `ingredient ${index + 1}`, quantity: 1, unit: "" }],
}));

async function planToday(page: Page) {
  const ids = await resetLibrary(DINNERS);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  await resetMealPlan({ meals: ["dinner"], snacksPerDay: 0, useHub: false, leftovers: false });
  await addPlanMeals([{ plan_date: today, meal: "dinner", recipe_id: ids[0] }]);
  await signIn(page, "/app/plan");
  const thisWeek = page.getByRole("radio", { name: "This week" });
  if ((await thisWeek.getAttribute("aria-checked")) === "false") await thisWeek.click();
  await expect(dinner(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
}
const dinner = (page: Page) => page.getByRole("article", { name: /^Dinner: / }).first();
async function mealMenu(page: Page, choice: string) {
  await dinner(page).getByRole("button", { name: /^More for/ }).click();
  await page.getByRole("menuitem", { name: choice }).click();
}

test("Meal plan, slow: lock, swap, cooked and remove show at once", async ({ page }) => {
  await planToday(page);
  const name = await dinner(page).getAttribute("aria-label");
  await slowly(page, async () => {
    await dinner(page).getByRole("button", { name: /^Another recipe instead of/ }).click();
    await expect(dinner(page)).not.toHaveAttribute("aria-label", name!, AT_ONCE);
    await dinner(page).getByRole("button", { name: /^Lock / }).click();
    await expect(dinner(page).getByRole("button", { name: /^Unlock / })).toBeVisible(AT_ONCE);
  });
  const swapped = await dinner(page).getAttribute("aria-label");
  expect(swapped).not.toBe(name);
  await expect(dinner(page).getByRole("button", { name: /^Unlock / })).toBeVisible();
  await expect.poll(async () => (await readMealPlan()).map((row) => row.locked)).toEqual([true]);

  await slowly(page, async () => {
    await mealMenu(page, "Mark as cooked");
    await expect(dinner(page).getByText("Cooked", { exact: true })).toBeVisible(AT_ONCE);
  });
  await slowly(page, async () => {
    await mealMenu(page, "Remove from plan");
    await expect(page.getByRole("article", { name: /^Dinner: / })).toHaveCount(0, AT_ONCE);
  });
  await expect.poll(readMealPlan).toEqual([]);
});

test("Meal plan, offline: the plan stays on screen and each change is put back", async ({ page, context }) => {
  await planToday(page);
  const name = (await dinner(page).getAttribute("aria-label"))!;
  await context.setOffline(true);
  const message = toast(page, "Couldn't save that change. Try again.");
  await dinner(page).getByRole("button", { name: /^Lock / }).click();
  await expect(message).toBeVisible();
  await expect(dinner(page).getByRole("button", { name: /^Lock / })).toBeVisible();
  await dinner(page).getByRole("button", { name: /^Another recipe instead of/ }).click();
  await expect(dinner(page)).toHaveAttribute("aria-label", name);
  await mealMenu(page, "Remove from plan");
  await expect(dinner(page)).toHaveAttribute("aria-label", name);
  await mealMenu(page, "Mark as cooked");
  await expect(dinner(page).getByText("Cooked", { exact: true })).toHaveCount(0);
  expect(await readMealPlan()).toHaveLength(1);
});

test("Recipe page, slow and offline: cooked, tags and delete", async ({ page, context }) => {
  const [id] = await resetLibrary([{ ...THREE[0], cookedDaysAgo: 3, cookCount: 3 }, THREE[1]]);
  await signIn(page, `/app/recipe/${id}`);
  const editTags = async (tag: string) => {
    await page.getByRole("button", { name: "Edit tags" }).click();
    const tags = page.getByRole("dialog", { name: "Edit tags" });
    await tags.getByLabel("Add a tag").fill(tag);
    await tags.getByRole("button", { name: "Save" }).click();
    await expect(tags).toBeHidden(AT_ONCE);
  };
  const tag = (name: string) => page.locator("#main").getByRole("link", { name, exact: true }).filter({ visible: true }).first();

  await slowly(page, async () => {
    await page.getByRole("button", { name: "Cooked it again" }).click();
    await expect(toast(page, "Cooked 4 times")).toBeVisible(AT_ONCE);
    await editTags("weekend");
    await expect(tag("Weekend")).toBeVisible(AT_ONCE);
  });
  await page.reload();
  await expect(tag("Weekend")).toBeVisible();
  await page.waitForLoadState("networkidle");

  await context.setOffline(true);
  await editTags("party");
  await expect(toast(page, /Couldn.t save tags/)).toBeVisible();
  await expect(tag("Party")).toHaveCount(0);
  await expect(tag("Weekend")).toBeVisible();
  await page.getByRole("button", { name: "Cooked it again" }).click();
  await expect(toast(page, /Couldn.t save that you cooked this/)).toBeVisible();
  await context.setOffline(false);

  // Deleting goes back to the Library, which already doesn't have it.
  await slowly(page, async () => {
    await page.getByRole("button", { name: /^More/ }).filter({ visible: true }).first().click();
    await page.getByRole("menuitem", { name: /Delete/ }).click();
    await page.getByRole("dialog", { name: "Delete this recipe?" }).getByRole("button", { name: "Delete" }).click();
    await expect(page).toHaveURL(/\/app\/?$/, AT_ONCE);
  });
  await expect(card(page, "Chocolate Cake")).toBeVisible();
  await expect(card(page, "Lemon Pasta")).toHaveCount(0);
});
