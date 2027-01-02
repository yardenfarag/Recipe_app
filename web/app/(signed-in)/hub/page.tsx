"use client";

import { Compass, SearchX } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { hubCardFlag, hubCardFlagLabel, hubCardFlagText } from "@shared/lib/hubAvoid";
import { recipeCardToListRecipe } from "@shared/lib/recipeCardMap";
import { showToast } from "@shared/lib/toast";

import { useLanguage } from "@/components/LanguageProvider";
import { FIRST_CARDS, RecipeCard } from "@/components/recipes/RecipeCard";
import { HubChips, HubFilterFields, HubSearch, TreatsLink } from "@/components/hub/HubToolbar";
import { FilterButton, FilterPanel } from "@/components/library/HomeFilter";
import { CARDS, HomeTop, ROWS } from "@/components/library/HomeTop";
import { navItem } from "@/components/shell/nav";
import { ErrorAlert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { RecipeCardsSkeleton } from "@/components/PageSkeletons";
import { usePageTitle } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { hubAddressQuery, hubFilterCount, hubFiltersFromAddress, rememberHubQuery } from "@/lib/hub/hubAddress";
import { useHub } from "@/lib/hub/useHub";
import { usePetTreatsAvailable } from "@/lib/hub/usePetTreats";
import { useSavedHubCards } from "@/lib/hub/useSavedHubCards";
import { useLibraryLayout } from "@/lib/library/useLibraryLayout";

/**
 * Cooking Hub: recipes other people already snapped from public links, free to add to your library from the
 * card itself. Search, the chips and the Filter panel narrow it with the same shared query as the mobile app. It is sorted for you: recipes that fit your diets
 * come first, ones with foods you don't like lower, ones with your allergies last, and those carry a flag (PIN-180).
 * The chosen filters live in the address, and the list loads more as you scroll.
 */
function HubScreen() {
  const { t } = useTranslation();
  usePageTitle(t("tabs.hub"));
  const { language } = useLanguage();
  const params = useSearchParams();
  const initial = useMemo(() => hubFiltersFromAddress(new URLSearchParams(params.toString())), []); // eslint-disable-line react-hooks/exhaustive-deps
  const hub = useHub(initial);
  const { layout, setLayout } = useLibraryLayout();
  const treats = usePetTreatsAvailable();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const { search, selectedTags, sort, platform, quick, cards, hasMore, loadMore, loading, loadingMore, error, querying } = hub;
  const filters = useMemo(() => ({ search, tags: selectedTags, sort, platform, quick }), [search, selectedTags, sort, platform, quick]);
  const filterCount = hubFilterCount(filters);
  const filtered = filterCount > 0 || Boolean(search.trim());
  const saveOf = useSavedHubCards(
    cards,
    useCallback(() => showToast(t("home.saveFailed"), "error"), [t]),
  );

  // Keep the address in step with the filters, without a history entry for every keystroke.
  useEffect(() => {
    const query = hubAddressQuery(filters);
    // Parameters that aren't the Hub's filters (e.g. a campaign tag on a link) stay in the address.
    const others = new URLSearchParams(window.location.search);
    for (const key of ["q", "source", "sort", "tag", "quick"]) others.delete(key);
    const merged = new URLSearchParams(query.slice(1));
    for (const [key, value] of others) merged.append(key, value);
    const full = merged.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${full ? `?${full}` : ""}`);
    rememberHubQuery(query);
  }, [filters]);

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

  // A new search or filter starts the list again: bring its top into view if you had scrolled past it.
  useEffect(() => {
    if (hub.listEpoch === 0) return;
    const top = listRef.current?.getBoundingClientRect().top;
    if (top != null && top < 0) listRef.current?.scrollIntoView({ block: "start" });
  }, [hub.listEpoch]);

  // Load the next page when the end of the list comes near.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || error) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && loadMore(), { rootMargin: "800px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore, error, cards.length]);

  const dietNames = useMemo(() => {
    if (hub.diets.length === 0) return null;
    const names = hub.diets.map((diet) => t(`recipe.variants.${diet}.label`));
    try {
      return new Intl.ListFormat(language, { type: "conjunction" }).format(names);
    } catch {
      return names.join(", ");
    }
  }, [hub.diets, language, t]);

  // How the list is sorted for this cook, said in the Filter panel.
  const order = [
    dietNames ? t("web.hub.dietFirst", { diets: dietNames }) : null,
    hub.avoidsAllergies ? t("web.hub.avoidLastAllergies") : null,
    hub.avoidsDislikes ? t("web.hub.avoidLastDislikes") : null,
  ].filter((line): line is string => line != null);

  const { avoidList } = hub;
  const flags = useMemo(() => {
    const byCard = new Map<string, { kind: "allergy" | "dislike"; text: string; label: string }>();
    for (const card of cards) {
      const flag = hubCardFlag(card, avoidList);
      if (flag) byCard.set(card.id, { kind: flag.kind, text: hubCardFlagText(flag, t), label: hubCardFlagLabel(flag, t) });
    }
    return byCard;
  }, [cards, avoidList, t]);

  const count = hub.total || cards.length;
  const countText = querying ? t("hub.searching") : t("library.recipeCount", { count });

  // Cards are showing but the last load failed: say so where it happened, with a way to try again.
  const retryAlert = (
    <ErrorAlert>
      {t("hub.loadFailedTitle")}{" "}
      <button type="button" data-track="hub.error_retry_inline" onClick={hub.retry} className="font-semibold underline underline-offset-2">
        {t("common.retry")}
      </button>
    </ErrorAlert>
  );

  return (
    <>
      <h1 className="sr-only">{t("hub.title")}</h1>
      <HomeTop current="hub" recipeCount={null}>
        <HubSearch inputRef={searchRef} value={search} onChange={hub.setSearch} />
        <FilterButton open={filtersOpen} count={filterCount} onOpenChange={setFiltersOpen} trackId="hub.filter.toggle" />
      </HomeTop>

      <div className="mt-3 md:mt-5">
        <HubChips
          sort={sort}
          quick={quick}
          narrowed={selectedTags.length > 0 || platform !== "all"}
          onClearFilters={hub.clearPanel}
          onPick={hub.pickChip}
        >
          {treats ? <TreatsLink /> : null}
        </HubChips>
      </div>

      <div className="mt-4 flex items-start gap-6 md:mt-5">
        <FilterPanel open={filtersOpen} onOpenChange={setFiltersOpen} onClear={hub.clearPanel} canClear={filterCount > 0} count={count} trackPrefix="hub.filter">
          <HubFilterFields
            quick={quick}
            onToggleQuick={hub.toggleQuick}
            sort={sort}
            onSortChange={hub.setSort}
            platform={platform}
            onPlatformChange={hub.setPlatform}
            layout={layout}
            onLayoutChange={setLayout}
            availableTags={hub.availableTags}
            selectedTags={selectedTags}
            onToggleTag={hub.toggleTag}
            order={order}
          />
        </FilterPanel>

        <div ref={listRef} className="min-w-0 flex-1 scroll-mt-6">
          {loading ? (
            <RecipeCardsSkeleton layout={layout} label={t("hub.searching")} className={layout === "grid" ? CARDS : ROWS} />
          ) : error && cards.length === 0 ? (
            <ErrorState title={t("hub.loadFailedTitle")} trackId="hub.load_error" onRetry={hub.retry} />
          ) : (
            <>
              {/* How many the Hub has for this, for a screen reader, and again whenever a filter changes it. */}
              <p aria-live="polite" className="sr-only">
                {countText}
              </p>

              {error && !hub.errorLoadingMore ? <div className="mb-4">{retryAlert}</div> : null}

              {cards.length === 0 ? (
                filtered ? (
                  <EmptyState
                    icon={<SearchX aria-hidden />}
                    title={t("hub.noMatches")}
                    body={filterCount > 0 ? t("states.hubFiltersBody") : t("hub.noMatchesHint")}
                    action={
                      <Button trackId="hub.filters.clear" onClick={hub.clearFilters}>
                        {filterCount > 0 ? t("library.clearFilters") : t("library.clearSearch")}
                      </Button>
                    }
                    second={<SnapFirstLink variant="ghost" />}
                  />
                ) : (
                  <EmptyState icon={<Compass aria-hidden />} title={t("hub.emptyTitle")} body={t("hub.emptyBody")} action={<SnapFirstLink />} />
                )
              ) : (
                <ul aria-busy={querying || undefined} className={cn("grid list-none transition-opacity", layout === "grid" ? CARDS : ROWS, querying && "opacity-60")}>
                  {cards.map((card, index) => (
                    <li key={card.id} className="min-w-0">
                      <RecipeCard
                        recipe={recipeCardToListRecipe(card)}
                        href={`/hub/${card.id}`}
                        trackId="hub.recipe"
                        variant={layout}
                        priority={index < FIRST_CARDS}
                        save={saveOf(card.id)}
                        flag={flags.get(card.id)}
                      />
                    </li>
                  ))}
                </ul>
              )}

              {error && hub.errorLoadingMore ? <div className="mt-4">{retryAlert}</div> : null}

              <div ref={sentinelRef} aria-hidden className="h-px" />
              {loadingMore ? (
                <div className="flex justify-center py-8">
                  <Spinner label={t("a11y.loadingMoreRecipes")} />
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** The empty Hub fills up from Snap: "Snap a recipe". */
function SnapFirstLink({ variant = "primary" }: { variant?: "primary" | "ghost" }) {
  const { t } = useTranslation();
  const snap = navItem("snap");
  return (
    <Link href={snap.href} data-track="hub.empty.snap_first" className={buttonClasses({ variant })}>
      <snap.icon aria-hidden className="h-4 w-4" />
      {t("hub.snapFirst")}
    </Link>
  );
}

export default function HubPage() {
  return (
    // useSearchParams needs a boundary; the page itself loads after sign-in, in the browser.
    <Suspense>
      <HubScreen />
    </Suspense>
  );
}
