"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import { PagePhoto } from "@/components/recipes/GrowingPhoto";
import { iconButtonClasses } from "@/components/ui/IconButton";
import { Skeleton, SkeletonGroup } from "@/components/ui/Skeleton";
import { PhotoTile, Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import type { OpenedPhoto } from "@/lib/recipe/openedPhoto";

/**
 * The outlines the pages show while they load (PIN-198). Each one has the shape of its page, so nothing jumps when
 * the real thing arrives. Change them together with the page they stand in for.
 */

const times = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Recipe cards or rows: the Library and the Hub. `className` is the grid the real cards sit in. */
export function RecipeCardsSkeleton({ layout, label, className }: { layout: "grid" | "list"; label: string; className: string }) {
  return (
    <SkeletonGroup label={label} className={cn("grid", className)}>
      {times(layout === "grid" ? 8 : 6).map((index) =>
        layout === "grid" ? (
          <Skeleton key={index} className="aspect-[0.7] w-full rounded-[26px]" />
        ) : (
          <div key={index} className="flex items-center gap-4 rounded-[22px] border border-border bg-surface p-2.5">
            <Skeleton className="h-18 w-18 shrink-0" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-3/5 rounded-lg" />
              <Skeleton className="h-3.5 w-2/5 rounded-lg" />
            </div>
          </div>
        ),
      )}
    </SkeletonGroup>
  );
}

/**
 * A recipe's page: the photo, the name with its facts, then the ingredients beside the steps. `immersive` is the
 * saved recipe's page, which on a phone has no app bars, so its way back to the Library is here from the start.
 * `opened`: the photo of the card that was tapped, which is here from the start too (PIN-196).
 */
export function RecipeSkeleton({ immersive = false, label, opened = null }: { immersive?: boolean; label?: string; opened?: OpenedPhoto | null }) {
  const { t } = useTranslation();
  const photoPlace = cn(
    "h-[260px] rounded-tile md:h-[460px] md:flex-[7_1_520px]",
    immersive && "max-md:-mx-4 max-md:-mt-5 max-md:h-[360px] max-md:rounded-none sm:max-md:-mx-6",
  );
  return (
    <div className={cn("relative", opened && !opened.src && "animate-[fade-in_180ms_ease-out]")}>
      {immersive ? (
        <Link
          href="/"
          data-track="recipe.back"
          aria-label={t("cookbook.backToLibrary")}
          className={iconButtonClasses("tile", "absolute start-0 top-0 z-10 md:hidden")}
        >
          <ArrowLeft aria-hidden className="h-5 w-5 rtl:rotate-180" />
        </Link>
      ) : null}
      <SkeletonGroup label={label ?? t("a11y.loadingRecipe")} className="flex flex-col gap-5 md:gap-6">
        <Skeleton className={cn("h-11 w-36 rounded-btn", immersive && "max-md:hidden")} />
        <div className="flex flex-col gap-4 md:flex-row md:flex-wrap">
          <PagePhoto opened={opened}>
            {opened?.src ? <PhotoTile src={opened.src} shownFrom={opened.loadedFrom} priority fade="none" className={photoPlace} /> : <Skeleton className={photoPlace} />}
          </PagePhoto>
          <Tile className="flex min-w-0 flex-col gap-4 p-5 md:flex-[5_1_380px] md:p-8">
            <Skeleton className="h-9 w-11/12 rounded-xl md:h-12" />
            <Skeleton className="h-9 w-3/5 rounded-xl md:h-12" />
            <div className="grid grid-cols-4 gap-2 md:gap-2.5">
              {times(4).map((index) => (
                <Skeleton key={index} className="h-16 md:h-20" />
              ))}
            </div>
            <Skeleton className="mt-auto h-13 w-full rounded-btn" />
          </Tile>
        </div>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
          <Tile className="flex flex-col gap-5 p-5 md:p-[26px]">
            <Skeleton className="h-7 w-40 rounded-lg" />
            {times(6).map((index) => (
              <div key={index} className="flex items-center gap-3">
                <Skeleton className="h-5 w-5 shrink-0 rounded-md" />
                <Skeleton className={cn("h-4 rounded-lg", index % 3 === 0 ? "w-3/4" : index % 3 === 1 ? "w-1/2" : "w-2/3")} />
              </div>
            ))}
          </Tile>
          <Tile className="hidden flex-col gap-6 p-5 md:flex md:p-[26px]">
            <Skeleton className="h-7 w-32 rounded-lg" />
            {times(4).map((index) => (
              <div key={index} className="flex flex-col gap-2">
                <Skeleton className="h-4 w-full rounded-lg" />
                <Skeleton className="h-4 w-2/3 rounded-lg" />
              </div>
            ))}
          </Tile>
        </div>
      </SkeletonGroup>
    </div>
  );
}

/** The shopping list: two aisles with a few things in each. */
export function ShoppingListSkeleton() {
  return (
    <SkeletonGroup className="flex max-w-2xl flex-col gap-4">
      {[4, 3].map((rows) => (
        <Tile key={rows} className="p-2 sm:p-3">
          <div className="flex min-h-11 items-center ps-3">
            <Skeleton className="h-4 w-28 rounded-lg" />
          </div>
          {times(rows).map((index) => (
            <div key={index} className="flex min-h-12 items-center gap-3 px-3">
              <Skeleton className="h-6 w-6 shrink-0 rounded-lg" />
              <Skeleton className={cn("h-4 rounded-lg", index % 2 === 0 ? "w-2/5" : "w-1/4")} />
            </div>
          ))}
        </Tile>
      ))}
    </SkeletonGroup>
  );
}

/** The meal plan: the whole week in columns (`week`, wide screens), or day by day. */
export function PlanSkeleton({ view, columns }: { view: "week" | "days"; columns: string }) {
  if (view === "week") {
    return (
      <SkeletonGroup>
        <div className="grid gap-2.5" style={{ gridTemplateColumns: columns }}>
          {times(4 * 8).map((index) => {
            const firstColumn = index % 8 === 0;
            if (index === 0) return <div key={index} />;
            if (index < 8) return <Skeleton key={index} className="h-12" />;
            return firstColumn ? (
              <div key={index} className="flex items-center">
                <Skeleton className="h-4 w-16 rounded-lg" />
              </div>
            ) : (
              <Skeleton key={index} className="h-44 rounded-card" />
            );
          })}
        </div>
      </SkeletonGroup>
    );
  }
  return (
    <SkeletonGroup className="flex flex-col gap-5">
      {times(3).map((day) => (
        <div key={day} className="flex flex-col gap-2">
          <Skeleton className="h-6 w-48 rounded-lg" />
          <div className="grid gap-2.5 md:grid-cols-2 2xl:grid-cols-3">
            {times(3).map((meal) => (
              <Skeleton key={meal} className="h-24 rounded-card" />
            ))}
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Cards with a heading and a few chips or lines in each: the pantry's places and the other settings pages. */
export function CardsSkeleton({
  cards = 4,
  label,
  className = "grid gap-4 @3xl:grid-cols-2",
}: {
  cards?: number;
  label?: string;
  className?: string;
}) {
  return (
    <SkeletonGroup label={label} className={className}>
      {times(cards).map((card) => (
        <Tile key={card} className="flex flex-col gap-4 p-5">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-2/5 rounded-lg" />
              <Skeleton className="h-3.5 w-1/4 rounded-lg" />
            </div>
          </div>
          <ChipsShape />
        </Tile>
      ))}
    </SkeletonGroup>
  );
}

/** A row or two of chips, inside a card that is already there. */
export function ChipsSkeleton() {
  return (
    <SkeletonGroup>
      <ChipsShape />
    </SkeletonGroup>
  );
}

function ChipsShape() {
  return (
    <div className="flex flex-wrap gap-2">
      {["w-20", "w-28", "w-16", "w-24"].map((width) => (
        <Skeleton key={width} className={cn("h-9 rounded-full", width)} />
      ))}
    </div>
  );
}

/** Rows with a small box or picture and a name, for lists inside a dialog or a card. */
export function RowsSkeleton({ rows = 5, label, className }: { rows?: number; label?: string; className?: string }) {
  return (
    <SkeletonGroup label={label} className={cn("flex flex-col gap-1", className)}>
      {times(rows).map((index) => (
        <div key={index} className="flex min-h-14 items-center gap-3 px-2">
          <Skeleton className="h-6 w-6 shrink-0 rounded-lg" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cn("h-4 rounded-lg", index % 2 === 0 ? "w-3/5" : "w-2/5")} />
            <Skeleton className="h-3 w-1/4 rounded-lg" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** The cookbook: the recipes to pick from, beside the book. */
export function CookbookSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)]">
      <Tile className="flex flex-col gap-4 p-5 sm:p-6">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-12 w-full rounded-btn" />
        {times(6).map((index) => (
          <div key={index} className="flex items-center gap-3">
            <Skeleton className="h-12 w-12 shrink-0" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-4 w-1/2 rounded-lg" />
              <Skeleton className="h-3.5 w-1/4 rounded-lg" />
            </div>
          </div>
        ))}
      </Tile>
      <Tile className="hidden flex-col gap-5 p-5 lg:flex">
        <Skeleton className="h-6 w-32 rounded-lg" />
        <div className="flex gap-4">
          <Skeleton className="h-28 w-21 shrink-0 rounded-lg" />
          <Skeleton className="h-12 flex-1 rounded-btn" />
        </div>
        <Skeleton className="h-11 w-full rounded-btn" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-13 w-full rounded-btn" />
      </Tile>
    </SkeletonGroup>
  );
}

/** The ways to a first recipe: the cards to pick from (after onboarding). */
export function PicksSkeleton({ label }: { label: string }) {
  return (
    <SkeletonGroup label={label} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {times(8).map((index) => (
        <Skeleton key={index} className="aspect-[3/4] rounded-tile" />
      ))}
    </SkeletonGroup>
  );
}
