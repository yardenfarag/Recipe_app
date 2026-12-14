import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Recipe } from "@shared/types/recipe";

const server = vi.hoisted(() => ({ deleteRecipe: vi.fn(), dismissRecipeNotes: vi.fn(), renameRecipe: vi.fn(), setRecipeFavorite: vi.fn(), setRecipeTags: vi.fn() }));
const upsertRecipeTranslation = vi.hoisted(() => vi.fn());
vi.mock("@shared/lib/supabase/recipes", () => server);
vi.mock("@shared/lib/supabase/recipeTranslations", () => ({ upsertRecipeTranslation }));

import { changesSince, forgetLibrary, libraryClock, libraryKey, readLibrary, writeLibrary } from "./libraryCache";
import { recipeChanges } from "./recipeChanges";

const KEY = libraryKey("u1", "en", 40);
const recipe = (id: string, extra: Partial<Recipe> = {}) => ({ id, title: id, is_favorite: false, ...extra }) as Recipe;
const offline = new TypeError("Failed to fetch");
const shown = (id: string) => readLibrary(KEY)?.recipes.find((other) => other.id === id);

beforeEach(() => {
  forgetLibrary();
  for (const mock of [...Object.values(server), upsertRecipeTranslation]) mock.mockReset().mockResolvedValue(undefined);
  writeLibrary({ key: KEY, recipes: [recipe("a"), recipe("b")], total: 2, loaded: 2 });
});

describe("changes to a recipe (PIN-199)", () => {
  it("fills a heart at once; two quick taps end as they began, on screen and on the server", async () => {
    const on = recipeChanges.toggleFavorite(shown("a")!);
    expect(shown("a")?.is_favorite).toBe(true);
    const off = recipeChanges.toggleFavorite(shown("a")!);
    expect(shown("a")?.is_favorite).toBe(false);
    await Promise.all([on, off]);
    expect(shown("a")?.is_favorite).toBe(false);
    const sent = server.setRecipeFavorite.mock.calls;
    expect(sent.length === 0 || sent.at(-1)?.[1] === false).toBe(true);
  });

  it("empties the heart again when saving fails, and a read that was asked meanwhile doesn't bring it back", async () => {
    server.setRecipeFavorite.mockRejectedValue(offline);
    const save = recipeChanges.toggleFavorite(shown("a")!);
    const asked = libraryClock();
    await expect(save).rejects.toBe(offline);
    expect(shown("a")?.is_favorite).toBe(false);
    expect(changesSince(asked, { recipes: [recipe("a")], total: 1, loaded: 1 }).recipes[0].is_favorite).toBe(false);
  });

  it("renames the recipe and its saved translations, and puts the old names back when that fails", async () => {
    const soup = recipe("a", { title: "Soup", display_title: "Soup", translations: { he: { title: "מרק" } } as never });
    await recipeChanges.rename(soup, "Best soup");
    expect(shown("a")).toMatchObject({ title: "Best soup", display_title: "Best soup" });
    expect(upsertRecipeTranslation).toHaveBeenCalledWith("a", "he", { title: "Best soup" });
    server.renameRecipe.mockRejectedValue(offline);
    const again = recipeChanges.rename(soup, "Worst soup");
    expect(shown("a")?.title).toBe("Worst soup");
    await expect(again).rejects.toBe(offline);
    expect(shown("a")?.title).toBe("Soup");
  });

  it("tags a recipe after the page's earlier saves, and keeps them from being recalculated", async () => {
    const queue = vi.fn((save: () => Promise<unknown>) => save());
    const save = recipeChanges.tag(recipe("a", { locked_fields: ["calories"] as never }), ["quick"], queue);
    expect(shown("a")).toMatchObject({ tags: ["quick"], locked_fields: ["calories", "tags"] });
    await save;
    expect(queue).toHaveBeenCalledOnce();
    expect(server.setRecipeTags).toHaveBeenCalledWith("a", ["quick"]);
  });

  it("puts the notes on what looks wrong away at once, and shows them again when that fails", async () => {
    const check_notes = [{ kind: "missing_heat", message: "How hot?" }];
    const noted = recipe("a", { check_notes });
    await recipeChanges.dismissNotes(noted);
    expect(server.dismissRecipeNotes).toHaveBeenCalledWith("a");
    expect(shown("a")?.check_notes).toEqual([]);
    server.dismissRecipeNotes.mockRejectedValueOnce(offline);
    const failing = recipeChanges.dismissNotes(noted);
    expect(shown("a")?.check_notes).toEqual([]);
    await expect(failing).rejects.toBe(offline);
    expect(shown("a")?.check_notes).toEqual(check_notes);
  });

  it("takes a deleted recipe out at once, and puts it back where it was when that fails", async () => {
    server.deleteRecipe.mockRejectedValueOnce(offline);
    const failing = recipeChanges.remove("a");
    expect(readLibrary(KEY)).toMatchObject({ recipes: [{ id: "b" }], total: 1 });
    await expect(failing).rejects.toBe(offline);
    expect(readLibrary(KEY)).toMatchObject({ recipes: [{ id: "a" }, { id: "b" }], total: 2 });
    await recipeChanges.remove("a");
    expect(readLibrary(KEY)?.total).toBe(1);
  });
});
