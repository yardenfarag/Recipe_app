"use client";

import { CalendarPlus, CircleCheck, X } from "lucide-react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { deleteRecipe } from "@shared/lib/supabase/recipes";
import { showToast } from "@shared/lib/toast";
import type { Recipe } from "@shared/types/recipe";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/cn";
import { removeFromLibrary } from "@/lib/library/libraryCache";
import { usePlanGap } from "@/lib/plan/usePlanGap";

/**
 * Snap saved this recipe for the cook as soon as it came in (`?justSaved=1`), with no Save tap: say so once, with a
 * way to take it back. Before, about a third of the people who got a recipe never saved it. When the recipe fits an
 * empty meal of this week's plan, it offers that too: "Add to Thursday · Dinner" (PIN-195).
 */
export function AutoSavedNotice({ ready = true, arriving = false, recipe }: {
  /** False while the Snap reveal plays (PIN-192): the strip comes in once the card has landed in the Library. */
  ready?: boolean;
  /** Slide in when it appears, as the end of the reveal. */
  arriving?: boolean;
  /** The saved recipe, to offer the plan's next free meal it fits. */
  recipe?: Recipe | null;
} = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const [open, setOpen] = useState(params.get("justSaved") === "1");
  const [removing, setRemoving] = useState(false);
  // The recipe just cost a credit, so taking it back asks first.
  const [confirmOpen, setConfirmOpen] = useState(false);
  const planGap = usePlanGap(recipe, open && ready);

  if (!open) return null;

  async function remove() {
    if (removing) return;
    setRemoving(true);
    try {
      await deleteRecipe(id);
      removeFromLibrary(id);
      showToast(t("recipe.autoSavedRemoved"), "info");
      router.replace("/add");
    } catch {
      setRemoving(false);
      showToast(t("recipe.autoSavedRemoveFailed"), "error");
    }
  }

  return (
    <>
      {/* On a phone the recipe page is immersive (the photo runs to the top), so the strip floats at the bottom there.
          During the Snap reveal it keeps its place, unseen, so the page doesn't jump when it comes in. */}
      <div
        role="status"
        aria-hidden={ready ? undefined : true}
        className={cn(
          "fixed inset-x-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 rounded-2xl border border-frosted-border bg-primary-soft px-4 py-2.5 text-sm shadow-lift md:static md:mb-4 md:border-0 md:shadow-none",
          !ready && "invisible",
          ready && arriving && "snap-strip-in",
        )}
      >
        <div className="flex items-center gap-3">
          <CircleCheck aria-hidden className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 font-semibold text-primary">{t("recipe.autoSaved")}</span>
          <Button size="sm" variant="ghost" busy={removing} trackId="recipe.auto_saved.remove" onClick={() => setConfirmOpen(true)}>
            {t("recipe.autoSavedRemove")}
          </Button>
          <IconButton
            label={t("common.dismiss")}
            trackId="recipe.auto_saved.dismiss"
            icon={<X className="h-4 w-4" />}
            onClick={() => setOpen(false)}
            className="-me-2 h-9 w-9"
          />
        </div>
        {planGap.slot ? (
          <Button variant="secondary" size="sm" trackId="recipe.plan_gap.add" busy={planGap.adding} onClick={() => void planGap.add()} className="mt-1.5 mb-1 w-full md:w-auto">
            <CalendarPlus aria-hidden className="h-4 w-4" />
            {t("plan.add.addTo", { slot: planGap.slot })}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("recipe.autoSavedRemoveTitle")}
        description={t("recipe.autoSavedRemoveBody")}
        confirmLabel={t("recipe.autoSavedRemove")}
        trackId="recipe.auto_saved.remove_dialog"
        onConfirm={remove}
      />
    </>
  );
}
