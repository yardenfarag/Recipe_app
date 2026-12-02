"use client";

import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import type { RemixTake } from "@shared/lib/supabase/transformRecipe";

import { tileClasses, TileLabel } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";

/** The most swaps a take's tile lists; the server sends up to this many, most important first. */
const MAX_SWAPS = 4;
/** The build-in, as in the web Snap reveal: each tile rises in a little after the one before. */
const REVEAL_STAGGER_MS = 140;
const REVEAL_FOR_MS = 420;

/**
 * The takes of a remix (PIN-204), one tile each: its name, what changed, and up to four key swaps. Opening one shows
 * the whole recipe. A single take from a server before PIN-204 has no name, so its tile is just the summary.
 *
 * `reveal` builds the tiles in one after another the first time they show, with the Snap reveal's animation
 * (`[data-snap-reveal]` in globals.css), which `prefers-reduced-motion` turns off.
 */
export function RemixTakes({
  takes,
  direction,
  reveal,
  onOpen,
}: {
  takes: RemixTake[];
  /** The recipe text's direction: names, summaries and swaps are in the recipe's language. */
  direction: "ltr" | "rtl";
  reveal: boolean;
  onOpen: (take: RemixTake) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h3 className="font-display text-xl font-bold text-text">{t("recipe.remixTakesTitle")}</h3>
        <p className="mt-1 text-[15px] leading-relaxed text-muted">{t("recipe.remixTakesHint")}</p>
      </div>
      <ul data-snap-reveal={reveal ? "playing" : undefined} className="flex flex-col gap-3">
        {takes.map((take, index) => (
          <li
            key={take.id}
            {...(reveal
              ? {
                  "data-reveal": "",
                  style: {
                    "--reveal-at": `${index * REVEAL_STAGGER_MS}ms`,
                    "--reveal-for": `${REVEAL_FOR_MS}ms`,
                  } as CSSProperties,
                }
              : null)}
          >
            <TakeTile take={take} direction={direction} onOpen={() => onOpen(take)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function TakeTile({ take, direction, onOpen }: { take: RemixTake; direction: "ltr" | "rtl"; onOpen: () => void }) {
  const { t } = useTranslation();
  const swaps = take.key_swaps.filter((swap) => swap.old.trim() && swap.new.trim()).slice(0, MAX_SWAPS);
  const name = take.name.trim();
  return (
    <button
      type="button"
      data-track="recipe.remix.open_take"
      onClick={onOpen}
      className={tileClasses({
        size: "md",
        className: "flex w-full flex-col gap-3 p-4 text-start transition-colors hover:border-muted/60 sm:p-5",
      })}
    >
      <span dir={direction} className="flex w-full flex-col gap-1.5">
        {name ? <span className="font-display text-lg leading-snug font-bold text-text">{name}</span> : null}
        <span className={cn("text-[15px] leading-relaxed", name ? "text-muted" : "text-text")}>{take.summary}</span>
      </span>

      {swaps.length > 0 ? (
        <span className="flex w-full flex-col gap-2">
          <TileLabel as="span">{t("recipe.remixKeySwaps")}</TileLabel>
          <span dir={direction} className="flex flex-wrap gap-1.5">
            {swaps.map((swap) => (
              <span key={`${swap.old}-${swap.new}`} className="rounded-lg bg-element px-2.5 py-1.5 text-sm leading-snug text-text">
                {t("recipe.remixSwapFromTo", { new: swap.new, old: swap.old })}
              </span>
            ))}
          </span>
        </span>
      ) : null}

      <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary-text">
        {t("recipe.remixSeeFull")}
        <ChevronRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
      </span>
    </button>
  );
}
