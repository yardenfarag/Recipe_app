import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { SheetModal } from '@/components/SheetModal';
import { TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { HAIRLINE, KitIcon, Radii } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { announce } from '@/lib/a11y';
import { saveFailedText } from '@/lib/failureText';
import { logTap } from '@/lib/interactionLog';
import { showToast } from '@shared/lib/toast';
import { translateAppError } from '@shared/lib/translateAppError';
import { isCollectionNameTaken } from '@shared/lib/uniqueNames';
import type { RecipeCollection } from '@shared/types/collection';

interface AddToCollectionModalProps {
  visible: boolean;
  collections: RecipeCollection[];
  selectedIds: string[];
  onClose: () => void;
  /** The collections it should be in, once the sheet has gone (iOS stall, PIN-207). Says so if saving fails. */
  onSave: (collectionIds: string[]) => void;
  /** The new one is in `collections` at once; `saved` settles once it is saved. */
  onCreate: (name: string) => { collection: RecipeCollection; saved: Promise<void> };
}

/**
 * Pick which collections a recipe is in. Ticking is only a draft until Save, which closes the sheet at once
 * (PIN-199). A new collection can be made right here and is ticked for this recipe straight away.
 */
export function AddToCollectionModal({
  visible,
  collections,
  selectedIds,
  onClose,
  onSave,
  onCreate,
}: AddToCollectionModalProps) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [newName, setNewName] = useState('');
  const sheetGone = useAfterSheetDismiss();
  const [error, setError] = useState<string | null>(null);
  /** Nothing was changed here yet: the ticks follow what is known, which may still be loading. */
  const untouched = useRef(true);
  const open = useRef(visible);
  open.current = visible;

  useEffect(() => {
    if (!visible) return;
    untouched.current = true;
    setNewName('');
    setError(null);
  }, [visible]);

  useEffect(() => {
    if (visible && untouched.current) setChecked(new Set(selectedIds));
  }, [visible, selectedIds]);

  function toggle(id: string) {
    untouched.current = false;
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function say(message: string) {
    setError(message);
    announce(message);
  }

  function handleCreate() {
    const name = newName.trim();
    if (!name) return;
    if (isCollectionNameTaken(collections, name)) {
      say(t('library.collectionNameTaken'));
      return;
    }
    setError(null);
    const { collection, saved } = onCreate(name);
    untouched.current = false;
    setChecked((prev) => new Set([...prev, collection.id]));
    setNewName('');
    saved.catch((err) => {
      const message = saveFailedText(err, t, translateAppError(err, t, 'library.couldNotCreateCollection'));
      // The sheet is closed by now: the toast can be seen, and the error in here can't.
      if (!open.current) {
        showToast(message, 'error');
        return;
      }
      // The name back in the field, unless another one is being typed there.
      setNewName((typed) => typed || name);
      say(message);
    });
  }

  function handleSave() {
    // Only the ones that are there: a new one that couldn't be made is gone from the list again.
    const ids = collections.filter((collection) => checked.has(collection.id)).map((collection) => collection.id);
    sheetGone.run(() => onSave(ids));
    onClose();
  }

  return (
    <SheetModal
      trackId="add_to_collection.sheet"
      visible={visible}
      onClose={onClose}
      onDismiss={sheetGone.onDismiss}
      title={t('library.addToCollection')}
      headerRight={
        <Button
          variant="secondary"
          size="sm"
          trackId="add_to_collection.save"
          accessibilityLabel={t('common.save')}
          onPress={handleSave}
        >
          {t('common.save')}
        </Button>
      }
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        <Tile style={{ paddingHorizontal: 16 }}>
          {collections.length === 0 ? (
            <Text variant="bodySmall" tone="muted" style={{ paddingVertical: 16 }}>
              {t('library.noCollectionsYet')}
            </Text>
          ) : (
            collections.map((collection, index) => {
              const isOn = checked.has(collection.id);
              const count = collection.recipeIds.length;
              const countText = t('library.recipeCount', { count });
              return (
                <Pressable
                  trackId="add_to_collection.collection.toggle"
                  key={collection.id}
                  onPress={() => toggle(collection.id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isOn }}
                  accessibilityLabel={`${collection.name}, ${countText}`}
                  style={({ pressed }) => [
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      minHeight: 60,
                      paddingVertical: 10,
                      borderBottomWidth: index < collections.length - 1 ? HAIRLINE : 0,
                      borderBottomColor: colors.border,
                    },
                    pressed ? { opacity: 0.8 } : null,
                  ]}
                >
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: 7,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: isOn ? 0 : 2,
                      borderColor: colors.textSecondary,
                      backgroundColor: isOn ? colors.primary : 'transparent',
                    }}
                  >
                    {isOn ? <KitIcon icon="checkmark" color={colors.onPrimary} size={16} /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text weight="semibold" numberOfLines={1}>
                      {collection.name}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {countText}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </Tile>

        <View style={{ gap: 8 }}>
          <TileLabel accessibilityRole="header">{t('library.newCollection')}</TileLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              style={[
                type.font('body', 'regular'),
                {
                  flex: 1,
                  minHeight: 48,
                  fontSize: 16,
                  paddingHorizontal: 16,
                  borderRadius: Radii.control,
                  borderWidth: HAIRLINE,
                  color: colors.text,
                  borderColor: colors.border,
                  backgroundColor: colors.surface,
                  textAlign: type.rtl ? 'right' : 'left',
                },
              ]}
              placeholder={t('library.namePlaceholder')}
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={t('a11y.newCollectionName')}
              value={newName}
              onChangeText={setNewName}
              returnKeyType="done"
              onSubmitEditing={() => {
                logTap('add_to_collection.create.submit_key');
                handleCreate();
              }}
            />
            <IconButton
              variant="tile"
              icon="add"
              label={t('a11y.createCollection')}
              trackId="add_to_collection.create"
              onPress={handleCreate}
              style={{ width: 48, height: 48 }}
            />
          </View>
        </View>

        {error ? (
          <View style={{ borderRadius: Radii.inner, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.dangerSoft }}>
            <Text variant="bodySmall" tone="danger">
              {error}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </SheetModal>
  );
}
