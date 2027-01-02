"use client";

import { Compass, Folder, Heart, PencilLine, Plus, Refrigerator, SearchX } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { isOwnVersion } from "@shared/lib/ownVersion";
import { mostlyAtHome } from "@shared/lib/pantry";
import { isPetTreat } from "@shared/lib/petTreats";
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
import { joinErrorSentences, translateAppError } from "@shared/lib/translateAppError";
import { shareAppInBrowser } from "@shared/lib/shareApp";
import { CollectionShareError, shareCollection } from "@shared/lib/supabase/collectionShare";
import { isCollectionNameTaken, isRecipeNameTaken } from "@shared/lib/uniqueNames";
import type { Recipe } from "@shared/types/recipe";

import { EventsCard } from "@/components/events/EventsCard";
import { AskBarEntry } from "@/components/ask/AskBarEntry";
import { AddRecipesDialog } from "@/components/library/AddRecipesDialog";
import { AddToCollectionDialog } from "@/components/library/AddToCollectionDialog";
import { CookMonthCard } from "@/components/library/CookMonthCard";
import { CookVerdictCard } from "@/components/library/CookVerdictCard";
import { FilterButton, FilterPanel } from "@/components/library/HomeFilter";
import { CARDS, HomeTop, ROWS } from "@/components/library/HomeTop";
import { LibraryChips, LibraryFilters } from "@/components/library/LibraryToolbar";
import { NameDialog } from "@/components/library/NameDialog";
import { FirstRecipeGuide } from "@/components/onboarding/FirstRecipeGuide";
import { RecipeCardsSkeleton } from "@/components/PageSkeletons";
import { FIRST_CARDS, RecipeCard } from "@/components/recipes/RecipeCard";
import { SnapBarField } from "@/components/snapbar/SnapBarField";
import { useSnapBar } from "@/components/snapbar/SnapBarProvider";
import { Notice } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { usePageTitle } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { captureCollectionShared } from "@/lib/analytics";
import { useCollections } from "@/lib/library/useCollections";
import { recipeChanges } from "@/lib/library/recipeChanges";
import { useLibraryLayout } from "@/lib/library/useLibraryLayout";
import { useMeaningSearch } from "@/lib/library/useMeaningSearch";
import { useRecipes } from "@/lib/library/useRecipes";
import { useHomeNames } from "@/lib/pantry/useHomeNames";
import { isPhoneLayout } from "@/lib/usePhoneLayout";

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
    quick: parseQuickFilters(params.get("quick")),
    saved: params.get("saved") === "1" || params.get("saved") === "true",
  };
}

type LibraryFilters = ReturnType<typeof filtersFromAddress>;

/** The address parameters that are the Library's (`tonight` was one, and is dropped). Others stay in the address as they are. */
const LIBRARY_PARAMS = ["q", "sort", "tag", "collection", "favorites", "tonight", "quick", "saved"] as const;

/** The filters as they are written in the address; `saved` is shown once, so it is never written back. */
function filtersQuery(filters: Omit<LibraryFilters, "saved">): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.search.trim()) query.set("q", filters.search.trim());
  if (filters.sort !== "newest") query.set("sort", filters.sort);
  if (filters.tags.length > 0) query.set("tag", filters.tags.join(","));
  if (filters.collectionId) query.set("collection", filters.collectionId);
  if (filters.favoritesOnly) query.set("favorites", "1");
  if (filters.quick.length > 0) query.set("quick", filters.quick.join(","));
  return query;
}


type CollectionDialog = { mode: "create" } | { mode: "rename"; id: string; name: string } | null;

/**
 * The home page (PIN-226): your recipes, and little else. The My Library / Hub switch, a search field that also takes
 * a link, one row of chips (All, Favorites, the collections), then the recipes. Everything else that narrows or sorts
 * them is behind Filter. It all uses the same shared logic as the mobile app, and what is chosen lives in the address.
 *
 * The signed-in layout keeps it mounted in the other sections (`KeptLibrary`, PIN-175), hidden, as the mobile app
 * keeps its tabs.
 */
export function LibraryScreen() {
  const { t } = useTranslation();
  usePageTitle(t("tabs.library"));
  // The router's address: during a navigation it is ahead of `window.location`, which Next updates after drawing.
  const params = useSearchParams();
  const [initial] = useState(() => filtersFromAddress(new URLSearchParams(params.toString())));
  const address = useRef(params.toString());
  // Declared before the effect that reads it, so it is current when the Library shows again.
  useLayoutEffect(() => {
    address.current = params.toString();
  }, [params]);
  const { recipes, loading, loadingMore, hasMore, total, error, refresh, loadMore, ensureAllLoaded } = useRecipes(40);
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [savedBanner, setSavedBanner] = useState(initial.saved);
  const [collectionDialog, setCollectionDialog] = useState<CollectionDialog>(null);
  const [deleteCollectionId, setDeleteCollectionId] = useState<string | null>(null);
  const [collectionRecipe, setCollectionRecipe] = useState<Recipe | null>(null);
  const [fillCollectionId, setFillCollectionId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<Recipe | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Recipe | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const deferredSearch = useDeferredValue(search);

  const filters = { search, sort, tags: selectedTags, collectionId: selectedCollectionId, favoritesOnly, quick };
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
        setQuick(askedFilters.quick);
        setSavedBanner(askedFilters.saved);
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
      // On a wide screen Filter is part of the page, and stays as it was left.
      if (isPhoneLayout()) setFiltersOpen(false);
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

  // "I have most of it at home" needs the pantry, which is read only once it is wanted.
  const atHomeOn = quick.includes("atHome");
  const home = useHomeNames(atHomeOn || filtersOpen);
  const isMostlyAtHome = useMemo(() => {
    if (!home.names) return null;
    const matches = mostlyAtHome(home.names);
    // Something to cook with what's there: not a treat for the dog (PIN-243).
    return (recipe: Recipe) => !isPetTreat(recipe) && (matches?.(recipe) ?? false);
  }, [home.names]);

  // Longer searches are also looked up by meaning; the words' answers show at once and don't wait for it (PIN-118).
  const meaning = useMeaningSearch(recipes, deferredSearch);

  const displayed = useMemo(() => {
    const filtered = applyQuickFilters(
      filterAndSortRecipes(recipes, {
        searchQuery: deferredSearch,
        meaning: meaning.hits,
        sort,
        selectedTags,
        recipeIdAllowlist: collectionAllowlist,
      }),
      quick,
      isMostlyAtHome,
    );
    return favoritesOnly ? filtered.filter((recipe) => recipe.is_favorite === true) : filtered;
  }, [recipes, deferredSearch, meaning.hits, sort, selectedTags, collectionAllowlist, favoritesOnly, quick, isMostlyAtHome]);

  const filtered =
    isRecipeLibraryFiltered(deferredSearch, sort, selectedTags, selectedCollectionId) || favoritesOnly || quick.length > 0;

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
    setQuick([]);
  }, [setSearch]);

  /** Filter's own "Clear all": the search and the chosen chip stay. */
  const clearPanel = useCallback(() => {
    setSort("newest");
    setSelectedTags([]);
    setQuick([]);
  }, []);
  const panelCount = quick.length + selectedTags.length + (sort !== "newest" ? 1 : 0);

  const handleFavorite = useCallback(
    (recipe: Recipe) => {
      recipeChanges.toggleFavorite(recipe).catch(() => showToast(t("recipe.favoriteFailedTitle"), "error"));
    },
    [t],
  );

  const recipeActions = useMemo(() => ({ onAddToCollection: setCollectionRecipe, onRename: setRenameTarget, onDelete: setDeleteTarget }), []);

  // Each of these shows at once and closes its dialog; if saving fails it is put back, with a message (PIN-199).
  const failed = (title: string) => (caught: unknown) => showToast(joinErrorSentences(title, translateAppError(caught, t)), "error");
  const collectionsFailed = () => showToast(t("library.couldNotUpdateCollections"), "error");

  function submitCollectionName(name: string) {
    if (collectionDialog?.mode === "rename") {
      renameCollection(collectionDialog.id, name).catch(failed(t("library.couldNotSave")));
      return;
    }
    const { collection, saved } = createCollection(name);
    setSelectedCollectionId(collection.id);
    saved.catch(() => {
      setSelectedCollectionId((selected) => (selected === collection.id ? null : selected));
      showToast(t("library.couldNotCreateCollection"), "error");
    });
  }

  function deleteSelected() {
    if (deleteTarget) recipeChanges.remove(deleteTarget.id).catch(failed(t("library.couldNotDelete")));
  }

  async function shareCollectionLink(id: string) {
    const collection = collections.find((c) => c.id === id);
    if (!collection) return;
    if (collection.recipeIds.length === 0) return showToast(t("sharedCollection.empty"), "error");
    try {
      const { count, total, url } = await shareCollection(id);
      const outcome = await shareAppInBrowser({ title: collection.name, message: "", url });
      if (outcome === "dismissed") return;
      captureCollectionShared(outcome);
      const partial = count < total ? t("sharedCollection.partial", { count, total }) : null;
      if (outcome === "copied" || partial) showToast([outcome === "copied" ? t("recipe.linkCopied") : null, partial].filter(Boolean).join(". "));
    } catch (caught) {
      showToast(t(caught instanceof CollectionShareError && caught.code === "collection_empty" ? "sharedCollection.empty" : "sharedCollection.failed"), "error");
    }
  }

  function deleteSelectedCollection() {
    if (!deleteCollectionId) return;
    if (selectedCollectionId === deleteCollectionId) setSelectedCollectionId(null);
    deleteCollection(deleteCollectionId).catch(failed(t("library.couldNotDelete")));
  }

  const collectionToDelete = collections.find((c) => c.id === deleteCollectionId);
  const count = filtered ? displayed.length : total || displayed.length;
  const countText = t("library.recipeCount", { count });
  const libraryEmpty = !loading && !error && recipes.length === 0 && total === 0;

  function noResultsReason(): NoResultsKind {
    const query = deferredSearch.trim();
    // How many different things narrow the list: a message about one of them is only true when it is the only one.
    const narrowing = [query.length > 0, selectedTags.length > 0, selectedCollectionId != null, favoritesOnly].filter(Boolean).length + quick.length;
    if (atHomeOn && home.names?.length === 0) return { kind: "pantry" };
    // Nothing else to blame: no recipe carries the mark yet, whatever the other filters are.
    if (quick.includes("ownVersion") && !recipes.some(isOwnVersion)) return { kind: "ownVersion" };
    if (query) return { kind: "search", query, otherFilters: narrowing > 1 };
    if (narrowing === 1) {
      const collection = collections.find((c) => c.id === selectedCollectionId);
      if (collection && collection.recipeIds.length === 0) return { kind: "collection", name: collection.name };
      if (favoritesOnly) return { kind: "favorites" };
    }
    return { kind: "matches" };
  }

  const searching = search.trim().length > 0;

  return (
    <>
      <h1 id="library-heading" className="sr-only">{t("plan.libraryTabs.mine")}</h1>
      <HomeTop current="library" recipeCount={loading || error ? null : total || recipes.length}>
        <SnapBarField value={barText} onChange={setBarText} liveSearch quiet inputRef={searchRef} className="min-w-0 flex-1" />
        {libraryEmpty ? null : <FilterButton open={filtersOpen} count={panelCount} onOpenChange={setFiltersOpen} trackId="library.filter.open" />}
      </HomeTop>
      {/* Ask Pinch for what's typed in the bar (PIN-65, PIN-211). Shows nothing for cooks without Ask. */}
      <AskBarEntry text={barText} />

      {savedBanner ? (
        <div className="mt-4 flex items-center gap-3 rounded-2xl bg-success-soft px-4 py-3 text-sm font-medium text-success" role="status">
          <span className="flex-1">{t("library.saved")}</span>
          <button type="button" data-track="library.saved_banner.dismiss" onClick={() => setSavedBanner(false)} className="rounded-lg px-2 py-1 font-semibold hover:bg-success/10">
            {t("common.dismiss")}
          </button>
        </div>
      ) : null}

      {libraryEmpty ? null : (
        <div className="mt-3 md:mt-5">
          <LibraryChips
            favoritesOnly={favoritesOnly}
            narrowed={quick.length + selectedTags.length > 0}
            onClearFilters={clearPanel}
            onShowAll={() => {
              setFavoritesOnly(false);
              setSelectedCollectionId(null);
            }}
            onShowFavorites={() => {
              setFavoritesOnly(true);
              setSelectedCollectionId(null);
            }}
            collections={collections}
            selectedCollectionId={selectedCollectionId}
            onSelectCollection={(id) => {
              setFavoritesOnly(false);
              setSelectedCollectionId(id);
            }}
            onCreateCollection={() => setCollectionDialog({ mode: "create" })}
            onShareCollection={(id) => void shareCollectionLink(id)}
            onRenameCollection={(id) => {
              const collection = collections.find((c) => c.id === id);
              if (collection) setCollectionDialog({ mode: "rename", id, name: collection.name });
            }}
            onDeleteCollection={setDeleteCollectionId}
          />
        </div>
      )}

      {libraryEmpty || error || searching || loading ? null : (
        <>
          <EventsCard />
          <CookVerdictCard recipes={recipes} />
          <CookMonthCard recipes={recipes} />
        </>
      )}

      <div className="mt-4 flex items-start gap-6 md:mt-5">
        <FilterPanel open={filtersOpen && !libraryEmpty} onOpenChange={setFiltersOpen} onClear={clearPanel} canClear={panelCount > 0} count={count} trackPrefix="library.filter">
          <LibraryFilters
            quick={quick}
            onToggleQuick={(filter) => setQuick((previous) => toggleQuickFilter(previous, filter))}
            sort={sort}
            onSortChange={setSort}
            layout={layout}
            onLayoutChange={setLayout}
            availableTags={availableTags}
            selectedTags={selectedTags}
            onToggleTag={(tag) => setSelectedTags((previous) => (previous.includes(tag) ? previous.filter((item) => item !== tag) : [...previous, tag]))}
          />
        </FilterPanel>

        <section aria-label={t("library.title")} className="min-w-0 flex-1">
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

          {atHomeOn && home.failed ? (
            <div className="mb-4">
              <Notice>
                {t("home.filter.pantryFailed")}{" "}
                <button type="button" data-track="library.pantry_error.retry" onClick={home.retry} className="font-semibold underline underline-offset-2">
                  {t("common.retry")}
                </button>
              </Notice>
            </div>
          ) : null}

          {loading || (atHomeOn && home.names == null && !home.failed) ? (
            <RecipeCardsSkeleton layout={layout} label={t("library.title")} className={layout === "grid" ? CARDS : ROWS} />
          ) : error && recipes.length === 0 ? (
            <ErrorState title={t("library.loadFailedTitle")} trackId="library.load_error" onRetry={() => void refresh()} />
          ) : libraryEmpty ? (
            // The first thing a new account sees after onboarding: the way to a first recipe (PIN-140).
            <FirstRecipeGuide />
          ) : (
            <>
              {/* How many are showing, for a screen reader, and again whenever a filter changes it. */}
              <p aria-live="polite" className="sr-only">
                {countText}
              </p>
              {displayed.length === 0 && (loadingMore || meaning.searching) ? (
                // The rest of the Library, or of the search, is still on its way, and may have it.
                <RecipeCardsSkeleton layout={layout} label={t("library.title")} className={layout === "grid" ? CARDS : ROWS} />
              ) : displayed.length === 0 ? (
                <NoResults
                  reason={noResultsReason()}
                  onClear={clearFilters}
                  onFillCollection={() => {
                    void ensureAllLoaded();
                    setFillCollectionId(selectedCollectionId);
                  }}
                />
              ) : (
                <ul className={cn("grid list-none", layout === "grid" ? CARDS : ROWS)}>
                  {displayed.map((recipe, index) => (
                    <li key={recipe.id} className="min-w-0">
                      <RecipeCard recipe={recipe} variant={layout} priority={index < FIRST_CARDS} onToggleFavorite={handleFavorite} actions={recipeActions} />
                    </li>
                  ))}
                </ul>
              )}
              <div ref={sentinelRef} aria-hidden className="h-px" />
              {loadingMore && displayed.length > 0 ? (
                <div className="flex justify-center py-8">
                  <Spinner label={t("a11y.loadingMoreRecipes")} />
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>

      <AddToCollectionDialog
        recipe={collectionRecipe}
        collections={collections}
        onClose={() => setCollectionRecipe(null)}
        onCreate={createCollection}
        onSave={(recipeId, collectionIds) => void setMembershipsForRecipe(recipeId, collectionIds).catch(collectionsFailed)}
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
        onSubmit={submitCollectionName}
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
        onSubmit={(name) => {
          if (renameTarget) recipeChanges.rename(renameTarget, name).catch(failed(t("library.couldNotSave")));
        }}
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
  | { kind: "pantry" | "ownVersion" | "favorites" | "matches" };

/** A Library with recipes, and none to show. Each reason has its own way on (PIN-197). */
function NoResults({ reason, onClear, onFillCollection }: { reason: NoResultsKind; onClear: () => void; onFillCollection: () => void }) {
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
    case "pantry":
      return (
        <EmptyState
          icon={<Refrigerator aria-hidden />}
          title={t("home.filter.pantryTitle")}
          body={t("home.filter.pantryBody")}
          action={
            <Link href="/settings/pantry" data-track="library.pantry_empty.open" className={buttonClasses({ variant: "primary" })}>
              {t("states.openPantry")}
            </Link>
          }
          second={clear("ghost", t("library.clearFilters"))}
        />
      );
    case "ownVersion":
      return (
        <EmptyState
          icon={<PencilLine aria-hidden />}
          title={t("home.filter.ownVersionTitle")}
          body={t("home.filter.ownVersionBody")}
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
