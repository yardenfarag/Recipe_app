"use client";

import { PawPrint, Search, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { HUB_CHIPS, HUB_QUICK_FILTERS, hubChipOf, type HubChip, type HubQuickFilter } from "@shared/lib/hubFilters";
import { HUB_PLATFORMS, platformLabelKey } from "@shared/lib/hubCards";
import { HUB_SORT_OPTIONS, type HubSort } from "@shared/lib/supabase/cookingHub";
import type { HubPlatform } from "@shared/types/recipeCard";

import { FilterChoice, FilterToggle, ShowAs } from "@/components/library/HomeFilter";
import { chipRow, ClearFiltersChip, FilterTags } from "@/components/library/LibraryToolbar";
import { Chip, chipClasses } from "@/components/ui/Chip";
import { treatsHref } from "@/lib/hub/hubAddress";
import { cn } from "@/lib/cn";
import type { LibraryLayout } from "@/lib/library/useLibraryLayout";

/** Searching the Hub, in its place on the home page ("/" focuses it from anywhere). */
export function HubSearch({ inputRef, value, onChange }: { inputRef: Ref<HTMLInputElement>; value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="search"
      className="flex h-13 min-w-0 flex-1 items-center gap-2.5 rounded-[18px] border border-border bg-surface ps-4 pe-1.5 text-muted transition-[border-color,box-shadow] focus-within:border-primary focus-within:ring-4 focus-within:ring-primary/15 md:h-14"
    >
      <Search aria-hidden className="h-5 w-5 shrink-0" />
      <input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
        placeholder={t("hub.searchPlaceholder")}
        aria-label={t("hub.searchPlaceholder")}
        aria-keyshortcuts="/"
        autoComplete="off"
        enterKeyHint="search"
        className="h-11 min-w-0 flex-1 bg-transparent text-base font-medium text-text placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
      />
      {/* Its place is kept while there is nothing to clear, so the text box doesn't shrink at the first letter. */}
      <button
        type="button"
        data-track="hub.search.clear"
        aria-label={t("library.clearSearch")}
        onClick={() => onChange("")}
        className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-element hover:text-text", !value && "invisible")}
      >
        <X aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}

/**
 * The one row of chips over the Hub (PIN-226): Popular, New, Quick, Vegetarian. One tap sets the sort and filters.
 * `narrowed` says that a tag or a source also leaves recipes out. No chip stands for those, so one to clear them shows.
 * `children`: after them, in the row.
 */
export function HubChips({
  sort,
  quick,
  narrowed,
  onClearFilters,
  onPick,
  children,
}: {
  sort: HubSort;
  quick: HubQuickFilter[];
  narrowed: boolean;
  onClearFilters: () => void;
  onPick: (chip: HubChip) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const current = hubChipOf({ sort, quick });
  return (
    <div role="group" aria-label={t("home.chipsHub")} className={chipRow}>
      {narrowed || (quick.length > 0 && !current) ? <ClearFiltersChip onClear={onClearFilters} trackId="hub.chips.clear_filters" /> : null}
      {HUB_CHIPS.map((chip) => (
        <Chip key={chip} selected={chip === current} trackId={`hub.chip.${chip}`} onClick={() => onPick(chip)}>
          {t(`home.chip.${chip}`)}
        </Chip>
      ))}
      {children}
    </div>
  );
}

/** The way to the treats for dogs and cats (PIN-243): a page of its own, so a link and not one more filter. */
export function TreatsLink() {
  const { t } = useTranslation();
  return (
    <Link href={treatsHref(null)} data-track="hub.treats.open" className={chipClasses({ className: "border-transparent bg-element" })}>
      <PawPrint aria-hidden className="h-4 w-4" />
      {t("petTreats.title")}
    </Link>
  );
}

/** What the Hub's Filter panel holds. `order` says how the list is sorted for this cook (their diets, their allergies). */
export function HubFilterFields({
  quick,
  onToggleQuick,
  sort,
  onSortChange,
  platform,
  onPlatformChange,
  layout,
  onLayoutChange,
  availableTags,
  selectedTags,
  onToggleTag,
  order,
}: {
  quick: HubQuickFilter[];
  onToggleQuick: (filter: HubQuickFilter) => void;
  sort: HubSort;
  onSortChange: (sort: HubSort) => void;
  platform: HubPlatform | "all";
  onPlatformChange: (platform: HubPlatform | "all") => void;
  layout: LibraryLayout;
  onLayoutChange: (layout: LibraryLayout) => void;
  availableTags: string[];
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  order: string[];
}) {
  const { t } = useTranslation();
  return (
    <>
      <div>
        {HUB_QUICK_FILTERS.map((filter) => (
          <FilterToggle key={filter} label={t(`home.filter.${filter}`)} on={quick.includes(filter)} onToggle={() => onToggleQuick(filter)} trackId={`hub.quick.${filter}`} />
        ))}
      </div>
      <div className="flex flex-col gap-2">
        <FilterChoice
          label={t("web.library.sortBy")}
          value={sort}
          onChange={onSortChange}
          trackPrefix="hub.sort"
          options={HUB_SORT_OPTIONS.map((option) => ({ value: option.key, label: t(option.labelKey) }))}
        />
        {order.length > 0 ? <p className="text-sm text-pretty text-muted">{order.join(" ")}</p> : null}
      </div>
      <ShowAs layout={layout} onChange={onLayoutChange} trackPrefix="hub.layout" />
      <FilterChoice
        label={t("web.hub.source")}
        value={platform}
        onChange={onPlatformChange}
        trackPrefix="hub.filter.source"
        options={HUB_PLATFORMS.map((value) => ({ value, label: t(platformLabelKey(value)) }))}
      />
      <FilterTags tags={availableTags} selected={selectedTags} onToggle={onToggleTag} trackId="hub.filter.tag.toggle" />
    </>
  );
}
