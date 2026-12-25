import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { RecipeSkeleton } from '@/components/PageSkeletons';
import { SharedVersionNote } from '@/components/recipe/SharedVersionNote';
import { RecipeView } from '@/components/RecipeView';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/hooks/useAuth';
import { captureCollectionSaveTapped } from '@/lib/analytics';
import { saveAfterSignInPath } from '@/lib/authReturnPath';
import { toastSaveFailed } from '@/lib/failureText';
import {
  fetchSharedCollectionRecipe,
  isLinkGone,
  saveSharedCollectionRecipe,
  type SharedCollectionRecipe,
} from '@shared/lib/supabase/collectionShare';

/** One recipe in a collection someone shared (PIN-220): read it, and save just this one. As in s/[token].tsx. */
export default function SharedCollectionRecipeScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ token: string; recipeId: string; save?: string }>();
  const token = params.token?.trim() ?? '';
  const id = params.recipeId?.trim() ?? '';
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user?.id ?? null;

  const [attempt, setAttempt] = useState(0);
  const request = `${token}|${id}|${userId ?? ''}|${attempt}`;
  const [read, setRead] = useState<{ request: string; shared: SharedCollectionRecipe | null; gone: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const saveAfterAuth = useRef(params.save === '1');

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    fetchSharedCollectionRecipe(token, id).then(
      (shared) => !cancelled && setRead({ request, shared, gone: false }),
      (err: unknown) => !cancelled && setRead({ request, shared: null, gone: isLinkGone(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [authLoading, id, request, token]);

  const current = read?.request === request ? read : null;
  const shared = current ? current.shared : (read?.shared ?? null);

  const save = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      const { recipeId, added } = await saveSharedCollectionRecipe(token, id);
      // A new copy: a cook with a diet is offered "Make it mine" there at once.
      router.replace(`/recipe/${recipeId}${added ? '?fromShare=1' : ''}`);
    } catch (err) {
      toastSaveFailed(err, t, isLinkGone(err) ? t('recipe.shareNotFound') : t('sharedCollection.saveFailed'));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [id, t, token]);

  const readyToSave = Boolean(userId && current?.shared);
  useEffect(() => {
    if (!readyToSave || !saveAfterAuth.current) return;
    saveAfterAuth.current = false;
    void save();
  }, [readyToSave, save]);

  if (!shared) {
    if (!current) {
      return (
        <Screen edges={['bottom']}>
          <RecipeSkeleton />
        </Screen>
      );
    }
    const home = (variant: 'primary' | 'link') => (
      <Button variant={variant} trackId="shared_collection_recipe.go_home" onPress={() => router.dismissTo('/')}>
        {t('recipe.goToLibrary')}
      </Button>
    );
    return (
      <Screen edges={['bottom']} style={{ justifyContent: 'center', padding: 16 }}>
        {current.gone ? (
          <EmptyState icon="unlink-outline" title={t('recipe.shareNotFound')} body={t('sharedCollection.goneBody')} action={home('primary')} />
        ) : (
          <ErrorState
            title={t('recipe.loadFailedTitle')}
            trackId="shared_collection_recipe.load_error"
            onRetry={() => {
              setRead(null);
              setAttempt((n) => n + 1);
            }}
            second={home('link')}
          />
        )}
      </Screen>
    );
  }

  const { savedId } = shared;
  return (
    <Screen edges={['bottom']}>
      <RecipeView
        recipe={shared.recipe}
        topNotice={shared.version ? <SharedVersionNote version={shared.version} /> : null}
        footer={
          <View style={{ marginTop: 8, gap: 10, paddingBottom: 16 }}>
            {savedId ? (
              <Button size="lg" fullWidth icon="book-outline" trackId="shared_collection_recipe.open_in_library" onPress={() => router.replace(`/recipe/${savedId}`)}>
                {t('hub.openInLibrary')}
              </Button>
            ) : (
              <>
                <Button
                  size="lg"
                  fullWidth
                  icon="sparkles-outline"
                  trackId="shared_collection_recipe.save"
                  busy={saving}
                  onPress={() => {
                    captureCollectionSaveTapped('one');
                    if (userId) return void save();
                    saveAfterAuth.current = true;
                    const returnTo = saveAfterSignInPath('c', token, id);
                    router.push({ pathname: '/auth', params: { mode: 'signup', reason: 'shared_recipe', ...(returnTo ? { returnTo } : {}) } });
                  }}
                >
                  {t('recipe.shareSave')}
                </Button>
                {userId ? null : (
                  <Text variant="bodySmall" weight="semibold" align="center">
                    {t('recipe.shareSignInToSave')}
                  </Text>
                )}
                <Text variant="bodySmall" tone="muted" align="center">
                  {t('recipe.shareSaveHint')}
                </Text>
              </>
            )}
          </View>
        }
      />
    </Screen>
  );
}
