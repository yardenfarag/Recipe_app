"use client";

import { BookOpenCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchSharedCollectionRecipe, isLinkGone, saveSharedCollectionRecipe } from "@shared/lib/supabase/collectionShare";
import { showToast } from "@shared/lib/toast";

import { useAuth } from "@/components/AuthProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { RecipeSkeleton } from "@/components/PageSkeletons";
import { RecipeView } from "@/components/recipe/RecipeView";
import { SharedVersionNote } from "@/components/recipe/SharedVersionNote";
import { LinkGone } from "@/components/share/LinkGone";
import { useSignInHere } from "@/components/shell/OpenShell";
import { Button, buttonClasses } from "@/components/ui/Button";
import { usePageTitle } from "@/components/ui/PageHeader";
import { ErrorState } from "@/components/ui/States";
import { Tile } from "@/components/ui/Tile";
import { captureCollectionSaveTapped } from "@/lib/analytics";
import { buildRecipeDisplay } from "@/lib/recipe/recipeDisplay";
import { useKitchenProfile } from "@/lib/recipe/useKitchenProfile";
import { useSharedLink } from "@/lib/share/useSharedLink";
import { useSaveAfterSignIn } from "@/lib/useSaveAfterSignIn";

/** Phones: the button spans the width and wraps, so a long label (Russian, Arabic) never runs off the side. */
const PHONE_FULL_WIDTH = "max-sm:h-auto max-sm:min-h-14 max-sm:w-full max-sm:whitespace-normal max-sm:py-2.5";

/** One recipe in a shared collection (PIN-220), to read and to save on its own. Back leads to the collection. */
export default function SharedCollectionRecipePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const { language } = useLanguage();
  const signInHere = useSignInHere();
  const { token = "", recipeId = "" } = useParams<{ token: string; recipeId: string }>();
  const state = useSharedLink(useCallback(() => fetchSharedCollectionRecipe(token, recipeId), [token, recipeId]));
  // Read while the recipe loads, so a warning about the cook's allergies is there when the page is drawn.
  useKitchenProfile();
  const shared = state.status === "ready" ? state.data : null;
  const [saving, setSaving] = useState(false);
  const display = useMemo(
    () => (shared ? buildRecipeDisplay({ ...shared.recipe, id: `shared-${recipeId}`, source_language: shared.recipe.source_language ?? "en" }, language, null) : null),
    [shared, recipeId, language],
  );

  usePageTitle(display?.title ?? t("nav.sharedRecipe"));

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const saved = await saveSharedCollectionRecipe(token, recipeId);
      showToast(t(saved.added ? "web.share.saved" : "web.share.alreadySaved"));
      router.replace(`/recipe/${saved.recipeId}${saved.added ? "?fromShare=1" : ""}`);
    } catch (caught) {
      showToast(t(isLinkGone(caught) ? "recipe.shareNotFound" : "sharedCollection.saveFailed"), "error");
      setSaving(false);
    }
  }, [recipeId, router, t, token]);
  const { pending: savingAfterSignIn } = useSaveAfterSignIn({ ready: shared !== null, save: () => void save() });

  if (state.status === "missing") return <LinkGone trackId="shared_collection_recipe.go_home" />;
  if (state.status === "error") return <ErrorState title={t("recipe.loadFailedTitle")} trackId="shared_collection_recipe.load_error" onRetry={state.retry} />;
  if (!shared || !display) return <RecipeSkeleton label={t("recipe.shareLoading")} />;

  const actions = (
    <Tile className="flex basis-full flex-col gap-4 p-5">
      {shared.version ? <SharedVersionNote version={shared.version} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p className="max-w-2xl min-w-0 text-sm leading-relaxed text-pretty text-muted">
          {user ? null : <span className="font-semibold text-text">{t("web.guest.saveNeedsAccount")} </span>}
          {t(shared.savedId ? "web.share.inLibrary" : "recipe.shareSaveHint")}
        </p>
        {shared.savedId ? (
          <Link href={`/recipe/${shared.savedId}`} data-track="shared_collection_recipe.open_in_library" className={buttonClasses({ size: "lg", className: PHONE_FULL_WIDTH })}>
            <BookOpenCheck aria-hidden className="h-5 w-5" />
            {t("hub.openInLibrary")}
          </Link>
        ) : (
          <Button
            size="lg"
            className={PHONE_FULL_WIDTH}
            trackId="shared_collection_recipe.save"
            busy={saving || savingAfterSignIn}
            onClick={() => {
              captureCollectionSaveTapped("one");
              if (user) void save();
              else router.push(`${signInHere("signup", "save=1")}&reason=shared_recipe`);
            }}
          >
            {saving || savingAfterSignIn ? null : <Sparkles aria-hidden className="h-5 w-5" />}
            {t("recipe.shareSave")}
          </Button>
        )}
      </div>
    </Tile>
  );

  return <RecipeView display={display} back={{ href: `/c/${token}`, label: shared.collectionName }} actions={actions} readOnly />;
}
