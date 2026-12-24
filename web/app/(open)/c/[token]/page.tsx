"use client";

import { FolderHeart, LibraryBig } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { CardSave } from "@shared/lib/hubSaves";
import {
  fetchSharedCollection,
  isLinkGone,
  saveSharedCollection,
  saveSharedCollectionRecipe,
  sharedItemToListRecipe,
  type SharedCollectionItem,
} from "@shared/lib/supabase/collectionShare";
import { showToast } from "@shared/lib/toast";

import { useAuth } from "@/components/AuthProvider";
import { CARDS } from "@/components/library/HomeTop";
import { RecipeCardsSkeleton } from "@/components/PageSkeletons";
import { RecipeCard } from "@/components/recipes/RecipeCard";
import { LinkGone } from "@/components/share/LinkGone";
import { useSignInHere } from "@/components/shell/OpenShell";
import { Button, buttonClasses } from "@/components/ui/Button";
import { PageHeader, usePageTitle } from "@/components/ui/PageHeader";
import { ErrorState } from "@/components/ui/States";
import { Tile } from "@/components/ui/Tile";
import { captureCollectionLinkOpened, captureCollectionSaveTapped } from "@/lib/analytics";
import { collectionsFor } from "@/lib/library/useCollections";
import { signInPathFor } from "@/lib/nextPath";
import { useSharedLink } from "@/lib/share/useSharedLink";
import { useSaveAfterSignIn } from "@/lib/useSaveAfterSignIn";

/**
 * A collection someone shared with a link (PIN-220, docs/adr/048-share-a-collection.md): its name and recipes, for
 * anyone. The public page at pinch-app.io/c/<token> (workers/share-page) leads here.
 *
 * "Save all" copies the recipes to the Library in a collection of their own; the button on a card saves just that one. A
 * guest signs up first, comes back with `?save=1`, and what they pressed then happens on its own.
 */
export default function SharedCollectionPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const signInHere = useSignInHere();
  const token = useParams<{ token: string }>().token ?? "";
  const state = useSharedLink(useCallback(() => fetchSharedCollection(token), [token]));
  const collection = state.status === "ready" ? state.data : null;
  const [savedHere, setSavedHere] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);

  usePageTitle(collection?.name ?? t("nav.sharedCollection"));

  // They came with Save already pressed, on the public page or here before signing in: it counted them.
  const params = useSearchParams();
  const [alreadyCounted] = useState(params.get("save") === "1");
  const counted = useRef(alreadyCounted);
  useEffect(() => {
    if (!collection || counted.current) return;
    counted.current = true;
    if (!collection.own) captureCollectionLinkOpened();
  }, [collection]);

  const saveAll = useCallback(async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { collectionId } = await saveSharedCollection(token);
      // So the Library knows the new collection when it opens on it. It reads them again itself if this fails.
      await collectionsFor(user.id).refresh().catch(() => undefined);
      showToast(t("sharedCollection.allSaved"));
      router.replace(`/?collection=${collectionId}`);
    } catch (caught) {
      showToast(t(isLinkGone(caught) ? "recipe.shareNotFound" : "sharedCollection.saveFailed"), "error");
      setSaving(false);
    }
  }, [router, t, token, user]);

  const { pending: savingAfterSignIn } = useSaveAfterSignIn({ ready: collection !== null && !collection.own, save: () => void saveAll() });

  if (state.status === "loading") {
    return (
      <>
        <PageHeader title={t("nav.sharedCollection")} />
        <RecipeCardsSkeleton layout="grid" label={t("a11y.loading")} className={CARDS} />
      </>
    );
  }
  if (state.status === "missing") return <LinkGone trackId="shared_collection.go_home" />;
  if (state.status === "error" || !collection) {
    return <ErrorState title={t("sharedCollection.loadFailed")} trackId="shared_collection.load_error" onRetry={state.status === "error" ? state.retry : () => undefined} />;
  }

  // Shows at once, and is put back if it fails (ADR 037).
  function saveOne(id: string) {
    captureCollectionSaveTapped("one");
    if (!user) return router.push(`${signInPathFor(`/c/${token}/${id}?save=1`).replace("mode=signin", "mode=signup")}&reason=shared_recipe`);
    setSavedHere((saved) => ({ ...saved, [id]: null }));
    saveSharedCollectionRecipe(token, id).then(
      ({ recipeId }) => setSavedHere((saved) => ({ ...saved, [id]: recipeId })),
      () => {
        setSavedHere((saved) => Object.fromEntries(Object.entries(saved).filter(([key]) => key !== id)));
        showToast(t("sharedCollection.saveFailed"), "error");
      },
    );
  }
  function saveOf(item: SharedCollectionItem): CardSave {
    if (item.id in savedHere) return { saved: true, recipeId: savedHere[item.id] };
    return item.saved_id ? { saved: true, recipeId: item.saved_id } : { saved: false, onSave: () => saveOne(item.id) };
  }

  const { name, own, recipes } = collection;
  return (
    <>
      <PageHeader title={name} subtitle={`${own ? "" : `${t("sharedCollection.sharedWithYou")} · `}${t("library.recipeCount", { count: recipes.length })}`} />
      {own || recipes.length > 0 ? (
        <Tile className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
          <p className="max-w-2xl min-w-0 text-sm leading-relaxed text-pretty text-muted">
            {user ? null : <span className="font-semibold text-text">{t("sharedCollection.signUpToSave")} </span>}
            {t(own ? "sharedCollection.own" : "sharedCollection.saveAllHint")}
          </p>
          {own ? (
            <Link href={`/?collection=${collection.collection_id}`} data-track="shared_collection.open_own" className={buttonClasses({ size: "lg", variant: "outline", className: "max-sm:w-full" })}>
              <LibraryBig aria-hidden className="h-5 w-5" />
              {t("sharedCollection.openOwn")}
            </Link>
          ) : (
            <Button
              size="lg"
              className="shrink-0 max-sm:w-full"
              trackId="shared_collection.save_all"
              busy={saving || savingAfterSignIn}
              onClick={() => {
                if (!alreadyCounted) captureCollectionSaveTapped("all");
                if (user) void saveAll();
                else router.push(`${signInHere("signup", "save=1")}&reason=shared_collection`);
              }}
            >
              {saving || savingAfterSignIn ? null : <FolderHeart aria-hidden className="h-5 w-5" />}
              {t("sharedCollection.saveAll")}
            </Button>
          )}
        </Tile>
      ) : null}
      <ul aria-label={name} className={`grid list-none ${CARDS}`}>
        {recipes.map((item) => (
          <li key={item.id} className="min-w-0">
            <RecipeCard recipe={sharedItemToListRecipe(item)} href={`/c/${token}/${item.id}`} trackId="shared_collection.recipe" save={own ? undefined : saveOf(item)} />
          </li>
        ))}
      </ul>
    </>
  );
}
