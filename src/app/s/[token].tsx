import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { RecipeSkeleton } from '@/components/PageSkeletons';
import { RecipeView } from '@/components/RecipeView';
import { SharedVersionNote } from '@/components/recipe/SharedVersionNote';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/hooks/useAuth';
import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useThemePreference } from '@/hooks/useThemePreference';
import { captureShareLinkOpened, captureShareSaveTapped } from '@/lib/analytics';
import { saveAfterSignInPath } from '@/lib/authReturnPath';
import { serverErrorText, SHARE_ERROR_KEYS } from '@shared/lib/serverErrors';
import type { SharedVersion } from '@shared/lib/shareVersion';
import {
  claimRecipeShare,
  getRecipeShare,
  type RecipeSharePreview,
} from '@shared/lib/supabase/recipeShare';

export default function SharedRecipeScreen() {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const { token: tokenParam, save } = useLocalSearchParams<{ token: string; save?: string }>();
  const token = Array.isArray(tokenParam) ? tokenParam[0] : tokenParam;
  const { session, loading: authLoading } = useAuth();
  const { colors } = useThemePreference();

  const [recipe, setRecipe] = useState<RecipeSharePreview | null>(null);
  // What the sender changed, when it is their own version (PIN-238).
  const [version, setVersion] = useState<SharedVersion | null>(null);
  // What the server said, turned into words at render so they follow the app language.
  const [loadError, setLoadError] = useState<{ code?: string; message?: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const claimInFlight = useRef(false);
  // Set when Save sent a guest to sign up, so the recipe saves once they come back signed in.
  // `?save=1` carries the same intent across a page load (web Google sign-in leaves the page).
  const saveAfterAuth = useRef(save === '1');
  // They came with Save already tapped, on the web page or here before signing in: it counted them (PIN-219).
  const counted = useRef(save === '1');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token?.trim()) {
        setLoadError({ code: 'share_not_found' });
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      const result = await getRecipeShare(token.trim());
      if (cancelled) return;
      if (result.status !== 'ok') {
        setRecipe(null);
        setLoadError({ code: result.code, message: result.message });
        setLoading(false);
        return;
      }
      setRecipe(result.recipe);
      setVersion(result.version);
      setLoading(false);
      if (!counted.current) {
        counted.current = true;
        captureShareLinkOpened();
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [attempt, token]);

  const saveToLibrary = useCallback(async () => {
    if (!token?.trim() || claimInFlight.current) return false;

    if (!session?.user) {
      saveAfterAuth.current = true;
      const returnTo = saveAfterSignInPath('s', token);
      router.push({
        pathname: '/auth',
        params: { mode: 'signup', reason: 'shared_recipe', ...(returnTo ? { returnTo } : {}) },
      });
      return false;
    }

    claimInFlight.current = true;
    setClaiming(true);
    setClaimError(null);
    try {
      const result = await claimRecipeShare(token.trim());
      if (result.status !== 'ok') {
        const message = serverErrorText(result, t, language, 'common.tryAgain', SHARE_ERROR_KEYS);
        setClaimError(message);
        Alert.alert(t('recipe.shareClaimFailedTitle'), message);
        return false;
      }
      // A new copy: a cook with a diet is offered "Make it mine" there at once.
      router.replace(`/recipe/${result.recipeId}${result.alreadyClaimed ? '' : '?fromShare=1'}`);
      return true;
    } catch (err) {
      const thrown = { message: err instanceof Error ? err.message : null };
      const message = serverErrorText(thrown, t, language, 'common.tryAgain', SHARE_ERROR_KEYS);
      setClaimError(message);
      Alert.alert(t('recipe.shareClaimFailedTitle'), message);
      return false;
    } finally {
      claimInFlight.current = false;
      setClaiming(false);
    }
  }, [session?.user, token, t, language]);

  // Recipients see the recipe first and save it with one tap. Someone who tapped Save as a guest
  // and then signed up gets it saved on return, without a second tap.
  useEffect(() => {
    if (authLoading || loading || !recipe || !session?.user || !saveAfterAuth.current) return;
    saveAfterAuth.current = false;
    void saveToLibrary();
  }, [authLoading, loading, recipe, session?.user, saveToLibrary]);

  if (loading || authLoading) {
    return (
      <Screen edges={['bottom']}>
        <RecipeSkeleton />
      </Screen>
    );
  }

  if (loadError || !recipe) {
    return (
      <Screen edges={['bottom']}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 16 }}>
          <ErrorState
            trackId="shared_recipe.load"
            title={t('recipe.loadFailedTitle')}
            body={
              loadError
                ? serverErrorText(loadError, t, language, 'serverErrors.shareUnavailable', SHARE_ERROR_KEYS)
                : t('recipe.shareNotFound')
            }
            // A link that is gone stays gone.
            onRetry={loadError && loadError.code !== 'share_not_found' ? () => setAttempt((n) => n + 1) : undefined}
            second={
              <Button variant="link" trackId="shared_recipe.go_home" onPress={() => router.dismissTo('/')}>
                {t('recipe.goToLibrary')}
              </Button>
            }
          />
        </View>
      </Screen>
    );
  }

  if (claiming) {
    return (
      <Screen edges={['bottom']}>
        <View
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 }}
          accessibilityLiveRegion="polite"
        >
          <ActivityIndicator color={colors.primary} />
          <Text variant="bodySmall" tone="muted" align="center">
            {t('recipe.shareClaiming')}
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <RecipeView
        recipe={recipe}
        chat={token?.trim() ? { kind: 'share', token: token.trim() } : undefined}
        topNotice={version ? <SharedVersionNote version={version} /> : null}
        footer={
          <View style={{ marginTop: 8, gap: 10, paddingBottom: 16 }}>
            <View accessibilityLiveRegion="polite">
              {claimError ? (
                <Text variant="bodySmall" tone="danger" align="center">
                  {claimError}
                </Text>
              ) : null}
            </View>
            <Button
              trackId="shared_recipe.save"
              onPress={() => {
                if (save !== '1') captureShareSaveTapped();
                void saveToLibrary();
              }}
              busy={claiming}
              size="lg"
              fullWidth
              icon="sparkles-outline"
            >
              {t('recipe.shareSave')}
            </Button>
            {session?.user ? null : (
              <Text variant="bodySmall" weight="semibold" align="center">
                {t('recipe.shareSignInToSave')}
              </Text>
            )}
            <Text variant="bodySmall" tone="muted" align="center">
              {t('recipe.shareSaveHint')}
            </Text>
          </View>
        }
      />
    </Screen>
  );
}
