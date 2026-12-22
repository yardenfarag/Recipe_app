import { expect, test, type Page } from "@playwright/test";

import { createUser, uniqueEmail } from "./admin";
import { setAdmin } from "./adminSeed";
import { signInWithPassword } from "./helpers";
import { importedRecipe, stubImports } from "./snapSeed";
import { TEST_USER } from "./testUser";

// Ask Pinch (PIN-65). Every ask is answered by a stub: a real one calls paid models and a paid search.

test.use({ viewport: { width: 1280, height: 900 } });

const PASSWORD = "ask-pinch-e2e-password";

/** A new account that has Ask: admins see it until it is on for everyone. */
async function askingCook(locale = "en") {
  const email = uniqueEmail("ask");
  const { id } = await createUser(email, PASSWORD, locale);
  await setAdmin(id, true);
  return email;
}

async function openSnap(page: Page, email: string, password = PASSWORD) {
  await page.goto("/app/auth?mode=signin&next=%2Fadd");
  await signInWithPassword(page, email, password);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const askMode = (page: Page, name = "Ask Pinch") => page.locator("label").filter({ has: page.getByRole("radio", { name }) });

const ASKED = importedRecipe("Creamy Mushroom Pasta", {
  extraction_source: "invented",
  platform: "unknown",
  inspired_by: [{ site: "example.co.il", url: "https://example.co.il/mushroom-pasta" }],
});

test("an ask with questions becomes a saved recipe that names its sources", async ({ page }) => {
  const calls = await stubImports(page, {
    "ask-recipe": [
      { body: { status: "needs_clarification", platform: "unknown", questions: [{ question: "Meat or dairy?", options: ["Meat", "Dairy"] }], tokens_charged: 0 } },
      { body: { status: "full", platform: "unknown", recipe: ASKED, tokens_charged: 1 } },
    ],
  });
  await openSnap(page, await askingCook());
  await askMode(page).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ask Pinch" })).toBeVisible();
  await page.getByLabel("Message to Pinch").fill("something creamy for dinner");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByTestId("ask-questions")).toContainText("Meat or dairy?");
  await page.getByRole("button", { name: "Dairy" }).click();

  await expect(page.locator("#main h1:visible")).toHaveText("Creamy Mushroom Pasta");
  await expect(page.getByText("Asked Pinch", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "example.co.il" })).toHaveAttribute("href", "https://example.co.il/mushroom-pasta");
  await expect(page.getByTestId("asked-note").first()).toContainText("Always check the ingredients and product labels yourself.");
  // Read back from the database, not from the answer: the label and sources come from recipes.inspired_by.
  await page.reload();
  await expect(page.getByText("Asked Pinch", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "example.co.il" })).toBeVisible();

  expect(calls[0]).toMatchObject({ fn: "ask-recipe", body: { ask: "something creamy for dinner", language: "en" } });
  // The second call is the same ask, with the same request id, and the answer.
  expect(calls[1].body).toMatchObject({
    ask: "something creamy for dinner",
    request_id: calls[0].body.request_id,
    clarification: { answers: [{ question: "Meat or dairy?", answer: "Dairy", other: false }], skipped: false },
  });
});

test("a recipe that comes after the cook left is offered, not opened over their page", async ({ page }) => {
  let answer = () => undefined as void;
  const left = new Promise<void>((resolve) => (answer = resolve));
  await stubImports(page, {});
  await openSnap(page, await askingCook());
  await page.route("**/functions/v1/ask-recipe", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    await left;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "full", platform: "unknown", recipe: ASKED, tokens_charged: 1 },
    });
  });
  await askMode(page).click();
  await page.getByLabel("Message to Pinch").fill("mushroom pasta");
  await page.getByLabel("Message to Pinch").press("Enter");
  await expect(page.getByTestId("ask-steps")).toBeVisible();

  await page.getByRole("navigation").getByRole("link", { name: "Plan" }).first().click();
  await expect(page).toHaveURL(/\/plan/);
  answer();
  await expect(page.getByText("Your recipe is ready: Creamy Mushroom Pasta")).toBeVisible();
  await expect(page).toHaveURL(/\/plan/);
  await page.getByRole("button", { name: "Open it" }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("Creamy Mushroom Pasta");
});

test("a refused ask says why and that no credit was used, and the next message goes on from there", async ({ page }) => {
  await stubImports(page, { "ask-recipe": { body: { status: "failed", platform: "unknown", code: "ask_refused", reason: "not_food", tokens_charged: 0 } } });
  await openSnap(page, await askingCook());
  await askMode(page).click();
  await page.getByLabel("Message to Pinch").fill("a recipe for a chair");
  await page.getByLabel("Message to Pinch").press("Enter");
  await expect(page.getByTestId("ask-refused")).toContainText("I only write recipes for food and drinks.");
  await expect(page.getByTestId("ask-refused")).toContainText("No credit was used.");
  await page.getByLabel("Message to Pinch").fill("a table then");
  await page.getByLabel("Message to Pinch").press("Enter");
  await expect(page.getByTestId("ask-refused")).toHaveCount(2);
  await expect(page.getByText("a recipe for a chair", { exact: true })).toBeVisible();
});

for (const [locale, mode, label, says] of [
  ["en", "Ask Pinch", "Message to Pinch", "I couldn't make this without peanuts, peanut oil."],
  ["he", "לבקש מ-Pinch", "הודעה ל-Pinch", "לא הצלחנו להכין את זה בלי peanuts, peanut oil."],
] as const) {
  test(`an ask that couldn't leave out an allergen names it, with no Try again (${locale})`, async ({ page }) => {
    await stubImports(page, {
      "ask-recipe": {
        body: { status: "failed", platform: "unknown", code: "ask_cant_leave_out", problem: "asked_without", ingredients: ["peanuts", "peanut oil"], tokens_charged: 0 },
      },
    });
    await openSnap(page, await askingCook(locale));
    await askMode(page, mode).click();
    await page.getByLabel(label).fill("pad thai, I'm allergic to peanuts");
    await page.getByLabel(label).press("Enter");
    await expect(page.getByTestId("ask-cant-leave-out")).toContainText(says);
    await expect(page.getByTestId("ask-cant-leave-out").getByRole("button")).toHaveCount(0);
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/ask-cant-leave-out-${locale}.png` });
  });
}

test("the Library bar offers to ask for what is typed, but not for a link", async ({ page }) => {
  await stubImports(page, { "ask-recipe": { body: { status: "full", platform: "unknown", recipe: { ...ASKED, inspired_by: [] }, tokens_charged: 1 } } });
  await page.goto("/app/auth?mode=signin&next=%2F");
  await signInWithPassword(page, await askingCook(), PASSWORD);
  const bar = page.getByRole("searchbox", { name: "Snap a recipe or search yours" });
  await bar.fill("shakshuka for 2");
  await expect(page.getByTestId("ask-bar-entry")).toContainText("Ask Pinch for “shakshuka for 2”");
  await bar.fill("www.example.com/soup");
  await expect(page.getByTestId("ask-bar-entry")).toHaveCount(0);
  await bar.fill("shakshuka for 2");
  await page.getByTestId("ask-bar-entry").click();
  await expect(page.locator("#main h1:visible")).toHaveText("Creamy Mushroom Pasta");
  await expect(page.getByText("Pinch wrote this recipe for you. Check the ingredients and steps before you cook.")).toBeVisible();
  // The sheet is gone when they come back.
  await page.getByRole("navigation").getByRole("link", { name: "Library" }).first().click();
  await expect(bar).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a question that comes after the sheet was closed is told, and is still there", async ({ page }) => {
  await stubImports(page, {});
  let answer = () => undefined as void;
  const closed = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/functions/v1/ask-recipe", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fallback();
    await closed;
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "needs_clarification", platform: "unknown", questions: [{ question: "Roasted or fried?", options: ["Roasted", "Fried"] }], tokens_charged: 0 },
    });
  });
  await page.goto("/app/auth?mode=signin&next=%2F");
  await signInWithPassword(page, await askingCook(), PASSWORD);
  await page.getByRole("searchbox", { name: "Snap a recipe or search yours" }).fill("something with chicken");
  await page.getByTestId("ask-bar-entry").click();
  await expect(page.getByTestId("ask-steps")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  answer();
  await expect(page.getByText("Pinch has a question about your recipe.")).toBeVisible();
  await page.getByRole("button", { name: "Answer", exact: true }).click();
  await expect(page.getByTestId("ask-questions")).toContainText("Roasted or fried?");
});

test("a link sent to Pinch is imported on the same page", async ({ page }) => {
  const calls = await stubImports(page, { "extract-recipe": { body: { status: "full", platform: "website", recipe: importedRecipe("Lentil Soup"), tokens_charged: 1 } } });
  await openSnap(page, await askingCook());
  await askMode(page).click();
  await page.getByLabel("Message to Pinch").fill("https://www.tiktok.com/@pinch/video/7300000000000000001");
  await page.getByLabel("Message to Pinch").press("Enter");
  await page.getByRole("button", { name: "Import from the link" }).click();
  await expect(page.locator("#main h1:visible")).toHaveText("Lentil Soup");
  expect(calls[0]).toMatchObject({ fn: "extract-recipe" });
});

test("a cook without Ask doesn't see it", async ({ page }) => {
  await openSnap(page, TEST_USER.email, TEST_USER.password);
  await expect(page.getByRole("radio", { name: "Guess the recipe" })).toBeAttached();
  await expect(page.getByRole("radio", { name: "Ask Pinch" })).toHaveCount(0);
});

test("in Hebrew the ask, its mode and its steps read right to left", async ({ page }) => {
  await stubImports(page, {
    "ask-recipe": { body: { status: "needs_clarification", platform: "unknown", questions: [{ question: "בשרי או חלבי?", options: ["בשרי", "חלבי"] }], tokens_charged: 0 } },
  });
  await openSnap(page, await askingCook("he"));
  await askMode(page, "לבקש מ-Pinch").click();
  await expect(page.getByRole("heading", { level: 1, name: "לבקש מ-Pinch" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.getByLabel("הודעה ל-Pinch").fill("משהו טעים לשישי");
  await page.getByRole("button", { name: "שליחה" }).click();
  await expect(page.getByTestId("ask-questions")).toContainText("בשרי או חלבי?");
  await expect(page.getByRole("button", { name: "תפתיעו אותי" })).toBeVisible();
});
