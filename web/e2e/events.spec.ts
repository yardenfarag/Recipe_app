import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage } from "./admin";
import { addEvent, changePeople, DINNER_CARDS, readEvents, resetEvents } from "./eventsSeed";
import { signInWithPassword } from "./helpers";
import { HUB_TITLE_PREFIX, resetHub, setKitchenDiets, type SeededCard } from "./hubSeed";
import { readShoppingList, resetShoppingList } from "./listSeed";
import { writeAccountPrefs } from "./prefsSeed";
import { TEST_USER } from "./testUser";

/** Cooking for guests (PIN-223): from the form to the menu, its shopping list, and the menu for the guests. */

test.use({ viewport: { width: 1440, height: 1000 } });

const WITH_NUTS = ["Walnut dip", "Cashew noodles", "Almond tart"];
let cards: SeededCard[];
const named = (name: string) => `${HUB_TITLE_PREFIX} ${name}`;
const picked = (name: string, course: string) => ({ title: named(name), course, cardId: cards.find((card) => card.title === named(name))!.id });

test.beforeEach(async () => {
  await resetEvents();
  await resetLibrary([{ title: "Grandma’s walnut babka", courses: ["dessert"], ingredients: [{ name: "flour", quantity: 2, unit: "cup" }], servings: 8 }]);
  cards = await resetHub(DINNER_CARDS);
  await resetShoppingList([]);
  await setKitchenDiets([], { allergies: ["tree_nuts"] });
});

test.afterAll(async () => {
  await resetEvents();
  await resetHub([]);
  await setKitchenDiets([]);
  await resetShoppingList([]);
  await resetTestUserLanguage();
});

async function open(page: Page, path: string) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await page.locator("#main").waitFor();
  if (path !== "/app") await page.goto(path);
}

// The Library stays on the page, out of sight, behind the one that is open.
const dishNames = (page: Page) => page.locator("#main li h3:visible").allInnerTexts();

test("plans a dinner: the menu keeps to the allergy, and the list follows the menu", async ({ page }) => {
  await open(page, "/app");
  await page.getByRole("link", { name: "Cooking for guests?" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Plan an event" })).toBeVisible();

  // The host's own allergy is there already.
  await expect(page.getByText("No Tree nuts")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Friday dinner");
  await page.getByRole("button", { name: "More people" }).click();
  await page.getByRole("button", { name: "More people" }).click();
  await page.getByRole("button", { name: "Add an allergy or diet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Vegan", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await page.getByRole("radiogroup", { name: "Who is it for: Vegan" }).getByRole("radio", { name: "Some guests" }).click();
  await page.getByRole("button", { name: "Suggest a menu" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Friday dinner" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Why this works" })).toBeVisible();
  await expect.poll(() => dishNames(page)).toHaveLength(5);
  const menu = await dishNames(page);
  for (const nuts of WITH_NUTS) expect(menu).not.toContain(named(nuts));
  await expect(page.getByText("Vegan: there’s something for that guest in every course.")).toBeVisible();
  // Nothing about the guests is left in the address to share by mistake, and a reload doesn't look again.
  expect(new URL(page.url()).search).toBe("");
  await page.reload();
  await expect.poll(() => dishNames(page)).toEqual(menu);

  const [event] = await readEvents();
  expect(event).toMatchObject({ name: "Friday dinner", people: 8 });
  expect(event.needs).toEqual([
    { kind: "allergy", key: "tree_nuts", guests: null },
    { kind: "diet", key: "vegan", guests: 1 },
  ]);

  // Everything to buy goes on the list once.
  await page.getByRole("link", { name: "See the shopping list" }).click();
  const add = page.getByRole("button", { name: /^Add \d+ things? to the list$/ });
  await expect(add).toBeVisible();
  await add.click();
  await page.getByRole("dialog").getByRole("button", { name: /^Add/ }).click();
  await expect(page.getByText("These dishes are on your list.")).toBeVisible();
  const bought = await readShoppingList();
  expect(bought.length).toBeGreaterThan(3);
  await expect.poll(async () => (await readEvents())[0].event_dishes.every((dish) => dish.listed_at)).toBe(true);

  // Twice the guests: only the difference is offered, not the whole list again.
  await changePeople(event.id, 16);
  await page.reload();
  await expect(page.getByText("Only what’s missing. The rest is on your list.")).toBeVisible();
  await add.click();
  await page.getByRole("dialog").getByRole("button", { name: /^Add/ }).click();
  await expect(page.getByText("These dishes are on your list.")).toBeVisible();

  // A dish swapped later offers only what it needs itself.
  await page.getByRole("link", { name: "Friday dinner" }).click();
  const starter = page.getByRole("region", { name: "Starters" });
  const before = (await starter.locator("h3").innerText()).trim();
  await starter.getByRole("button", { name: /^Swap/ }).click();
  await expect(starter.locator("h3")).not.toHaveText(before);
  await expect(starter.locator("h3")).not.toHaveText(named("Walnut dip"));
  const after = (await starter.locator("h3").innerText()).trim();
  await page.getByRole("link", { name: "See the shopping list" }).click();
  await expect(page.getByText("Only what’s missing. The rest is on your list.")).toBeVisible();
  const groups = page.locator("#main").getByRole("checkbox");
  await expect(groups.first()).toBeVisible();
  for (const row of await groups.allInnerTexts()) expect(row).toContain(after);
});

test("says when no recipe fits, and never bends the allergy", async ({ page }) => {
  await resetHub(DINNER_CARDS.filter((card) => WITH_NUTS.includes(card.name)));
  await open(page, "/app/events/new");
  await page.getByRole("button", { name: "Suggest a menu" }).click();
  await expect(page.getByText("No recipe fits everything you asked for.", { exact: false })).toBeVisible();
  expect((await readEvents())[0].event_dishes).toEqual([]);
});

test("the host's own recipe can go on the menu, with a word about what nobody checked", async ({ page }) => {
  const id = await addEvent({ name: "Lunch", daysAway: 3, needs: [{ kind: "allergy", key: "tree_nuts", guests: null }], courses: { starter: 1, main: 0, side: 0, dessert: 1 } }, [
    picked("Tomato soup", "starter"),
    picked("Fruit sorbet", "dessert"),
  ]);
  await open(page, `/app/events/${id}`);
  await page.getByRole("button", { name: "Add your own recipe" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Desserts" }).click();
  await dialog.getByRole("button", { name: /babka/ }).click();
  const dessert = page.getByRole("region", { name: "Desserts" });
  await expect(dessert.getByText("Not checked for: Tree nuts")).toBeVisible();

  // Taking a dish out asks for one fewer, so the menu doesn't call itself short.
  await dessert.getByRole("button", { name: `Remove ${named("Fruit sorbet")}` }).click();
  await expect(dessert.locator("h3")).toHaveCount(1);
  await expect(page.getByText(/dish(es)? short/)).toHaveCount(0);

  await page.getByRole("button", { name: "Delete the event" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Cook for your guests" })).toBeVisible();
  await expect.poll(async () => (await readEvents()).length).toBe(0);
});

test("shares the menu as a picture and as a link, without saying what guests can't eat", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const id = await addEvent({ name: "Friday dinner", daysAway: 5, needs: [{ kind: "allergy", key: "tree_nuts", guests: 1 }] }, [
    picked("Tomato soup", "starter"),
    picked("Lemon chicken", "main"),
    picked("Olive oil cake", "dessert"),
  ]);
  await open(page, `/app/events/${id}/share`);
  await expect(page.getByRole("img", { name: "The menu for Friday dinner" })).toBeVisible({ timeout: 20_000 });
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the picture" }).click();
  expect((await download).suggestedFilename()).toBe("pinch-friday-dinner.png");
  // No link until someone asks for one.
  expect([(await readEvents())[0].event_shares].flat().filter(Boolean)).toEqual([]);

  await page.getByRole("tab", { name: "Link" }).click();
  await expect(page.locator("#share-panel")).not.toContainText("nuts");
  await page.getByRole("switch", { name: "Include the full recipes" }).click();
  await page.getByRole("button", { name: "Copy the link" }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  const [share] = [(await readEvents())[0].event_shares].flat();
  expect(share).toMatchObject({ include_recipes: true });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`https://pinch-app.io/m/${share!.token}`);

  // The same link, showing less.
  await page.getByRole("switch", { name: "Include the full recipes" }).click();
  await expect.poll(async () => [(await readEvents())[0].event_shares].flat()[0]).toMatchObject({ token: share!.token, include_recipes: false });
});

test("the Library counts down to the next event, and the invitation can be hidden", async ({ page }) => {
  await open(page, "/app");
  await page.getByRole("button", { name: "Hide this" }).click();
  await expect(page.getByRole("link", { name: "Cooking for guests?" })).toHaveCount(0);
  await page.reload();
  await page.getByRole("searchbox").first().waitFor();
  await expect(page.getByRole("link", { name: "Cooking for guests?" })).toHaveCount(0);

  await addEvent({ name: "Friday dinner", daysAway: 5 });
  await page.reload();
  await page.getByRole("link", { name: "Friday dinner is in 5 days" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Friday dinner" })).toBeVisible();
});

for (const language of ["en", "es", "he", "ru", "ar"]) {
  test(`fits a small phone, in the direction of its language (${language})`, async ({ browser }) => {
    const id = await addEvent({ name: "Friday dinner", daysAway: 5, needs: [{ kind: "diet", key: "vegan", guests: 2 }] }, [
      picked("Pepper hummus", "starter"),
      picked("Lemon chicken", "main"),
      picked("Olive oil cake", "dessert"),
    ]);
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, viewport: { width: 375, height: 800 } });
    const page = await context.newPage();
    await open(page, "/app");
    await page.evaluate((code) => localStorage.setItem("pinch:appLanguage", code), language);
    await writeAccountPrefs({ locale: language });
    for (const path of ["", "/new", `/${id}`, `/${id}/edit`, `/${id}/list`, `/${id}/share`]) {
      await page.goto(`/app/events${path}`);
      await page.locator("#main h1:visible").waitFor();
      await page.waitForTimeout(400);
      await expect(page.locator("html")).toHaveAttribute("dir", language === "he" || language === "ar" ? "rtl" : "ltr");
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `${path || "/events"} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await context.close();
  });
}
