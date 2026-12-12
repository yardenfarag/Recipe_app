"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { resolveCulinaryLanguage } from "@shared/lib/culinaryUnits";
import { resolveRecipeSourceLanguage } from "@shared/lib/recipeSourceLanguage";
import { showToast } from "@shared/lib/toast";
import { translateAppError } from "@shared/lib/translateAppError";
import type { Recipe } from "@shared/types/recipe";
import type { ShoppingListIncomingItem } from "@shared/types/shoppingList";

import { useLanguage } from "@/components/LanguageProvider";
import { RecipeChooser, recipeTitle } from "@/components/library/RecipeChooser";
import { IngredientPicker, type IngredientSection } from "@/components/list/IngredientPicker";
import { RowsSkeleton } from "@/components/PageSkeletons";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/States";
import { useCollections } from "@/lib/library/useCollections";
import { useRecipes } from "@/lib/library/useRecipes";
import { ingredientChoices, initialSelection } from "@/lib/list/ingredientChoices";
import type { AddToListResult } from "@/lib/list/shoppingListSync";
import { usePantryStaples } from "@/lib/list/usePantryStaples";
import { useMeasurementSystem } from "@/lib/recipe/useMeasurementSystem";
import { useUnitSystem } from "@/lib/recipe/useUnitSystem";

/**
 * "From recipes": pick saved recipes (search and collections help find them), then tick which of their ingredients
 * to buy, with what is kept at home unticked. Matching name and unit stack into one line, as on mobile.
 */
export function AddFromRecipesDialog({
  open,
  onOpenChange,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (items: ShoppingListIncomingItem[]) => Promise<AddToListResult>;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>{open ? <Body onAdd={onAdd} onDone={() => onOpenChange(false)} /> : null}</Dialog>;
}

function Body({ onAdd, onDone }: { onAdd: (items: ShoppingListIncomingItem[]) => Promise<AddToListResult>; onDone: () => void }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { system } = useMeasurementSystem();
  const { units } = useUnitSystem();
  const { recipes, loading, error, hasMore, refresh, ensureAllLoaded } = useRecipes(40);
  const { collections } = useCollections();
  const { staples, isStaple, keepStaple } = usePantryStaples();
  const [step, setStep] = useState<"recipes" | "ingredients">("recipes");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Picking from the whole library, not only the first page.
  useEffect(() => {
    if (hasMore) void ensureAllLoaded();
  }, [ensureAllLoaded, hasMore]);

  const sections: IngredientSection[] = useMemo(
    () =>
      selectedIds
        .map((id) => recipes.find((recipe) => recipe.id === id))
        .filter((recipe): recipe is Recipe => Boolean(recipe))
        .map((recipe) => ({
          id: recipe.id,
          title: recipeTitle(recipe),
          choices: ingredientChoices(recipe.ingredients ?? [], {
            system,
            unitLanguage: resolveCulinaryLanguage(resolveRecipeSourceLanguage(recipe), language),
            recipeId: recipe.id,
            units,
          }),
        }))
        .filter((section) => section.choices.length > 0),
    [language, recipes, selectedIds, system, units],
  );
  const allChoices = sections.flatMap((section) => section.choices);
  const pickedCount = allChoices.filter((choice) => selection.has(choice.key)).length;

  function goToIngredients() {
    setSelection(initialSelection(allChoices, staples ?? []));
    setSaveError(null);
    setStep("ingredients");
  }

  async function add() {
    const picked = allChoices.filter((choice) => selection.has(choice.key)).map((choice) => choice.item);
    if (picked.length === 0) {
      setSaveError(t("addToList.pickOne"));
      return;
    }
    setBusy(true);
    setSaveError(null);
    try {
      const result = await onAdd(picked);
      showToast(
        t("list.fromRecipesSuccessBody", { count: sections.length, added: result.addedCount, merged: result.mergedCount }),
      );
      onDone();
    } catch (caught) {
      setSaveError(translateAppError(caught, t, "list.fromRecipesFailed"));
    } finally {
      setBusy(false);
    }
  }

  const footer =
    step === "recipes" ? (
      <>
        <DialogClose asChild>
          <Button variant="ghost" trackId="shopping_list_from_recipes.cancel">{t("common.cancel")}</Button>
        </DialogClose>
        <Button trackId="shopping_list_from_recipes.choose_ingredients" disabled={selectedIds.length === 0 || staples == null} onClick={goToIngredients}>
          {t("web.list.chooseIngredients")}
          {selectedIds.length > 0 ? (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-on-primary/20 px-1.5 text-xs tabular-nums">{selectedIds.length}</span>
          ) : null}
        </Button>
      </>
    ) : (
      <>
        <Button variant="ghost" trackId="shopping_list_from_recipes.back" disabled={busy} onClick={() => setStep("recipes")}>
          {t("common.back")}
        </Button>
        <Button trackId="shopping_list_from_recipes.confirm" busy={busy} disabled={pickedCount === 0} onClick={() => void add()}>
          {t("addToList.add", { count: pickedCount })}
        </Button>
      </>
    );

  return (
    <DialogContent
      title={step === "recipes" ? t("list.fromRecipesTitle") : t("web.list.chooseIngredients")}
      description={step === "recipes" ? t("list.fromRecipesHint") : undefined}
      className="max-w-2xl"
      footer={footer}
    >
      {step === "recipes" ? (
        loading ? (
          <RowsSkeleton label={t("a11y.loadingRecipes")} />
        ) : error && recipes.length === 0 ? (
          <ErrorState className="py-8" title={t("library.loadFailedTitle")} trackId="select_recipes.load_error" onRetry={() => void refresh()} />
        ) : (
          <RecipeChooser recipes={recipes} collections={collections} selectedIds={selectedIds} onChange={setSelectedIds} />
        )
      ) : (
        <>
          <div className="-mx-2 max-h-[min(60dvh,32rem)] overflow-y-auto px-2">
            <IngredientPicker
              sections={sections}
              selected={selection}
              onChange={setSelection}
              isStaple={isStaple}
              onKeepStaple={(choice) => {
                const next = new Set(selection);
                // The same ingredient in another chosen recipe is kept at home too.
                for (const other of allChoices) if (other.name.trim().toLowerCase() === choice.name.trim().toLowerCase()) next.delete(other.key);
                setSelection(next);
                keepStaple(choice.name).catch(() => showToast(t("settings.kitchenSaveFailed"), "error"));
              }}
            />
          </div>
          {saveError ? (
            <p role="alert" className="mt-3 text-sm font-medium text-danger">
              {saveError}
            </p>
          ) : null}
        </>
      )}
    </DialogContent>
  );
}
