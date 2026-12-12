"use client";

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { showToast } from "@shared/lib/toast";
import type { RecipeCollection } from "@shared/types/collection";
import type { Recipe } from "@shared/types/recipe";

import { RecipeChooser } from "@/components/library/RecipeChooser";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";

/** Pick recipes for an empty collection (PIN-197): search the Library, tick, add. Closed when `collection` is null. */
export function AddRecipesDialog({
  collection,
  recipes,
  onClose,
  onAdd,
}: {
  collection: RecipeCollection | null;
  recipes: Recipe[];
  onClose: () => void;
  onAdd: (collectionId: string, recipeIds: string[]) => Promise<void>;
}) {
  return (
    <Dialog open={collection != null} onOpenChange={(open) => !open && onClose()}>
      {collection ? <Body key={collection.id} collection={collection} recipes={recipes} onClose={onClose} onAdd={onAdd} /> : null}
    </Dialog>
  );
}

function Body({
  collection,
  recipes,
  onClose,
  onAdd,
}: {
  collection: RecipeCollection;
  recipes: Recipe[];
  onClose: () => void;
  onAdd: (collectionId: string, recipeIds: string[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    setSaving(true);
    setError(null);
    try {
      await onAdd(collection.id, selectedIds);
      showToast(t("states.collectionAdded", { name: collection.name }));
      onClose();
    } catch {
      setError(t("states.collectionAddFailed"));
      setSaving(false);
    }
  }

  return (
    <DialogContent
      title={t("states.collectionAddTitle", { name: collection.name })}
      description={t("states.collectionAddHint")}
      className="max-w-2xl"
      footer={
        <>
          <DialogClose asChild>
            <Button variant="ghost" trackId="collection_add_recipes.cancel" disabled={saving}>
              {t("common.cancel")}
            </Button>
          </DialogClose>
          <Button trackId="collection_add_recipes.confirm" busy={saving} disabled={selectedIds.length === 0} onClick={() => void add()}>
            {t("states.collectionAction")}
          </Button>
        </>
      }
    >
      <RecipeChooser recipes={recipes} collections={[]} selectedIds={selectedIds} onChange={setSelectedIds} />
      {error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </DialogContent>
  );
}
