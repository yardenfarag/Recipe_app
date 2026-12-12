import { beforeEach, describe, expect, it } from "vitest";

import type { Recipe } from "@shared/types/recipe";

import {
  changesSince,
  forgetLibrary,
  libraryClock,
  libraryKey,
  onLibraryChange,
  patchLibrary,
  readLibrary,
  removeFromLibrary,
  writeLibrary,
} from "./libraryCache";

const recipe = (id: string, extra: Partial<Recipe> = {}) => ({ id, title: id, is_favorite: false, ...extra }) as Recipe;
const KEY = libraryKey("u1", "en", 40);

describe("the Library's memory", () => {
  beforeEach(() => forgetLibrary());

  it("gives back what was kept for the same account, language and page size only", () => {
    writeLibrary({ key: KEY, recipes: [recipe("a")], total: 1, loaded: 1 });
    expect(readLibrary(KEY)?.recipes.map((r) => r.id)).toEqual(["a"]);
    expect(readLibrary(libraryKey("u2", "en", 40))).toBeNull();
    expect(readLibrary(libraryKey("u1", "he", 40))).toBeNull();
  });

  it("drops a recipe deleted elsewhere, and counts it gone", () => {
    writeLibrary({ key: KEY, recipes: [recipe("a"), recipe("b")], total: 5, loaded: 2 });
    removeFromLibrary("a");
    expect(readLibrary(KEY)).toMatchObject({ recipes: [{ id: "b" }], total: 4, loaded: 1 });
    // One it never had changes nothing.
    removeFromLibrary("zzz");
    expect(readLibrary(KEY)?.total).toBe(4);
  });

  it("takes a heart changed elsewhere", () => {
    writeLibrary({ key: KEY, recipes: [recipe("a"), recipe("b")], total: 2, loaded: 2 });
    patchLibrary("b", { is_favorite: true });
    expect(readLibrary(KEY)?.recipes.map((r) => r.is_favorite)).toEqual([false, true]);
  });

  const read = (...ids: string[]) => ({ recipes: ids.map((id) => recipe(id)), total: ids.length, loaded: ids.length });
  const ids = (shown: { recipes: Recipe[] }) => shown.recipes.map((r) => r.id);

  it("lays a change over every read until it is saved, then only over reads already on their way (PIN-199)", () => {
    const early = libraryClock();
    const change = patchLibrary("a", { is_favorite: true });
    expect(changesSince(early, read("a")).recipes[0].is_favorite).toBe(true);
    expect(changesSince(libraryClock(), read("a")).recipes[0].is_favorite).toBe(true);
    const during = libraryClock();
    change.saved();
    expect(changesSince(during, read("a")).recipes[0].is_favorite).toBe(true);
    // Asked after the save: the server knows better (it may have been changed back on the phone).
    expect(changesSince(libraryClock(), read("a")).recipes[0].is_favorite).toBe(false);
  });

  it("keeps a recipe being deleted out of reads, and puts it back in its place when that fails", () => {
    writeLibrary({ key: KEY, ...read("a", "b", "c") });
    const removal = removeFromLibrary("b");
    expect(changesSince(libraryClock(), read("a", "b", "c"))).toMatchObject({ recipes: [{ id: "a" }, { id: "c" }], total: 2, loaded: 2 });
    removal.putBack();
    expect(readLibrary(KEY)).toMatchObject({ recipes: [{ id: "a" }, { id: "b" }, { id: "c" }], total: 3, loaded: 3 });
    expect(ids(changesSince(libraryClock(), read("a", "b", "c")))).toEqual(["a", "b", "c"]);
  });

  it("tells the open screen about a change", () => {
    const heard: string[][] = [];
    const stop = onLibraryChange((change) => heard.push(ids(change(read("a", "b")))));
    removeFromLibrary("a");
    stop();
    removeFromLibrary("b");
    expect(heard).toEqual([["b"]]);
  });

  it("forgets everything on sign-out", () => {
    writeLibrary({ key: KEY, recipes: [recipe("a")], total: 1, loaded: 1 });
    forgetLibrary();
    expect(readLibrary(KEY)).toBeNull();
  });
});
