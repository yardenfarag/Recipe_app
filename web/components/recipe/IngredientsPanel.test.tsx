import { fireEvent, render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { MeasurementSystem } from "@shared/lib/convertMeasurement";
import { displayIngredientAmount } from "@shared/lib/displayIngredientAmount";
import { scaleIngredients } from "@shared/lib/ingredientAmounts";
import type { Ingredient, Recipe } from "@shared/types/recipe";

import { fakeActions } from "@/components/recipe/actions/fakeActions";
import { RecipeActionsContext, type RecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { addRecipeActionStrings } from "@/components/recipe/actions/testStrings";
import { IngredientsPanel } from "@/components/recipe/IngredientsPanel";
import type { AvoidMatches, ReadingChoices, RecipeDisplay } from "@/components/recipe/types";
import i18n, { changeLanguage } from "@/lib/i18n";

const ing = (name: string, quantity: number, unit: string, extra: Partial<Ingredient> = {}): Ingredient =>
  ({ name, quantity, unit, ...extra }) as Ingredient;

const ingredients = [
  ing("flour", 1.5, "cup", { metric: { quantity: 190, unit: "g" } }),
  ing("milk", 1.25, "cups"),
  ing("salt", 0.125, "tsp"),
  ing("vanilla", 0, ""),
];

function makeDisplay(overrides: Partial<RecipeDisplay> = {}, recipe: Partial<Recipe> = {}): RecipeDisplay {
  return {
    recipe: { id: "r1", title: "Pancakes", servings: 4, calories: 800, ingredients, instructions: [], ...recipe } as unknown as Recipe,
    title: "Pancakes",
    ingredients,
    instructions: [],
    contentLanguage: "en",
    translated: false,
    direction: "ltr",
    unitLanguage: "en",
    ...overrides,
  };
}

function renderPanel({
  display = makeDisplay(),
  servings = 4,
  system = "original" as MeasurementSystem,
  avoid = null as AvoidMatches | null,
} = {}) {
  const choices: ReadingChoices = { servings, onServingsChange: vi.fn(), system, onSystemChange: vi.fn() };
  const view = render(
    <I18nextProvider i18n={i18n}>
      <IngredientsPanel display={display} choices={choices} avoid={avoid} />
    </I18nextProvider>,
  );
  return { ...view, choices };
}

/** A row's cells after its tick box: the amount, then the name. */
const cellsOf = (row: Element) => Array.from(row.children).slice(1);

/** Each row's amount and name, as the two cells show them. */
const rowCells = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((row) => cellsOf(row).map((cell) => cell.textContent));

// The Hebrew strings load on first use. Load them once up front, so a busy full run can't make a test time out
// halfway through switching language.
beforeAll(async () => {
  await changeLanguage("he");
  await changeLanguage("en");
}, 30_000);

afterEach(async () => {
  await changeLanguage("en");
});

describe("IngredientsPanel", () => {
  it("says how many pieces the servings on screen make, in the app language, when the recipe knows", async () => {
    const pieces = { min: 20, max: 25, names: { en: "nuggets", he: "נאגטס" } };
    const line = () => screen.queryByTestId("servings-pieces")?.textContent?.replace(/[\u2066\u2069]/g, "");
    const { unmount } = renderPanel({ display: makeDisplay({}, { pieces }) });
    expect(line()).toBe("4 servings · 20–25 nuggets");
    unmount();

    await changeLanguage("he");
    const hebrew = renderPanel({ display: makeDisplay({}, { pieces }), servings: 8 });
    expect(line()).toContain("40–50 נאגטס");
    hebrew.unmount();

    renderPanel({ display: makeDisplay({}, { pieces: {} }) });
    expect(line()).toBeUndefined();
  });

  it("says only the pieces when every serving is one piece", () => {
    const pieces = { min: 4, max: 4, names: { en: "cookies" } };
    renderPanel({ display: makeDisplay({}, { pieces }) });
    expect(screen.getByTestId("servings-pieces").textContent).toBe("4 cookies");
  });

  it("is a section headed Ingredients, with each amount and name in its own cell", () => {
    renderPanel();
    expect(screen.getByRole("region", { name: "Ingredients" })).toBeDefined();
    expect(screen.getByRole("heading", { level: 2, name: "Ingredients" })).toBeDefined();
    expect(screen.getByText("4 items")).toBeDefined();
    expect(rowCells()).toEqual([
      ["1½ cups", "flour"],
      ["1¼ cups", "milk"],
      ["⅛ tsp", "salt"],
      ["not in the source", "vanilla"],
    ]);
    expect(screen.getByText("Some amounts weren’t in the source — we left them blank.")).toBeDefined();
  });

  it.each([
    [1, "original"],
    [3, "metric"],
    [8, "original"],
    [8, "metric"],
  ] as const)("shows what mobile shows at %i servings in %s", (servings, system) => {
    renderPanel({ servings, system });
    const expected = scaleIngredients(ingredients, 4, servings).map(
      (i) => displayIngredientAmount(i, { system, language: "en" }) || "not in the source",
    );
    expect(rowCells().map(([amount]) => amount)).toEqual(expected);
  });

  it("marks an amount that scaled down to a pinch", () => {
    renderPanel({ servings: 1 });
    const pinch = screen.getByText("a pinch");
    expect(pinch.parentElement?.className).toContain("text-primary");
  });

  it("leaves out the hint for a recipe someone wrote, which has no source to blame", () => {
    renderPanel({ display: makeDisplay({}, { extraction_source: "manual" } as Partial<Recipe>) });
    expect(screen.queryByText("Some amounts weren’t in the source — we left them blank.")).toBeNull();
  });

  it("steps the servings, says the count, and stops at one", () => {
    const { choices, rerender } = renderPanel({ servings: 2 });
    expect(screen.getByRole("group", { name: "Servings" })).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("2 servings");
    expect(screen.getByText("≈ 400 cal total")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Increase servings" }));
    expect(choices.onServingsChange).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Decrease servings" }));
    expect(choices.onServingsChange).toHaveBeenLastCalledWith(1);

    const atOne = { ...choices, servings: 1, onServingsChange: vi.fn() };
    rerender(
      <I18nextProvider i18n={i18n}>
        <IngredientsPanel display={makeDisplay()} choices={atOne} avoid={null} />
      </I18nextProvider>,
    );
    const minus = screen.getByRole("button", { name: "Decrease servings" });
    expect(minus.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(minus);
    expect(atOne.onServingsChange).not.toHaveBeenCalled();
  });

  it("adds protein, carbs and fat to the total, scaled to the servings on screen (PIN-80)", () => {
    const nutrition = { protein_g: 120, carbs_g: 160, fat_g: 72 };
    const { unmount } = renderPanel({ servings: 2, display: makeDisplay({}, { nutrition }) });
    expect(screen.getByTestId("servings-total").textContent).toBe("≈ 400 cal · 60 g protein · 80 g carbs · 36 g fat total");
    unmount();
    renderPanel({ servings: 8, display: makeDisplay({}, { nutrition }) });
    expect(screen.getByTestId("servings-total").textContent).toBe("≈ 1,600 cal · 240 g protein · 320 g carbs · 144 g fat total");
  });

  it("keeps the calories-only total next to calories set by hand", () => {
    const nutrition = { protein_g: 120, carbs_g: 160, fat_g: 72 };
    renderPanel({ servings: 2, display: makeDisplay({}, { nutrition, locked_fields: ["calories"] }) });
    expect(screen.getByTestId("servings-total").textContent).toBe("≈ 400 cal total");
  });

  it("switches between spoons and grams as a radio group, by click or arrow key", () => {
    const { choices } = renderPanel();
    const group = screen.getByRole("radiogroup");
    const spoons = within(group).getByRole("radio", { name: "Spoons" });
    const grams = within(group).getByRole("radio", { name: "Grams" });
    expect(spoons.getAttribute("aria-checked")).toBe("true");
    expect(spoons.tabIndex).toBe(0);
    expect(grams.tabIndex).toBe(-1);
    fireEvent.click(grams);
    expect(choices.onSystemChange).toHaveBeenLastCalledWith("metric");
    fireEvent.keyDown(spoons, { key: "ArrowLeft" });
    expect(choices.onSystemChange).toHaveBeenLastCalledWith("metric");
    expect(document.activeElement).toBe(grams);
    expect(screen.queryByText(/Liquids in ml/)).toBeNull();
  });

  it("explains grams when they are on", () => {
    renderPanel({ system: "metric" });
    expect(screen.getByText("Liquids in ml · solids in g · cloves & pinches stay as written")).toBeDefined();
    expect(rowCells()[0][0]).toBe("190 g");
  });

  it("gives each part of a recipe a heading and a list, and says once where else an ingredient is used", () => {
    const parts = [
      { part: "For the cabbage", name: "olive oil", quantity: 5, unit: "tbsp" },
      { part: "For the cabbage", name: "cabbage", quantity: 1, unit: "" },
      { part: "For the chicken", name: "olive oil", quantity: 1, unit: "tbsp" },
    ];
    renderPanel({ display: makeDisplay({ ingredients: parts }) });
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["For the cabbage", "For the chicken"]);
    const chicken = screen.getByRole("list", { name: "For the chicken" });
    expect(within(chicken).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getAllByTestId("also-in").map((tag) => tag.textContent)).toEqual(["also for the chicken"]);
    // A tick goes to the row's place in the whole list.
    fireEvent.click(within(chicken).getByRole("checkbox"));
    expect(screen.getAllByRole("checkbox").map((box) => (box as HTMLInputElement).checked)).toEqual([false, false, true]);
  });

  it("lists a repeat once when the recipe has no parts, with the further amount under it and no sum", () => {
    const plain = [ing("soy sauce, divided", 1, "cup"), ing("beef", 500, "g"), ing("Soy sauce (for marinade)", 0.5, "cup"), ing("salt", 0, ""), ing("salt", 0, ""), ing("gochujang", 1.5, "tbsp"), ing("gochujang", 0.5, "tbsp")];
    const display = makeDisplay({ ingredients: plain });
    const actions = fakeActions(display);
    const choices: ReadingChoices = { servings: 4, onServingsChange: vi.fn(), system: "original", onSystemChange: vi.fn() };
    render(
      <I18nextProvider i18n={i18n}>
        <RecipeActionsContext value={actions}>
          <IngredientsPanel display={display} choices={choices} avoid={null} />
        </RecipeActionsContext>
      </I18nextProvider>,
    );
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(4);
    expect(screen.getByText("4 items")).toBeDefined();
    expect(rows[0].textContent).toBe("1 cupsoy sauce, divided½ cupfor marinade");
    expect(rows[3].textContent).toBe("1½ tbspgochujang+ ½ tbsp");
    // A repeat with no amount and no note adds nothing.
    expect(screen.getAllByTestId("ingredient-repeat")).toHaveLength(2);

    // One tick covers both, and each amount can still be swapped on its own.
    fireEvent.click(within(rows[0]).getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /shopping list|add/i }));
    expect(actions.open).toHaveBeenLastCalledWith({ kind: "list", servings: 4, have: [0, 2] });
    fireEvent.click(within(rows[0]).getAllByRole("button")[1]);
    expect(actions.open).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "swap", target: expect.objectContaining({ index: 2 }) }));
  });

  it("flags allergies and dislikes on their rows", () => {
    renderPanel({ avoid: { allergies: [], dislikes: [], byIngredient: ["allergy", null, "dislike", null] } });
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(within(rows[0]).getByText("from your allergies")).toBeDefined();
    expect(within(rows[1]).queryByText(/allergies|don’t like/)).toBeNull();
    expect(within(rows[2]).getByText("a food you don’t like")).toBeDefined();
  });

  it("gives the list the recipe's direction and isolates each cell, so mixed languages read right", async () => {
    await changeLanguage("he");
    const hebrew = [ing("קמח", 2, "cup"), ing("vanilla extract", 1, "tsp"), ing("ביצים", 3, "unit")];
    renderPanel({
      display: makeDisplay({ ingredients: hebrew, contentLanguage: "he", direction: "rtl", unitLanguage: "he" }),
      avoid: { allergies: [], dislikes: [], byIngredient: [null, null, "allergy"] },
    });
    const list = screen.getByRole("list");
    expect(list.getAttribute("dir")).toBe("rtl");
    const rows = within(list).getAllByRole("listitem");
    // The untranslated English name sits in its own isolated cell, apart from its Hebrew amount.
    const [amount, name] = cellsOf(rows[1]);
    expect(amount.querySelector("bdi")?.textContent).toBe("1 כפית");
    expect(name.querySelector("bdi")?.textContent).toBe("vanilla extract");
    // A bare count takes the units' direction, so "3" stays beside the Hebrew around it.
    expect(cellsOf(rows[2])[0].querySelector("bdi")?.getAttribute("dir")).toBe("rtl");
    expect(rowCells()[0][0]).toBe("2 כוסות");
    // The flag is in the app's language and direction.
    expect(within(rows[2]).getByText("אלרגיה שלכם").getAttribute("dir")).toBe("rtl");
  });

  it("keeps an English recipe left-to-right in the Hebrew app", async () => {
    await changeLanguage("he");
    renderPanel({ avoid: { allergies: [], dislikes: [], byIngredient: [null, "dislike", null, null] } });
    expect(screen.getByRole("list").getAttribute("dir")).toBe("ltr");
    expect(rowCells()[0]).toEqual(["1½ cups", "flour"]);
  });
});

describe("IngredientsPanel with recipe actions", () => {
  it("has nothing to swap and no calories on a treat for a pet (PIN-243)", () => {
    const display = makeDisplay({}, { treat_for: ["dog"] });
    render(
      <I18nextProvider i18n={i18n}>
        <RecipeActionsContext.Provider value={fakeActions(display)}>
          <IngredientsPanel display={display} choices={{ servings: 4, onServingsChange: vi.fn(), system: "original", onSystemChange: vi.fn() }} avoid={null} />
        </RecipeActionsContext.Provider>
      </I18nextProvider>,
    );
    expect(screen.getByRole("group", { name: "Servings" })).toBeDefined();
    expect(screen.queryByRole("button", { name: /swap/i })).toBeNull();
    expect(screen.queryByText(/cal total/)).toBeNull();
  });

  beforeAll(() => addRecipeActionStrings());

  function renderWithActions(patch: Partial<RecipeActions> = {}, servings = 4) {
    const display = makeDisplay();
    const actions = fakeActions(display, patch);
    const choices: ReadingChoices = { servings, onServingsChange: vi.fn(), system: "original", onSystemChange: vi.fn() };
    render(
      <I18nextProvider i18n={i18n}>
        <RecipeActionsContext.Provider value={actions}>
          <IngredientsPanel display={display} choices={choices} avoid={null} />
        </RecipeActionsContext.Provider>
      </I18nextProvider>,
    );
    return actions;
  }

  it("has no Swap or Add to list where the recipe can't be changed", () => {
    renderPanel();
    expect(screen.queryByRole("button", { name: /^Swap / })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add the missing ones to my list" })).toBeNull();
  });

  it("swaps an ingredient at the servings on screen", () => {
    const actions = renderWithActions({}, 8);
    fireEvent.click(screen.getByRole("button", { name: "Swap milk" }));
    expect(actions.open).toHaveBeenCalledWith({
      kind: "swap",
      target: { index: 1, servingsShown: 8, ingredient: expect.objectContaining({ name: "milk", quantity: 2.5 }) },
    });
  });

  it("adds the ingredients to the list at the servings on screen, leaving out the ones ticked as already at home", () => {
    const actions = renderWithActions({}, 2);
    fireEvent.click(screen.getByRole("button", { name: "Add the missing ones to my list" }));
    expect(actions.open).toHaveBeenCalledWith({ kind: "list", servings: 2, have: [] });

    const milk = screen.getByRole("checkbox", { name: "I have milk" });
    fireEvent.click(milk);
    expect((milk as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Add the missing ones to my list" }));
    expect(actions.open).toHaveBeenLastCalledWith({ kind: "list", servings: 2, have: [1] });
  });

  it("says the amounts are updating while Pinch recalculates them", () => {
    renderWithActions({ updatingFields: ["ingredient_amounts"] });
    expect(screen.getByTestId("amounts-updating").textContent).toBe("Amount: Updating…");
  });
});

describe("amounts Pinch guessed", () => {
  const milk = ing("milk", 0, "", { guess: { metric: { quantity: 180, unit: "ml" }, spoons: { quantity: 0.75, unit: "cup" } } });

  it("shows them with ≈ and says what it means", () => {
    renderPanel({ display: makeDisplay({ ingredients: [milk] }), system: "metric" });
    expect(rowCells()).toEqual([["≈ 180 ml", "milk"]]);
    expect(screen.getByTestId("amounts-guessed").textContent).toContain("Pinch’s guess");
  });

  it("says nothing when every amount is the source's", () => {
    renderPanel();
    expect(screen.queryByTestId("amounts-guessed")).toBeNull();
  });
});
