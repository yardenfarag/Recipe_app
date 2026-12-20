import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Edge } from 'react-native-safe-area-context';

import { RecipeSkeleton } from '@/components/PageSkeletons';
import { RecipeView } from '@/components/RecipeView';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/hooks/useAuth';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { saveAfterSignInPath } from '@/lib/authReturnPath';
import { alertSaveFailed } from '@/lib/failureText';
import { cachedTranslationContent } from '@shared/lib/cachedTranslation';
import { saveFromHub } from '@shared/lib/hubFit';
import { recipeCardToExtracted } from '@shared/lib/recipeCardMap';
import { isRecipeLanguageCode } from '@shared/lib/recipeLanguages';
import { resolveRecipeSourceLanguage } from '@shared/lib/recipeSourceLanguage';
import { fetchHubCard, fetchLibraryRecipeForCard } from '@shared/lib/supabase/cookingHub';
import { fetchRecipeCardTranslation } from '@shared/lib/supabase/recipeCardTranslations';
import { translateAppError } from '@shared/lib/translateAppError';
import type { RecipeTranslationContent } from '@shared/types/recipe';
import type { RecipeCard } from '@shared/types/recipeCard';

/** A card's translation into `language`, if the server made one (PIN-77). A card is never translated from here. */
async function cardTranslation(card: RecipeCard, language: string): Promise<RecipeTranslationContent | null> {
  if (resolveRecipeSourceLanguage(card) === language) return null;
  return fetchRecipeCardTranslation(card.id, language).catch(() => null);
}

export default function HubRecipeScreen() {
  const { t } = useTranslation();
  const { id: idParam, save } = useLocalSearchParams<{ id: string; save?: string }>();
  const id = Array.isArray(idParam) ? idParam[0] : idParam;
  // Set when Add sent a guest to sign up (or `?save=1` after web Google sign-in left the page),
  // so the recipe is added once they're back and signed in.
  const saveAfterAuth = useRef(save === '1');
  const { session, loading: authLoading } = useAuth();
  const { language, ready: languageReady } = useLanguagePreference();
  const navigation = useNavigation();

  const [card, setCard] = useState<RecipeCard | null>(null);
  /** The card in the app language, when the server has translated it; shown instead of its own words. */
  const [translation, setTranslation] = useState<{ language: string; content: RecipeTranslationContent } | null>(null);
  const [existingRecipeId, setExistingRecipeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!id?.trim()) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadFailed(false);
      try {
        const next = await fetchHubCard(id.trim());
        if (cancelled) return;
        if (!next) {
          setCard(null);
          setLoading(false);
          return;
        }
        const translated = await cardTranslation(next, language);
        if (cancelled) return;
        setTranslation(translated ? { language, content: translated } : null);
        setCard(next);
        if (session?.user) {
          try {
            const existingId = await fetchLibraryRecipeForCard(next.id);
            if (!cancelled) setExistingRecipeId(existingId);
          } catch {
            if (!cancelled) setExistingRecipeId(null);
          }
        } else if (!cancelled) {
          setExistingRecipeId(null);
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('[hub] recipe load failed', err);
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    // Waits for the saved app language, so a translated card doesn't show in its own words first.
    if (languageReady) void load();
    return () => {
      cancelled = true;
    };
  }, [attempt, id, language, languageReady, session?.user]);

  const recipe = useMemo(() => (card ? { ...recipeCardToExtracted(card), treat_for: card.treat_for } : null), [card]);
  // Units in the app language and the card's own grams/spoons, as a saved recipe's cached translation is shown.
  const localized = useMemo(
    () => (recipe && translation ? cachedTranslationContent(recipe, translation.language, translation.content) : null),
    [recipe, translation],
  );
  const localizedLanguage = localized && translation && isRecipeLanguageCode(translation.language) ? translation.language : null;

  useEffect(() => {
    navigation.setOptions({
      title: localized?.title?.trim() || card?.title?.trim() || t('hub.recipeTitle'),
    });
  }, [card?.title, localized?.title, navigation, t]);

  const addToLibrary = useCallback(async () => {
    if (!card || claiming) return;

    if (!session?.user) {
      saveAfterAuth.current = true;
      const returnTo = id ? saveAfterSignInPath('hub', id) : null;
      router.push({
        pathname: '/auth',
        params: { mode: 'signup', reason: 'hub_recipe', ...(returnTo ? { returnTo } : {}) },
      });
      return;
    }

    setClaiming(true);
    try {
      const recipeId = await saveFromHub(session.user.id, card.id);
      router.replace(`/recipe/${recipeId}`);
    } catch (err) {
      alertSaveFailed(err, t, t('hub.addFailedTitle'), translateAppError(err, t));
    } finally {
      setClaiming(false);
    }
  }, [card, claiming, id, session?.user, t]);

  useEffect(() => {
    if (authLoading || loading || !card || !session?.user || !saveAfterAuth.current) return;
    saveAfterAuth.current = false;
    if (existingRecipeId) router.replace(`/recipe/${existingRecipeId}`);
    else void addToLibrary();
  }, [authLoading, loading, card, session?.user, existingRecipeId, addToLibrary]);

  // The stack header (root layout) already has the back button and the title.
  const screenEdges: Edge[] = ['bottom'];

  if (loading || authLoading || !languageReady) {
    return (
      <Screen edges={screenEdges}>
        <RecipeSkeleton />
      </Screen>
    );
  }

  if (!card || !recipe) {
    // dismissTo, not replace: replace put a second set of tabs on top of the first one.
    const toHub = () => router.dismissTo('/hub');
    return (
      <Screen edges={screenEdges} style={{ justifyContent: 'center', padding: 16 }}>
        {loadFailed ? (
          <ErrorState
            trackId="hub_recipe.load"
            title={t('recipe.loadFailedTitle')}
            body={t('list.loadFailedBody')}
            onRetry={() => setAttempt((n) => n + 1)}
            second={
              <Button variant="link" trackId="hub_recipe.back_to_hub" onPress={toHub}>
                {t('hub.backToHub')}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon="compass-outline"
            title={t('hub.notFound')}
            action={
              <Button trackId="hub_recipe.back_to_hub" onPress={toHub}>
                {t('hub.backToHub')}
              </Button>
            }
          />
        )}
      </Screen>
    );
  }

  return (
    <Screen edges={screenEdges}>
      <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 8 }}>
        <Button
          trackId={existingRecipeId ? 'hub_recipe.open_in_library' : 'hub_recipe.add_to_library'}
          onPress={() =>
            existingRecipeId
              ? router.replace(`/recipe/${existingRecipeId}`)
              : void addToLibrary()
          }
          busy={claiming}
          size="lg"
          fullWidth
          icon={existingRecipeId ? 'book-outline' : 'add'}
          accessibilityLabel={existingRecipeId ? t('hub.openInLibrary') : t('hub.addToLibrary')}
        >
          {existingRecipeId ? t('hub.openInLibrary') : t('hub.addToLibrary')}
        </Button>
        <Text variant="caption" tone="muted" align="center">
          {t('hub.attribution')}
        </Text>
      </View>
      <RecipeView
        recipe={recipe}
        allowAdaptations={false}
        localizedContent={localizedLanguage ? localized : null}
        localizedLanguage={localizedLanguage}
        chat={{ kind: 'hub', id: card.id }}
      />
    </Screen>
  );
}
