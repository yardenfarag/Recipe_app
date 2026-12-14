"use client";

import { Info } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";
import { TileBadge } from "@/components/ui/Tile";

/**
 * "Made with AI", next to the "Saved from" tag, when the platform labels the original post so (PIN-227, ADR 041).
 * Clicking it says who labelled it and what that means. Not the "AI image" mark, which is about a picture Pinch drew.
 */
export function AiLabelTag({ platform }: { platform: string }) {
  const { t } = useTranslation();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid="ai-label"
          data-track="recipe.ai_label"
          // The tag is about 24 high: the pseudo-element makes the tap area 44 without moving anything.
          className="relative inline-flex max-w-full rounded-lg transition-opacity before:absolute before:-inset-y-2.5 before:inset-x-0 hover:opacity-80"
        >
          <TileBadge className="text-[11px] md:text-xs">
            {t("recipe.aiLabelTag")}
            <Info aria-hidden className="-my-0.5 h-3.5 w-3.5 shrink-0" />
          </TileBadge>
        </button>
      </DialogTrigger>
      <DialogContent title={t("recipe.aiLabelTitle", { platform })} description={t("recipe.aiLabelBody")} />
    </Dialog>
  );
}
