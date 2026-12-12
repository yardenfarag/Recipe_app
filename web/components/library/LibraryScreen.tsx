"use client";

import { ChefHat, Compass, Flame, Folder, Heart, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { rankCookTonight } from "@shared/lib/cookTonight";
import { normalizeSocialUrl } from "@shared/lib/platformUrls";
import {
  applyQuickFilters,
  filterAndSortRecipes,
  isRecipeLibraryFiltered,
  parseQuickFilters,
  RECIPE_SORT_OPTIONS,
  toggleQuickFilter,
  type RecipeQuickFilter,
  type RecipeSortKey,
} from "@shared/lib/recipeListQuery";
import { collectLibraryTags } from "@shared/lib/recipeTags";
import { showToast } from "@shared/lib/toast";
import { upsertRecipeTranslation } from "@shared/lib/supabase/recipeTranslations";
import { deleteRecipe, renameRecipe } from "@shared/lib/supabase/recipes";
import { COOK_TONIGHT_LIMITS, pickHomeNames, pickPantry } from "@shared/lib/tonightsPick";
import { joinErrorSentences, translateAppError } from "@shared/lib/translateAppError";
import { isCollectionNameTaken, isRecipeNameTaken } from "@shared/lib/uniqueNames";
import type { Recipe } from "@shared/types/recipe";

import { useAuth } from "@/components/AuthProvider";
import { AddRecipesDialog } from "@/components/library/AddRecipesDialog";
import { AddToCollectionDialog } from "@/components/library/AddToCollectionDialog";
import { WhatCanICookDialog } from "@/components/library/WhatCanICookDialog";
import { CookVerdictCard } from "@/components/library/CookVerdictCard";
import { KitchenTiles, KitchenTilesSkeleton } from "@/components/library/KitchenTiles";
import { LibraryTabs } from "@/components/library/LibraryTabs";
import { LayoutToggle, LibraryToolbar } from "@/components/library/LibraryToolbar";
import { NameDialog } from "@/components/library/NameDialog";
import { FirstRecipeGuide } from "@/components/onboarding/FirstRecipeGuide";
import { RecipeCardsSkeleton } from "@/components/PageSkeletons";
import { RecipeCard } from "@/components/recipes/RecipeCard";
import { SnapBarField } from "@/components/snapbar/SnapBarField";
import { useSnapBar } from "@/components/snapbar/SnapBarProvider";
import { Notice } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { usePageTitle } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { useCreditBalance } from "@/lib/credits/balance";
import { useHousehold } from "@/lib/household/HouseholdProvider";
import { formatCount } from "@/lib/credits/format";
import { useCollections } from "@/lib/library/useCollections";
import { useCookedThisWeek } from "@/lib/library/useCookedThisWeek";
import { useLibraryLayout } from "@/lib/library/useLibraryLayout";
import { useRecipes } from "@/lib/library/useRecipes";
import { useTonightsPick } from "@/lib/library/useTonightsPick";
import { useCachedPantry } from "@/lib/pantry/pantryCache";
import { useTonightPlanned } from "@/lib/plan/useTonightPlanned";
import { usePhoneLayout } from "@/lib/usePhoneLayout";

const SORT_KEYS = RECIPE_SORT_OPTIONS.map((option) => option.key);

/** What the address says the Library should show: so a filtered view can be linked, reloaded and come Back to. */
function filtersFromAddress(params: URLSearchParams) {
  const sort = params.get("sort");
  return {
    search: params.get("q") ?? "",
    sort: (SORT_KEYS as string[]).includes(sort ?? "") ? (sort as RecipeSortKey) : ("newest" as RecipeSortKey),
    tags: params.getAll("tag").flatMap((tag) => tag.split(",")).map((tag) => tag.trim().toLowerCase()).filter(Boolean),
    collectionId: params.get("collection"),
    favoritesOnly: params.get("favorites") === "1" || params.get("favorites") === "true",
    cookTonight: params.get("tonight") === "1",
    quick: parseQuickFilters(params.get("quick")),
    saved: params.get("saved") === "1" || params.get("saved") === "true",
  };
}

type LibraryFilters = ReturnType<typeof filtersFromAddress>;

/** The address parameters that are the Library's. Others stay in the address as they are. */
const LIBRARY_PARAMS = ["q", "sort", "tag", "collection", "favorites", "tonight", "quick", "saved"] as const;

/** The filters as they are written in the address; `saved` is shown once, so it is never written back. */
function filtersQuery(filters: Omit<LibraryFilters, "saved">): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.search.trim()) query.set("q", filters.search.trim());
  if (filters.sort !== "newest") query.set("sort", filters.sort);
  if (filters.tags.length > 0) query.set("tag", filters.tags.join(","));
  if (filters.collectionId) query.set("collection", filters.collectionId);
  if (filters.favoritesOnly) query.set("favorites", "1");
  if (filters.cookTonight) query.set("tonight", "1");
  if (filters.quick.length > 0) query.set("quick", filters.quick.join(","));
  return query;
}


type CollectionDialog = { mode: "create" } | { mode: "rename"; id: string; name: string } | null;

// The photo cards and the rows of the list.
const GRID = "grid-cols-2 gap-x-3 gap-y-5 md:gap-x-[18px] md:gap-y-6 md:[grid-template-columns:repeat(auto-fill,minmax(13rem,1fr))]";
const ROWS = "gap-3 xl:grid-cols-2";

/**
 * Library (PIN-161): it answers "what am I cooking tonight?" first, then lists every recipe. On top, the Snap bar
 * (a link or a photo starts an import, anything else searches the list) with the credit balance beside it; then
 * the tiles (tonight's pick, Snap, the shopping list, what was cooked this week); then "Your recipes" with its
 * filters. Search, the one-tap filters, favorites, "cook tonight", sort, tags and collections all narrow the list
 * with the same shared logic the mobile app uses, and the chosen filters live in the address.
 *
 * The signed-in layout keeps it mounted in the other sections (`KeptLibrary`, PIN-175), hidden, as the mobile app
 * keeps its tabs.
 */
export function LibraryScreen() {
  const { t, i18n } = useTranslation();
  usePageTitle(t("tabs.library"));
  // The router's address: during a navigation it is ahead of `window.location`, which Next updates after drawing.
  const params = useSearchParams();
  const [initial] = useState(() => filtersFromAddress(new URLSearchParams(params.toString())));
  const address = useRef(params.toString());
  // Declared before the effect that reads it, so it is current when the Library shows again.
  useLayoutEffect(() => {
    address.current = params.toString();
  }, [params]);
  const { recipes, loading, loadingMore, hasMore, total, error, refresh, loadMore, ensureAllLoaded, patchRecipe, toggleFavorite } = useRecipes(40);
  const { collections, createCollection, renameCollection, deleteCollection, setMembershipsForRecipe, addRecipesToCollection } = useCollections();
  const { layout, setLayout } = useLibraryLayout();

  // What is typed in the Snap bar. A link there is about to be imported, so it isn't a search.
  const [barText, setBarText] = useState(initial.search);
  const search = normalizeSocialUrl(barText) ? "" : barText;
  const setSearch = setBarText;
  const [quick, setQuick] = useState<RecipeQuickFilter[]>(initial.quick);
  const [sort, setSort] = useState<RecipeSortKey>(initial.sort);
  const [selectedTags, setSelectedTags] = useState<string[]>(initial.tags);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(initial.collectionId);
  const [favoritesOnly, setFavoritesOnly] = useState(initial.favoritesOnly);
  const [cookTonight, setCookTonight] = useState(initial.cookTonight);
  const [filtersOpen, setFiltersOpen] = useState(initial.sort !== "newest" || initial.tags.length > 0);
  const [savedBanner, setSavedBanner] = useState(initial.saved);
  const [fridgeOpen, setFridgeOpen] = useState(false);
  const [collectionDialog, setCollectionDialog] = useState<CollectionDialog>(null);
  const [deleteCollectionId, setDeleteCollectionId] = useState<string | null>(null);
  const [collectionRecipe, setCollectionRecipe] = useState<Recipe | null>(null);
  const [fillCollectionId, setFillCollectionId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const deferredSearch = useDeferredValue(search);

  const filters = { search, sort, tags: selectedTags, collectionId: selectedCollectionId, favoritesOnly, cookTonight, quick };
  const query = filtersQuery(filters).toString();

  // Keep the address in step with the filters, without adding a history entry for every keystroke. This runs again
  // each time the Library shows, so a plain link to it gets the filters it still has.
  useEffect(() => {
    // Parameters that aren't the Library's filters stay in the address; `saved` is shown once, then dropped.
    const next = new URLSearchParams(window.location.search);
    for (const key of LIBRARY_PARAMS) next.delete(key);
    for (const [key, value] of new URLSearchParams(query)) next.set(key, value);
    const address = next.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${address ? `?${address}` : ""}`);
  }, [query]);

  // Coming back from another section (PIN-175): the Library was only hidden, so it is as it was left, at the same
  // place, whether by Back or by a link, as the mobile app's tabs are. A link that asks for other filters (a tag on a
  // recipe's page, a search typed in the Snap bar elsewhere, "saved" after an import) gets them, from the top.
  const shownBefore = useRef(false);
  const scrollY = useRef(0);
  const latestQuery = useRef(query);
  useEffect(() => {
    latestQuery.current = query;
  }, [query]);
  useLayoutEffect(() => {
    if (shownBefore.current) {
      const asked = new URLSearchParams(address.current);
      const askedFilters = filtersFromAddress(asked);
      const asksForOthers =
        LIBRARY_PARAMS.some((key) => asked.has(key)) && (askedFilters.saved || filtersQuery(askedFilters).toString() !== latestQuery.current);
      if (asksForOthers) {
        setBarText(askedFilters.search);
        setSort(askedFilters.sort);
        setSelectedTags(askedFilters.tags);
        setSelectedCollectionId(askedFilters.collectionId);
        setFavoritesOnly(askedFilters.favoritesOnly);
        setCookTonight(askedFilters.cookTonight);
        setQuick(askedFilters.quick);
        setSavedBanner(askedFilters.saved);
        setFiltersOpen(askedFilters.sort !== "newest" || askedFilters.tags.length > 0);
        window.scrollTo(0, 0);
      } else {
        window.scrollTo(0, scrollY.current);
      }
    }
    shownBefore.current = true;

    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        scrollY.current = window.scrollY;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      // Hidden (another section is showing) or gone. Synchronous, so the page that takes over doesn't move the
      // remembered place, and nothing of this page's is left open over it.
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      setFridgeOpen(false);
      setCollectionDialog(null);
      setDeleteCollectionId(null);
      setCollectionRecipe(null);
      setFillCollectionId(null);
      setRenameTarget(null);
      setDeleteTarget(null);
    };
  }, []);

  // Cmd+K / Ctrl+K lands in the Snap bar on this page, where it is always at the top.
  const snapBar = useSnapBar();
  useEffect(
    () =>
      snapBar?.registerInline(() => {
        searchRef.current?.scrollIntoView({ block: "center" });
        searchRef.current?.focus();
      }),
    [snapBar],
  );

  // "/" jumps to the search field from anywhere on the page, unless you are already typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (document.querySelector("[role=dialog], [role=menu]")) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const availableTags = useMemo(() => collectLibraryTags(recipes), [recipes]);

  const collectionAllowlist = useMemo(() => {
    if (!selectedCollectionId) return null;
    return new Set(collections.find((c) => c.id === selectedCollectionId)?.recipeIds ?? []);
  }, [collections, selectedCollectionId]);

  const displayed = useMemo(() => {
    const filtered = applyQuickFilters(
      filterAndSortRecipes(recipes, { searchQuery: deferredSearch, sort, selectedTags, recipeIdAllowlist: collectionAllowlist }),
      quick,
    );
    if (cookTonight) return rankCookTonight(filtered, { ...COOK_TONIGHT_LIMITS, favoritesOnly });
    return favoritesOnly ? filtered.filter((recipe) => recipe.is_favorite === true) : filtered;
  }, [recipes, deferredSearch, sort, selectedTags, collectionAllowlist, favoritesOnly, cookTonight, quick]);

  const filtered =
    isRecipeLibraryFiltered(deferredSearch, sort, selectedTags, selectedCollectionId) || favoritesOnly || cookTonight || quick.length > 0;

  // A search or filter must look at the whole library to be right, so load the rest.
  useEffect(() => {
    if (filtered) void ensureAllLoaded();
  }, [ensureAllLoaded, filtered]);

  // Without a filter, load the next page when the end of the list comes near.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || filtered || !hasMore) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void loadMore(), { rootMargin: "800px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filtered, hasMore, loadMore, recipes.length]);

  const clearFilters = useCallback(() => {
    setSearch("");
    setSort("newest");
    setSelectedTags([]);
    setSelectedCollectionId(null);
    setFavoritesOnly(false);
    setCookTonight(false);
    setQuick([]);
  }, [setSearch]);

  // What's at home (PIN-195), from the pantry another page already read in this tab: the Library never reads it
  // itself, so a visit costs no extra request. Without it, tonight's pick is as before.
  const { user } = useAuth();
  const pantryItems = useCachedPantry(user?.id);
  const staples = useHousehold().household?.staples;
  const [pantryNow] = useState(() => new Date());
  const pickHome = useMemo(() => pickPantry(pantryItems, staples ?? [], pantryNow), [pantryItems, staples, pantryNow]);
  const homeNames = useMemo(() => pickHomeNames(pickHome), [pickHome]);
  const { pick: suggested, another } = useTonightsPick(recipes, homeNames);
  // A dinner planned for today wins over the suggestion (PIN-77).
  const planned = useTonightPlanned(recipes);
  const pick = planned ?? suggested;
  const cooked = useCookedThisWeek(recipes, total);
  const { quota } = useCreditBalance();
  const phone = usePhoneLayout();

  const handleFavorite = useCallback(
    async (recipe: Recipe) => {
      try {
        await toggleFavorite(recipe);
      } catch {
        showToast(t("recipe.favoriteFailedTitle"), "error");
      }
    },
    [t, toggleFavorite],
  );

  const recipeActions = useMemo(() => ({ onAddToCollection: setCollectionRecipe, onRename: setRenameTarget, onDelete: setDeleteTarget }), []);

  async function renameSelected(name: string) {
    if (!renameTarget) return;
    await renameRecipe(renameTarget.id, name);
    // A translated copy keeps the old title unless it is renamed too.
    const translations = renameTarget.translations
      ? Object.fromEntries(Object.entries(renameTarget.translations).map(([code, content]) => [code, { ...content, title: name }]))
      : undefined;
    if (translations) {
      await Promise.all(Object.entries(translations).map(([code, content]) => upsertRecipeTranslation(renameTarget.id, code, content)));
    }
    patchRecipe(renameTarget.id, { title: name, display_title: name, translations });
  }

  async function deleteSelected() {
    if (!deleteTarget) return;
    try {
      await deleteRecipe(deleteTarget.id);
      void refresh();
    } catch (caught) {
      showToast(joinErrorSentences(t("library.couldNotDelete"), translateAppError(caught, t)), "error");
    }
  }

  async function deleteSelectedCollection() {
    if (!deleteCollectionId) return;
    try {
      await deleteCollection(deleteCollectionId);
      if (selectedCollectionId === deleteCollectionId) setSelectedCollectionId(null);
    } catch (caught) {
      showToast(joinErrorSentences(t("library.couldNotDelete"), translateAppError(caught, t)), "error");
    }
  }

  const collectionToDelete = collections.find((c) => c.id === deleteCollectionId);
  const count = filtered ? displayed.length : total || displayed.length;
  const countText = t("library.recipeCount", { count });
  const libraryEmpty = !loading && !error && recipes.length === 0 && total === 0;

  function noResultsReason(): NoResultsKind {
    const query = deferredSearch.trim();
    // How many different things narrow the list: a message about one of them is only true when it is the only one.
    const narrowing = [query.length > 0, selectedTags.length > 0, selectedCollectionId != null, favoritesOnly, cookTonight].filter(Boolean).length + quick.length;
    if (query) return { kind: "search", query, otherFilters: narrowing > 1 };
    if (narrowing === 1) {
      const collection = collections.find((c) => c.id === selectedCollectionId);
      if (collection && collection.recipeIds.length === 0) return { kind: "collection", name: collection.name };
      if (quick.includes("cooked")) return { kind: "cooked" };
      if (favoritesOnly) return { kind: "favorites" };
    }
    return { kind: cookTonight ? "tonight" : "matches" };
  }

  const searching = search.trim().length > 0;
  const credits = quota?.totalCredits;

  return (
    <>
      <LibraryTabs current="library" />
      <div className="flex items-stretch gap-2.5 md:flex-wrap md:gap-3.5">
        <SnapBarField value={barText} onChange={setBarText} liveSearch inputRef={searchRef} size={phone ? "md" : "lg"} className="min-w-0 flex-1 md:flex-[1_1_20rem]" />
        {credits != null ? (
          <Link
            href="/settings/credits"
            data-track="library.credits"
            aria-label={t("settings.creditsTotal", { count: credits })}
            className="flex min-h-13 shrink-0 items-center gap-2 rounded-2xl border border-border bg-surface px-3.5 font-semibold whitespace-nowrap text-text transition-colors hover:bg-element md:min-h-15 md:rounded-[20px] md:px-[18px]"
          >
            <span aria-hidden className="h-2 w-2 rounded-full bg-accent md:h-2.5 md:w-2.5" />
            {/* Just the number on a phone, where the bar needs the width. */}
            <span className="md:hidden">{formatCount(credits, i18n.language)}</span>
            <span className="max-md:hidden">
              {t("web.library.credits", { count: credits })}
            </span>
          </Link>
        ) : null}
      </div>

      {savedBanner ? (
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">
          <span className="flex-1">{t("library.saved")}</span>
          <button type="button" data-track="library.saved_banner.dismiss" onClick={() => setSavedBanner(false)} className="rounded-lg px-2 py-1 font-semibold hover:bg-success/10">
            {t("common.dismiss")}
          </button>
        </div>
      ) : null}

      {libraryEmpty || error || searching || loading ? null : <CookVerdictCard recipes={recipes} />}

      {/* The tiles step aside while searching, so what was typed and what it found sit together. */}
      {libraryEmpty || error || searching ? null : (
        <div className="mt-5 md:mt-7">{loading ? <KitchenTilesSkeleton /> : <KitchenTiles pick={pick} planned={planned != null} onAnother={planned ? null : another} cooked={cooked} pantry={pickHome} />}</div>
      )}

      <section aria-labelledby="library-heading" className="mt-6 flex flex-col gap-4 md:mt-7 md:gap-[18px]">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-baseline gap-2.5">
            <h1 id="library-heading" className="text-[22px] leading-tight font-bold text-text md:text-[30px]">
              {t("library.title")}
            </h1>
            {loading || libraryEmpty || error ? null : (
              <span aria-hidden className="font-display text-[22px] leading-tight font-bold text-muted tabular-nums md:text-[30px]">
                {count}
              </span>
            )}
          </div>
          {libraryEmpty ? null : <LayoutToggle layout={layout} onChange={setLayout} />}
        </div>

        {libraryEmpty ? null : (
          <LibraryToolbar
            quick={quick}
            onToggleQuick={(filter) => setQuick((previous) => toggleQuickFilter(previous, filter))}
            onShowAll={() => {
              setQuick([]);
              setFavoritesOnly(false);
              setCookTonight(false);
            }}
            sort={sort}
            onSortChange={setSort}
            favoritesOnly={favoritesOnly}
            onToggleFavorites={() => setFavoritesOnly((value) => !value)}
            cookTonight={cookTonight}
            onToggleCookTonight={() => setCookTonight((value) => !value)}
            onFridgeMatch={() => void ensureAllLoaded().then(() => setFridgeOpen(true))}
            availableTags={availableTags}
            selectedTags={selectedTags}
            onToggleTag={(tag) => setSelectedTags((previous) => (previous.includes(tag) ? previous.filter((item) => item !== tag) : [...previous, tag]))}
            onClearTags={() => setSelectedTags([])}
            collections={collections}
            selectedCollectionId={selectedCollectionId}
            onSelectCollection={setSelectedCollectionId}
            onCreateCollection={() => setCollectionDialog({ mode: "create" })}
            onRenameCollection={(id) => {
              const collection = collections.find((c) => c.id === id);
              if (collection) setCollectionDialog({ mode: "rename", id, name: collection.name });
            }}
            onDeleteCollection={setDeleteCollectionId}
            filtersOpen={filtersOpen}
            onFiltersOpenChange={setFiltersOpen}
          />
        )}

        <div>
          {error && recipes.length > 0 ? (
            <div className="mb-4">
              <Notice>
                {t("library.refreshFailed")}{" "}
                <button type="button" data-track="library.load_error.retry" onClick={() => void refresh()} className="font-semibold underline underline-offset-2">
                  {t("common.retry")}
                </button>
              </Notice>
            </div>
          ) : null}

          {loading ? (
            <RecipeCardsSkeleton layout={layout} label={t("library.title")} className={layout === "grid" ? GRID : ROWS} />
          ) : error && recipes.length === 0 ? (
            <ErrorState title={t("library.loadFailedTitle")} trackId="library.load_error" onRetry={() => void refresh()} />
          ) : libraryEmpty ? (
            // The first thing a new account sees after onboarding: the way to a first recipe (PIN-140).
            <FirstRecipeGuide />
          ) : (
            <>
              {/* The number sits beside the heading; this says it in words, and again whenever a filter changes it. */}
              <p aria-live="polite" className="sr-only">
                {countText}
              </p>
              {displayed.length === 0 ? (
                <NoResults
                  reason={noResultsReason()}
                  pick={pick}
                  onClear={clearFilters}
                  onFillCollection={() => {
                    void ensureAllLoaded();
                    setFillCollectionId(selectedCollectionId);
                  }}
                />
              ) : (
                <ul className={cn("grid list-none", layout === "grid" ? GRID : ROWS)}>
                  {displayed.map((recipe) => (
                    <li key={recipe.id} className="min-w-0">
                      <RecipeCard recipe={recipe} variant={layout} onToggleFavorite={handleFavorite} actions={recipeActions} preferOwnPhoto={quick.includes("cooked")} />
                    </li>
                  ))}
                </ul>
              )}
              <div ref={sentinelRef} aria-hidden className="h-px" />
              {loadingMore ? (
                <div className="flex justify-center py-8">
                  <Spinner label={t("a11y.loadingMoreRecipes")} />
                </div>
              ) : null}
            </>
          )}
        </div>
      </section>

      <WhatCanICookDialog open={fridgeOpen} onOpenChange={setFridgeOpen} recipes={recipes} />

      <AddToCollectionDialog
        recipe={collectionRecipe}
        collections={collections}
        onClose={() => setCollectionRecipe(null)}
        onCreate={createCollection}
        onSave={setMembershipsForRecipe}
      />

      <AddRecipesDialog
        collection={collections.find((c) => c.id === fillCollectionId) ?? null}
        recipes={recipes}
        onClose={() => setFillCollectionId(null)}
        onAdd={addRecipesToCollection}
      />

      <NameDialog
        open={collectionDialog != null}
        onOpenChange={(open) => !open && setCollectionDialog(null)}
        title={collectionDialog?.mode === "rename" ? t("library.renameCollection") : t("library.newCollection")}
        label={t("library.collectionNamePlaceholder")}
        initialValue={collectionDialog?.mode === "rename" ? collectionDialog.name : ""}
        submitLabel={collectionDialog?.mode === "rename" ? t("common.save") : t("library.new")}
        validate={(name) => {
          if (!name.trim()) return t("library.collectionNameRequired");
          const excludeId = collectionDialog?.mode === "rename" ? collectionDialog.id : undefined;
          return isCollectionNameTaken(collections, name, excludeId) ? t("library.collectionNameTaken") : null;
        }}
        trackId="library.collection_name"
        onSubmit={async (name) => {
          if (collectionDialog?.mode === "rename") await renameCollection(collectionDialog.id, name);
          else setSelectedCollectionId((await createCollection(name)).id);
        }}
      />

      <NameDialog
        open={renameTarget != null}
        onOpenChange={(open) => !open && setRenameTarget(null)}
        title={t("library.renameRecipe")}
        label={t("library.recipeNamePlaceholder")}
        initialValue={renameTarget ? (renameTarget.display_title ?? renameTarget.title) : ""}
        submitLabel={t("common.save")}
        validate={(name) => {
          if (!name.trim()) return t("library.recipeNameRequired");
          return renameTarget && isRecipeNameTaken(recipes, name, renameTarget.id) ? t("library.recipeNameTaken") : null;
        }}
        trackId="library.rename_recipe"
        onSubmit={renameSelected}
      />

      <ConfirmDialog
        open={deleteTarget != null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title={t("library.deleteRecipeTitle")}
        description={t("library.deleteRecipeBody", { name: deleteTarget ? (deleteTarget.display_title ?? deleteTarget.title) : "" })}
        confirmLabel={t("common.delete")}
        trackId="library.delete_recipe_dialog"
        onConfirm={deleteSelected}
      />

      <ConfirmDialog
        open={deleteCollectionId != null}
        onOpenChange={(open) => !open && setDeleteCollectionId(null)}
        title={t("library.deleteCollectionTitle")}
        description={collectionToDelete ? t("library.deleteCollectionBody", { name: collectionToDelete.name }) : t("library.deleteCollectionBodyGeneric")}
        confirmLabel={t("library.deleteCollection")}
        trackId="library.delete_collection_dialog"
        onConfirm={deleteSelectedCollection}
      />
    </>
  );
}

/** Why nothing is showing: the one thing that was asked for, or (`matches`) several filters at once. */
type NoResultsKind =
  | { kind: "search"; query: string; otherFilters: boolean }
  | { kind: "collection"; name: string }
  | { kind: "cooked" | "tonight" | "favorites" | "matches" };

/** A Library with recipes, and none to show. Each reason has its own way on (PIN-197). */
function NoResults({ reason, pick, onClear, onFillCollection }: { reason: NoResultsKind; pick: Recipe | null; onClear: () => void; onFillCollection: () => void }) {
  const { t } = useTranslation();
  const clear = (variant: "primary" | "ghost", label: string) => (
    <Button variant={variant} trackId="library.filters.clear" onClick={onClear}>
      {label}
    </Button>
  );
  switch (reason.kind) {
    case "search":
      return (
        <EmptyState
          icon={<SearchX aria-hidden />}
          title={t("states.searchTitle", { query: reason.query })}
          body={t("states.searchBody")}
          action={
            <Link href={`/hub?q=${encodeURIComponent(reason.query)}`} data-track="library.no_results.search_hub" className={buttonClasses({ variant: "primary" })}>
              <Compass aria-hidden className="h-[18px] w-[18px]" />
              {t("states.searchHub")}
            </Link>
          }
          second={clear("ghost", reason.otherFilters ? t("library.clearFilters") : t("library.clearSearch"))}
        />
      );
    case "collection":
      return (
        <EmptyState
          icon={<Folder aria-hidden />}
          title={t("states.collectionTitle", { name: reason.name })}
          body={t("states.collectionBody")}
          action={
            <Button trackId="library.collection_empty.add" onClick={onFillCollection}>
              <Plus aria-hidden className="h-[18px] w-[18px]" />
              {t("states.collectionAction")}
            </Button>
          }
        />
      );
    case "cooked":
      return (
        <EmptyState
          icon={<ChefHat aria-hidden />}
          title={t("states.cookedTitle")}
          body={t("states.cookedBody")}
          action={
            pick ? (
              <Link href={`/recipe/${pick.id}?cook=1`} data-track="library.cooked_empty.cook_pick" className={buttonClasses({ variant: "primary" })}>
                {t("states.cookedAction")}
              </Link>
            ) : (
              clear("primary", t("states.showAll"))
            )
          }
        />
      );
    case "tonight":
      return (
        <EmptyState
          icon={<Flame aria-hidden />}
          title={t("library.noCookTonight")}
          body={t("library.noCookTonightHint")}
          action={clear("primary", t("states.showAll"))}
        />
      );
    case "favorites":
      return (
        <EmptyState icon={<Heart aria-hidden />} title={t("library.noFavorites")} body={t("library.noFavoritesHint")} action={clear("primary", t("states.showAll"))} />
      );
    case "matches":
      return (
        <EmptyState icon={<SearchX aria-hidden />} title={t("library.noMatches")} body={t("library.noMatchesHint")} action={clear("primary", t("library.clearFilters"))} />
      );
  }
}
