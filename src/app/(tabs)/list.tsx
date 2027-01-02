import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from '@react-navigation/native';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { HouseholdStrip, ShopTogetherPromo } from '@/components/household/ListHousehold';
import { OriginalsSheet } from '@/components/list/OriginalsSheet';
import { ShoppingItemRow } from '@/components/list/ShoppingItemRow';
import { ShoppingListSkeleton } from '@/components/PageSkeletons';
import { RecipeMoreMenu, type RecipeMenuItem } from '@/components/recipe/RecipeMoreMenu';
import { FieldInput } from '@/components/text-input';
import { Screen } from '@/components/Screen';
import { SelectRecipesForShoppingListModal } from '@/components/SelectRecipesForShoppingListModal';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Tile, TileBadge, TileLabel } from '@/components/ui/Tile';
import { TopBar } from '@/components/ui/TopBar';
import { HAIRLINE } from '@/components/ui/tokens';
import { FormContentWidth } from '@/constants/theme';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useAuth } from '@/hooks/useAuth';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useCollections } from '@/hooks/useCollections';
import { useHousehold } from '@/hooks/useHousehold';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { usePantry } from '@/hooks/usePantry';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { useRecipes } from '@/hooks/useRecipes';
import { useRtl } from '@/hooks/useRtl';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useStaples } from '@/hooks/useStaples';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { pickIngredientAmount } from '@shared/lib/ingredientAmounts';
import { toastSaveFailed } from '@/lib/failureText';
import { makeAtHome, splitAtHome } from '@/lib/pantryHelpers';
import { memberWhoAddedAll } from '@shared/lib/household';
import { pantryHomeNames, placeForAisle } from '@shared/lib/pantry';
import { showToast } from '@shared/lib/toast';
import { translateAppError } from '@shared/lib/translateAppError';
import { logTap } from '@/lib/interactionLog';
import { listText } from '@shared/lib/events/eventView';
import { amountText } from '@shared/lib/shopping/amounts';
import { editFields, editPatch, idsOf, linesForName, namesToKeep, shoppingLines, withAlike, type LineOptions, type ShoppingLine } from '@shared/lib/shopping/lines';
import { isRenamed, originsText } from '@shared/lib/shopping/lineText';
import { recipeNames } from '@shared/lib/shopping/recipeNames';
import { SHOPPING_AISLE_ORDER } from '@shared/lib/shoppingAisles';

/** One aisle (or "Checked") on its own tile. */
type ListGroup = { id: string; title: string; checked: boolean; lines: ShoppingLine[] };

/**
 * The shopping list (Night Market, PIN-177): what to buy, grouped the way a shop is laid out, each aisle a tile with
 * hairlines between its items, and everything checked on an outlined tile at the end. One line for each thing to buy,
 * whatever the recipes call it, in the app's language (docs/adr/057-shopping-list-lines.md). Tap an item to check it off;
 * its "more" button (or a long press) has the rest, and a removed item can be put back (PIN-256).
 */
export default function ShoppingListScreen() {
  const {
    items,
    loading,
    error,
    refresh,
    addManual,
    addFromRecipes,
    combine,
    keepSeparate,
    toggleChecked,
    updateLine,
    removeItems,
    restoreItems,
    clearChecked,
    clearAll,
  } = useShoppingList();
  // "Always have" is the household's (docs/adr/034-households.md); a guest's stays on the device.
  const { staples: pantryStaples, keepStaple, dropStaple, stapleSaved } = useStaples();
  const { user } = useAuth();
  const { household, refresh: refreshHousehold } = useHousehold();
  // What's at home stays off the list like a staple (PIN-181). Read quietly: without it, the staples still count.
  const pantry = usePantry(false);
  const reloadPantry = pantry.reload;
  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      void reloadPantry();
      // Who is in the household, for the strip and "Added by". Not on every tab switch.
      void refreshHousehold({ maxAgeMs: 30_000 });
    }, [user, reloadPantry, refreshHousehold]),
  );
  const homeNames = useMemo(() => pantryHomeNames(pantry.items, pantryStaples), [pantry.items, pantryStaples]);
  const { recipes } = useRecipes();
  const { collections } = useCollections();
  const { system: measurementSystem } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const { colors } = useThemePreference();
  const { language: appLanguage } = useLanguagePreference();
  const { rtl } = useRtl();
  const { isMediumUp } = useBreakpoint();
  const { t } = useTranslation();

  // From the phone's copy of the Library, so the names are there offline too.
  const names = useMemo(() => recipeNames(recipes, appLanguage), [appLanguage, recipes]);
  const options = useMemo((): LineOptions => ({ language: appLanguage, names }), [appLanguage, names]);
  const lines = useMemo(() => shoppingLines(items, options), [items, options]);

  const [name, setName] = useState('');
  const typedName = useRef(name);
  typedName.current = name;
  const [quantityText, setQuantityText] = useState('');
  const [unit, setUnit] = useState('');
  const [fromRecipesOpen, setFromRecipesOpen] = useState(false);
  // Kept while the menu fades out, so its rows don't vanish first.
  const [menuItem, setMenuItem] = useState<ShoppingLine | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = useCallback((line: ShoppingLine) => {
    setMenuItem(line);
    setMenuOpen(true);
  }, []);
  const [editingItem, setEditingItem] = useState<ShoppingLine | null>(null);
  const [editName, setEditName] = useState('');
  const [editQuantity, setEditQuantity] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const editGone = useAfterSheetDismiss();
  // Kept while the sheet slides away, like the menu's.
  const [originals, setOriginals] = useState<ShoppingLine | null>(null);
  const [originalsOpen, setOriginalsOpen] = useState(false);
  const openOriginals = useCallback((line: ShoppingLine) => {
    setOriginals(line);
    setOriginalsOpen(true);
  }, []);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    label: string;
    run: () => void;
  } | null>(null);
  const [notice, setNotice] = useState<{
    message: string;
    /** What was just added joined a line there was: takes it apart again. */
    separate?: () => void;
    /** Just ticked as bought: offer to put it in the pantry. */
    bought?: ShoppingLine;
    /** Just taken off the list, with a screen reader on: puts it back. */
    undo?: () => void;
  } | null>(null);

  const showRefreshError = Boolean(error) && items.length > 0;
  useEffect(() => {
    if (showRefreshError) announce(t('list.refreshFailed'));
  }, [showRefreshError, t]);

  const noticeMessage = notice?.message;
  useEffect(() => {
    if (noticeMessage) announce(noticeMessage);
  }, [noticeMessage]);

  const checkedCount = useMemo(() => lines.filter((line) => line.checked).length, [lines]);

  const groups = useMemo((): ListGroup[] => {
    const result: ListGroup[] = [];
    const unchecked = lines.filter((line) => !line.checked);
    const checked = lines.filter((line) => line.checked);
    for (const aisle of SHOPPING_AISLE_ORDER) {
      const group = unchecked.filter((line) => line.aisle === aisle);
      if (group.length === 0) continue;
      result.push({ id: `aisle-${aisle}`, title: t(`list.aisles.${aisle}`), checked: false, lines: group });
    }
    if (checked.length > 0) {
      result.push({ id: 'checked', title: t('list.checkedSection'), checked: true, lines: checked });
    }
    return result;
  }, [lines, t]);

  /** What the typed item is called on the list, when it's there already. */
  const typingListed = useMemo(
    () => linesForName(name, items, lines, options).map((line) => line.name),
    [items, lines, name, options],
  );

  // Every change is on screen at once, and put back if it couldn't be saved (PIN-199).
  const sayFailed = useCallback(
    (err: unknown, title: string) => toastSaveFailed(err, t, t(title), translateAppError(err, t)),
    [t],
  );

  const handleAddFromRecipes = useCallback(
    async (selectedIds: string[]) => {
      const selected = recipes.filter((recipe) => selectedIds.includes(recipe.id));
      const payload = selected.map((recipe) => ({
        id: recipe.id,
        ingredients: splitAtHome(recipe.ingredients ?? [], homeNames).kept.map((ing) => {
          const converted = pickIngredientAmount(ing, measurementSystem, units);
          return {
            name: ing.name,
            quantity: converted.quantity,
            unit: converted.unit,
          };
        }),
      }));
      const skipped = selected.flatMap((recipe) =>
        splitAtHome(recipe.ingredients ?? [], homeNames).skipped,
      );

      const result = await addFromRecipes(payload, options);
      const pantryNote =
        skipped.length === 0
          ? ''
          : skipped.length === 1
            ? `\n\n${t('list.pantrySkippedNamed', { name: skipped[0].name })}`
            : `\n\n${t('list.pantrySkipped', { count: skipped.length })}`;
      Alert.alert(
        t('list.fromRecipesSuccessTitle'),
        `${t('list.fromRecipesSuccessBody', {
          count: selected.length,
          added: result.addedCount,
          merged: result.mergedCount,
        })}${pantryNote}`,
      );
    },
    [addFromRecipes, homeNames, measurementSystem, options, recipes, t, units],
  );

  const handleAdd = useCallback(() => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert(t('list.nameRequired'), t('list.enterItem'));
      return;
    }

    let quantity: number | null = null;
    const qtyTrimmed = quantityText.trim();
    if (qtyTrimmed) {
      const parsed = Number(qtyTrimmed);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert(t('list.invalidAmount'), t('list.positiveQuantity'));
        return;
      }
      quantity = parsed;
    }

    const { added, joined, separate, saved } = addManual(trimmedName, quantity, unit.trim() || null, options);
    setName('');
    setQuantityText('');
    setUnit('');
    const offer =
      joined.length > 0
        ? {
            message: t('list.joinedNamed', { name: joined[0].name }),
            separate: () => void keepSeparate(added, joined[0].rest).catch((err) => sayFailed(err, 'list.updateFailed')),
          }
        : separate.length > 0
          ? { message: t('list.alreadyListed', { name: separate[0] }) }
          : null;
    setNotice(offer);

    saved.catch((err) => {
      // Back in the fields, unless another item is being typed there.
      if (!typedName.current.trim()) {
        setName(name);
        setQuantityText(quantityText);
        setUnit(unit);
      }
      setNotice((current) => (current === offer ? null : current));
      sayFailed(err, 'list.addFailed');
    });
  }, [addManual, keepSeparate, name, options, quantityText, sayFailed, t, unit]);

  const atHome = useMemo(() => makeAtHome(homeNames), [homeNames]);

  const handleToggle = useCallback(
    (line: ShoppingLine) => {
      toggleChecked(idsOf(line)).catch((err) => {
        // Not bought after all.
        setNotice((current) => (current?.bought?.id === line.id ? null : current));
        sayFailed(err, 'list.updateFailed');
      });
      // Bought it: offer to add it to the pantry, unless it's there already.
      if (user && !line.checked && !atHome(line.name)) {
        setNotice({ message: t('pantry.bought.prompt', { name: line.name }), bought: line });
      } else if (notice?.bought?.id === line.id) {
        setNotice(null);
      }
    },
    [atHome, notice, sayFailed, t, toggleChecked, user],
  );

  const addToPantry = pantry.add;
  const handleAddBought = useCallback(
    (line: ShoppingLine) => {
      if (!user) return;
      const { aisle } = line;
      const message = t('pantry.bought.added', { name: line.name });
      setNotice({ message });
      addToPantry([{ name: line.name, place: placeForAisle(aisle), aisle, source: 'shopping_list' }]).catch((err) => {
        // The offer again, unless the notice is about something else by now.
        setNotice((current) =>
          current?.message === message ? { message: t('pantry.bought.prompt', { name: line.name }), bought: line } : current,
        );
        toastSaveFailed(err, t, t('pantry.saveFailed'));
      });
    },
    [addToPantry, t, user],
  );

  /** Takes a line off the list, with Undo, which also works before the server has answered. */
  const takeOff = useCallback(
    (line: ShoppingLine, message: string, alsoUndo?: () => void) => {
      let undone = false;
      const undo = () => {
        undone = true;
        alsoUndo?.();
        restoreItems(line.items).catch((err) => sayFailed(err, 'list.updateFailed'));
      };
      // A failed one is put back by the store.
      const failure = removeItems(idsOf(line)).then(
        () => null,
        (err: unknown) => ({ err }),
      );
      // A toast is gone before a screen reader gets to its button, so there the offer stays above the list instead.
      void AccessibilityInfo.isScreenReaderEnabled()
        .catch(() => false)
        .then((reading) => {
          if (reading) setNotice({ message, undo });
          else showToast(message, 'success', { action: { label: t('web.list.undo'), onPress: undo } });
          return failure;
        })
        .then((failed) => {
          if (!failed) return;
          setNotice((current) => (current?.undo === undo ? null : current));
          // Nothing to say if back on the list is what was asked for.
          if (!undone) sayFailed(failed.err, 'list.removeFailed');
        });
    },
    [removeItems, restoreItems, sayFailed, t],
  );

  const handleRemove = useCallback(
    (line: ShoppingLine) => takeOff(line, t('web.list.removed', { name: line.name })),
    [t, takeOff],
  );

  const handleKeepAtHome = useCallback(
    (line: ShoppingLine) => {
      // Also under the names the recipes use, so the next one is skipped whatever its language.
      const kept = namesToKeep(line).filter((one) => !stapleSaved(one));
      for (const one of kept) keepStaple(one);
      takeOff(line, t('list.pantrySaved', { name: line.name }), () => kept.forEach((one) => dropStaple(one)));
    },
    [dropStaple, keepStaple, stapleSaved, t, takeOff],
  );

  const openEdit = useCallback((line: ShoppingLine) => {
    const fields = editFields(line);
    setEditingItem(line);
    setEditName(fields.name);
    setEditQuantity(fields.quantity != null ? String(fields.quantity) : '');
    setEditUnit(fields.unit ?? '');
  }, []);

  const handleSaveEdit = useCallback(() => {
    if (!editingItem) return;
    const trimmed = editName.trim();
    if (!trimmed) {
      Alert.alert(t('list.nameRequired'), t('list.enterItemName'));
      return;
    }

    let quantity: number | null = null;
    const raw = editQuantity.trim();
    if (raw) {
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert(t('list.invalidAmount'), t('list.positiveQuantity'));
        return;
      }
      quantity = parsed;
    }

    editGone.run(() => {
      updateLine(editingItem, editPatch(editingItem, { name: trimmed, quantity, unit: editUnit })).catch((err) =>
        sayFailed(err, 'list.updateFailed'),
      );
    });
    setEditingItem(null);
  }, [editGone, editName, editQuantity, editUnit, editingItem, sayFailed, t, updateLine]);

  /** Asks first: these become one line. */
  const askToCombine = useCallback(
    (line: ShoppingLine) => {
      const together = withAlike(line, lines);
      Alert.alert(t('list.duplicateTitle'), t('list.combineBody', { names: listText(together.map((one) => one.name), appLanguage) }), [
        { text: t('list.keepSeparate'), style: 'cancel' },
        {
          text: t('list.combine'),
          onPress: () => {
            setNotice(null);
            combine(together.flatMap(idsOf)).catch((err) => sayFailed(err, 'list.combineFailed'));
          },
        },
      ]);
    },
    [appLanguage, combine, lines, sayFailed, t],
  );

  /** What the row's "more" button offers. The menu closes before it runs one (an iOS stall, PIN-207). */
  const menuItems = useMemo((): RecipeMenuItem[] => {
    if (!menuItem) return [];
    const line = menuItem;
    return [
      ...(line.checked
        ? []
        : [
            {
              key: 'keep',
              icon: 'home-outline' as const,
              label: t('list.keepThis'),
              hint: t('list.keepThisHint'),
              trackId: 'shopping_list.item.keep_in_pantry',
              onPress: () => handleKeepAtHome(line),
            },
          ]),
      { key: 'edit', icon: 'pencil-outline', label: t('common.edit'), trackId: 'shopping_list.item.edit', onPress: () => openEdit(line) },
      ...(isRenamed(line) || line.items.length > 1
        ? [
            {
              key: 'originals',
              icon: 'reader-outline' as const,
              label: originsText(line, t) ?? t('list.seeOriginal'),
              trackId: 'shopping_list.item.originals',
              onPress: () => openOriginals(line),
            },
          ]
        : []),
      ...(line.alike.length > 0
        ? [
            {
              key: 'combine',
              icon: 'git-merge-outline' as const,
              label: t('list.combineOneLine'),
              trackId: 'shopping_list.item.combine',
              onPress: () => askToCombine(line),
            },
          ]
        : []),
      {
        key: 'remove',
        icon: 'trash-outline',
        label: t('common.remove'),
        danger: true,
        groupStart: true,
        trackId: 'shopping_list.item.remove',
        onPress: () => handleRemove(line),
      },
    ];
  }, [askToCombine, handleKeepAtHome, handleRemove, menuItem, openEdit, openOriginals, t]);

  const handleClearChecked = useCallback(() => {
    if (checkedCount === 0) return;
    setConfirmAction({
      title: t('list.clearCheckedTitle'),
      message: t('list.clearCheckedBody', { count: checkedCount }),
      label: t('list.clearChecked'),
      run: () => void clearChecked().catch((err) => sayFailed(err, 'list.clearFailed')),
    });
  }, [checkedCount, clearChecked, sayFailed, t]);

  const handleDeleteAll = useCallback(() => {
    if (lines.length === 0) return;
    setConfirmAction({
      title: t('list.deleteAllTitle'),
      message: t('list.deleteAllBody', {
        count: lines.length,
      }),
      label: t('list.deleteAll'),
      run: () => void clearAll().catch((err) => sayFailed(err, 'list.deleteFailed')),
    });
  }, [clearAll, lines.length, sayFailed, t]);

  const renderItemRow = useCallback(
    (line: ShoppingLine) => (
      <ShoppingItemRow
        line={line}
        amount={amountText(line.amounts, appLanguage)}
        addedBy={memberWhoAddedAll(household, line.items)}
        onToggle={() => handleToggle(line)}
        onMore={() => openMenu(line)}
        onCombine={() => askToCombine(line)}
        onOriginals={() => openOriginals(line)}
      />
    ),
    [appLanguage, askToCombine, handleToggle, household, openMenu, openOriginals],
  );

  const renderGroup = useCallback(
    ({ item: group }: { item: ListGroup }) => (
      <Tile
        // The checked group is an outline with no fill, so what is left to buy stands out.
        style={[
          { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 6 },
          group.checked ? { backgroundColor: 'transparent' } : null,
        ]}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            minHeight: 44,
            paddingStart: 8,
          }}
        >
          <View
            accessible
            accessibilityRole="header"
            accessibilityLabel={`${group.title}, ${t('a11y.itemCount', { count: group.lines.length })}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 }}
          >
            <TileLabel numberOfLines={1} style={{ flexShrink: 1 }}>
              {group.title}
            </TileLabel>
            <TileBadge>{String(group.lines.length)}</TileBadge>
          </View>
          {group.checked ? (
            <Button
              trackId="shopping_list.clear_checked"
              variant="ghost"
              size="sm"
              icon="close-circle-outline"
              onPress={handleClearChecked}
            >
              {t('list.clearChecked')}
            </Button>
          ) : null}
        </View>
        {group.lines.map((line, index) => (
          <View key={line.id}>
            {index > 0 ? (
              <View
                accessible={false}
                importantForAccessibility="no"
                style={{ height: HAIRLINE, backgroundColor: colors.border, marginStart: 44, marginEnd: 8 }}
              />
            ) : null}
            {renderItemRow(line)}
          </View>
        ))}
      </Tile>
    ),
    [colors.border, handleClearChecked, renderItemRow, t],
  );

  const widthStyle = isMediumUp
    ? ({ maxWidth: FormContentWidth, width: '100%', alignSelf: 'center' } as const)
    : null;

  if (loading && items.length === 0) {
    return (
      <Screen tabScreen>
        <View style={[{ flex: 1, overflow: 'hidden', paddingHorizontal: 20 }, widthStyle]}>
          <TopBar />
          <PageHeader title={t('list.title')} subtitle={t('list.subtitle')} style={{ marginTop: 8 }} />
          <ShoppingListSkeleton />
        </View>
      </Screen>
    );
  }

  if (error && items.length === 0) {
    return (
      <Screen tabScreen>
        <View style={[{ flex: 1, paddingHorizontal: 20 }, widthStyle]}>
          <TopBar />
          <PageHeader title={t('list.title')} style={{ marginTop: 8 }} />
          <ErrorState
            trackId="shopping_list.load_error"
            title={t('list.loadFailedTitle')}
            body={t('list.loadFailedBody')}
            onRetry={() => void refresh()}
          />
        </View>
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: 12, marginBottom: 16 }}>
      <View>
        <TopBar />
        <PageHeader
          title={t('list.title')}
          subtitle={
            items.length > 0
              ? t('list.progress', { left: lines.length - checkedCount, checked: checkedCount })
              : t('list.subtitle')
          }
          style={{ marginTop: 8, paddingBottom: 8 }}
          actions={
            items.length > 0 ? (
              <IconButton
                variant="tile"
                icon="trash-outline"
                label={t('list.clearList')}
                trackId="shopping_list.clear_all"
                onPress={handleDeleteAll}
              />
            ) : null
          }
        />
      </View>

      {user ? <HouseholdStrip /> : null}

      {/* On an empty list it is the main button of the tile below. */}
      {items.length > 0 ? (
        <Button
          trackId="shopping_list.from_recipes"
          variant="secondary"
          icon="restaurant-outline"
          fullWidth
          accessibilityLabel={t('list.fromRecipes')}
          onPress={() => setFromRecipesOpen(true)}
        >
          {t('list.fromRecipes')}
        </Button>
      ) : null}

      {/* Always ready to type into: the name, then an amount and unit if you like. */}
      <Tile padding={12} style={{ gap: 8 }}>
        <FieldInput
          placeholder={t('list.addItemToggle')}
          accessibilityLabel={t('list.itemName')}
          value={name}
          onChangeText={setName}
          maxLength={120}
          returnKeyType="done"
          onSubmitEditing={() => {
            logTap('shopping_list.add.name_submit_key');
            handleAdd();
          }}
          leading={<Ionicons name="add" size={20} color={colors.textSecondary} />}
        />
        {typingListed.length > 0 ? (
          <Text
            variant="caption"
            weight="medium"
            color={colors.warning}
            accessibilityLiveRegion="polite"
            style={{ paddingHorizontal: 4 }}
          >
            {t('list.typingDuplicate', { names: listText(typingListed, appLanguage) })}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <FieldInput
            containerStyle={{ width: 84 }}
            placeholder={t('list.quantityShort')}
            accessibilityLabel={t('a11y.quantity')}
            value={quantityText}
            onChangeText={setQuantityText}
            keyboardType="decimal-pad"
            maxLength={10}
          />
          <FieldInput
            containerStyle={{ flex: 1 }}
            placeholder={t('list.unit')}
            accessibilityLabel={t('list.unitOptional')}
            value={unit}
            onChangeText={setUnit}
            maxLength={30}
            returnKeyType="done"
            onSubmitEditing={() => {
              logTap('shopping_list.add.unit_submit_key');
              handleAdd();
            }}
          />
          <Button
            trackId="shopping_list.add.submit"
            icon="add"
            accessibilityLabel={t('list.addItem')}
            onPress={handleAdd}
          >
            {t('list.addItem')}
          </Button>
        </View>
      </Tile>

      {user ? <ShopTogetherPromo /> : null}

      {showRefreshError ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            borderRadius: 16,
            paddingVertical: 4,
            paddingStart: 14,
            paddingEnd: 4,
            backgroundColor: colors.dangerSoft,
          }}
        >
          <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
          <Text variant="caption" tone="danger" style={{ flex: 1 }}>
            {t('list.refreshFailed')}
          </Text>
          <Button trackId="shopping_list.refresh_error.retry" variant="ghost" size="sm" onPress={() => void refresh()}>
            {t('common.retry')}
          </Button>
        </View>
      ) : null}

      {notice ? (
        <View
          accessibilityRole="summary"
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 10,
            borderRadius: 16,
            paddingVertical: 4,
            paddingStart: 14,
            paddingEnd: 0,
            backgroundColor: colors.warningSoft,
          }}
        >
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ paddingTop: 12 }}>
            <Ionicons name="information-circle" size={18} color={colors.warning} />
          </View>
          <View style={{ flex: 1, minWidth: 0, paddingVertical: 10, gap: 4 }}>
            <Text variant="caption">{notice.message}</Text>
            {notice.separate ? (
              <Button
                trackId="shopping_list.notice.keep_separate"
                variant="link"
                onPress={() => {
                  setNotice(null);
                  notice.separate?.();
                }}
              >
                {t('list.keepSeparate')}
              </Button>
            ) : null}
            {notice.undo ? (
              <Button
                trackId="shopping_list.notice.undo"
                variant="link"
                onPress={() => {
                  setNotice(null);
                  notice.undo?.();
                }}
              >
                {t('web.list.undo')}
              </Button>
            ) : null}
            {notice.bought ? (
              <Button
                trackId="shopping_list.notice.add_to_pantry"
                variant="link"
                icon="basket-outline"
                onPress={() => handleAddBought(notice.bought!)}
              >
                {t('pantry.bought.add')}
              </Button>
            ) : null}
          </View>
          <IconButton
            trackId="shopping_list.notice.dismiss"
            icon="close"
            iconSize={18}
            label={t('common.dismiss')}
            onPress={() => setNotice(null)}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen tabScreen>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          style={{ flex: 1 }}
          data={groups}
          keyExtractor={(group) => group.id}
          renderItem={renderGroup}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[{ paddingHorizontal: 20, paddingBottom: 24 }, widthStyle]}
          ItemSeparatorComponent={GroupGap}
          ListHeaderComponent={header}
          ListEmptyComponent={
            <EmptyState
              icon="basket-outline"
              title={t('list.emptyTitle')}
              body={t('web.list.emptyBody')}
              action={
                recipes.length > 0 ? (
                  <Button
                    trackId="shopping_list.empty.from_recipes"
                    icon="restaurant-outline"
                    onPress={() => setFromRecipesOpen(true)}
                  >
                    {t('list.fromRecipesTitle')}
                  </Button>
                ) : (
                  <Button trackId="shopping_list.empty.snap" icon="add" onPress={() => router.push('/add')}>
                    {t('library.snapFirst')}
                  </Button>
                )
              }
              second={
                user && recipes.length > 0 ? (
                  <Button
                    variant="link"
                    trackId="shopping_list.empty.from_plan"
                    onPress={() => router.navigate({ pathname: '/plan', params: { send: '1' } })}
                  >
                    {t('states.fromPlan')}
                  </Button>
                ) : null
              }
            />
          }
        />
      </KeyboardAvoidingView>

      <Modal
        visible={editingItem != null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditingItem(null)}
        onDismiss={editGone.onDismiss}
      >
        <SafeAreaView
          style={{ flex: 1, backgroundColor: colors.background, direction: rtl ? 'rtl' : 'ltr' }}
          accessibilityViewIsModal
          onAccessibilityEscape={() => setEditingItem(null)}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderBottomWidth: HAIRLINE,
                borderColor: colors.border,
              }}
            >
              <Button trackId="shopping_list.edit.cancel" variant="ghost" size="sm" onPress={() => setEditingItem(null)}>
                {t('common.cancel')}
              </Button>
              <Text variant="h3" align="center" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('list.editItem')}
              </Text>
              <Button
                trackId="shopping_list.edit.save"
                size="sm"
                accessibilityLabel={t('common.save')}
                onPress={handleSaveEdit}
              >
                {t('common.save')}
              </Button>
            </View>
            <View style={{ gap: 10, paddingHorizontal: 20, paddingTop: 20 }}>
              <FieldInput
                placeholder={t('library.namePlaceholder')}
                accessibilityLabel={t('list.itemName')}
                value={editName}
                onChangeText={setEditName}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <FieldInput
                  containerStyle={{ width: '35%' }}
                  placeholder={t('list.quantityShort')}
                  accessibilityLabel={t('a11y.quantity')}
                  value={editQuantity}
                  onChangeText={setEditQuantity}
                  keyboardType="decimal-pad"
                />
                <FieldInput
                  containerStyle={{ flex: 1 }}
                  placeholder={t('list.unit')}
                  accessibilityLabel={t('list.unit')}
                  value={editUnit}
                  onChangeText={setEditUnit}
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      <RecipeMoreMenu
        visible={menuOpen}
        title={menuItem?.name ?? ''}
        items={menuItems}
        onClose={() => setMenuOpen(false)}
        trackId="shopping_list.item.more"
      />

      <OriginalsSheet
        visible={originalsOpen}
        line={originals}
        names={names}
        household={household}
        language={appLanguage}
        onClose={() => setOriginalsOpen(false)}
        onKeepSeparate={(line) => void keepSeparate(idsOf(line)).catch((err) => sayFailed(err, 'list.updateFailed'))}
      />

      <SelectRecipesForShoppingListModal
        visible={fromRecipesOpen}
        recipes={recipes}
        collections={collections}
        onClose={() => setFromRecipesOpen(false)}
        onConfirm={handleAddFromRecipes}
      />

      <ConfirmDialog
        trackId="shopping_list.confirm_dialog"
        visible={confirmAction != null}
        title={confirmAction?.title ?? ''}
        message={confirmAction?.message ?? ''}
        confirmLabel={confirmAction?.label ?? t('common.delete')}
        cancelLabel={t('common.cancel')}
        destructive
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          confirmAction?.run();
          setConfirmAction(null);
        }}
      />
    </Screen>
  );
}

function GroupGap() {
  return <View style={{ height: 14 }} />;
}
