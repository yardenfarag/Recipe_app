import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { OfflineNote } from '@/components/OfflineNote';
import { RecipeSkeleton } from '@/components/PageSkeletons';
import { RecipeTranslatingScreen } from '@/components/recipe/RecipeTranslatingScreen';
import { SavedFlight } from '@/components/recipe/SnapReveal';
import { usePlanGap } from '@/hooks/usePlanGap';
import { RecipeView } from '@/components/RecipeView';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { KitIcon, Radii } from '@/components/ui/tokens';
import { useAuth } from '@/hooks/useAuth';
import { useCookPhoto } from '@/hooks/useCookPhoto';
import { useHubFitted } from '@/hooks/useHubFit';
import { useLocalizedRecipe, type KeptTranslations } from '@/hooks/useLocalizedRecipe';
import { useRecipeRecalc } from '@/hooks/useRecipeRecalc';
import { useRtl } from '@/hooks/useRtl';
import { useThemePreference } from '@/hooks/useThemePreference';
import { backfillRecipeThumbnails } from '@/lib/backfillRecipeThumbnails';
import { alertSaveFailed, toastSaveFailed } from '@/lib/failureText';
import { goBackOrHome } from '@/lib/goBackOrHome';
import { haptics } from '@/lib/haptics';
import { isOffline, useOffline } from '@/lib/network';
import { openRecipeEditor } from '@/lib/openRecipeEditor';
import { offerRemindersOnce } from '@/lib/pushPrompt';
import {
  patchSavedRecipe,
  readRecipe,
  rememberRecipe,
  rememberTranslation,
  savedRecipe,
  savedTranslation,
  showRecipeChange,
} from '@/lib/recipeCache';
import { recipeChangesFor } from '@/lib/recipeChanges';
import { getGuestRecipeById, setGuestRecipeCooked, updateGuestRecipeContent } from '@/lib/guestRecipes';
import { cookCountAfter } from '@shared/lib/cooks';
import { asPosted } from '@shared/lib/hubFit';
import { isOwnVersion, ownVersionAfter, sameWords } from '@shared/lib/ownVersion';
import { piecesAfter } from '@shared/lib/pieces';
import { recipeContentEquals } from '@shared/lib/recipeContentEquals';
import { watchForLateNotes } from '@shared/lib/recipeNotes';
import type { CookPhotoFields } from '@shared/lib/supabase/cookPhotos';
import { clearOwnVersion, setRecipeCooked, updateRecipeContent } from '@shared/lib/supabase/recipes';
import { showToast } from '@shared/lib/toast';
import { isNetworkError } from '@shared/lib/networkError';
import { translateAppError } from '@shared/lib/translateAppError';
import type { RepairedRecipePayload } from '@/lib/supabase/repairRecipe';
import { Recipe } from '@shared/types/recipe';

export default function RecipeDetailScreen() {
  const { t } = useTranslation();
  const { id, justSaved, untranslated, fromShare, cook, video } = useLocalSearchParams<{
    id: string;
    justSaved?: string;
    /** '1': the Snap couldn't translate it during its wait, and said so (PIN-252). */
    untranslated?: string;
    /** '1': saved from a friend's link a moment ago (PIN-238). */
    fromShare?: string;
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
   * A link with ?cook=1 (Start cooking) or ?video=1 (play): open it once the recipe shows,
   * then forget it, so coming back to the page or closing cook mode doesn't open it again.
   */
  const [autoStart, setAutoStart] = useState<'cook' | 'video' | null>(
    cook === '1' ? 'cook' : video === '1' ? 'video' : null,
  );
  const forgetAutoStart = useCallback(() => setAutoStart(null), []);
  const { user } = useAuth();
  const userId = user?.id ?? null;
  /** What is on screen: the phone's saved copy at once, then the server's (PIN-198). Undefined: nothing to show yet. */
  const [recipe, setRecipe] = useState<Recipe | null | undefined>(() => savedRecipe(userId, id) ?? undefined);
  const recipeRef = useRef<Recipe | null>(recipe ?? null);
  /** The recipe as this visit found it. Undoing a remix brings it back here, so it isn't "Your version" any more. */
  const openedRef = useRef<Recipe | null>(null);
  if (recipe && openedRef.current?.id !== recipe.id) openedRef.current = recipe;
  const [loadFailure, setLoadFailure] = useState<'offline' | 'failed' | null>(null);
  const offline = useOffline();
  const { colors } = useThemePreference();
  // A new Snap fills a gap in this week's plan (PIN-195): "Add to Thursday · Dinner" under the Saved strip.
  const planGap = usePlanGap(recipe, justSaved === '1' && savedMoment === 'landed');
  const persistQueue = useRef(Promise.resolve());
  /** Counts changes made here, so a read that started before one doesn't put the old recipe back on screen. */
  const changes = useRef(0);
  /** True while RecipeView takes in a recipe that changed under it. What it reports meanwhile is still the old one. */
  const settling = useRef(false);

  const show = useCallback((next: Recipe | null | undefined) => {
    recipeRef.current = next ?? null;
    setRecipe(next);
  }, []);
  const showFromServer = useCallback(
    (next: Recipe) => {
      const current = recipeRef.current;
      if (JSON.stringify(current) === JSON.stringify(next)) return;
      settling.current = current != null && !recipeContentEquals(current, next);
      show(next);
    },
    [show],
  );
  /** A row the server just saved: on screen and in the saved copy. */
  const showSaved = useCallback(
    (saved: Recipe) => {
      const inCopy = Boolean(userId) && !saved.id.startsWith('guest-');
      if (inCopy) rememberRecipe(userId!, saved);
      // As the copy has it: with a heart or tags that are still being saved.
      show((inCopy && savedRecipe(userId, saved.id)) || saved);
    },
    [show, userId],
  );

  // Saved from the Hub with "Make every recipe mine" on (PIN-233): it may be adapted while this page is open. It comes
  // only when no sheet is over the page (RecipeView holds it), and is in the saved copy by then (hubFitApp.ts).
  const { fits: hubFits, fitting, fitted } = useHubFitted(id, recipe != null && recipe.id === id, (watched) => {
    const adapted = savedRecipe(userId, id);
    if (adapted) {
      changes.current += 1;
      showFromServer(adapted);
    }
    if (watched) showToast(t('madeYours.madeToast'));
  });

  // ADR 018: fields a hand edit is recalculating show "Updating…" until the new values land.
  const updatingFields = useRecipeRecalc(recipe, (next) => {
    showFromServer(next);
    if (userId) rememberRecipe(userId, next);
  });

  const keptTranslations = useMemo<KeptTranslations | undefined>(
    () =>
      userId && id && !id.startsWith('guest-')
        ? {
            read: (shown, language) => savedTranslation(userId, id, shown, language),
            keep: (shown, language, content) => {
              if (recipeRef.current) rememberTranslation(userId, { ...recipeRef.current, ...shown }, language, content);
            },
          }
        : undefined,
    [id, userId],
  );

  const {
    displayContent,
    activeLanguage,
    translating,
    waitingForTranslation,
    translationError,
    showManualTranslation,
    persistTranslation,
    loadCached,
  } = useLocalizedRecipe(recipe ?? null, recipe?.id, keptTranslations, { leftUntranslated: untranslated === '1' });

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

  // A Snap was just saved for them: now there is something to cook, so offer the cooking reminders (once).
  const offeredReminders = useRef(false);
  useEffect(() => {
    if (justSaved !== '1' || !userId || !recipe || offeredReminders.current) return;
    offeredReminders.current = true;
    void offerRemindersOnce(userId, t);
  }, [justSaved, userId, recipe, t]);

  const loadRecipe = useCallback(async () => {
    if (!id) {
      show(null);
      return;
    }
    const before = changes.current;
    try {
      const guest = id.startsWith('guest-') ? await getGuestRecipeById(id) : null;
      const found = id.startsWith('guest-')
        ? guest && (await backfillRecipeThumbnails([guest]))[0]
        : await readRecipe(userId, id);
      setLoadFailure(null);
      // Changed here while it was being read: what is on screen is newer.
      if (changes.current !== before) return;
      if (found) showFromServer(found);
      else show(null);
    } catch (err) {
      // With a copy on screen the cook can go on; the Offline note says the rest.
      setLoadFailure(isOffline() || isNetworkError(err) ? 'offline' : 'failed');
    }
  }, [id, show, showFromServer, userId]);

  // The copy on this phone at once, whenever the page comes to the front, then whatever the server has.
  useFocusEffect(
    useCallback(() => {
      const kept = savedRecipe(userId, id);
      if (kept) showFromServer(kept);
      else if (recipeRef.current?.id !== id) show(undefined);
      void loadRecipe();
    }, [id, loadRecipe, show, showFromServer, userId]),
  );

  // Back online: read what couldn't be read.
  const loadFailed = loadFailure != null;
  useEffect(() => {
    if (!offline && loadFailed) void loadRecipe();
    // Only when the connection comes back, not on each failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offline]);

  function handleToggleFavorite() {
    if (!recipe) return;
    const setHeart = (is_favorite: boolean) => {
      if (recipeRef.current) show({ ...recipeRef.current, is_favorite });
    };
    changes.current += 1;
    setHeart(recipe.is_favorite !== true);
    recipeChangesFor(userId)
      .toggleFavorite(recipe)
      .catch((err) => {
        // As the copy has it again: what the server last took.
        setHeart((savedRecipe(userId, recipe.id) ?? recipe).is_favorite === true);
        toastSaveFailed(err, t, t('recipe.favoriteFailedTitle'), translateAppError(err, t));
      });
  }

  /** "Got it" on the notes about what looks wrong (PIN-231): gone at once, back if it couldn't be saved. */
  function handleDismissNotes() {
    if (!recipe) return;
    const setNotes = (check_notes: Recipe['check_notes']) => {
      if (recipeRef.current?.id === recipe.id) show({ ...recipeRef.current, check_notes });
    };
    changes.current += 1;
    setNotes([]);
    recipeChangesFor(userId)
      .dismissNotes(recipe)
      .catch((err) => {
        setNotes(recipe.check_notes);
        toastSaveFailed(err, t, t('recipe.saveFailedTitle'), translateAppError(err, t));
      });
  }

  // Opened right after its import: the check may finish a moment later (PIN-231).
  const shownId = recipe?.id;
  useEffect(() => {
    const current = recipeRef.current;
    if (!current || !userId || current.id !== shownId) return;
    return watchForLateNotes(current, (check_notes) => {
      if (recipeRef.current?.id !== shownId || recipeRef.current.check_notes) return;
      patchSavedRecipe(userId, current.id, { check_notes });
      show({ ...recipeRef.current, check_notes });
    });
  }, [shownId, show, userId]);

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
      if (recipeContentEquals(current, content) && !kitchenTouched && !languageChanged) {
        settling.current = false;
        return;
      }
      if (settling.current && !kitchenTouched && !languageChanged) return;

      const { kitchen_adapted_summary: kitchenSummary, kitchen_original: kitchenOriginal, ...rest } =
        content;
      const optimistic: Recipe = { ...current, ...rest, pieces: piecesAfter(current, rest) };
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
      const opened = openedRef.current;
      const asOpened = opened != null && !isOwnVersion(opened) && !optimistic.kitchen_adapted_summary && sameWords(opened, optimistic);
      optimistic.own_version = !asOpened && ownVersionAfter(current, optimistic);
      // The notes were about the words before (PIN-231); the database clears them too.
      if (!sameWords(current, optimistic)) optimistic.check_notes = null;
      changes.current += 1;
      show(optimistic);
      // Theirs is the one to keep, over anything Pinch was still adapting.
      const stopped = hubFits?.stop(id);

      persistQueue.current = persistQueue.current
        .then(async () => {
          const underneath = (await stopped) === true;
          const saved = id.startsWith('guest-')
            ? await updateGuestRecipeContent(id, content)
            : await updateRecipeContent(id, underneath ? { ...asPosted(current), ...content } : content);
          // Best effort: a mark left on is only a mark.
          const cleared = saved?.own_version === true && asOpened && !id.startsWith('guest-')
            ? await clearOwnVersion(id).then(() => true, () => false)
            : false;
          if (saved) showSaved(cleared ? { ...saved, own_version: false } : saved);
        })
        .catch((err) => {
          // A note that couldn't be put into the recipe (PIN-237): the recipe as it was, unless it changed again since.
          // Left on screen, the note would say the recipe already does it.
          if (kitchenOriginal?.from_note && !current.kitchen_original?.from_note && recipeRef.current?.kitchen_original === optimistic.kitchen_original) {
            showFromServer({ ...current, cook_note: recipeRef.current?.cook_note });
            toastSaveFailed(err, t, t('recipe.saveFailedTitle'), t('common.tryAgain'));
            return;
          }
          alertSaveFailed(err, t, t('recipe.saveFailedTitle'), t('common.tryAgain'));
        });
    },
    [hubFits, id, show, showFromServer, showSaved, t],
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
      changes.current += 1;
      const change = changes.current;
      show(optimistic);
      // The Library behind this page shows it at once too.
      const { cook_count, last_cooked_at, cook_note } = optimistic;
      const inCopy = userId ? showRecipeChange(userId, id, { cook_count, last_cooked_at, cook_note }) : null;

      persistQueue.current = persistQueue.current
        .then(async () => {
          const saved = id.startsWith('guest-')
            ? await setGuestRecipeCooked(id, cooked)
            : await setRecipeCooked(id, cooked);
          inCopy?.saved();
          if (!saved) return;
          if (changes.current === change || !recipeRef.current) showSaved(saved);
          // The recipe changed while this was being saved (the note was put into it): only the cook is news.
          else show({ ...recipeRef.current, cook_count: saved.cook_count, last_cooked_at: saved.last_cooked_at, cook_note: saved.cook_note });
        })
        .catch((err) => {
          inCopy?.saved();
          // Not cooked after all, unless they said it again since.
          const before = {
            cook_count: current.cook_count,
            last_cooked_at: current.last_cooked_at,
            cook_note: current.cook_note,
          };
          if (recipeRef.current?.last_cooked_at === cooked.last_cooked_at) {
            show({ ...recipeRef.current, ...before });
            if (userId) patchSavedRecipe(userId, id, before);
          }
          const title = t('recipe.cookedSaveFailed');
          // The first time, the note or the celebration is open over the page: a toast would be under it.
          if (current.last_cooked_at) toastSaveFailed(err, t, title, translateAppError(err, t));
          else alertSaveFailed(err, t, title, translateAppError(err, t));
        });
    },
    [id, show, showSaved, t, userId],
  );

  const patchCookPhoto = useCallback((recipeId: string, change: Partial<CookPhotoFields>) => {
    const current = recipeRef.current;
    if (!current || current.id !== recipeId) return;
    changes.current += 1;
    show({ ...current, ...change });
    if (userId) patchSavedRecipe(userId, recipeId, change);
  }, [show, userId]);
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
      changes.current += 1;
      show(optimistic);
      const stopped = hubFits?.stop(id);

      persistQueue.current = persistQueue.current
        .then(async () => {
          const persistable = {
            ...((await stopped) === true ? asPosted(current) : {}),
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
          if (saved) showSaved(saved);
        })
        .catch((err) => {
          alertSaveFailed(err, t, t('recipe.saveFailedTitle'), t('common.tryAgain'));
        });
    },
    [hubFits, id, show, showSaved, t],
  );

  /** Gone at once, with the page; a toast says how it went. If it couldn't be deleted, it is back in the Library. */
  function removeAutoSaved() {
    if (!id) return;
    recipeChangesFor(userId)
      .remove(id)
      .then(
        () => showToast(t('recipe.autoSavedRemoved'), 'info'),
        (err) => toastSaveFailed(err, t, t('recipe.autoSavedRemoveFailed'), translateAppError(err, t)),
      );
    if (router.canGoBack()) router.back();
    else router.replace('/add');
  }

  // The page has no header (the photo runs to the top), so the states before the recipe bring their own way back.
  const backButton = (
    <View style={{ flexDirection: 'row', paddingHorizontal: 16 }}>
      <IconButton
        variant="tile"
        icon="arrow-back"
        label={t('common.back')}
        trackId="recipe.back"
        onPress={() => goBackOrHome('/')}
      />
    </View>
  );
  const backRow = <View style={{ paddingTop: 8 }}>{backButton}</View>;

  if (!recipe) {
    const toLibrary = (
      <Button variant="link" trackId="recipe.back_to_library" onPress={() => router.replace('/')}>
        {t('states.backToLibrary')}
      </Button>
    );
    if (recipe === undefined && !loadFailure) {
      return (
        <Screen edges={[]}>
          <RecipeSkeleton immersive back={backButton} />
        </Screen>
      );
    }
    return (
      <Screen edges={['top', 'bottom']}>
        {backRow}
        <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
          {loadFailure ? (
            <ErrorState
              trackId="recipe.load"
              title={loadFailure === 'offline' ? t('states.notSavedTitle') : t('recipe.loadFailedTitle')}
              body={loadFailure === 'offline' ? t('states.notSavedBody') : undefined}
              onRetry={() => {
                setLoadFailure(null);
                void loadRecipe();
              }}
              second={toLibrary}
            />
          ) : (
            <EmptyState
              icon="restaurant-outline"
              title={t('recipe.notFound')}
              action={
                <Button trackId="recipe.not_found.back_to_library" onPress={() => router.replace('/')}>
                  {t('states.backToLibrary')}
                </Button>
              }
            />
          )}
        </View>
      </Screen>
    );
  }

  if (waitingForTranslation) return <RecipeTranslatingScreen back={backRow} recipe={recipe} />;

  return (
    <Screen edges={[]}>
      <RecipeView
        immersive
        autoStart={autoStart}
        onAutoStarted={forgetAutoStart}
        fromShare={fromShare === '1'}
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
                  onPress={removeAutoSaved}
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
                    onPress={planGap.add}
                  >
                    {t('plan.add.addTo', { slot: planGap.slot })}
                  </Button>
                </Animated.View>
              ) : null}
            </View>
          ) : offline ? (
            <OfflineNote />
          ) : null
        }
        recipe={recipe}
        recipeId={recipe.id}
        isFavorite={recipe.is_favorite === true}
        onToggleFavorite={handleToggleFavorite}
        onDismissNotes={handleDismissNotes}
        onContentChange={handleContentChange}
        onCookedChange={handleCookedChange}
        // Photos are kept with the account, so a recipe that is only on this phone has none.
        cookPhoto={user && !recipe.id.startsWith('guest-') ? cookPhoto : null}
        onRepairApplied={handleRepairApplied}
        updatingFields={updatingFields}
        fitting={fitting}
        fitted={fitted}
        onEdit={() => openRecipeEditor({ signedIn: Boolean(user), recipeId: recipe.id })}
        localizedContent={displayContent}
        localizedLanguage={activeLanguage}
        translating={translating}
        onTranslationPersist={persistTranslation}
        onTranslationShown={showManualTranslation}
        getCachedTranslation={loadCached}
        // Pinchat reads the recipe from the server, so one kept only on this phone has no "Ask".
        chat={user && !recipe.id.startsWith('guest-') ? { kind: 'library', id: recipe.id } : undefined}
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
