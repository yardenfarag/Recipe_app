"use client";

import { BookOpenCheck, Plus, SearchX } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { isPetTreat } from "@shared/lib/petTreats";
import { showToast } from "@shared/lib/toast";
import { joinErrorSentences, translateAppError } from "@shared/lib/translateAppError";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { RecipeSkeleton } from "@/components/PageSkeletons";
import { RecipeView } from "@/components/recipe/RecipeView";
import { useSignInHere } from "@/components/shell/OpenShell";
import { ErrorAlert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { usePageTitle } from "@/components/ui/PageHeader";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Tile } from "@/components/ui/Tile";
import { lastHubHref, lastTreatsHref } from "@/lib/hub/hubAddress";
import { useHubRecipe } from "@/lib/hub/useHubRecipe";
import { useOpenedPhoto } from "@/lib/recipe/openedPhoto";
import { useKitchenProfile } from "@/lib/recipe/useKitchenProfile";
import { useSaveAfterSignIn } from "@/lib/useSaveAfterSignIn";

/** On a phone the button takes the whole row and may wrap: "Добавить в библиотеку" is wider than a 360 px screen allows. */
const PHONE_FULL_WIDTH = "max-sm:h-auto max-sm:min-h-14 max-sm:w-full max-sm:whitespace-normal max-sm:py-2.5";

/**
 * A Hub recipe, read-only: the same recipe page as a saved one, without the heart, and with "Add to library" (free,
 * no credit) or "Open in library" when the cook already has it. The address is /hub/<id>, as in the mobile app, so
 * the public page at pinch-app.io/r/<slug> links straight here; the slug works too.
 *
 * Open to guests: they can read the recipe, and "Add to library" sends them to sign in, then back here with
 * `?save=1`, where it is added on its own.
 */
export default function HubRecipePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const { language } = useLanguage();
  const signInHere = useSignInHere();
  const { id } = useParams<{ id: string }>();
  const state = useHubRecipe(id ?? "");
  // Read while the recipe loads, so a warning about the cook's allergies is there when the page is drawn.
  useKitchenProfile();
  const opened = useOpenedPhoto(id);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  // Back to the list as it was left, filters and all. Signed-in pages render only in the browser.
  const [backHref] = useState(() => ({ hub: lastHubHref(), treats: lastTreatsHref() }));

  usePageTitle(state.status === "ready" ? state.display.title : t("hub.recipeTitle"));

  const ready = state.status === "ready";
  const addToLibrary = ready ? state.addToLibrary : null;
  const add = useCallback(async () => {
    if (!addToLibrary) return;
    setAdding(true);
    setAddError(null);
    try {
      const recipeId = await addToLibrary();
      showToast(t("web.hub.added"));
      router.push(`/recipe/${recipeId}`);
    } catch (caught) {
      setAddError(joinErrorSentences(t("hub.addFailedTitle"), translateAppError(caught, t)));
      setAdding(false);
    }
  }, [addToLibrary, router, t]);

  // A guest who pressed "Add to library" signed in and came back: add it now.
  const { pending: savingAfterSignIn } = useSaveAfterSignIn({ ready, save: () => void add() });

  if (state.status === "loading") return <RecipeSkeleton opened={opened} />;
  if (state.status === "missing") {
    return (
      <EmptyState
        icon={<SearchX aria-hidden />}
        title={t("hub.notFound")}
        action={
          <Link href="/hub" data-track="hub_recipe.back_to_hub" className={buttonClasses({ variant: "primary" })}>
            {t("hub.backToHub")}
          </Link>
        }
      />
    );
  }
  if (state.status === "error") return <ErrorState title={t("recipe.loadFailedTitle")} trackId="hub_recipe.load_error" onRetry={state.reload} />;

  // One tile: what adding means, and the button that does it.
  const actions = (
    <Tile className="flex basis-full flex-col gap-4 p-5">
      {addError ? <ErrorAlert>{addError}</ErrorAlert> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="max-w-2xl min-w-0 text-sm leading-relaxed text-pretty text-muted">
          {state.libraryRecipeId ? null : <span className="font-semibold text-text">{t("web.hub.addIsFree")} </span>}
          {user ? null : <span className="font-semibold text-text">{t("web.guest.saveNeedsAccount")} </span>}
          {t("hub.attribution")}
        </p>
        {state.libraryRecipeId ? (
          <Link href={`/recipe/${state.libraryRecipeId}`} data-track="hub_recipe.open_in_library" className={buttonClasses({ size: "lg", className: PHONE_FULL_WIDTH })}>
            <BookOpenCheck aria-hidden className="h-5 w-5" />
            {t("hub.openInLibrary")}
          </Link>
        ) : (
          <Button
            size="lg"
            className={PHONE_FULL_WIDTH}
            trackId="hub_recipe.add_to_library"
            busy={adding || savingAfterSignIn}
            onClick={() => (user ? void add() : router.push(signInHere("signin", "save=1")))}
          >
            {adding ? null : <Plus aria-hidden className="h-5 w-5" />}
            {t("hub.addToLibrary")}
          </Button>
        )}
      </div>
    </Tile>
  );

  // The card in the app language (the server's translation of it, PIN-77): "Show original language" and back.
  const languageToggle = state.setShowOriginal
    ? { showingOriginal: state.showingOriginal, setShowOriginal: state.setShowOriginal, language }
    : null;

  // A treat for a pet isn't in the Hub's list (PIN-243): back to where it is.
  const back = isPetTreat(state.card) ? { href: backHref.treats, label: t("petTreats.title") } : { href: backHref.hub, label: t("hub.backToHub") };

  return (
    <RecipeView
      display={state.display}
      back={user ? back : null}
      actions={actions}
      readOnly
      languageToggle={languageToggle}
      chat={{ kind: "hub", id: state.card.id }}
    />
  );
}
