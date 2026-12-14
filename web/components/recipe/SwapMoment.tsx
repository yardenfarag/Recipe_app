"use client";

import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { swapReasonText, swapSpoken, type Swap } from "@shared/lib/madeYours";

import { useRevealing } from "@/components/recipe/SnapReveal";
import { cn } from "@/lib/cn";

/** As on the phone: at most this many one after another; the sheet lists them all. */
const MAX_SHOWN = 3;
/** Before the first swap, and from one to the next. */
const FIRST_MS = 300;
const SWAP_EVERY_MS = 620;

/**
 * What became what: a line draws across "Heavy cream", then "Coconut milk" comes in, then why. With `play` they go one
 * after another, once; during the Snap reveal they wait for it to end. Without it, or with reduced motion, it is all
 * simply there. The motion is plain CSS (`[data-swaps]` in globals.css). A screen reader hears one sentence per swap.
 */
export function SwapMoment({ swaps, direction, play = false, className }: { swaps: Swap[]; direction: "ltr" | "rtl"; play?: boolean; className?: string }) {
  const { t } = useTranslation();
  const revealing = useRevealing();
  return (
    <ul data-testid="swap-moment" data-swaps={!play ? "still" : revealing ? "waiting" : "playing"} className={cn("flex flex-col gap-2.5", className)}>
      {(play ? swaps.slice(0, MAX_SHOWN) : swaps).map((swap, index) => (
        <li key={`${swap.from}-${index}`} style={{ "--swap-at": `${FIRST_MS + index * SWAP_EVERY_MS}ms` } as CSSProperties} className="text-sm leading-snug">
          <span className="sr-only">{swapSpoken(swap, t)}</span>
          <span aria-hidden className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            {/* The names are the recipe's own words, so each keeps the recipe's direction, and so does its line. */}
            <bdi dir={direction} className="swap-from text-muted">
              {swap.from}
            </bdi>
            <span className="swap-to inline-flex items-center gap-2 font-semibold text-text">
              {swap.to ? <ArrowRight className="h-3.5 w-3.5 shrink-0 text-primary-text rtl:rotate-180" /> : null}
              {swap.to ? <bdi dir={direction}>{swap.to}</bdi> : <span className="font-normal text-muted">{t("madeYours.leftOut")}</span>}
            </span>
          </span>
          {swap.because ? (
            <span aria-hidden className="swap-why block text-[13px] text-muted">
              {swapReasonText(swap.because, t)}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
