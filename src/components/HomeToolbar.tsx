import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { TextInput } from '@/components/text-input';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Text } from '@/components/ui/Text';
import { HAIRLINE, KitIcon, MIN_TOUCH, Radii } from '@/components/ui/tokens';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useTypography } from '@/hooks/useTypography';
import { HUB_CHIPS, hubChipOf, type HubChip, type HubQuickFilter } from '@shared/lib/hubFilters';
import { normalizeSocialUrl } from '@shared/lib/platformUrls';
import type { HubSort } from '@shared/lib/supabase/cookingHub';

/** The home page's side gutter: chip rows scroll out to the screen's edges past it. */
export const HOME_GUTTER = 16;
export const HOME_SEARCH_HEIGHT = 52;

/**
 * The search field of the home page (PIN-226), the same in the Library and the Hub. In the Library a pasted recipe
 * link is a Snap, not a search (`onSnapLink`, as in the web's Snap bar).
 */
export function HomeSearch({
  value,
  onChange,
  placeholder,
  trackPrefix,
  snapLinks = false,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** `library` or `hub`, for the Activity log. */
  trackPrefix: string;
  snapLinks?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const [focused, setFocused] = useState(false);
  const link = snapLinks && value.trim() ? normalizeSocialUrl(value) : null;
  const snapLink = () => {
    if (!link) return;
    onChange('');
    router.push({ pathname: '/add', params: { url: link } });
  };

  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        height: HOME_SEARCH_HEIGHT,
        borderRadius: 18,
        borderWidth: HAIRLINE,
        borderColor: focused ? colors.primary : colors.border,
        backgroundColor: colors.surface,
        paddingStart: 16,
        paddingEnd: 4,
        gap: 10,
      }}
    >
      <KitIcon icon={link ? 'link-outline' : 'search-outline'} color={colors.textSecondary} size={20} />
      <TextInput
        accessibilityLabel={placeholder}
        className="pinch-plain-focus"
        style={[
          type.font('body', 'medium'),
          { flex: 1, minWidth: 0, height: '100%', fontSize: 16, color: colors.text, textAlign: type.rtl ? 'right' : 'left' },
        ]}
        placeholder={placeholder}
        placeholderTextColor={colors.textSecondary}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType={link ? 'go' : 'search'}
        onSubmitEditing={snapLink}
      />
      {link ? (
        <Button size="sm" trackId="library.snap_bar.snap" onPress={snapLink} style={{ marginEnd: 2 }}>
          {t('web.snapBar.action')}
        </Button>
      ) : value.length > 0 ? (
        <IconButton
          icon="close-circle"
          label={t('library.clearSearch')}
          trackId={`${trackPrefix}.search.clear`}
          iconSize={20}
          onPress={() => onChange('')}
        />
      ) : null}
    </View>
  );
}

/** Opens the Filter sheet, beside the search field, and says how many filters are on. */
export function FilterButton({ count, onPress, trackId }: { count: number; onPress: () => void; trackId: string }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const type = useTypography();
  const on = count > 0;
  return (
    <Pressable
      trackId={trackId}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('library.filter')}
      accessibilityValue={on ? { text: `${t('a11y.filtersApplied')}: ${count}` } : undefined}
      style={({ pressed }) => ({
        width: HOME_SEARCH_HEIGHT,
        height: HOME_SEARCH_HEIGHT,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 18,
        borderWidth: HAIRLINE,
        borderColor: on ? colors.text : colors.border,
        backgroundColor: on ? colors.text : pressed ? colors.backgroundElement : colors.surface,
      })}
    >
      <KitIcon icon="options-outline" color={on ? colors.background : colors.text} size={22} />
      {on ? (
        <View
          style={{
            position: 'absolute',
            top: -5,
            end: -5,
            minWidth: 20,
            height: 20,
            borderRadius: 10,
            paddingHorizontal: 4,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primary,
          }}
        >
          <Text
            allowFontScaling={false}
            color={colors.onPrimary}
            style={{ ...type.font('body', 'bold'), fontSize: 12, lineHeight: 15 }}
          >
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A row of chips that scrolls sideways, reaching the screen's edges. */
function ChipRow({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel={label}
      style={{ marginHorizontal: -HOME_GUTTER, flexGrow: 0 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: HOME_GUTTER, alignItems: 'center' }}
    >
      {children}
    </ScrollView>
  );
}

/** A collection's chip also takes a long press (rename or delete it), which the kit's Chip doesn't. */
function CollectionChip({
  name,
  selected,
  onPress,
  onManage,
  manageLabel,
}: {
  name: string;
  selected: boolean;
  onPress: () => void;
  onManage: () => void;
  manageLabel: string;
}) {
  const { colors } = useThemePreference();
  const type = useTypography();
  return (
    <Pressable
      trackId="library.collection.select"
      onPress={onPress}
      onLongPress={onManage}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={name}
      accessibilityActions={[{ name: 'manage', label: manageLabel }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'manage') onManage();
      }}
      style={({ pressed }) => ({
        height: MIN_TOUCH,
        maxWidth: 220,
        justifyContent: 'center',
        paddingHorizontal: 16,
        borderRadius: Radii.pill,
        borderWidth: HAIRLINE,
        borderColor: selected ? colors.text : colors.border,
        backgroundColor: selected ? colors.text : pressed ? colors.backgroundElement : 'transparent',
      })}
    >
      <Text
        numberOfLines={1}
        color={selected ? colors.background : colors.text}
        style={{ ...type.font('body', 'semibold'), fontSize: 14, lineHeight: 18 }}
      >
        {name}
      </Text>
    </Pressable>
  );
}

/** In the chip row while filters leave out recipes and no chip stands for them: one tap back to everything (PIN-262). */
function ClearFiltersChip({ onPress, trackId }: { onPress: () => void; trackId: string }) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  return (
    <Chip icon="close" trackId={trackId} onPress={onPress} style={{ borderColor: colors.primaryText }}>
      {t('library.clearFilters')}
    </Chip>
  );
}

/**
 * The one row of chips over the Library (PIN-226): All, Favorites, then the cook's collections, where exactly one is
 * on, and a button to make a collection. The chosen collection is managed from the "…" beside it, or by holding it.
 *
 * `narrowed` says that filters or tags leave some recipes out: All isn't lit then, and a tap on it clears them.
 */
export function LibraryChips({
  favoritesOnly,
  narrowed,
  onClearFilters,
  onShowAll,
  onShowFavorites,
  collections,
  selectedCollectionId,
  onSelectCollection,
  onManageCollection,
  onCreateCollection,
}: {
  favoritesOnly: boolean;
  narrowed: boolean;
  onClearFilters: () => void;
  onShowAll: () => void;
  onShowFavorites: () => void;
  collections: { id: string; name: string }[];
  selectedCollectionId: string | null;
  onSelectCollection: (id: string) => void;
  onManageCollection: (id: string) => void;
  onCreateCollection: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const selected = collections.find((collection) => collection.id === selectedCollectionId);
  return (
    <ChipRow label={t('home.chipsLibrary')}>
      <Chip
        selected={!favoritesOnly && !selected && !narrowed}
        trackId="library.filter.all"
        onPress={() => {
          onShowAll();
          if (narrowed) onClearFilters();
        }}
      >
        {t('library.allCollections')}
      </Chip>
      {narrowed ? <ClearFiltersChip trackId="library.chips.clear_filters" onPress={onClearFilters} /> : null}
      <Chip
        selected={favoritesOnly}
        trackId="library.favorites.toggle"
        onPress={favoritesOnly ? onShowAll : onShowFavorites}
      >
        {t('library.favorites')}
      </Chip>
      {collections.map((collection) => {
        const on = collection.id === selectedCollectionId;
        return (
          <CollectionChip
            key={collection.id}
            name={collection.name}
            selected={on}
            onPress={() => (on ? onShowAll() : onSelectCollection(collection.id))}
            onManage={() => onManageCollection(collection.id)}
            manageLabel={t('library.manageCollection', { name: collection.name })}
          />
        );
      })}
      {selected ? (
        <IconButton
          icon="ellipsis-horizontal"
          label={t('library.manageCollection', { name: selected.name })}
          trackId="library.collection.manage"
          iconSize={18}
          color={colors.text}
          onPress={() => onManageCollection(selected.id)}
          style={{ borderRadius: Radii.pill, borderWidth: HAIRLINE, borderColor: colors.border }}
        />
      ) : null}
      <IconButton
        icon="add"
        label={t('library.newCollection')}
        trackId="library.collection.create"
        iconSize={20}
        color={colors.text}
        onPress={onCreateCollection}
        style={{ borderRadius: Radii.pill, borderWidth: HAIRLINE, borderStyle: 'dashed', borderColor: colors.textSecondary }}
      />
    </ChipRow>
  );
}

/**
 * The one row of chips over the Hub (PIN-226): Popular, New, Quick, Vegetarian. One tap sets the sort and filters.
 * `narrowed` says that a tag or a source also leaves recipes out. No chip stands for those, so one to clear them shows.
 */
export function HubChips({
  sort,
  quick,
  narrowed,
  onClearFilters,
  onPick,
  children,
}: {
  sort: HubSort;
  quick: HubQuickFilter[];
  narrowed: boolean;
  onClearFilters: () => void;
  onPick: (chip: HubChip) => void;
  /** After the filters: a chip that opens a page of its own. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const current = hubChipOf({ sort, quick });
  return (
    <ChipRow label={t('home.chipsHub')}>
      {narrowed || (quick.length > 0 && !current) ? (
        <ClearFiltersChip trackId="hub.chips.clear_filters" onPress={onClearFilters} />
      ) : null}
      {HUB_CHIPS.map((chip) => (
        <Chip key={chip} selected={chip === current} trackId={`hub.chip.${chip}`} onPress={() => onPick(chip)}>
          {t(`home.chip.${chip}`)}
        </Chip>
      ))}
      {children}
    </ChipRow>
  );
}
