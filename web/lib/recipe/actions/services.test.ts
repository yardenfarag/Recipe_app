import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetRemixJobsForTests } from "@shared/lib/remixJobs";
import { REMIX_TAKES } from "@shared/lib/supabase/transformRecipe";
import { CURRENT_TRANSLATION_VERSION } from "@shared/lib/translationVersion";
import type { Recipe } from "@shared/types/recipe";

import type { RecipeDisplay } from "@/components/recipe/types";

const calls = vi.hoisted(() => ({
  updateRecipeContent: vi.fn(),
  clearOwnVersion: vi.fn(),
  suggestSubstitution: vi.fn(),
  rewriteInstructions: vi.fn(),
  from: vi.fn(),
  fetchRecipeTranslation: vi.fn(),
  upsertRecipeTranslation: vi.fn(),
  translateRecipe: vi.fn(),
  transformRecipe: vi.fn(),
  createRecipeShare: vi.fn(),
  logTap: vi.fn(),
  shared: vi.fn(),
}));

vi.mock("@shared/lib/supabase/recipes", async (original) => ({
  ...(await original<typeof import("@shared/lib/supabase/recipes")>()),
  updateRecipeContent: calls.updateRecipeContent,
  clearOwnVersion: calls.clearOwnVersion,
}));
vi.mock("@shared/lib/supabase/suggestSubstitution", () => ({
  suggestSubstitution: calls.suggestSubstitution,
  rewriteInstructionsForSubstitution: calls.rewriteInstructions,
}));
vi.mock("@shared/lib/supabase/client", () => ({ supabase: { from: calls.from } }));
vi.mock("@shared/lib/supabase/recipeTranslations", () => ({
  fetchRecipeTranslation: calls.fetchRecipeTranslation,
  upsertRecipeTranslation: calls.upsertRecipeTranslation,
}));
vi.mock("@shared/lib/supabase/translateRecipe", () => ({ translateRecipe: calls.translateRecipe }));
vi.mock("@shared/lib/supabase/transformRecipe", async (original) => ({
  ...(await original<typeof import("@shared/lib/supabase/transformRecipe")>()),
  transformRecipe: calls.transformRecipe,
}));
vi.mock("@shared/lib/supabase/recipeShare", () => ({ createRecipeShare: calls.createRecipeShare }));
vi.mock("@/lib/analytics", () => ({ captureRecipeShared: calls.shared }));
vi.mock("@/lib/activity/activityLog", () => ({ logTap: calls.logTap }));

import { remixFailureMessage, remixFailureOf, remixKind, requestRemix, startRemix } from "@/lib/recipe/actions/remix";
import { saveRecipeContent } from "@/lib/recipe/actions/saveContent";
import { copyRecipeLink, shareRecipeLink } from "@/lib/recipe/actions/share";
import { stepsAfterSwap } from "@/lib/recipe/actions/swap";
import { translateRecipeTo } from "@/lib/recipe/actions/translate";

const recipe = {
  id: "r1",
  title: "Pancakes",
  servings: 2,
  source_language: "en",
  extraction_status: "full",
  original_url: "https://example.com/p",
  ingredients: [{ name: "flour", quantity: 1, unit: "cup" }],
  instructions: [{ step: 1, text: "Whisk." }],
} as unknown as Recipe;

const display: RecipeDisplay = {
  recipe,
  title: recipe.title,
  ingredients: recipe.ingredients,
  instructions: recipe.instructions,
  contentLanguage: "en",
  translated: false,
  direction: "ltr",
  unitLanguage: "en",
};

beforeEach(() => {
  for (const fn of Object.values(calls)) fn.mockReset();
});

describe("saveRecipeContent", () => {
  it("saves the recipe's own text with the shared update, and says whether the words changed", async () => {
    calls.updateRecipeContent.mockResolvedValue({ ...recipe, title: "Oat pancakes" });
    const update = { title: "Oat pancakes", servings: 2, ingredients: recipe.ingredients, instructions: recipe.instructions };
    const result = await saveRecipeContent(recipe, { update, sourceLanguage: null });
    expect(calls.updateRecipeContent).toHaveBeenCalledWith("r1", update);
    expect(result.textChanged).toBe(true);
    expect(calls.from).not.toHaveBeenCalled();
  });

  it("a translation that becomes the text is saved with its language, in the same shared update", async () => {
    calls.updateRecipeContent.mockResolvedValue({ ...recipe, title: "פנקייק", source_language: "he" });
    const update = { title: "פנקייק", servings: 2, ingredients: [], instructions: [] };
    const result = await saveRecipeContent(recipe, { update, sourceLanguage: "he" });
    expect(calls.updateRecipeContent).toHaveBeenCalledWith("r1", { ...update, source_language: "he" });
    expect(result).toMatchObject({ textChanged: true, saved: { source_language: "he" } });
  });

  it("the same words under a new language still count as changed: the stored translations are gone", async () => {
    calls.updateRecipeContent.mockResolvedValue({ ...recipe, source_language: "he" });
    const update = { title: recipe.title, servings: 2, ingredients: recipe.ingredients, instructions: recipe.instructions };
    expect((await saveRecipeContent(recipe, { update, sourceLanguage: "he" })).textChanged).toBe(true);
    // The recipe's own language again (a revert): nothing to relabel.
    expect((await saveRecipeContent(recipe, { update, sourceLanguage: "en" })).textChanged).toBe(false);
    expect(calls.updateRecipeContent).toHaveBeenLastCalledWith("r1", update);
  });
});

describe("saveRecipeContent and \"Your version\"", () => {
  const revert = { title: recipe.title, servings: 2, ingredients: recipe.ingredients, instructions: recipe.instructions };

  it("clears the mark once the recipe reads as it was opened", async () => {
    calls.updateRecipeContent.mockResolvedValue({ ...recipe, own_version: true });
    calls.clearOwnVersion.mockResolvedValue(undefined);
    const { saved } = await saveRecipeContent({ ...recipe, title: "Vegan" }, { update: revert, sourceLanguage: null }, recipe);
    expect(calls.clearOwnVersion).toHaveBeenCalledWith("r1");
    expect(saved.own_version).toBe(false);
  });

  it("keeps it for other words, or when the recipe was already the cook's own", async () => {
    const changed = { ...recipe, ingredients: [{ name: "oats", quantity: 1, unit: "cup" }], own_version: true };
    calls.updateRecipeContent.mockResolvedValueOnce(changed).mockResolvedValueOnce({ ...recipe, own_version: true });
    expect((await saveRecipeContent(recipe, { update: revert, sourceLanguage: null }, recipe)).saved.own_version).toBe(true);
    const own = { ...recipe, own_version: true };
    expect((await saveRecipeContent(own, { update: revert, sourceLanguage: null }, own)).saved.own_version).toBe(true);
    expect(calls.clearOwnVersion).not.toHaveBeenCalled();
  });

  it("still saves the recipe when the mark can't be cleared", async () => {
    calls.updateRecipeContent.mockResolvedValue({ ...recipe, own_version: true });
    calls.clearOwnVersion.mockRejectedValue(new Error("offline"));
    expect((await saveRecipeContent(recipe, { update: revert, sourceLanguage: null }, recipe)).saved.own_version).toBe(true);
  });
});

describe("stepsAfterSwap", () => {
  it("asks for the steps at the recipe's own servings, not the ones on screen", async () => {
    calls.rewriteInstructions.mockResolvedValue({ status: "ok", instructions: [{ step: 1, text: "Whisk the oats." }] });
    const target = { index: 0, ingredient: { name: "flour", quantity: 3, unit: "cup" }, servingsShown: 6 };
    const oats = { name: "oats", quantity: 4.5, unit: "cup", reason: "Hearty." };
    const steps = await stepsAfterSwap(target, oats, { title: "Pancakes", instructions: recipe.instructions, language: "en", servings: 2 });
    expect(calls.rewriteInstructions).toHaveBeenCalledWith(
      expect.objectContaining({ name: "flour", quantity: 1 }),
      expect.objectContaining({ name: "oats", quantity: 1.5 }),
      recipe.instructions,
      "Pancakes",
      "en",
    );
    expect(steps[0].text).toBe("Whisk the oats.");
  });
});

describe("translateRecipeTo", () => {
  const hebrew = { title: "פנקייק", ingredients: [{ name: "קמח", quantity: 1, unit: "cup" }], instructions: [{ step: 1, text: "טורפים." }] };

  it("uses a stored translation without calling the model", async () => {
    calls.fetchRecipeTranslation.mockResolvedValue({ ...hebrew, translation_version: CURRENT_TRANSLATION_VERSION });
    const outcome = await translateRecipeTo(recipe, "he");
    expect(outcome).toMatchObject({ status: "ok", content: { title: "פנקייק" } });
    expect(calls.translateRecipe).not.toHaveBeenCalled();
    expect(calls.upsertRecipeTranslation).not.toHaveBeenCalled();
  });

  it("shows an older stored translation as it is: only backfill-translations redoes it (PIN-53)", async () => {
    calls.fetchRecipeTranslation.mockResolvedValue(hebrew); // saved before translation versions
    const outcome = await translateRecipeTo(recipe, "he");
    expect(outcome).toMatchObject({ status: "ok", content: { title: "פנקייק" } });
    expect(calls.translateRecipe).not.toHaveBeenCalled();
    expect(calls.upsertRecipeTranslation).not.toHaveBeenCalled();
  });

  it("saves the translator version with a new translation (PIN-53)", async () => {
    calls.fetchRecipeTranslation.mockResolvedValue(null);
    calls.translateRecipe.mockResolvedValue({ status: "ok", translation_version: CURRENT_TRANSLATION_VERSION, recipe: hebrew });
    await translateRecipeTo(recipe, "he");
    expect(calls.upsertRecipeTranslation).toHaveBeenCalledWith("r1", "he", expect.objectContaining({ translation_version: CURRENT_TRANSLATION_VERSION }));
  });

  it("translates from the recipe's own text and stores the result", async () => {
    calls.fetchRecipeTranslation.mockResolvedValue(null);
    calls.translateRecipe.mockResolvedValue({ status: "ok", recipe: hebrew });
    const outcome = await translateRecipeTo(recipe, "he");
    expect(calls.translateRecipe).toHaveBeenCalledWith("he", { title: "Pancakes", ingredients: recipe.ingredients, instructions: recipe.instructions });
    expect(calls.upsertRecipeTranslation).toHaveBeenCalledWith("r1", "he", expect.objectContaining({ title: "פנקייק" }));
    expect(outcome.status).toBe("ok");
  });

  it("says so when the copy can't be stored, and at the daily limit", async () => {
    calls.fetchRecipeTranslation.mockResolvedValue(null);
    calls.translateRecipe.mockResolvedValue({ status: "ok", recipe: hebrew });
    calls.upsertRecipeTranslation.mockRejectedValue(new Error("nope"));
    expect(await translateRecipeTo(recipe, "he")).toEqual({ status: "failed", code: "save_failed" });

    calls.translateRecipe.mockResolvedValue({ status: "failed", code: "daily_limit", message: "limit" });
    expect(await translateRecipeTo(recipe, "es")).toMatchObject({ status: "failed", code: "daily_limit" });
  });

  it("the recipe's own language is just its own words", async () => {
    expect(await translateRecipeTo(recipe, "en")).toEqual({ status: "source" });
    expect(calls.translateRecipe).not.toHaveBeenCalled();
  });
});

describe("requestRemix", () => {
  it("adds the reader's allergies to a remix, as mobile does, and asks for a few takes", async () => {
    calls.transformRecipe.mockResolvedValue({ status: "ok", recipe: { summary: "ok" } });
    await requestRemix(display, { kind: "remix", variant: "vegan" }, "I am allergic to peanuts");
    expect(calls.transformRecipe).toHaveBeenCalledWith(
      "vegan",
      expect.objectContaining({ id: "r1", title: "Pancakes", servings: 2, original_url: "https://example.com/p" }),
      "I am allergic to peanuts",
      { takes: REMIX_TAKES },
    );
    await requestRemix(display, { kind: "remix", variant: "custom", instruction: "for 2" }, "I am allergic to peanuts");
    expect(calls.transformRecipe).toHaveBeenLastCalledWith("custom", expect.anything(), "for 2. I am allergic to peanuts", { takes: REMIX_TAKES });
  });

  it("sends 'Make it without these' as it is, for one take", async () => {
    calls.transformRecipe.mockResolvedValue({ status: "ok", recipe: { summary: "ok" } });
    await requestRemix(display, { kind: "fix", instruction: "No peanuts" }, "I am allergic to peanuts");
    expect(calls.transformRecipe).toHaveBeenCalledWith("custom", expect.anything(), "No peanuts", { takes: 1 });
  });

  it("names the reason a remix failed", () => {
    expect(remixFailureOf({ status: "failed", code: "recipe_limit" })).toEqual({ reason: "limit" });
    expect(remixFailureOf({ status: "failed", code: "daily_limit" })).toEqual({ reason: "limit" });
    expect(remixFailureOf({ status: "failed", code: "instruction_unrelated" })).toEqual({ reason: "unrelated" });
    expect(remixFailureOf({ status: "failed", code: "insufficient_credits", tokens_required: 2 })).toEqual({ reason: "no_credits", needed: 2 });
    expect(remixFailureOf({ status: "failed", code: "client_timeout" })).toEqual({ reason: "timeout" });
    expect(remixFailureOf({ status: "failed" })).toEqual({ reason: "other" });
    expect(remixFailureMessage("timeout")).toEqual(["recipe.remixTimedOut"]);
  });
});

describe("startRemix", () => {
  beforeEach(() => {
    resetRemixJobsForTests();
    calls.logTap.mockReset();
  });

  it("runs 'Make it without these' as the recipe's remix job, and logs how it ended once", async () => {
    calls.transformRecipe.mockResolvedValue({ status: "failed", code: "client_timeout" });
    const first = startRemix(display, { kind: "fix", instruction: "No peanuts" }, null);
    // A second start while it works joins the same request.
    const second = startRemix(display, { kind: "remix", variant: "vegan" }, null);
    const settled = await first;
    expect(await second).toBe(settled);
    expect(settled.status).toBe("failed");
    expect(remixKind("r1")).toBe("fix");
    expect(calls.transformRecipe).toHaveBeenCalledTimes(1);
    expect(calls.transformRecipe).toHaveBeenCalledWith("custom", expect.anything(), "No peanuts", { takes: 1 });
    await vi.waitFor(() => expect(calls.logTap).toHaveBeenCalledTimes(1));
    expect(calls.logTap).toHaveBeenCalledWith("recipe.remix.answer", {
      ms: expect.any(Number),
      status: "failed",
      code: "client_timeout",
      takes: 0,
      fix: true,
    });
  });

  it("logs the number of takes for a remix that worked", async () => {
    calls.transformRecipe.mockResolvedValue({ status: "ok", recipe: { summary: "ok", ingredients: [], instructions: [], servings: 2 } });
    await startRemix(display, { kind: "remix", variant: "vegan" }, null);
    await vi.waitFor(() =>
      expect(calls.logTap).toHaveBeenCalledWith("recipe.remix.answer", expect.objectContaining({ status: "done", code: "none", takes: 1, fix: false })),
    );
  });
});

describe("shareRecipeLink", () => {
  it("copies the Pinch link where the browser has no share sheet", async () => {
    calls.createRecipeShare.mockResolvedValue({ status: "ok", url: "https://pinch-app.io/s/abc" });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    expect(await shareRecipeLink(recipe, "Pancakes")).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("https://pinch-app.io/s/abc");
    expect(calls.shared).toHaveBeenLastCalledWith({ kind: "link", outcome: "copied" });
  });

  it("falls back to the source link, and fails without either", async () => {
    calls.createRecipeShare.mockResolvedValue({ status: "failed", message: "no" });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await shareRecipeLink(recipe, "Pancakes");
    expect(writeText).toHaveBeenCalledWith("https://example.com/p");
    expect(await shareRecipeLink({ ...recipe, original_url: undefined }, "Pancakes")).toBe("failed");
  });

  it("sends what the cook chose for their own version, and never the original's link in its place (PIN-238)", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const choice = { swaps: true, name: null };
    calls.createRecipeShare.mockResolvedValue({ status: "failed", message: "no" });
    expect(await shareRecipeLink(recipe, "Pancakes", choice)).toBe("failed");
    expect(calls.createRecipeShare).toHaveBeenLastCalledWith("r1", choice);
    expect(writeText).not.toHaveBeenCalled();
  });
});

describe("copyRecipeLink", () => {
  const writeText = vi.fn();
  beforeEach(() => {
    calls.shared.mockReset();
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  it("copies the Pinch link, with nothing said about what the cook changed", async () => {
    calls.createRecipeShare.mockResolvedValue({ status: "ok", url: "https://pinch-app.io/s/abc" });
    expect(await copyRecipeLink("r1")).toBe(true);
    expect(calls.createRecipeShare).toHaveBeenLastCalledWith("r1");
    expect(writeText).toHaveBeenCalledWith("https://pinch-app.io/s/abc");
    expect(calls.shared).toHaveBeenCalledWith({ kind: "link", outcome: "copied" });
  });

  it("says so when there is no link, or the clipboard is closed", async () => {
    calls.createRecipeShare.mockResolvedValue({ status: "failed", message: "no" });
    expect(await copyRecipeLink("r1")).toBe(false);
    calls.createRecipeShare.mockResolvedValue({ status: "ok", url: "https://pinch-app.io/s/abc" });
    writeText.mockRejectedValue(new Error("denied"));
    expect(await copyRecipeLink("r1")).toBe(false);
    expect(calls.shared).not.toHaveBeenCalled();
  });
});
