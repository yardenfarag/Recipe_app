"use client";

import * as Menu from "@radix-ui/react-dropdown-menu";
import { MoreHorizontal, Pencil, Plus, Printer, Share2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import { RECIPE_QUICK_FILTERS, RECIPE_SORT_OPTIONS, type RecipeQuickFilter, type RecipeSortKey } from "@shared/lib/recipeListQuery";
import { translateRecipeTag } from "@shared/lib/recipeTags";

import { FilterChoice, FilterToggle, ShowAs } from "@/components/library/HomeFilter";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";
import type { LibraryLayout } from "@/lib/library/useLibraryLayout";

const menuItem =
  "relative flex h-10 cursor-pointer select-none items-center gap-3 rounded-xl px-3 text-[15px] text-text outline-none data-[highlighted]:bg-element";

/** A row of chips: it scrolls sideways on a phone, reaching the screen's edges, and wraps on wider screens. */
export const chipRow = "-mx-4 flex items-center gap-2 px-4 py-0.5 scroll-row sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:overflow-visible md:p-0";

const round = "grid h-10 w-10 shrink-0 place-items-center rounded-full border text-text transition-colors hover:bg-element pointer-coarse:h-11 pointer-coarse:w-11";

/** In the chip row while filters leave out recipes and no chip stands for them: one tap back to everything (PIN-262). */
export function ClearFiltersChip({ onClear, trackId }: { onClear: () => void; trackId: string }) {
  const { t } = useTranslation();
  return (
    <Chip
      trackId={trackId}
      className="border-primary-text text-primary-text"
      onClick={(event) => {
        // This chip goes away, so the keyboard goes on from the row's first filter.
        event.currentTarget.parentElement?.querySelector<HTMLElement>("[aria-pressed]")?.focus();
        onClear();
      }}
    >
      <X aria-hidden className="h-4 w-4" />
      {t("library.clearFilters")}
    </Chip>
  );
}

/**
 * The one row of chips over the Library (PIN-226): All, Favorites, then the cook's collections, where exactly one is
 * on, and a button to make a collection. The chosen collection can be shared, printed, renamed or deleted from its "…".
 *
 * `narrowed` says that filters or tags leave some recipes out: All isn't lit then, and a tap on it clears them.
 */
export function LibraryChips({
  favoritesOnly,
  narrowed,
  onClearFilters,
  onShowAll,
  onShowFavorites,
  collections,
  selectedCollectionId,
  onSelectCollection,
  onCreateCollection,
  onShareCollection,
  onRenameCollection,
  onDeleteCollection,
}: {
  favoritesOnly: boolean;
  narrowed: boolean;
  onClearFilters: () => void;
  onShowAll: () => void;
  onShowFavorites: () => void;
  collections: { id: string; name: string }[];
  selectedCollectionId: string | null;
  onSelectCollection: (id: string) => void;
  onCreateCollection: () => void;
  onShareCollection: (id: string) => void;
  onRenameCollection: (id: string) => void;
  onDeleteCollection: (id: string) => void;
}) {
  const { t } = useTranslation();
  const selected = collections.find((collection) => collection.id === selectedCollectionId);
  return (
    <div role="group" aria-label={t("home.chipsLibrary")} className={chipRow}>
      <Chip
        selected={!favoritesOnly && !selected && !narrowed}
        trackId="library.filter.all"
        onClick={() => {
          onShowAll();
          if (narrowed) onClearFilters();
        }}
      >
        {t("library.allCollections")}
      </Chip>
      {narrowed ? <ClearFiltersChip onClear={onClearFilters} trackId="library.chips.clear_filters" /> : null}
      <Chip selected={favoritesOnly} trackId="library.favorites.toggle" onClick={favoritesOnly ? onShowAll : onShowFavorites}>
        {t("library.favorites")}
      </Chip>
      {collections.map((collection) => {
        const on = collection.id === selectedCollectionId;
        return (
          <Chip key={collection.id} selected={on} trackId="library.collection.select" className="max-w-56" onClick={() => (on ? onShowAll() : onSelectCollection(collection.id))}>
            <span className="truncate">{collection.name}</span>
          </Chip>
        );
      })}
      {selected ? (
        <Menu.Root>
          <Menu.Trigger asChild>
            <button
              type="button"
              aria-label={t("library.manageCollection", { name: selected.name })}
              data-track="library.collection.manage"
              className={cn(round, "border-border data-[state=open]:bg-element")}
            >
              <MoreHorizontal aria-hidden className="h-4 w-4" />
            </button>
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Content align="start" sideOffset={6} collisionPadding={12} className="z-50 min-w-52 animate-pop-in rounded-2xl border border-border bg-surface p-1.5 shadow-lift">
              <Menu.Item className={menuItem} data-track="library.collection.share" onSelect={() => onShareCollection(selected.id)}>
                <Share2 aria-hidden className="h-[18px] w-[18px] text-muted" />
                {t("sharedCollection.share")}
              </Menu.Item>
              <Menu.Item className={menuItem} asChild>
                <Link href={`/cookbook?collection=${encodeURIComponent(selected.id)}`} data-track="library.collection.cookbook">
                  <Printer aria-hidden className="h-[18px] w-[18px] text-muted" />
                  {t("library.makeCookbook")}
                </Link>
              </Menu.Item>
              <Menu.Item className={menuItem} data-track="library.collection.rename" onSelect={() => onRenameCollection(selected.id)}>
                <Pencil aria-hidden className="h-[18px] w-[18px] text-muted" />
                {t("library.renameCollection")}
              </Menu.Item>
              <Menu.Item className={cn(menuItem, "text-danger")} data-track="library.collection.delete" onSelect={() => onDeleteCollection(selected.id)}>
                <Trash2 aria-hidden className="h-[18px] w-[18px]" />
                {t("library.deleteCollection")}
              </Menu.Item>
            </Menu.Content>
          </Menu.Portal>
        </Menu.Root>
      ) : null}
      <button
        type="button"
        aria-label={t("library.newCollection")}
        title={t("library.newCollection")}
        data-track="library.collection.create"
        onClick={onCreateCollection}
        className={cn(round, "border-dashed border-muted")}
      >
        <Plus aria-hidden className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

/** Tags to narrow the list by. Nothing for people without tags. */
export function FilterTags({ tags, selected, onToggle, trackId }: { tags: string[]; selected: string[]; onToggle: (tag: string) => void; trackId: string }) {
  const { t } = useTranslation();
  if (tags.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2 font-sans text-sm font-bold text-text">{t("library.tags")}</h3>
      <div role="group" aria-label={t("library.tags")} className="flex flex-wrap gap-2">
        {tags.map((tag) => (
          <Chip key={tag} size="sm" selected={selected.includes(tag)} trackId={trackId} onClick={() => onToggle(tag)}>
            {translateRecipeTag(tag, t)}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** What the Library's Filter panel holds. */
export function LibraryFilters({
  quick,
  onToggleQuick,
  sort,
  onSortChange,
  layout,
  onLayoutChange,
  availableTags,
  selectedTags,
  onToggleTag,
}: {
  quick: RecipeQuickFilter[];
  onToggleQuick: (filter: RecipeQuickFilter) => void;
  sort: RecipeSortKey;
  onSortChange: (sort: RecipeSortKey) => void;
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  availableTags: string[];
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        {RECIPE_QUICK_FILTERS.map((filter) => (
          <FilterToggle key={filter} label={t(`home.filter.${filter}`)} on={quick.includes(filter)} onToggle={() => onToggleQuick(filter)} trackId={`library.quick.${filter}`} />
        ))}
      </div>
      <FilterChoice
        label={t("web.library.sortBy")}
        value={sort}
        onChange={onSortChange}
        trackPrefix="library.sort"
        options={RECIPE_SORT_OPTIONS.map((option) => ({ value: option.key, label: t(`library.sort.${option.key}`) }))}
      />
      <ShowAs layout={layout} onChange={onLayoutChange} trackPrefix="library.layout" />
      <FilterTags tags={availableTags} selected={selectedTags} onToggle={onToggleTag} trackId="library.tag.toggle" />
    </>
  );
}
