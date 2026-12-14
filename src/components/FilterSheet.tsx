import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, Radii } from '@/components/ui/tokens';
import type { LibraryLayout } from '@/hooks/useLibraryLayout';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { translateRecipeTag } from '@shared/lib/recipeTags';

/**
 * The Filter sheet (PIN-226): everything that narrows, sorts or changes how the recipes look, for the Library and the
 * Hub. It opens from the bottom with the recipes still showing above it; each change applies at once.
 */
export function FilterSheet({
  open,
  onClose,
  onClear,
  canClear,
  count,
  trackPrefix,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onClear: () => void;
  canClear: boolean;
  /** How many recipes fit now, on the button that closes the sheet. */
  count: number;
  trackPrefix: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { rtl } = useRtl();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', direction: rtl ? 'rtl' : 'ltr' }}>
        <Pressable
          trackId={`${trackPrefix}.backdrop`}
          onPress={onClose}
          accessible={false}
          style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, backgroundColor: colors.overlay }}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={{
            maxHeight: height * 0.86,
            width: '100%',
            maxWidth: 560,
            alignSelf: 'center',
            backgroundColor: colors.surface,
            borderTopStartRadius: Radii.tile,
            borderTopEndRadius: Radii.tile,
            paddingTop: 14,
            paddingBottom: Math.max(insets.bottom, 16) + 4,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingStart: 20,
              paddingEnd: 10,
            }}
          >
            <Text variant="h2">{t('library.filter')}</Text>
            <IconButton icon="close" label={t('home.filter.close')} trackId={`${trackPrefix}.close`} onPress={onClose} />
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 18, gap: 20 }}>
            {children}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 6 }}>
            <Button variant="outline" size="lg" disabled={!canClear} trackId={`${trackPrefix}.clear`} onPress={onClear}>
              {t('common.clear')}
            </Button>
            <Button size="lg" trackId={`${trackPrefix}.show`} onPress={onClose} style={{ flex: 1 }}>
              {t('home.filter.show', { recipes: t('library.recipeCount', { count }) })}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** One on-or-off filter: a whole row to tap, with a check box at its end. */
export function FilterToggle({
  label,
  on,
  onToggle,
  trackId,
}: {
  label: string;
  on: boolean;
  onToggle: () => void;
  trackId: string;
}) {
  const { colors } = useThemePreference();
  return (
    <Pressable
      trackId={trackId}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingVertical: 8,
        borderBottomWidth: HAIRLINE,
        borderBottomColor: colors.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text weight="medium" style={{ flex: 1 }}>
        {label}
      </Text>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 7,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: on ? 0 : 2,
          borderColor: colors.textSecondary,
          backgroundColor: on ? colors.primary : 'transparent',
        }}
      >
        {on ? <KitIcon icon="checkmark" size={18} color={colors.onPrimary} /> : null}
      </View>
    </Pressable>
  );
}

/** One choice out of a few, as chips under a small heading. */
export function FilterChoice<T extends string>({
  label,
  value,
  options,
  onChange,
  trackPrefix,
  note,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  trackPrefix: string;
  /** A line under the chips. */
  note?: string | null;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 8 }}>
      <Text variant="bodySmall" weight="bold">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((option) => (
          <Chip
            key={option.value}
            kind="radio"
            selected={option.value === value}
            trackId={`${trackPrefix}.${option.value}`}
            onPress={() => onChange(option.value)}
          >
            {option.label}
          </Chip>
        ))}
      </View>
      {note ? (
        <Text variant="caption" tone="muted">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

/** Photos or rows: one choice for the Library and the Hub, remembered on this phone. */
export function ShowAs({
  layout,
  onChange,
  trackPrefix,
}: {
  layout: LibraryLayout;
  onChange: (layout: LibraryLayout) => void;
  trackPrefix: string;
}) {
  const { t } = useTranslation();
  return (
    <FilterChoice
      label={t('home.filter.showAs')}
      value={layout}
      onChange={onChange}
      trackPrefix={trackPrefix}
      options={[
        { value: 'grid', label: t('home.filter.photos') },
        { value: 'list', label: t('home.filter.rows') },
      ]}
    />
  );
}

/** Tags to narrow the list by. Nothing for people without tags. */
export function FilterTags({
  tags,
  selected,
  onToggle,
  trackId,
}: {
  tags: string[];
  selected: string[];
  onToggle: (tag: string) => void;
  trackId: string;
}) {
  const { t } = useTranslation();
  if (tags.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text variant="bodySmall" weight="bold">
        {t('library.tags')}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tags.map((tag) => (
          <Chip key={tag} size="sm" selected={selected.includes(tag)} trackId={trackId} onPress={() => onToggle(tag)}>
            {translateRecipeTag(tag, t)}
          </Chip>
        ))}
      </View>
    </View>
  );
}
