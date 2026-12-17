import { expect, test, type Page } from "@playwright/test";

import { resetLibrary, resetTestUserLanguage, type SeedRecipe } from "./admin";
import { signInWithPassword } from "./helpers";
import { HUB_TITLE_PREFIX, resetHub, type SeedCard } from "./hubSeed";
import { readProfileSettings, resetTestUserSettings } from "./settingsSeed";
import { TEST_USER } from "./testUser";

// Dogs and cats (PIN-241, PIN-243): a warning only for a cook who picked a pet, and the Hub's treats.

const TREATS: SeedCard[] = [
  { name: "Pumpkin Biscuits", treat_for: ["dog"], ingredients: ["oat flour", "pumpkin", "peanut butter"], save_count: 9 },
  { name: "Salmon Bites", treat_for: ["cat"], ingredients: ["salmon", "egg"], save_count: 8 },
  { name: "Chicken Chews", treat_for: ["dog", "cat"], ingredients: ["chicken breast"], save_count: 7 },
  { name: "Carrot Coins", treat_for: ["dog"], ingredients: ["carrot"], save_count: 6 },
  { name: "Sardine Crunch", treat_for: ["cat"], ingredients: ["sardines"], save_count: 5 },
  { name: "Apple Rings", treat_for: ["dog"], ingredients: ["apple"], save_count: 4 },
];

const SOUP: SeedRecipe = {
  title: "Onion soup",
  servings: 2,
  ingredients: [
    { name: "onions, sliced", quantity: 4, unit: "" },
    { name: "chicken stock", quantity: 1, unit: "l" },
  ],
};

const title = (name: string) => `${HUB_TITLE_PREFIX} ${name}`;
const cardTitles = (page: Page) => page.locator("#main article:visible h3");

test.use({ viewport: { width: 1280, height: 900 } });

test.beforeEach(async ({ page }) => {
  await resetTestUserSettings();
  await page.goto("/app/auth?mode=signin");
  await signInWithPassword(page, TEST_USER.email, TEST_USER.password);
  await expect(page.locator("#main h1:visible")).toBeVisible();
});

test.afterAll(async () => {
  await resetHub([]);
  await resetLibrary([]);
  await resetTestUserSettings();
  await resetTestUserLanguage();
});

test("a recipe warns about the dog only once the cook says they have one", async ({ page }) => {
  const [soup] = await resetLibrary([SOUP]);
  await page.goto(`/app/recipe/${soup}`);
  await expect(page.locator("#main h1:visible")).toHaveText("Onion soup");
  await expect(page.getByTestId("pet-warning")).toHaveCount(0);

  await page.goto("/app/settings/recipe");
  const dog = page.getByRole("group", { name: "Cooking around a pet" }).getByRole("button", { name: "Dog" });
  await expect(dog).toHaveAttribute("aria-pressed", "false");
  await dog.click();
  await expect.poll(async () => (await readProfileSettings()).kitchen?.pets).toEqual(["dog"]);

  await page.goto(`/app/recipe/${soup}`);
  const warning = page.getByTestId("pet-warning");
  await expect(warning).toContainText("onion");
  await expect(warning).toContainText("chicken stock");
  await expect(page.getByTestId("pet-nothing-found")).toHaveCount(0);

  // With nothing on the list in it, the recipe says only that.
  const [rice] = await resetLibrary([{ ...SOUP, title: "Carrot rice", ingredients: [{ name: "rice", quantity: 1, unit: "cup" }, { name: "carrots", quantity: 2, unit: "" }] }]);
  await page.goto(`/app/recipe/${rice}`);
  await expect(page.getByTestId("pet-nothing-found")).toContainText("Nothing from our “bad for dogs” list found.");
  await expect(warning).toHaveCount(0);
});

test("treats have their own page in the Hub, stay out of its list, and stay treats in the Library", async ({ page }) => {
  await resetLibrary([]);
  await resetHub([{ name: "Ramen", save_count: 3 }, ...TREATS]);

  await page.goto(`/app/hub?q=${encodeURIComponent(HUB_TITLE_PREFIX)}`);
  await expect(cardTitles(page)).toHaveText([title("Ramen")]);

  await page.getByRole("link", { name: "Treats for dogs and cats" }).click();
  await expect(page).toHaveURL(/\/app\/hub\/treats$/);
  await expect(page.locator("#main h1:visible")).toHaveText("Treats for dogs and cats");
  await expect(cardTitles(page).filter({ hasText: HUB_TITLE_PREFIX })).toHaveText(TREATS.map(({ name }) => title(name)));

  await page.getByRole("radio", { name: "Dogs" }).click();
  await expect(page).toHaveURL(/\/app\/hub\/treats\?pet=dog$/);
  await expect(cardTitles(page).filter({ hasText: "Salmon" })).toHaveCount(0);

  await page.getByRole("link", { name: title("Pumpkin Biscuits") }).click();
  await expect(page.locator("#main h1:visible")).toHaveText(title("Pumpkin Biscuits"));
  await expect(page.getByText("For dogs", { exact: true })).toBeVisible();
  await expect(page.getByTestId("treat-note")).toBeVisible();
  await expect(page.getByText(/xylitol/i)).toBeVisible();
  await page.getByRole("link", { name: "Treats for dogs and cats" }).click();
  await expect(page).toHaveURL(/\/app\/hub\/treats\?pet=dog$/);

  // Saved, it is still a treat: nothing to remix or plan.
  await page.getByRole("link", { name: title("Pumpkin Biscuits") }).click();
  await page.locator('[data-track="hub_recipe.add_to_library"]:visible').first().click();
  await expect(page).toHaveURL(/\/app\/recipe\//);
  await expect(page.getByText("For dogs", { exact: true })).toBeVisible();
  await expect(page.getByTestId("treat-note")).toBeVisible();
  await expect(page.locator('[data-track="recipe.remix.open"]')).toHaveCount(0);
  await page.getByRole("button", { name: "More options" }).filter({ visible: true }).first().click();
  await expect(page.getByRole("menuitem", { name: "Edit recipe" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Add to plan" })).toHaveCount(0);
});
