import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { SelectRecipesList } from '@/components/SelectRecipesList';
import { SheetModal } from '@/components/SheetModal';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { HAIRLINE } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { saveFailedText } from '@/lib/failureText';
import { showToast } from '@shared/lib/toast';
import type { RecipeCollection } from '@shared/types/collection';
import type { Recipe } from '@shared/types/recipe';

/** Pick recipes for an empty collection (PIN-197): search the Library, tick, add. Closed when `collection` is null. */
export function AddRecipesToCollectionModal({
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
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const id = collection?.id;
  useEffect(() => {
    if (!id) return;
    setSelectedIds([]);
    setError(null);
    setSaving(false);
  }, [id]);

  async function add() {
    if (!collection || selectedIds.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await onAdd(collection.id, selectedIds);
      showToast(t('states.collectionAdded', { name: collection.name }));
      onClose();
    } catch (err) {
      const message = saveFailedText(err, t, t('states.collectionAddFailed'));
      setError(message);
      announce(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SheetModal
      trackId="collection_add_recipes.sheet"
      visible={collection != null}
      onClose={onClose}
      title={collection ? t('states.collectionAddTitle', { name: collection.name }) : ''}
      footer={
        <View
          style={{ gap: 10, paddingHorizontal: 20, paddingVertical: 16, borderTopWidth: HAIRLINE, borderColor: colors.border }}
        >
          {error ? (
            <Text variant="bodySmall" tone="danger">
              {error}
            </Text>
          ) : null}
          <Button
            trackId="collection_add_recipes.confirm"
            size="lg"
            fullWidth
            busy={saving}
            disabled={selectedIds.length === 0}
            onPress={() => void add()}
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
