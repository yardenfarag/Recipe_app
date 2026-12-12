import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { SelectRecipesList } from '@/components/SelectRecipesList';
import { SheetModal } from '@/components/SheetModal';
import { Button } from '@/components/ui/Button';
import { HAIRLINE } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import { toastSaveFailed } from '@/lib/failureText';
import { showToast } from '@shared/lib/toast';
import type { RecipeCollection } from '@shared/types/collection';
import type { Recipe } from '@shared/types/recipe';

/** Pick recipes for an empty collection (PIN-197): search the Library, tick, add. They are in it at once. Closed when `collection` is null. */
export function AddRecipesToCollectionModal({
  collection,
  recipes,
  onClose,
  onAdd,
}: {
  collection: RecipeCollection | null;
  recipes: Recipe[];
  onClose: () => void;
  /** Shows them in it and saves; rejects when that fails. */
  onAdd: (collectionId: string, recipeIds: string[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const sheetGone = useAfterSheetDismiss();

  const id = collection?.id;
  useEffect(() => {
    if (!id) return;
    setSelectedIds([]);
  }, [id]);

  function add() {
    if (!collection || selectedIds.length === 0) return;
    const { id: into, name } = collection;
    sheetGone.run(() => {
      onAdd(into, selectedIds).then(
        () => showToast(t('states.collectionAdded', { name })),
        (err) => toastSaveFailed(err, t, t('states.collectionAddFailed')),
      );
    });
    onClose();
  }

  return (
    <SheetModal
      trackId="collection_add_recipes.sheet"
      visible={collection != null}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={collection ? t('states.collectionAddTitle', { name: collection.name }) : ''}
      footer={
        <View
          style={{ paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: HAIRLINE, borderColor: colors.border }}
        >
          <Button
            trackId="collection_add_recipes.confirm"
            size="lg"
            fullWidth
            disabled={selectedIds.length === 0}
            onPress={add}
          >
            {t('states.collectionAction')}
          </Button>
        </View>
      }
    >
      <View style={{ flex: 1, paddingHorizontal: 20 }}>
        <SelectRecipesList
          recipes={recipes}
          collections={[]}
          selectedIds={selectedIds}
          onChangeSelectedIds={setSelectedIds}
          hint={t('states.collectionAddHint')}
        />
      </View>
    </SheetModal>
  );
}
