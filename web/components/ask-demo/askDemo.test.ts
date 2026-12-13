import { beforeEach, describe, expect, it } from "vitest";

import { clearSnapDraft, PREVIEW_RECIPE_ID, setSnapDraft } from "@/lib/snap/draft";

import { askSources, rememberAskSources } from "./askSources";
import { phaseStage, sanitizeRecipe, sanitizeSources } from "./useAskDemo";

describe("sanitizeSources", () => {
  it("keeps https sources with a host, and their rating only when it has a count", () => {
    expect(
      sanitizeSources({
        sources: [
          { url: "https://www.foodsdictionary.co.il/Recipes/1", host: "foodsdictionary.co.il", rating: { value: 4.8, count: 8 }, recipe: "Ingredients" },
          { url: "https://food.walla.co.il/item/2", host: "food.walla.co.il", rating: { value: 5, count: 0 } },
          { url: "http://insecure.example/", host: "insecure.example" },
          { url: "https://no-host.example/" },
          "junk",
        ],
      }),
    ).toEqual([
      { url: "https://www.foodsdictionary.co.il/Recipes/1", host: "foodsdictionary.co.il", rating: { value: 4.8, count: 8 }, recipe: "Ingredients" },
      { url: "https://food.walla.co.il/item/2", host: "food.walla.co.il", rating: null },
    ]);
  });

  it("is empty for anything that isn't a sources list", () => {
    expect(sanitizeSources(null)).toEqual([]);
    expect(sanitizeSources({ sources: "none" })).toEqual([]);
  });
});

describe("sanitizeRecipe", () => {
  const recipe = { title: "סביח", servings: 3, ingredients: [{ name: "חציל", quantity: 1, unit: "" }], instructions: [{ step: 1, text: "מטגנים." }] };

  it("passes a recipe with a title, ingredients and steps", () => {
    expect(sanitizeRecipe({ recipe })).toEqual(recipe);
  });

  it("refuses one without them", () => {
    expect(sanitizeRecipe({ recipe: { ...recipe, title: "" } })).toBeNull();
    expect(sanitizeRecipe({ recipe: { ...recipe, ingredients: [] } })).toBeNull();
    expect(sanitizeRecipe({ recipe: { ...recipe, instructions: "Fry." } })).toBeNull();
    expect(sanitizeRecipe({ status: "failed" })).toBeNull();
  });
});

describe("phaseStage", () => {
  it("walks the checklist: read, search, write, draw, done", () => {
    expect(["reading", "searching", "writing", "drawing", "done"].map((p) => phaseStage(p as Parameters<typeof phaseStage>[0]))).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("askSources", () => {
  const recipe = { title: "סביח", servings: 3, platform: "unknown", extraction_status: "full", ingredients: [], instructions: [] } as never;

  beforeEach(() => {
    window.sessionStorage.clear();
    clearSnapDraft();
  });

  it("names the sites of the Ask draft on the preview", async () => {
    const draft = await setSnapDraft(recipe);
    rememberAskSources(draft.id, ["foodsdictionary.co.il", "", "goodlifetv.co.il"]);
    expect(askSources({ id: PREVIEW_RECIPE_ID })).toEqual(["foodsdictionary.co.il", "goodlifetv.co.il"]);
  });

  it("still marks an Ask recipe whose search found no recipe pages", async () => {
    const draft = await setSnapDraft(recipe);
    rememberAskSources(draft.id, []);
    expect(askSources({ id: PREVIEW_RECIPE_ID })).toEqual([]);
  });

  it("is null for a later draft, a saved recipe, or with nothing remembered", async () => {
    const asked = await setSnapDraft(recipe);
    rememberAskSources(asked.id, ["foodsdictionary.co.il"]);
    expect(askSources({ id: "a-saved-recipe-id" })).toBeNull();
    await setSnapDraft(recipe);
    expect(askSources({ id: PREVIEW_RECIPE_ID })).toBeNull();
    window.sessionStorage.clear();
    expect(askSources({ id: PREVIEW_RECIPE_ID })).toBeNull();
    expect(askSources(null)).toBeNull();
  });
});
