import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';

import { RecipeImage } from '@/components/RecipeImage';
import { SheetModal } from '@/components/SheetModal';
import { IconButton } from '@/components/ui/IconButton';
import { Pressable } from '@/components/ui/Pressable';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { FactTile, Tile } from '@/components/ui/Tile';
import { KitIcon } from '@/components/ui/tokens';
import { useAfterSheetDismiss } from '@/hooks/useAfterSheetDismiss';
import { useThemePreference } from '@/hooks/useThemePreference';
import {
  bestWeekText,
  cookMonthText,
  monthDishes,
  monthName,
  type CookMonthCard as Card,
  type Month,
  type MonthDish,
} from '@shared/lib/cookMonth';
import { formatCookedDate } from '@shared/lib/formatCookedDate';
import { recipeCover } from '@shared/lib/recipeCover';
import { fetchMonthCooks, type MonthRecipe } from '@shared/lib/supabase/cookHistory';
import type { Recipe } from '@shared/types/recipe';

type CookMonthCardProps = {
  card: Card | null;
  /** The Library's recipes: a loaded one has the title in the reader's language. */
  recipes: Recipe[];
  /** False hides the card (a search is on) but leaves an open sheet alone. */
  visible: boolean;
  onSeeRecap: (month: Month) => void;
};

/**
 * "This month: 8 meals cooked" in the Library (PIN-194), and early in a new month the last one's numbers instead, until
 * they are opened or closed (useCookMonth). Opens the month: its dishes and best week.
 */
export function CookMonthCard({ card, recipes, visible, onSeeRecap }: CookMonthCardProps) {
  const { t, i18n } = useTranslation();
  const { colors } = useThemePreference();
  const sheetGone = useAfterSheetDismiss();
  const [open, setOpen] = useState(false);
  // What the sheet shows. Kept while it closes, and while the card behind it moves on from the recap.
  const [opened, setOpened] = useState<Card | null>(null);
  const text = card && cookMonthText(card, t, i18n.language);
  const recap = card?.kind === 'recap';

  const close = useCallback(() => {
    if (opened?.kind === 'recap') sheetGone.run(() => onSeeRecap(opened.month));
    setOpen(false);
  }, [onSeeRecap, opened, sheetGone]);

  return (
    <>
      {visible && card && text ? (
        <View>
          <Tile
            size="md"
            testID="cook-month"
            trackId={recap ? 'library.cook_month.open_recap' : 'library.cook_month.open'}
            accessibilityLabel={`${text.title}, ${text.line}`}
            onPress={() => {
              setOpened(card);
              setOpen(true);
            }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, paddingEnd: recap ? 60 : 16 }}
          >
            <View style={{ width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
              <KitIcon icon="calendar-outline" size={22} color={colors.primaryText} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text variant="body" weight="bold">
                {text.title}
              </Text>
              <Text variant="caption" tone="muted">
                {text.line}
              </Text>
            </View>
            {recap ? null : <KitIcon icon="chevron-forward" size={18} color={colors.textSecondary} />}
          </Tile>
          {recap ? (
            // Beside the tile, not in it, so a screen reader finds both buttons.
            <View style={{ position: 'absolute', end: 8, top: 0, bottom: 0, justifyContent: 'center' }}>
              <IconButton
                icon="close"
                iconSize={20}
                label={t('cookMonth.hide')}
                trackId="library.cook_month.dismiss_recap"
                onPress={() => onSeeRecap(card.month)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
      <SheetModal
        trackId="cook_month.sheet"
        visible={open}
        onClose={close}
        onDismiss={sheetGone.onDismiss}
        title={!opened ? '' : opened.kind === 'now' ? t('cookMonth.sheetNow') : monthName(opened.month, i18n.language)}
      >
        {opened ? (
          <MonthDetails
            card={opened}
            recipes={recipes}
            onOpenRecipe={(id) => {
              // iOS can't change the screen behind a sheet that is still going away.
              sheetGone.run(() => router.push(`/recipe/${id}`));
              close();
            }}
          />
        ) : null}
      </SheetModal>
    </>
  );
}

function MonthDetails({ card, recipes, onOpenRecipe }: { card: Card; recipes: Recipe[]; onOpenRecipe: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const [dishes, setDishes] = useState<MonthDish<MonthRecipe>[] | null>(null);
  const [failed, setFailed] = useState(false);
  const { month } = card;

  const load = useCallback(
    (isCurrent: () => boolean) => {
      fetchMonthCooks(month)
        .then((cooks) => {
          if (isCurrent()) setDishes(monthDishes(cooks));
        })
        .catch(() => {
          if (isCurrent()) setFailed(true);
        });
    },
    [month],
  );
  useEffect(() => {
    let current = true;
    load(() => current);
    return () => {
      current = false;
    };
  }, [load]);

  const best = bestWeekText(card, t, i18n.language);
  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <FactTile style={{ flex: 1 }} value={card.meals} label={t('cookMonth.mealsLabel')} />
        {card.firstTime > 0 ? <FactTile style={{ flex: 1 }} value={card.firstTime} label={t('cookMonth.firstTimeLabel')} /> : null}
        {card.streak > 0 ? <FactTile style={{ flex: 1 }} value={card.streak} label={t('cookMonth.streakLabel')} /> : null}
      </View>
      {best ? <Text variant="body">{best}</Text> : null}
      {failed ? (
        <ErrorState
          title={t('cookMonth.loadFailed')}
          trackId="cook_month.load_error"
          onRetry={() => {
            setFailed(false);
            load(() => true);
          }}
        />
      ) : dishes == null ? (
        <View accessible accessibilityLabel={t('a11y.loading')} style={{ gap: 12 }}>
          {Array.from({ length: Math.min(card.meals, 5) }, (_, index) => (
            <Skeleton key={index} height={56} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          {dishes.map((dish) => (
            <DishRow
              key={dish.recipe?.id ?? 'deleted'}
              dish={dish}
              loaded={recipes.find((recipe) => recipe.id === dish.recipe?.id)}
              onOpenRecipe={onOpenRecipe}
            />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function DishRow({ dish, loaded, onOpenRecipe }: { dish: MonthDish<MonthRecipe>; loaded?: Recipe; onOpenRecipe: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useThemePreference();
  const recipe = loaded ?? dish.recipe;
  const cover = recipe ? recipeCover(recipe, { preferOwn: true }) : null;
  const photo = dish.photo ?? cover?.url;
  const title = recipe ? (loaded?.display_title ?? recipe.title) : t('cookMonth.deleted');
  const date = formatCookedDate(dish.lastCookedAt, i18n.language);
  const when = dish.times > 1 ? `${t('recipe.cookedTimes', { count: dish.times })} · ${date}` : date;
  const style = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingVertical: 8 };
  const row = (
    <>
      {photo ? (
        <RecipeImage
          uri={photo}
          whole={Boolean(dish.photo) || cover?.own}
          aiGenerated={!dish.photo && cover?.generated}
          borderRadius={14}
          style={{ width: 56, height: 56 }}
        />
      ) : (
        <View style={{ width: 56, height: 56, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.backgroundElement }}>
          <KitIcon icon="restaurant-outline" size={24} color={colors.textSecondary} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text variant="body" weight="semibold" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {when}
        </Text>
      </View>
    </>
  );
  if (!recipe) return <View style={style}>{row}</View>;
  return (
    <Pressable
      trackId="cook_month.recipe"
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${when}`}
      onPress={() => onOpenRecipe(recipe.id)}
      style={style}
    >
      {row}
    </Pressable>
  );
}
