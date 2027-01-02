"use client";

import { SearchX } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { showToast } from "@shared/lib/toast";
import { joinErrorSentences, translateAppError } from "@shared/lib/translateAppError";

import { RecipeSkeleton } from "@/components/PageSkeletons";
import { useRecipeActions } from "@/components/recipe/actions/RecipeActionsContext";
import { RecipeActionsProvider } from "@/components/recipe/actions/RecipeActionsProvider";
import { AutoSavedNotice } from "@/components/recipe/AutoSavedNotice";
import { RecipeView } from "@/components/recipe/RecipeView";
import { SavedFlight, SnapRevealProvider, useSnapRevealPhase } from "@/components/recipe/SnapReveal";
import type { RecipeDisplay } from "@/components/recipe/types";
import { buttonClasses } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { usePageTitle } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { recipeChanges } from "@/lib/library/recipeChanges";
import { useOpenedPhoto } from "@/lib/recipe/openedPhoto";
import { useKitchenProfile } from "@/lib/recipe/useKitchenProfile";
import { useRecipe } from "@/lib/recipe/useRecipe";

/**
 * A saved recipe, to read, cook from and change: swap, remix, translate, share and the rest (PIN-135), through
 * `RecipeActionsProvider`. Cook mode (PIN-136) offers "I cooked this" on its last screen. On a phone this page has
 * no app bars (the photo runs to the top, PIN-163), so every state here carries its own way back to the Library.
 */
export default function RecipePage() {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const state = useRecipe(id);
  // Read while the recipe loads, so a warning about the cook's allergies is there when the page is drawn.
  useKitchenProfile();
  const opened = useOpenedPhoto(id);
  const display = state.status === "ready" ? state.display : null;

  usePageTitle(display?.title ?? (state.status === "missing" ? t("library.recipeNotFound") : t("tabs.library")));

  const backToLibrary = (variant: "primary" | "ghost") => (
    <Link href="/" data-track="recipe.back" className={buttonClasses({ variant })}>
      {t("cookbook.backToLibrary")}
    </Link>
  );

  if (state.status === "loading") return <RecipeSkeleton immersive opened={opened} />;
  if (state.status === "missing") return <EmptyState icon={<SearchX aria-hidden />} title={t("library.recipeNotFound")} action={backToLibrary("primary")} />;
  if (state.status === "error" || !display) {
    return <ErrorState title={t("recipe.loadFailedTitle")} trackId="recipe.load_error" onRetry={state.reload} second={backToLibrary("ghost")} />;
  }

  return (
    <RecipeActionsProvider state={state}>
      {/* It reads ?justSaved=1, for the Snap reveal. */}
      <Suspense fallback={null}>
        <SavedRecipeView display={display} onToggleFavorite={state.toggleFavorite} />
      </Suspense>
    </RecipeActionsProvider>
  );
}

/**
 * Inside the actions, so cook mode's last screen can offer "I cooked this". A Snap that just saved the recipe
 * (`?justSaved=1`) plays the reveal first (PIN-192): the recipe builds itself, a click shows it all, a small card
 * drops toward the Library, then "Saved to your Library · Remove" comes in.
 */
function SavedRecipeView({ display, onToggleFavorite }: { display: RecipeDisplay; onToggleFavorite: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const actions = useRecipeActions();
  const [deleting, setDeleting] = useState(false);
  const params = useSearchParams();
  const justSaved = params.get("justSaved") === "1";
  // Saved from a friend's link a moment ago (PIN-238): no reveal, but "Make it mine" doesn't wait for the diet check.
  const fromShare = params.get("fromShare") === "1";
  const { phase, skip, land } = useSnapRevealPhase(justSaved);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  // The cover, or the title tile when there is no picture: where the card takes off from.
  const flightSource = useCallback(
    () => root?.querySelector<HTMLElement>("[data-recipe-cover], header h1") ?? null,
    [root],
  );

  /** Back in the Library at once, without it. It comes back there if the delete fails (PIN-199). */
  function remove() {
    recipeChanges.remove(display.recipe.id).catch((caught) =>
      showToast(joinErrorSentences(t("library.couldNotDelete"), translateAppError(caught, t)), "error"),
    );
    router.replace("/");
  }

  return (
    <>
      {/* A Snap saved for the cook (`?justSaved=1`): "Saved to your Library", with Remove. */}
      <Suspense fallback={null}>
        <AutoSavedNotice ready={phase === "landed"} arriving={justSaved} recipe={display.recipe} />
      </Suspense>
      <div
        ref={setRoot}
        data-snap-reveal={justSaved ? (phase === "playing" ? "playing" : "done") : undefined}
        onClickCapture={phase === "playing" ? skip : undefined}
      >
        <SnapRevealProvider value={phase === "playing"}>
          <RecipeView
            display={display}
            onToggleFavorite={onToggleFavorite}
            onCooked={actions ? () => actions.markCooked("cook_mode") : undefined}
            onDelete={() => setDeleting(true)}
            immersive
            justSaved={justSaved || fromShare}
            chat={{ kind: "library", id: display.recipe.id }}
          />
        </SnapRevealProvider>
      </div>
      {phase === "flight" ? (
        <SavedFlight from={flightSource} imageUrl={display.recipe.image_url ?? null} title={display.title} onLanded={land} />
      ) : null}
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("library.deleteRecipeTitle")}
        description={t("library.deleteRecipeBody", { name: display.title })}
        confirmLabel={t("common.delete")}
        trackId="recipe.delete_dialog"
        onConfirm={remove}
      />
    </>
  );
}
