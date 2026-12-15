"use client";

import { ChevronRight, Sparkles, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import type { Swap } from "@shared/lib/madeYours";

import { SwapMoment } from "@/components/recipe/SwapMoment";
import { Button, buttonClasses } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";

/**
 * "Made yours" under the recipe's title: what fits this recipe to this cook, in one line ("For 2 · in grams · you have
 * 6 of 9"). It opens the sheet where each can be changed. An adapted recipe has its way back here, and one that could
 * be adapted offers it ("Make it mine"). One saved from the Hub may be adapted while the page is open; it says so. With
 * nothing to say it isn't there.
 */
export function MadeYoursStrip({
  line,
  onOpen,
  swaps,
  direction,
  working,
  labelsNote,
  revert,
  offer,
  invite,
}: {
  /** Empty: nothing was made theirs (yet). */
  line: string;
  onOpen: () => void;
  /** Shown one by one right after the recipe was adapted. Empty: the line counts them. */
  swaps: Swap[];
  direction: "ltr" | "rtl";
  /** Being adapted right now. */
  working: boolean;
  /** "Check the labels", on an adapted recipe, for a cook with allergies. */
  labelsNote: boolean;
  /** Adapted: back to the original. */
  revert: { busy: boolean; onRevert: () => void } | null;
  /** "Make it mine". */
  offer: (() => void) | null;
  /** For a cook who hasn't told Pinch anything yet; `onDismiss` puts it away for good. */
  invite: { onDismiss: () => void } | null;
}) {
  const { t } = useTranslation();
  if (!line && !working && !offer && !invite) return null;

  return (
    <div data-testid="made-yours" className="overflow-hidden rounded-2xl bg-primary-soft text-text">
      {line ? (
        <button
          type="button"
          aria-haspopup="dialog"
          data-track="recipe.made_yours.open"
          title={t("madeYours.open")}
          onClick={onOpen}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-start transition-colors hover:bg-primary/8 active:bg-primary/12"
        >
          <Sparkles aria-hidden className="h-5 w-5 shrink-0 text-primary-text" />
          <span className="min-w-0 flex-1">
            <span className="block font-display text-sm leading-snug font-bold text-primary-text">{t("madeYours.title")}</span>{" "}
            <span className="block text-sm leading-snug text-pretty [overflow-wrap:anywhere]">
              {/* The dot stays with the words before it, so no line starts with one. */}
              {line.replaceAll(" · ", "\u00A0· ")}
            </span>
          </span>
          <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-muted rtl:rotate-180" />
        </button>
      ) : null}

      {working ? (
        <div role="status" className={cn("flex items-start gap-3 px-4", line ? "pt-1 pb-4" : "py-4")}>
          <span aria-hidden className="shrink-0">
            <Spinner />
          </span>
          <p className="min-w-0 flex-1 text-sm leading-relaxed text-pretty">
            <span className="block font-bold text-primary-text">{t("madeYours.fitting")}</span> {t("madeYours.fittingHint")}
          </p>
        </div>
      ) : null}

      {swaps.length > 0 ? <SwapMoment swaps={swaps} direction={direction} play className="px-4 pt-1 pb-3 ps-12" /> : null}

      {revert || labelsNote ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 pb-3 ps-12">
          {labelsNote ? <p className="min-w-0 flex-[1_1_12rem] text-xs leading-relaxed text-muted">{t("avoid.checkLabels")}</p> : null}
          {revert ? (
            <Button variant="outline" size="sm" className="pointer-coarse:h-11" trackId="recipe.remix.revert" busy={revert.busy} onClick={revert.onRevert}>
              {revert.busy ? null : <Undo2 aria-hidden className="h-4 w-4 rtl:-scale-x-100" />}
              {t("recipe.revertOriginal")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {offer ? (
        <div className={cn("flex flex-col items-start gap-3 px-4 pb-4", line ? "pt-1 ps-12" : "pt-4")}>
          <p className="text-sm leading-relaxed text-pretty">{t("madeYours.offerBody")}</p>
          <Button size="sm" className="pointer-coarse:h-11" aria-haspopup="dialog" trackId="recipe.make_mine" onClick={offer}>
            <Sparkles aria-hidden className="h-4 w-4" />
            {t("madeYours.makeMine")}
          </Button>
        </div>
      ) : null}

      {invite ? (
        <div className="flex items-start gap-2 py-4 ps-4 pe-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-base leading-snug font-bold text-primary-text">{t("madeYours.inviteTitle")}</h2>
            <p className="mt-1 text-sm leading-relaxed text-pretty">{t("madeYours.inviteBody")}</p>
            <Link href="/settings/recipe" data-track="recipe.kitchen_invite" className={cn(buttonClasses({ size: "sm" }), "mt-3 pointer-coarse:h-11")}>
              {t("madeYours.inviteAction")}
            </Link>
          </div>
          <IconButton
            label={t("common.dismiss")}
            trackId="recipe.kitchen_invite.dismiss"
            icon={<X aria-hidden className="h-4 w-4" />}
            onClick={invite.onDismiss}
            className="-mt-2 shrink-0"
          />
        </div>
      ) : null}
    </div>
  );
}
