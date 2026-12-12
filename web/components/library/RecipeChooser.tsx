"use client";

import { Check, Search, X } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { filterAndSortRecipes } from "@shared/lib/recipeListQuery";
import type { RecipeCollection } from "@shared/types/collection";
import type { Recipe } from "@shared/types/recipe";

import { SnapLink } from "@/components/shell/ComingSoon";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";

export const recipeTitle = (recipe: Recipe) => recipe.display_title?.trim() || recipe.title;

function toggleOrderedId(ids: string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}

/**
 * Search, collection chips and a ticked list of recipes. The order they are ticked is the order they are added.
 * Used to put recipes' ingredients on the shopping list, and recipes in an empty collection.
 */
export function RecipeChooser({
  recipes,
  collections,
  selectedIds,
  onChange,
}: {
  recipes: Recipe[];
  collections: RecipeCollection[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [collectionId, setCollectionId] = useState<string | null>(null);

  const allowlist = useMemo(() => {
    if (!collectionId) return null;
    return new Set(collections.find((collection) => collection.id === collectionId)?.recipeIds ?? []);
  }, [collectionId, collections]);

  const shown = useMemo(
    () => filterAndSortRecipes(recipes, { searchQuery: deferredSearch, sort: "title_asc", recipeIdAllowlist: allowlist }),
    [allowlist, deferredSearch, recipes],
  );
  const shownIds = shown.map((recipe) => recipe.id);
  const allShownSelected = shownIds.length > 0 && shownIds.every((id) => selectedIds.includes(id));

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={t("a11y.searchRecipes")}
          placeholder={t("list.searchRecipes")}
          autoComplete="off"
          autoFocus
          className="h-12 w-full rounded-btn border border-border bg-surface ps-11 pe-12 text-base text-text transition-[border-color,box-shadow] placeholder:text-muted/80 hover:border-muted/60 focus:border-primary focus:ring-4 focus:ring-primary/15 [&::-webkit-search-cancel-button]:hidden"
        />
        {search ? (
          <button
            type="button"
            data-track="select_recipes.search.clear"
            onClick={() => setSearch("")}
            aria-label={t("a11y.clearSearch")}
            className="absolute end-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-muted hover:bg-element hover:text-text pointer-coarse:end-0.5 pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <X aria-hidden className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {collections.length > 0 ? (
        <div className="-mx-1 flex gap-2 scroll-row px-1 py-1">
          {[{ id: null, name: t("list.allCollections") }, ...collections].map((collection) => {
            const on = collectionId === collection.id;
            return (
              <Chip
                key={collection.id ?? "all"}
                size="sm"
                selected={on}
                trackId={collection.id ? "select_recipes.collection.select" : "select_recipes.collection.all"}
                aria-label={collection.id ? undefined : t("a11y.allCollections")}
                onClick={() => setCollectionId(on && collection.id ? null : collection.id)}
              >
                {collection.name}
              </Chip>
            );
          })}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3 text-sm">
        <p aria-live="polite" className="font-semibold text-muted">
          {selectedIds.length > 0
            ? t("addToList.selected", { selected: selectedIds.length, total: recipes.length })
            : t("list.recipesVisible", { count: shown.length })}
        </p>
        <div className="flex items-center gap-1">
          {selectedIds.length > 0 ? (
            <Button
              variant="link"
              trackId="select_recipes.selection.clear"
              onClick={() => onChange([])}
              aria-label={t("a11y.clearSelectedRecipes")}
              className="text-muted hover:text-text"
            >
              {t("list.clearSelection")}
            </Button>
          ) : null}
          {!allShownSelected && shownIds.length > 0 ? (
            <Button
              variant="link"
              trackId="select_recipes.select_all_visible"
              onClick={() => onChange([...selectedIds, ...shownIds.filter((id) => !selectedIds.includes(id))])}
            >
              {t("list.selectAll")}
            </Button>
          ) : null}
        </div>
      </div>

      <ul className="-mx-2 flex max-h-[min(45dvh,22rem)] flex-col overflow-y-auto px-2">
        {shown.length === 0 ? (
          <li className="flex flex-col items-center gap-4 py-10 text-center text-sm text-muted">
            {recipes.length === 0 ? t("list.noRecipesYet") : t("list.noRecipesMatch")}
            {recipes.length === 0 ? (
              <SnapLink trackId="select_recipes.empty.snap" />
            ) : (
              <Button
                variant="secondary"
                size="sm"
                trackId="select_recipes.no_match.show_all"
                onClick={() => {
                  setSearch("");
                  setCollectionId(null);
                }}
              >
                {t("states.showAll")}
              </Button>
            )}
          </li>
        ) : (
          shown.map((recipe) => {
            const on = selectedIds.includes(recipe.id);
            const count = recipe.ingredients?.length ?? 0;
            const countText = t("list.ingredientCount", { count });
            return (
              <li key={recipe.id}>
                <button
                  type="button"
                  role="checkbox"
                  data-track="select_recipes.recipe.toggle"
                  aria-checked={on}
                  aria-label={`${recipeTitle(recipe)}, ${countText}`}
                  onClick={() => onChange(toggleOrderedId(selectedIds, recipe.id))}
                  className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-2 text-start transition-colors hover:bg-element"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition-colors",
                      on ? "border-primary bg-primary text-on-primary" : "border-muted/60",
                    )}
                  >
                    {on ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] font-semibold text-text">{recipeTitle(recipe)}</span>
                    <span className="block text-[13px] text-muted">{countText}</span>
                  </span>
                </button>
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
