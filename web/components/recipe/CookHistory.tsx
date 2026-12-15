"use client";

import { CalendarCheck, Check } from "lucide-react";
import { useTranslation } from "react-i18next";

import { cookCountOf } from "@shared/lib/cooks";
import { formatCookedDate } from "@shared/lib/formatCookedDate";
import { noteIsInRecipe } from "@shared/lib/noteUpdate";
import type { Recipe } from "@shared/types/recipe";

import { useLanguage } from "@/components/LanguageProvider";
import { cn } from "@/lib/cn";

/**
 * The cook's own history with a recipe, near its title: their photo, how often and when they cooked it, and the note
 * they left themselves. A note the recipe was updated from says so, or the cook would do it twice (PIN-237). Pressing
 * it edits the note. Nothing before the first cook.
 */
export function CookHistory({ recipe, photoUrl, onEditNote }: { recipe: Recipe; photoUrl: string | null; onEditNote: () => void }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const date = recipe.last_cooked_at ? formatCookedDate(recipe.last_cooked_at, language) : "";
  if (!date) return null;
  const note = recipe.cook_note?.trim();
  const done = noteIsInRecipe(note, recipe.kitchen_original);

  return (
    <button
      type="button"
      data-testid="cook-history"
      data-track="recipe.history.note"
      aria-haspopup="dialog"
      onClick={onEditNote}
      className="-mx-2 flex min-h-11 items-center gap-3 rounded-2xl px-2 py-1.5 text-start transition-colors hover:bg-element active:bg-selected"
    >
      {photoUrl ? (
        // Shrunk before it was sent, and served from our own storage: nothing for next/image to do.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" decoding="async" className="h-13 w-13 shrink-0 rounded-xl bg-element object-cover" />
      ) : (
        <CalendarCheck aria-hidden className="h-5 w-5 shrink-0 text-muted" />
      )}
      <span className="min-w-0 flex-1 text-sm leading-snug">
        <span className="font-semibold text-text">{t("recipe.cookedTimes", { count: cookCountOf(recipe) })}</span>
        <span className="text-muted"> · {t("recipe.cookedOn", { date })}</span>
        {note ? (
          <>
            <bdi dir="auto" className={cn("mt-0.5 block text-start text-[15px] text-pretty italic [overflow-wrap:anywhere]", done ? "text-muted" : "text-text")}>
              “{note}”
            </bdi>
            {done ? (
              <span data-testid="note-in-recipe" className="mt-0.5 flex items-center gap-1.5 font-semibold text-primary-text">
                <Check aria-hidden className="h-4 w-4 shrink-0" />
                {t("madeYours.noteInRecipe")}
              </span>
            ) : null}
          </>
        ) : (
          <span className="mt-0.5 block font-semibold text-primary-text">{t("web.recipeActions.addNote")}</span>
        )}
      </span>
    </button>
  );
}
