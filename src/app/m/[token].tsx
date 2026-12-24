import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { EventSkeleton } from '@/components/events/EventMenu';
import { EventPage } from '@/components/events/EventPage';
import { DishPhoto } from '@/components/events/parts';
import { RecipeIngredientList } from '@/components/recipe/RecipeIngredientList';
import { RecipeStepList } from '@/components/recipe/RecipeStepList';
import { Button } from '@/components/ui/Button';
import { Pressable } from '@/components/ui/Pressable';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { KitIcon } from '@/components/ui/tokens';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useMeasurementPreference } from '@/hooks/useMeasurementPreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { useUnitSystemPreference } from '@/hooks/useUnitSystemPreference';
import { openOriginal, originalLink } from '@/lib/openOriginal';
import { isRtlAppLanguage } from '@shared/lib/appLanguages';
import { resolveCulinaryLanguage } from '@shared/lib/culinaryUnits';
import { displayedAmountIsPinch, displayIngredientAmount, recipeHasGuessedAmounts } from '@shared/lib/displayIngredientAmount';
import { alsoUsedIn, ingredientHeadings, repeatsInPlainList } from '@shared/lib/ingredientParts';
import { displayStepText } from '@shared/lib/displayStepText';
import { courseName, eventDateText } from '@shared/lib/events/eventView';
import { toPlanDate } from '@shared/lib/mealPlan/week';
import { isRecipeLanguageCode, isRtlRecipeLanguage } from '@shared/lib/recipeLanguages';
import { recipeSource } from '@shared/lib/recipeSource';
import { resolveRecipeSourceLanguage } from '@shared/lib/recipeSourceLanguage';
import { fetchSharedMenu, type SharedMenu } from '@shared/lib/supabase/events';
import { EVENT_COURSES } from '@shared/types/event';

type GuestDish = SharedMenu['dishes'][number];

/**
 * The menu behind a link someone was sent (PIN-223), as the page in the browser shows it: the dishes, and their
 * recipes when the host included them. No account needed, and nothing to save: it's an invitation to dinner.
 */
export default function GuestMenuScreen() {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const token = useLocalSearchParams<{ token: string }>().token?.trim() ?? '';
  const [attempt, setAttempt] = useState(0);
  const request = `${token}|${attempt}`;
  const [read, setRead] = useState<{ request: string; menu: SharedMenu | null; failed: boolean } | null>(null);
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    let cancelled = false;
    (token ? fetchSharedMenu(token) : Promise.resolve(null)).then(
      (menu) => !cancelled && setRead({ request, menu, failed: false }),
      () => !cancelled && setRead({ request, menu: null, failed: true }),
    );
    return () => {
      cancelled = true;
    };
  }, [request, token]);

  if (read?.request !== request) {
    return (
      <EventPage>
        <EventSkeleton />
      </EventPage>
    );
  }
  const { menu, failed } = read;
  if (!menu) {
    const home = (variant: 'primary' | 'link') => (
      <Button variant={variant} trackId="guest_menu.go_home" onPress={() => router.dismissTo('/')}>
        {t('recipe.goToLibrary')}
      </Button>
    );
    return (
      <EventPage>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {failed ? (
            <ErrorState title={t('events.guest.loadFailed')} trackId="guest_menu.load_error" onRetry={() => setAttempt((n) => n + 1)} second={home('link')} />
          ) : (
            <EmptyState icon="restaurant-outline" title={t('events.guest.goneTitle')} body={t('events.guest.goneBody')} action={home('primary')} />
          )}
        </View>
      </EventPage>
    );
  }

  const dishes = menu.dishes.map((dish, index) => ({ dish, index }));
  function toggle(index: number) {
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }
  return (
    <EventPage>
      <View style={{ gap: 28 }}>
        <View style={{ gap: 4 }}>
          <Text variant="h1">{menu.name}</Text>
          <Text variant="body" tone="muted">
            {eventDateText(menu.date, language, toPlanDate(new Date()))}
          </Text>
        </View>
        {EVENT_COURSES.map((course) => {
          const served = dishes.filter(({ dish }) => dish.course === course);
          if (served.length === 0) return null;
          return (
            <View key={course} style={{ gap: 12 }}>
              <Text variant="h2">{courseName(course, t)}</Text>
              {served.map(({ dish, index }) => (
                <Dish key={index} dish={dish} open={open.has(index)} onToggle={() => toggle(index)} />
              ))}
            </View>
          );
        })}
      </View>
    </EventPage>
  );
}

function Dish({ dish, open, onToggle }: { dish: GuestDish; open: boolean; onToggle: () => void }) {
  const { colors } = useThemePreference();
  const line = (
    <>
      <DishPhoto uri={dish.image_url} size={72} />
      <Text variant="body" weight="bold" style={{ flex: 1 }}>
        {dish.title}
      </Text>
    </>
  );
  const row = { flexDirection: 'row', alignItems: 'center', gap: 14 } as const;
  if (!dish.recipe) return <View style={row}>{line}</View>;
  return (
    <View style={{ gap: 14 }}>
      <Pressable
        trackId="guest_menu.recipe"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={dish.title}
        onPress={onToggle}
        style={({ pressed }) => ({ ...row, opacity: pressed ? 0.7 : 1 })}
      >
        {line}
        <KitIcon icon={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textSecondary} />
      </Pressable>
      {open ? <GuestRecipe recipe={dish.recipe} /> : null}
    </View>
  );
}

function GuestRecipe({ recipe }: { recipe: NonNullable<GuestDish['recipe']> }) {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const { system } = useMeasurementPreference();
  const { units } = useUnitSystemPreference();
  const sourceLanguage = resolveRecipeSourceLanguage(recipe);
  const recipeLanguage = isRecipeLanguageCode(sourceLanguage) ? sourceLanguage : null;
  const unitLanguage = resolveCulinaryLanguage(recipeLanguage, language);
  const rtl = isRtlRecipeLanguage(recipeLanguage);
  const direction = rtl ? 'rtl' : 'ltr';
  const rowDirection = rtl === isRtlAppLanguage(language) ? 'row' : 'row-reverse';
  const source = recipeSource(recipe);
  const original = originalLink(source, recipe.original_url);
  const headings = ingredientHeadings(recipe.ingredients);
  const alsoIn = alsoUsedIn(recipe.ingredients);
  const repeats = repeatsInPlainList(recipe.ingredients);
  return (
    <View style={{ gap: 12 }}>
      <Text variant="h3">{t('recipe.ingredients')}</Text>
      <RecipeIngredientList
        rows={recipe.ingredients.map((row, index) => ({
          key: `${row.name}-${index}`,
          name: row.name,
          amount:
            displayIngredientAmount(row, { system, language: unitLanguage, units }) ||
            (repeats[index].repeatOf === null ? t('recipe.amountUnknown') : ''),
          isPinch: displayedAmountIsPinch(row, { system }),
          avoid: null,
          updating: false,
          heading: headings[index],
          alsoIn: alsoIn[index],
          ...repeats[index],
        }))}
        direction={direction}
        rowDirection={rowDirection}
        updatingLabel=""
      />
      {recipeHasGuessedAmounts(recipe.ingredients) ? (
        <Text variant="caption" tone="muted">
          {t('recipe.amountsGuessedHint')}
        </Text>
      ) : null}
      <Text variant="h3">{t('recipe.instructions')}</Text>
      <RecipeStepList
        steps={recipe.instructions.map((step) => ({ ...step, text: displayStepText(step.text, recipe.ingredients, system, unitLanguage, units) }))}
        direction={direction}
        rowDirection={rowDirection}
      />
      {source && original ? (
        <Button variant="link" icon="open-outline" trackId="guest_menu.original" onPress={() => void openOriginal(original, source.platform)}>
          {t('web.recipe.savedFrom', { source: [source.name ?? t('web.library.sourceWebsite'), source.handle].filter(Boolean).join(' · ') })}
        </Button>
      ) : null}
    </View>
  );
}
