import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { resetHub } from "./hubSeed";
import { resetPantry } from "./pantrySeed";
import { remixHandler, stubFunctions } from "./recipeActionsSeed";
import { readProfileSettings, resetTestUserSettings, writeProfileSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

/**
 * "Made yours" (ADR 039): a recipe opens fitted to the cook and says so, can be adapted with one press and put back,
 * and two notes that say the same become a habit. The model is stubbed, as in recipe-actions.spec.ts.
 */

const CREAMY: SeedRecipe = {
  title: "Creamy Mushrooms",
  servings: 4,
  ingredients: [
    { name: "mushrooms", quantity: 400, unit: "g" },
    { name: "heavy cream", quantity: 1, unit: "cup" },
    { name: "garlic cloves", quantity: 4, unit: "" },
  ],
  instructions: [{ step: 1, text: "Fry the mushrooms, then add 1 cup heavy cream." }],
};

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async () => {
  await resetTestUserSettings();
  await resetPantry([]);
});

test.afterAll(async () => {
  await resetTestUserSettings();
});

async function signIn(page: Page) {
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
}

const strip = (page: Page) => page.getByTestId("made-yours");
const ingredients = (page: Page) => page.getByRole("region", { name: "Ingredients" });

test("a recipe opens at the cook's usual servings, steps too, and one press shows the recipe's own", async ({ page }) => {
  await writeProfileSettings({ kitchen: { defaultServings: 2 } });
  const [id] = await resetLibrary([CREAMY]);
  await signIn(page);
  await page.goto(`/app/recipe/${id}`);

  await expect(strip(page)).toContainText("For 2 · in cups and spoons");
  await expect(ingredients(page)).toContainText("½ cup");
  await expect(page.getByTestId("recipe-step-1")).toContainText("½ cup heavy cream");
  await expect(page.getByTestId("steps-scaled")).toContainText("adjusted from 4 to 2 servings");

  await strip(page).getByRole("button", { name: /^Made yours/ }).click();
  const sheet = page.getByRole("dialog", { name: "Made yours" });
  await sheet.getByRole("button", { name: "Use 4" }).click();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("recipe-step-1")).toContainText("1 cup heavy cream");
  await expect(page.getByTestId("steps-scaled")).toHaveCount(0);

  // Their choice for this recipe stays.
  await page.reload();
  await expect(strip(page)).toContainText("For 4");
});

test("Make it mine: one press adapts it, the swap shows, it can be always on, and it can go back", async ({ page }) => {
  await writeProfileSettings({ kitchen: { diets: ["dairy_free"] } });
  const [id] = await resetLibrary([CREAMY]);
  const calls = await stubFunctions(page, {
    "transform-recipe": remixHandler({
      servings: 4,
      summary: "Coconut milk instead of cream.",
      ingredients: [CREAMY.ingredients![0], { name: "coconut milk", quantity: 1, unit: "cup" }, CREAMY.ingredients![2]],
      instructions: [{ step: 1, text: "Fry the mushrooms, then add 1 cup coconut milk." }],
    }),
  });
  await signIn(page);
  // As it opens right after a Snap: its diets aren't checked yet.
  await page.goto(`/app/recipe/${id}?justSaved=1`);
  await strip(page).getByRole("button", { name: "Make it mine" }).click();
  const sheet = page.getByRole("dialog", { name: "Make it mine" });
  await expect(sheet).toContainText("Coconut milk instead of cream.");
  await sheet.getByRole("button", { name: "Use this one" }).click();
  await expect(sheet).toBeHidden();
  expect(calls.find((call) => call.fn === "transform-recipe")?.body).toMatchObject({ instruction: expect.stringContaining("dairy free") });

  await expect(strip(page)).toContainText("Coconut milk instead of heavy cream");
  await expect(page.getByTestId("swap-moment")).toContainText("Because you chose dairy-free");
  await page.getByRole("button", { name: "Do this every time" }).click();
  await expect(page.getByText("New recipes will now arrive already made yours.")).toBeVisible();
  await expect.poll(async () => (await readProfileSettings()).kitchen?.autoApplyOnExtract).toBe(true);

  await page.goto("/app");
  await expect(page.getByTestId("own-version")).toHaveText("Your version");

  await page.goto(`/app/recipe/${id}`);
  await strip(page).getByRole("button", { name: "Revert to original" }).click();
  await expect(ingredients(page)).toContainText("heavy cream");
  await page.goto("/app");
  await expect(page.getByRole("link", { name: "Creamy Mushrooms" })).toBeVisible();
  await expect(page.getByTestId("own-version")).toHaveCount(0);
});

test("with every recipe made theirs, one saved from the Hub is adapted when it doesn't fit", async ({ page }) => {
  await writeProfileSettings({ kitchen: { diets: ["dairy_free"], autoApplyOnExtract: true } });
  await resetLibrary([]);
  const [creamy, fits] = await resetHub([
    { name: "Creamy Leeks", diets: ["vegetarian"], ingredients: ["leeks", "heavy cream"] },
    { name: "Leek Salad", diets: ["vegetarian", "dairy_free"], ingredients: ["leeks", "lemon"] },
  ]);
  const calls = await stubFunctions(page, {
    "transform-recipe": remixHandler({
      servings: 2,
      summary: "Coconut milk instead of cream.",
      ingredients: [
        { name: "leeks", quantity: 1, unit: "cup" },
        { name: "coconut milk", quantity: 1, unit: "cup" },
      ],
      instructions: [{ step: 1, text: "Simmer the leeks in the coconut milk." }],
    }),
  });
  const adaptations = () => calls.filter((call) => call.fn === "transform-recipe");
  await signIn(page);

  await page.goto(`/app/hub/${creamy.id}`);
  await page.getByRole("button", { name: "Add to Library" }).click();
  await expect(page).toHaveURL(/\/app\/recipe\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("swap-moment")).toContainText("Because you chose dairy-free");
  await expect(ingredients(page)).toContainText("coconut milk");
  await expect(strip(page).getByRole("button", { name: "Revert to original" })).toBeVisible();
  expect(adaptations()).toHaveLength(1);
  expect(adaptations()[0].body).toMatchObject({ kitchen_auto_apply: true });

  // It is saved, and not adapted again.
  await page.reload();
  await expect(ingredients(page)).toContainText("coconut milk");

  // One that fits is left as posted.
  await page.goto(`/app/hub/${fits.id}`);
  await page.getByRole("button", { name: "Add to Library" }).click();
  await expect(page).toHaveURL(/\/app\/recipe\/[0-9a-f-]{36}$/);
  await expect(ingredients(page)).toContainText("lemon");
  await expect(strip(page).getByRole("button", { name: "Revert to original" })).toHaveCount(0);
  expect(adaptations()).toHaveLength(1);
  await resetHub([]);
});

test("a plain remix marks the recipe as theirs, and undoing it takes the mark off", async ({ page }) => {
  const [id] = await resetLibrary([CREAMY]);
  await stubFunctions(page, {
    "transform-recipe": remixHandler({ servings: 4, summary: "Now with tofu.", ingredients: [{ name: "tofu", quantity: 1, unit: "" }], instructions: [{ step: 1, text: "Fry the tofu." }] }),
  });
  await signIn(page);
  await page.goto(`/app/recipe/${id}`);
  await page.getByRole("group", { name: /^Actions for / }).getByRole("button", { name: "Remix" }).click();
  const sheet = page.getByRole("dialog", { name: "Remix this recipe" });
  await sheet.getByRole("button", { name: /^Vegan/ }).click();
  await sheet.getByRole("button", { name: "Use this one" }).click();
  await expect(page.getByText("Vegan version")).toBeVisible();
  await page.getByRole("link", { name: "Library" }).first().click();
  await expect(page.getByTestId("own-version")).toBeVisible();

  await page.goto(`/app/recipe/${id}`);
  await expect(ingredients(page)).toContainText("tofu");
  // After a reload a plain remix has no way back; undo one made on this visit.
  await resetLibrary([CREAMY]).then(([fresh]) => page.goto(`/app/recipe/${fresh}`));
  await page.getByRole("group", { name: /^Actions for / }).getByRole("button", { name: "Remix" }).click();
  await sheet.getByRole("button", { name: /^Vegan/ }).click();
  await sheet.getByRole("button", { name: "Use this one" }).click();
  await page.getByRole("button", { name: "Revert to original" }).click();
  await expect(ingredients(page)).toContainText("heavy cream");
  await page.goto("/app");
  await expect(page.getByRole("link", { name: "Creamy Mushrooms" })).toBeVisible();
  await expect(page.getByTestId("own-version")).toHaveCount(0);
});

test("the same wish in two notes is asked about once, and kept", async ({ page }) => {
  await writeProfileSettings({ kitchen: { diets: ["vegetarian"] } });
  await resetLibrary([
    { ...CREAMY, cookedDaysAgo: 3 },
    { title: "Garlic Bread", cookedDaysAgo: 9, cookNote: "less garlic", ingredients: [{ name: "garlic", quantity: 3, unit: "clove" }] },
  ]);
  await signIn(page);
  await page.getByRole("link", { name: "Creamy Mushrooms" }).click();
  await page.getByTestId("cook-history").click();
  const note = page.getByRole("dialog", { name: "A note for next time" });
  await note.getByRole("textbox").fill("Less garlic next time");
  await note.getByRole("button", { name: "Save" }).click();

  // This recipe first, then the habit: one question at a time (PIN-237).
  const ask = page.getByRole("dialog", { name: "Always use less garlic?" });
  const update = page.getByRole("dialog", { name: "Update your recipe?" });
  await expect(update).toBeVisible();
  await expect(ask).toHaveCount(0);
  await update.getByRole("button", { name: "Leave it as it is" }).click();
  await expect(update).toBeHidden();
  await ask.getByRole("button", { name: "Yes, always" }).click();
  await expect(page.getByText("Got it. Pinch will remember.")).toBeVisible();
  await expect(ask).toBeHidden();
  await expect(strip(page)).toContainText("Less garlic");
  await expect(page.getByTestId("cook-history")).toContainText("“Less garlic next time”");
  expect((await readProfileSettings()).kitchen).toMatchObject({ diets: ["vegetarian"], tweaks: [{ kind: "less", food: "garlic" }] });
});

test("a note can become a change to the recipe, with the exact amount, and it can go back", async ({ page }) => {
  const [id] = await resetLibrary([{ ...CREAMY, cookedDaysAgo: 3 }]);
  await signIn(page);
  await page.goto(`/app/recipe/${id}`);
  const history = page.getByTestId("cook-history");
  const leaveNote = async (words: string) => {
    await history.click();
    const note = page.getByRole("dialog", { name: "A note for next time" });
    await note.getByRole("textbox").fill(words);
    await note.getByRole("button", { name: "Save" }).click();
    await expect(note).toBeHidden();
  };

  // A note with no wish offers nothing.
  await leaveNote("Kids loved it");
  await expect(history).toContainText("Kids loved it");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await leaveNote("Less garlic next time");
  const update = page.getByRole("dialog", { name: "Update your recipe?" });
  await expect(page.getByTestId("note-changes")).toContainText("3 instead of 4");
  await update.getByRole("button", { name: "Update my recipe" }).click();
  await expect(update).toBeHidden();
  await expect(page.getByText("Updated. Your note is in the recipe now.")).toBeVisible();

  await page.reload();
  await expect(ingredients(page)).toContainText(/3\s*garlic cloves/);
  await expect(page.getByTestId("note-in-recipe")).toHaveText("Already in your recipe");
  await expect(history).toContainText("“Less garlic next time”");
  await strip(page).getByRole("button", { name: "Revert to original" }).click();
  await expect(ingredients(page)).toContainText(/4\s*garlic cloves/);
  await expect(page.getByTestId("note-in-recipe")).toHaveCount(0);
  await expect(history).toContainText("“Less garlic next time”");
});
