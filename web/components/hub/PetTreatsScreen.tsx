"use client";

import { Cat, ChevronLeft, Dog, PawPrint } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { PetKey } from "@shared/lib/petFoods";
import { recipeCardToListRecipe } from "@shared/lib/recipeCardMap";
import { showToast } from "@shared/lib/toast";

import { CARDS } from "@/components/library/HomeTop";
import { RecipeCardsSkeleton } from "@/components/PageSkeletons";
import { RecipeCard } from "@/components/recipes/RecipeCard";
import { ErrorAlert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Spinner } from "@/components/ui/Spinner";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { lastHubHref, petFromAddress, rememberTreats } from "@/lib/hub/hubAddress";
import { usePetTreats } from "@/lib/hub/usePetTreats";
import { useSavedHubCards } from "@/lib/hub/useSavedHubCards";

/**
 * Homemade treats for dogs and cats (PIN-243): the Hub's one list that isn't food for people, so its cards say nothing of
 * the cook's diets or allergies. The chosen pet lives in the address, and the list loads more as you scroll.
 */
export function PetTreatsScreen() {
  const { t } = useTranslation();
  const pet = petFromAddress(useSearchParams());
  const { cards, hasMore, failed, loadingMore, loadMore, retry } = usePetTreats(pet);
  const saveOf = useSavedHubCards(
    cards ?? NO_CARDS,
    useCallback(() => showToast(t("home.saveFailed"), "error"), [t]),
  );
  // Back to the Hub as it was left, filters and all.
  const [hubHref] = useState(lastHubHref);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => rememberTreats(pet), [pet]);

  /** In the address without a history entry, so Back leaves the page rather than going through the pets. */
  const choose = (next: PetKey | null) => window.history.replaceState(null, "", `${window.location.pathname}${next ? `?pet=${next}` : ""}`);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || failed || loadingMore) return;
    const observer = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void loadMore(), { rootMargin: "800px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [cards?.length, failed, hasMore, loadingMore, loadMore]);

  const backToHub = (
    <Link href={hubHref} data-track="hub.treats.back" className={buttonClasses({})}>
      {t("hub.backToHub")}
    </Link>
  );

  return (
    <>
      <Link href={hubHref} data-track="hub.treats.back" className={buttonClasses({ variant: "outline", size: "sm", className: "mb-5 w-fit ps-2.5" })}>
        <ChevronLeft aria-hidden className="h-[18px] w-[18px] rtl:rotate-180" />
        {t("hub.backToHub")}
      </Link>
      <PageHeader title={t("petTreats.title")} subtitle={t("petTreats.subtitle")} />
      <SegmentedControl<PetKey | "all">
        label={t("petTreats.title")}
        value={pet ?? "all"}
        onChange={(next) => choose(next === "all" ? null : next)}
        fullWidth
        className="sm:max-w-sm"
        options={[
          { value: "all", label: t("petTreats.all"), trackId: "hub.treats.all" },
          { value: "dog", label: t("petTreats.dogs"), icon: <Dog aria-hidden className="h-4 w-4" />, trackId: "hub.treats.dog" },
          { value: "cat", label: t("petTreats.cats"), icon: <Cat aria-hidden className="h-4 w-4" />, trackId: "hub.treats.cat" },
        ]}
      />

      <div className="mt-5 md:mt-6">
        {cards === null ? (
          failed ? (
            <ErrorState title={t("petTreats.loadFailed")} trackId="hub.treats.load_error" onRetry={retry} />
          ) : (
            <RecipeCardsSkeleton layout="grid" label={t("a11y.loading")} className={CARDS} />
          )
        ) : cards.length === 0 ? (
          <EmptyState
            icon={<PawPrint aria-hidden />}
            title={t("petTreats.emptyTitle")}
            body={pet ? t("petTreats.emptyBody") : undefined}
            action={
              pet ? (
                <Button trackId="hub.treats.show_all" onClick={() => choose(null)}>
                  {t("petTreats.showAll")}
                </Button>
              ) : (
                backToHub
              )
            }
          />
        ) : (
          <ul aria-label={t("petTreats.title")} className={`grid list-none ${CARDS}`}>
            {cards.map((card) => (
              <li key={card.id} className="min-w-0">
                <RecipeCard recipe={recipeCardToListRecipe(card)} href={`/hub/${card.id}`} trackId="hub.treats.recipe" save={saveOf(card.id)} />
              </li>
            ))}
          </ul>
        )}

        {/* Cards are showing but the last load failed: say so, with a way to try again. */}
        {cards !== null && failed ? (
          <div className="mt-4">
            <ErrorAlert>
              {t("petTreats.loadFailed")}{" "}
              <button type="button" data-track="hub.treats.error_retry_inline" onClick={retry} className="font-semibold underline underline-offset-2">
                {t("common.retry")}
              </button>
            </ErrorAlert>
          </div>
        ) : null}
        <div ref={sentinelRef} aria-hidden className="h-px" />
        {loadingMore ? (
          <div className="flex justify-center py-8">
            <Spinner label={t("a11y.loadingMoreRecipes")} />
          </div>
        ) : null}
      </div>
    </>
  );
}

const NO_CARDS: never[] = [];
