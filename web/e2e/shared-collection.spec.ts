import { expect, test, type Page, type Route } from "@playwright/test";

import { addCollection, resetLibrary } from "./admin";
import { signInWithPassword } from "./helpers";
import { TEST_USER } from "./testUser";

/**
 * A collection shared with a link (PIN-220): sharing it from the Library, and what the person who gets it sees and saves.
 * CI has no Edge Functions runtime, so `collection-share` is answered here; what it does is tested in
 * supabase/functions/_shared/recipes/collectionShare_test.ts and supabase/tests/collection_shares.sql.
 */
test.use({ viewport: { width: 1280, height: 900 } });

const TOKEN = "e2e-shared-collection-1";
const SOUP = "10000000-0000-4000-8000-0000000000a1";
const STEW = "10000000-0000-4000-8000-0000000000a2";
const RECIPES = [
  { id: SOUP, title: "E2E Shared Soup", estimated_time_minutes: 25 },
  { id: STEW, title: "E2E Shared Hamin" },
];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** `saved`: recipes in the test account's Library that a save answers with. */
async function stub(page: Page, saved: string[] = []) {
  const calls: { action: string; recipe_id?: string; collection_id?: string }[] = [];
  await page.route("**/functions/v1/collection-share", async (route: Route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    const reply = (status: number, body: unknown) => route.fulfill({ status, headers: CORS, contentType: "application/json", body: JSON.stringify(body) });
    const body = request.postDataJSON() as { action: string; token?: string; recipe_id?: string; collection_id?: string };
    calls.push(body);
    if (body.action === "share") return reply(200, { status: "ok", token: TOKEN, count: 50, total: 57 });
    if (body.token !== TOKEN) return reply(404, { status: "failed", code: "share_not_found", message: "gone" });
    if (body.action === "get") return reply(200, { status: "ok", collection: { name: "E2E Shabbat", own: false, recipes: RECIPES } });
    if (body.action === "recipe") {
      const recipe = {
        title: RECIPES.find(({ id }) => id === body.recipe_id)?.title,
        ingredients: [{ name: "lentils", quantity: 1, unit: "cup" }],
        instructions: [{ step: 1, text: "Rinse the lentils." }],
        servings: 2,
        extraction_status: "full",
        source_language: "en",
      };
      return reply(200, { status: "ok", collection_name: "E2E Shabbat", recipe, version: null });
    }
    if (body.recipe_id) return reply(200, { status: "ok", recipe_ids: [saved[0]], added: 1, collection_id: null });
    return reply(200, { status: "ok", recipe_ids: saved, added: saved.length, collection_id: await addCollection("E2E Shabbat", saved) });
  });
  return calls;
}

test.beforeEach(() => resetLibrary([]).then(() => undefined));
test.afterAll(() => resetLibrary([]).then(() => undefined));

async function signIn(page: Page) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

test("a cook shares a collection from its menu, and is told when not all of it fits", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => Object.defineProperty(navigator, "share", { value: undefined }));
  const ids = await resetLibrary([{ title: "E2E Mine" }]);
  const full = await addCollection("E2E Full", ids);
  await addCollection("E2E Empty");
  const calls = await stub(page);
  await signIn(page);

  const chips = page.getByRole("group", { name: "Favorites and collections" });
  const share = async (name: string) => {
    await chips.getByRole("button", { name, exact: true }).click();
    await chips.getByRole("button", { name: `Manage ${name}` }).click();
    await page.getByRole("menuitem", { name: "Share collection" }).click();
  };
  await share("E2E Full");
  await expect(page.getByText("The link holds the 50 recipes you added last, out of 57.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`https://pinch-app.io/c/${TOKEN}`);
  expect(calls).toEqual([{ action: "share", collection_id: full }]);

  await share("E2E Empty");
  await expect(page.getByText("Add a recipe to the collection first.")).toBeVisible();
  expect(calls).toHaveLength(1);
});

test("a guest looks through it, saves all, signs in, and it is in their Library as a collection", async ({ page }) => {
  const saved = await resetLibrary(RECIPES.map(({ title }) => ({ title })));
  const calls = await stub(page, saved);

  await page.goto(`/app/c/${TOKEN}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("E2E Shabbat");
  await expect(page.getByText("Someone shared this collection with you · 2 recipes")).toBeVisible();
  await page.getByRole("link", { name: /E2E Shared Hamin/ }).click();
  await expect(page).toHaveURL(new RegExp(`/app/c/${TOKEN}/${STEW}$`));
  await expect(page.getByText("Rinse the lentils.")).toBeVisible();
  await page.getByRole("link", { name: "E2E Shabbat" }).first().click();

  await page.getByRole("button", { name: "Save all" }).click();
  await expect(page.getByText("Create a free account to save these recipes to your Library.")).toBeVisible();
  expect(calls.some(({ action }) => action === "save")).toBe(false);
  await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);

  await expect(page).toHaveURL(/\/app\?collection=[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByRole("button", { name: "E2E Shabbat", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#main article:visible")).toHaveCount(2);
  expect(calls.filter(({ action }) => action === "save")).toEqual([{ action: "save", token: TOKEN }]);
});

test("someone signed in saves one recipe, from its page", async ({ page }) => {
  const saved = await resetLibrary([{ title: "E2E Shared Soup" }]);
  const calls = await stub(page, saved);
  await signIn(page);
  await page.goto(`/app/c/${TOKEN}/${SOUP}`);
  await page.getByRole("button", { name: "Make it yours" }).click();
  await expect(page).toHaveURL(`/app/recipe/${saved[0]}?fromShare=1`);
  expect(calls.at(-1)).toEqual({ action: "save", token: TOKEN, recipe_id: SOUP });
});

test("a link that no longer works says so plainly", async ({ page }) => {
  await stub(page);
  for (const address of ["/app/c/e2e-never-existed", `/app/c/e2e-never-existed/${SOUP}`]) {
    await page.goto(address);
    await expect(page.getByRole("heading", { name: "This link doesn't work anymore." })).toBeVisible();
  }
});
