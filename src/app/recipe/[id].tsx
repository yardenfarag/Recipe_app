import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { RecipeTranslatingScreen } from '@/components/recipe/RecipeTranslatingScreen';
import { SavedFlight } from '@/components/recipe/SnapReveal';
import { usePlanGap } from '@/hooks/usePlanGap';
import { RecipeView } from '@/components/RecipeView';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Text } from '@/components/ui/Text';
import { Tile } from '@/components/ui/Tile';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { useAuth } from '@/hooks/useAuth';
import { useCookPhoto } from '@/hooks/useCookPhoto';
import { useLocalizedRecipe } from '@/hooks/useLocalizedRecipe';
import { useRecipeRecalc } from '@/hooks/useRecipeRecalc';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { announce } from '@/lib/a11y';
import { backfillRecipeThumbnails } from '@/lib/backfillRecipeThumbnails';
import { goBackOrHome } from '@/lib/goBackOrHome';
import { haptics } from '@/lib/haptics';
import { openRecipeEditor } from '@/lib/openRecipeEditor';
import { offerRemindersOnce } from '@/lib/pushPrompt';
import { getGuestRecipeById, setGuestRecipeCooked, updateGuestRecipeContent } from '@/lib/guestRecipes';
import { cookCountAfter } from '@shared/lib/cooks';
import { recipeContentEquals } from '@shared/lib/recipeContentEquals';
import { toggleRecipeFavorite } from '@/lib/recipeFavorites';
import type { CookPhotoFields } from '@shared/lib/supabase/cookPhotos';
import { deleteRecipe, fetchRecipeById, setRecipeCooked, updateRecipeContent } from '@shared/lib/supabase/recipes';
import { showToast } from '@shared/lib/toast';
import { translateAppError } from '@shared/lib/translateAppError';
import type { RepairedRecipePayload } from '@/lib/supabase/repairRecipe';
import { Recipe } from '@shared/types/recipe';

export default function RecipeDetailScreen() {
  const { t } = useTranslation();
  const { id, justSaved, cook, video } = useLocalSearchParams<{
    id: string;
    justSaved?: string;
    cook?: string;
    video?: string;
  }>();
  const navigation = useNavigation();
  /** Snap saved it for them (no Save tap): say so once, with a way to take it back. */
  const [autoSavedNotice, setAutoSavedNotice] = useState(justSaved === '1');
  /**
   * The Snap reveal (PIN-192), first open only: the recipe builds itself, a small card drops toward the Library tab
   * with the saved haptic, then the "Saved · Remove" strip.
   */
  const [savedMoment, setSavedMoment] = useState<'reveal' | 'flight' | 'landed'>(
    justSaved === '1' ? 'reveal' : 'landed',
  );
  const handleRevealed = useCallback(() => setSavedMoment((phase) => (phase === 'reveal' ? 'flight' : phase)), []);
  const handleLanded = useCallback(() => {
    haptics.saved();
    setSavedMoment('landed');
  }, []);
  const { rtl } = useRtl();
  /**
   * The Library's "Tonight's pick" sends ?cook=1 (Start cooking) or ?video=1 (play): open it once the recipe shows,
   * then forget it, so coming back to the page or closing cook mode doesn't open it again.
   */
  const [autoStart, setAutoStart] = useState<'cook' | 'video' | null>(
    cook === '1' ? 'cook' : video === '1' ? 'video' : null,
  );
  const forgetAutoStart = useCallback(() => setAutoStart(null), []);
  const [removing, setRemoving] = useState(false);
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { colors } = useThemePreference();
  const recipeRef = useRef<Recipe | null>(null);
  // A new Snap fills a gap in this week's plan (PIN-195): "Add to Thursday · Dinner" under the Saved strip.
  const planGap = usePlanGap(recipe, justSaved === '1' && savedMoment === 'landed');
  const persistQueue = useRef(Promise.resolve());
  const { user } = useAuth();

  // ADR 018: fields a hand edit is recalculating show "Updating…" until the new values land.
  const updatingFields = useRecipeRecalc(recipe, (next) => {
    setRecipe(next);
    recipeRef.current = next;
  });

  const {
    displayContent,
    activeLanguage,
    translating,
    waitingForTranslation,
    translationError,
    showManualTranslation,
    persistTranslation,
    loadCached,
  } = useLocalizedRecipe(recipe ?? null, recipe?.id);

  useEffect(() => {
    const title = displayContent?.title ?? recipe?.title;
    if (title) {
      navigation.setOptions({ title });
    }
  }, [navigation, displayContent?.title, recipe?.title]);

  const lastTranslationError = useRef<string | null>(null);
  useEffect(() => {
    if (translationError && translationError !== lastTranslationError.current) {
      lastTranslationError.current = translationError;
      Alert.alert(t('recipe.translateFailedTitle'), translationError);
    }
    if (!translationError) lastTranslationError.current = null;
  }, [translationError, t]);

  useEffect(() => {
    if (loadError) announce(`${t('recipe.loadFailedTitle')}. ${loadError}`);
  }, [loadError, t]);

  // A Snap was just saved for them: now there is something to cook, so offer the cooking reminders (once).
  const userId = user?.id;
  const offeredReminders = useRef(false);
  useEffect(() => {
    if (justSaved !== '1' || !userId || !recipe || offeredReminders.current) return;
    offeredReminders.current = true;
    void offerRemindersOnce(userId, t);
  }, [justSaved, userId, recipe, t]);

  const loadRecipe = useCallback(async () => {
    setLoadError(null);

    if (!id) {
      setRecipe(null);
      recipeRef.current = null;
      return;
    }

    try {
      const found = id.startsWith('guest-')
        ? await getGuestRecipeById(id)
        : await fetchRecipeById(id);
      const backfilled = found ? (await backfillRecipeThumbnails([found]))[0] : null;
      setRecipe(backfilled);
      recipeRef.current = backfilled;
    } catch (err) {
      setRecipe(null);
      recipeRef.current = null;
      setLoadError(err instanceof Error ? err.message : t('recipe.loadFailed'));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      setRecipe(undefined);
      void loadRecipe();
    }, [loadRecipe]),
  );

  async function handleToggleFavorite() {
    if (!recipe) return;
    const previous = recipe.is_favorite === true;
    const next = !previous;
    const updated = { ...recipe, is_favorite: next };
    setRecipe(updated);
    recipeRef.current = updated;
    try {
      await toggleRecipeFavorite(recipe, next);
    } catch (err) {
      const rolled = { ...recipe, is_favorite: previous };
      setRecipe(rolled);
      recipeRef.current = rolled;
      Alert.alert(
        t('recipe.favoriteFailedTitle'),
        err instanceof Error ? err.message : t('common.tryAgain'),
      );
    }
  }

  const handleContentChange = useCallback(
    (content: {
      title: string;
      servings: number;
      ingredients: Recipe['ingredients'];
      instructions: Recipe['instructions'];
      calories?: number;
      nutrition?: Recipe['nutrition'];
      kitchen_adapted_summary?: string | null;
      kitchen_original?: Recipe['kitchen_original'] | null;
      /** Only present when a remix or revert changes them (ADR 017). */
      appliances?: Recipe['appliances'];
      /** Only present when the text is in another language than the recipe's so far (PIN-187). */
      source_language?: string;
    }) => {
      const current = recipeRef.current;
      if (!current || !id) return;
      const kitchenTouched = content.kitchen_adapted_summary !== undefined;
      const languageChanged =
        content.source_language !== undefined && content.source_language !== current.source_language;
      if (recipeContentEquals(current, content) && !kitchenTouched && !languageChanged) return;

      const { kitchen_adapted_summary: kitchenSummary, kitchen_original: kitchenOriginal, ...rest } =
        content;
      const optimistic: Recipe = { ...current, ...rest };
      if (kitchenSummary === null) {
        delete optimistic.kitchen_adapted_summary;
        delete optimistic.kitchen_original;
      } else if (kitchenSummary !== undefined) {
        optimistic.kitchen_adapted_summary = kitchenSummary;
        if (kitchenOriginal) optimistic.kitchen_original = kitchenOriginal;
      } else if (kitchenOriginal) {
        // A swap on a translation writes the kept original's language in (PIN-188).
        optimistic.kitchen_original = kitchenOriginal;
      }
      setRecipe(optimistic);
      recipeRef.current = optimistic;

      persistQueue.current = persistQueue.current
        .then(async () => {
          const saved = id.startsWith('guest-')
            ? await updateGuestRecipeContent(id, content)
            : await updateRecipeContent(id, content);
          if (saved) {
            setRecipe(saved);
            recipeRef.current = saved;
          }
        })
        .catch((err) => {
          Alert.alert(
            t('recipe.saveFailedTitle'),
            err instanceof Error ? err.message : t('recipe.saveFailedBody'),
          );
        });
    },
    [id, t],
  );

  const handleCookedChange = useCallback(
    (cooked: { last_cooked_at: string; cook_note: string }) => {
      const current = recipeRef.current;
      if (!current || !id) return;
      const optimistic = {
        ...current,
        cook_count: cookCountAfter(current, cooked.last_cooked_at),
        last_cooked_at: cooked.last_cooked_at,
        cook_note: cooked.cook_note || undefined,
      };
      setRecipe(optimistic);
      recipeRef.current = optimistic;

      persistQueue.current = persistQueue.current
        .then(async () => {
          const saved = id.startsWith('guest-')
            ? await setGuestRecipeCooked(id, cooked)
            : await setRecipeCooked(id, cooked);
          if (saved) {
            setRecipe(saved);
            recipeRef.current = saved;
          }
        })
        .catch((err) => {
          Alert.alert(
            t('recipe.cookedSaveFailed'),
            err instanceof Error ? err.message : t('common.tryAgain'),
          );
        });
    },
    [id, t],
  );

  const patchCookPhoto = useCallback((recipeId: string, change: Partial<CookPhotoFields>) => {
    const current = recipeRef.current;
    if (!current || current.id !== recipeId) return;
    const next = { ...current, ...change };
    setRecipe(next);
    recipeRef.current = next;
  }, []);
  const cookPhoto = useCookPhoto(recipe, persistQueue, patchCookPhoto);

  const handleRepairApplied = useCallback(
    (repaired: RepairedRecipePayload) => {
      const current = recipeRef.current;
      if (!current || !id) return;
      const optimistic = {
        ...current,
        ...repaired,
        calories: repaired.calories ?? undefined,
        nutrition: repaired.nutrition ?? null,
        estimated_time_minutes: repaired.estimated_time_minutes ?? undefined,
        cost_estimate: repaired.cost_estimate ?? undefined,
        effort_level: repaired.effort_level ?? undefined,
      };
      setRecipe(optimistic);
      recipeRef.current = optimistic;

      persistQueue.current = persistQueue.current
        .then(async () => {
          const persistable = {
            title: repaired.title,
            servings: repaired.servings,
            ingredients: repaired.ingredients,
            instructions: repaired.instructions,
            calories: repaired.calories,
            nutrition: repaired.nutrition ?? null,
            extraction_status: repaired.extraction_status,
            missing_fields: repaired.missing_fields,
            estimated_time_minutes: repaired.estimated_time_minutes,
            cost_estimate: repaired.cost_estimate,
            effort_level: repaired.effort_level,
            tags: repaired.tags,
            appliances: repaired.appliances,
          };
          const saved = id.startsWith('guest-')
            ? await updateGuestRecipeContent(id, persistable)
            : await updateRecipeContent(id, persistable);
          if (saved) {
            setRecipe(saved);
            recipeRef.current = saved;
          }
        })
        .catch((err) => {
          Alert.alert(
            t('recipe.saveFailedTitle'),
            err instanceof Error ? err.message : t('recipe.saveFailedBody'),
          );
        });
    },
    [id, t],
  );

  async function removeAutoSaved() {
    if (!id || removing) return;
    setRemoving(true);
    try {
      await deleteRecipe(id);
      showToast(t('recipe.autoSavedRemoved'), 'info');
      if (router.canGoBack()) router.back();
      else router.replace('/add');
    } catch (err) {
      setRemoving(false);
      Alert.alert(t('recipe.autoSavedRemoveFailed'), translateAppError(err, t));
    }
  }

  // The page has no header (the photo runs to the top), so the states before the recipe bring their own way back.
  const backRow = (
    <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingTop: 8 }}>
      <IconButton
        variant="tile"
        icon="arrow-back"
        label={t('common.back')}
        trackId="recipe.back"
        onPress={() => goBackOrHome('/')}
      />
    </View>
  );

  if (recipe === undefined) {
    return (
      <Screen edges={['top', 'bottom']}>
        {backRow}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.primary} size="large" accessibilityLabel={t('a11y.loadingRecipe')} />
        </View>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen edges={['top', 'bottom']}>
        {backRow}
        <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
          <Tile padding={24} style={{ alignItems: 'center', gap: 8 }}>
            <Text variant="h3" align="center">
              {t('recipe.loadFailedTitle')}
            </Text>
            <Text variant="bodySmall" tone="muted" align="center">
              {loadError}
            </Text>
            <Button
              trackId="recipe.load_retry"
              onPress={() => void loadRecipe()}
              accessibilityLabel={t('common.tryAgainAction')}
              style={{ alignSelf: 'center', marginTop: 8 }}
            >
              {t('common.tryAgain')}
            </Button>
          </Tile>
        </View>
      </Screen>
    );
  }

  if (!recipe) {
    return (
      <Screen edges={['top', 'bottom']}>
        {backRow}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text variant="body" tone="muted" align="center">
            {t('recipe.notFound')}
          </Text>
        </View>
      </Screen>
    );
  }

  if (waitingForTranslation) return <RecipeTranslatingScreen back={backRow} />;

  return (
    <Screen edges={[]}>
      <RecipeView
        immersive
        autoStart={autoStart}
        onAutoStarted={forgetAutoStart}
        reveal={justSaved === '1'}
        onRevealed={handleRevealed}
        topNotice={
          autoSavedNotice && savedMoment === 'landed' ? (
            <View style={{ gap: 8 }}>
              <Animated.View
                entering={justSaved === '1' ? FadeInDown.duration(260) : undefined}
                accessibilityLiveRegion="polite"
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingStart: 16,
                  paddingEnd: 4,
                  paddingVertical: 4,
                  borderRadius: Radii.card,
                  backgroundColor: colors.primarySoft,
                }}
              >
                <KitIcon icon="checkmark-circle" size={18} color={colors.primaryText} />
                <Text variant="bodySmall" weight="semibold" tone="primary" style={{ flex: 1, minWidth: 0 }}>
                  {t('recipe.autoSaved')}
                </Text>
                <Button
                  variant="link"
                  trackId="recipe.auto_saved.remove"
                  busy={removing}
                  onPress={() => void removeAutoSaved()}
                >
                  {t('recipe.autoSavedRemove')}
                </Button>
                <IconButton
                  icon="close"
                  iconSize={18}
                  color={colors.primaryText}
                  label={t('common.close')}
                  trackId="recipe.auto_saved.dismiss"
                  onPress={() => setAutoSavedNotice(false)}
                />
              </Animated.View>
              {planGap.slot ? (
                <Animated.View entering={FadeInDown.duration(260)}>
                  <Button
                    trackId="recipe.plan_gap.add"
                    variant="secondary"
                    icon="calendar-outline"
                    fullWidth
                    busy={planGap.adding}
                    onPress={() => void planGap.add()}
                  >
                    {t('plan.add.addTo', { slot: planGap.slot })}
                  </Button>
                </Animated.View>
              ) : null}
            </View>
          ) : null
        }
        recipe={recipe}
        recipeId={recipe.id}
        isFavorite={recipe.is_favorite === true}
        onToggleFavorite={handleToggleFavorite}
        onContentChange={handleContentChange}
        onCookedChange={handleCookedChange}
        // Photos are kept with the account, so a recipe that is only on this phone has none.
        cookPhoto={user && !recipe.id.startsWith('guest-') ? cookPhoto : null}
        onRepairApplied={handleRepairApplied}
        updatingFields={updatingFields}
        onEdit={() => openRecipeEditor({ signedIn: Boolean(user), recipeId: recipe.id })}
        localizedContent={displayContent}
        localizedLanguage={activeLanguage}
        translating={translating}
        onTranslationPersist={persistTranslation}
        onTranslationShown={showManualTranslation}
        getCachedTranslation={loadCached}
      />
      {savedMoment === 'flight' ? (
        <SavedFlight
          imageUrl={recipe.image_url ?? null}
          title={displayContent?.title ?? recipe.title}
          rtl={rtl}
          onLanded={handleLanded}
        />
      ) : null}
    </Screen>
  );
}
