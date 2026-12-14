import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { EventMissing, EventPage, EventsFailed } from '@/components/events/EventPage';
import { BottomBar } from '@/components/events/parts';
import { ShoppingListSkeleton } from '@/components/PageSkeletons';
import { Button } from '@/components/ui/Button';
import { Pressable } from '@/components/ui/Pressable';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { Tile, TileLabel } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useEvent } from '@/hooks/useEvents';
import { useHomeNames } from '@/hooks/useHomeNames';
import { useHousehold } from '@/hooks/useHousehold';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useShoppingList } from '@/hooks/useShoppingList';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { captureEventListMade } from '@/lib/analytics';
import { askConfirm } from '@/lib/dialog';
import { haptics } from '@/lib/haptics';
import { resolveCulinaryLanguage } from '@shared/lib/culinaryUnits';
import { dishesToList, listText, shoppingDishes } from '@shared/lib/events/eventView';
import { eventShopping, shoppingAmountText, type ShoppingLine } from '@shared/lib/events/shopping';
import { SHOPPING_AISLE_ORDER } from '@shared/lib/shoppingAisles';
import { fetchCardIngredients } from '@shared/lib/supabase/events';
import { showToast } from '@shared/lib/toast';
import type { Ingredient } from '@shared/types/recipe';

/**
 * Everything to buy for an event (PIN-223): one line per ingredient, at the amounts the guests need, by aisle. What is
 * at home is set apart and unticked, with how much the menu takes, to check there is enough. Dishes already sent to
 * the shopping list are left out, so nothing lands on it twice. When more guests come later, only the difference shows.
 */
export default function EventListScreen() {
  const { t } = useTranslation();
  const { colors } = useThemePreference();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { language } = useLanguagePreference();
  const { system } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const { household } = useHousehold();
  const { addLines } = useShoppingList();
  const { store, event, loading, failed, retry, view, cards, recipes, reading, recipesFailed, retryRecipes } = useEvent(id);
  const home = useHomeNames(true);

  // The Hub recipes' ingredients in the app language.
  const cardIds = view.dishes.flatMap((dish) => (dish.candidate?.source === 'hub' ? [dish.candidate.id] : []));
  const cardKey = `${language}|${[...new Set(cardIds)].sort().join()}`;
  const [translated, setTranslated] = useState<{ key: string; rows: Record<string, Ingredient[]> } | null>(null);
  useEffect(() => {
    if (reading) return;
    let cancelled = false;
    const [inLanguage, ids] = cardKey.split('|');
    void fetchCardIngredients(ids ? ids.split(',') : [], inLanguage).then((rows) => !cancelled && setTranslated({ key: cardKey, rows }));
    return () => {
      cancelled = true;
    };
  }, [cardKey, reading]);

  const [showAll, setShowAll] = useState(false);
  const listed = useMemo(() => new Set(view.dishes.filter((dish) => dish.listedAt).map((dish) => dish.id)), [view.dishes]);
  const ready = !reading && translated?.key === cardKey && (home.names != null || home.failed);
  const { lines, missing, buying } = useMemo(() => {
    if (!ready) return { lines: [], missing: [], buying: [] };
    const all = shoppingDishes(view, { recipes, cards, cardIngredients: translated?.rows ?? {}, language });
    const wanted = dishesToList(view, all.dishes, showAll);
    return { buying: wanted, lines: eventShopping(wanted, { homeNames: home.names ?? [], system, units }), missing: all.missing };
  }, [cards, home.names, language, ready, recipes, showAll, system, translated, units, view]);

  /** Lines the host changed: ticked off what's not needed, or ticked something at home there isn't enough of. */
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const ticked = (line: ShoppingLine) => line.atHome === flipped.has(line.key);
  function toggle(line: ShoppingLine) {
    haptics.tick();
    setFlipped((current) => {
      const next = new Set(current);
      if (!next.delete(line.key)) next.add(line.key);
      return next;
    });
  }
  const chosen = lines.filter(ticked);
  const [saving, setSaving] = useState(false);

  if (failed) return <EventsFailed onRetry={retry} />;
  if (!loading && !event) return <EventMissing />;

  async function add() {
    if (!store) return;
    const again = showAll && listed.size > 0;
    const sure = await askConfirm({
      title: t('events.list.confirmTitle'),
      message: [(household?.members.length ?? 0) > 1 ? t('events.list.confirmShared') : t('events.list.confirmBody'), again ? t('events.list.confirmAgain') : null]
        .filter(Boolean)
        .join(' '),
      confirmLabel: t('events.list.add', { count: chosen.length }),
    });
    if (!sure) return;
    const items = chosen.flatMap((line) => line.items);
    const going = new Set(buying.map((dish) => dish.id));
    const times = Object.fromEntries(view.dishes.flatMap((dish) => (going.has(dish.id) ? [[dish.id, dish.amount.times]] : [])));
    setSaving(true);
    try {
      await addLines(items);
    } catch {
      showToast(t('events.list.failed'), 'error');
      return;
    } finally {
      setSaving(false);
    }
    showToast(t('events.list.done'));
    captureEventListMade({ items: items.length });
    setShowAll(false);
    setFlipped(new Set());
    // At worst the page offers these dishes again.
    store.markListed(id, times).catch(() => undefined);
  }

  const allListed = ready && !showAll && listed.size > 0 && buying.length === 0;
  const text = (line: ShoppingLine) => shoppingAmountText(line, resolveCulinaryLanguage(language, language));
  const toBuy = lines.filter((line) => !line.atHome);
  const atHome = lines.filter((line) => line.atHome);
  const showAllButton = (
    <Button variant="link" trackId="events.list.show_all" onPress={() => setShowAll(true)}>
      {t('events.list.showAll')}
    </Button>
  );

  if (recipesFailed) {
    return (
      <EventPage>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ErrorState title={t('events.list.loadFailed')} trackId="events.list.load_error" onRetry={retryRecipes} />
        </View>
      </EventPage>
    );
  }
  if (!event || !ready) {
    return (
      <EventPage>
        <ShoppingListSkeleton />
      </EventPage>
    );
  }
  if (view.dishes.length === 0 || allListed) {
    return (
      <EventPage>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {allListed ? (
            <EmptyState
              icon="checkmark"
              title={t('events.list.onList')}
              action={
                <Button trackId="events.list.open" onPress={() => router.dismissTo('/list')}>
                  {t('events.list.open')}
                </Button>
              }
              second={showAllButton}
            />
          ) : (
            <EmptyState
              icon="list-outline"
              title={t('events.menu.emptyTitle')}
              body={t('events.menu.emptyBody')}
              action={
                <Button trackId="events.list.to_menu" onPress={() => router.dismissTo(`/events/${id}`)}>
                  {t('common.back')}
                </Button>
              }
            />
          )}
        </View>
      </EventPage>
    );
  }

  return (
    <EventPage
      bar={
        <BottomBar>
          <View style={{ flex: 1 }}>
            <Button size="lg" fullWidth trackId="events.list.add" busy={saving} disabled={chosen.length === 0} onPress={() => void add()}>
              {t('events.list.add', { count: chosen.length })}
            </Button>
          </View>
        </BottomBar>
      }
    >
      <View style={{ gap: 14 }}>
        <Text variant="bodySmall" tone="muted">
          {t('events.list.hint', { people: t('events.people', { count: event.people }) })}
        </Text>
        {!showAll && listed.size > 0 ? (
          <View>
            <Text variant="bodySmall" tone="muted">
              {t('events.list.onlyNew')}
            </Text>
            {showAllButton}
          </View>
        ) : null}
        {missing.length > 0 ? (
          <Text variant="bodySmall" weight="medium" color={colors.warning}>
            {t('events.list.missing', { dishes: listText(missing, language) })}
          </Text>
        ) : null}
        {SHOPPING_AISLE_ORDER.map((aisle) => {
          const rows = toBuy.filter((line) => line.aisle === aisle);
          return rows.length > 0 ? <Group key={aisle} title={t(`list.aisles.${aisle}`)} lines={rows} ticked={ticked} onToggle={toggle} amountText={text} /> : null;
        })}
        {atHome.length > 0 ? (
          <Group title={t('events.list.home')} hint={t('events.list.homeHint')} lines={atHome} ticked={ticked} onToggle={toggle} amountText={text} />
        ) : null}
      </View>
    </EventPage>
  );
}

function Group({
  title,
  hint,
  lines,
  ticked,
  onToggle,
  amountText,
}: {
  title: string;
  hint?: string;
  lines: ShoppingLine[];
  ticked: (line: ShoppingLine) => boolean;
  onToggle: (line: ShoppingLine) => void;
  amountText: (line: ShoppingLine) => string;
}) {
  const { colors } = useThemePreference();
  return (
    <Tile padding={8}>
      <TileLabel accessibilityRole="header" style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 4 }}>
        {title}
      </TileLabel>
      {hint ? (
        <Text variant="caption" tone="muted" style={{ paddingHorizontal: 12, paddingBottom: 4 }}>
          {hint}
        </Text>
      ) : null}
      {lines.map((line) => {
        const on = ticked(line);
        const amount = amountText(line);
        const dishes = line.dishes.join(', ');
        return (
          <Pressable
            key={line.key}
            trackId="events.list.item"
            onPress={() => onToggle(line)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={[line.name, amount, dishes].filter(Boolean).join(', ')}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: 12,
              minHeight: 48,
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 16,
              backgroundColor: pressed ? colors.backgroundElement : 'transparent',
            })}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 8,
                borderWidth: 2,
                alignItems: 'center',
                justifyContent: 'center',
                borderColor: on ? colors.primary : colors.textSecondary,
                backgroundColor: on ? colors.primary : 'transparent',
              }}
            >
              {on ? <KitIcon icon="checkmark" size={15} color={colors.onPrimary} /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="body" weight="medium" tone={on ? 'default' : 'muted'}>
                {line.name}
              </Text>
              <Text variant="caption" tone="muted">
                {dishes}
              </Text>
            </View>
            {amount ? (
              <Text variant="bodySmall" weight="semibold" align="end" style={{ flexShrink: 0, maxWidth: '45%', fontVariant: ['tabular-nums'] }}>
                {amount}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </Tile>
  );
}
