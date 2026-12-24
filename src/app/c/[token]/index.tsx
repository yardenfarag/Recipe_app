import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, View } from 'react-native';

import { HOME_GUTTER } from '@/components/HomeToolbar';
import { RecipeCardsSkeleton } from '@/components/PageSkeletons';
import { RecipeCard } from '@/components/RecipeCard';
import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/hooks/useAuth';
import { useLibraryLayout } from '@/hooks/useLibraryLayout';
import { captureCollectionLinkOpened, captureCollectionSaveTapped } from '@/lib/analytics';
import { saveAfterSignInPath } from '@/lib/authReturnPath';
import { toastSaveFailed } from '@/lib/failureText';
import type { CardSave } from '@shared/lib/hubSaves';
import {
  fetchSharedCollection,
  isLinkGone,
  saveSharedCollection,
  saveSharedCollectionRecipe,
  sharedItemToListRecipe,
  type SharedCollection,
  type SharedCollectionItem,
} from '@shared/lib/supabase/collectionShare';
import { showToast } from '@shared/lib/toast';

/** Space between the columns of the grid, as in the Library. */
const GRID_GAP = 12;

/**
 * A collection someone shared (PIN-220): its name and recipes, for anyone with the link. "Save all" copies the recipes to
 * the Library in a collection of their own; the button on a card saves just that one. A guest signs up first, and what
 * they tapped then happens on its own.
 */
export default function SharedCollectionScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ token: string; save?: string }>();
  const token = params.token?.trim() ?? '';
  const { session, loading: authLoading } = useAuth();
  const userId = session?.user?.id ?? null;
  const { numColumns } = useLibraryLayout('grid');

  const [attempt, setAttempt] = useState(0);
  // Whose view of the link this is: signing in brings what they already have.
  const request = `${token}|${userId ?? ''}|${attempt}`;
  const [read, setRead] = useState<{ request: string; collection: SharedCollection | null; gone: boolean } | null>(null);
  const [savedHere, setSavedHere] = useState<Record<string, string | null>>({});
  const [savingAll, setSavingAll] = useState(false);
  const busy = useRef(false);
  // `?save=1`: they tapped Save on the web page, or here before signing in, which counted them.
  const saveAfterAuth = useRef(params.save === '1');
  const counted = useRef(params.save === '1');

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    fetchSharedCollection(token).then(
      (collection) => {
        if (cancelled) return;
        setRead({ request, collection, gone: false });
        if (!counted.current && !collection.own) captureCollectionLinkOpened();
        counted.current = true;
      },
      (err: unknown) => !cancelled && setRead({ request, collection: null, gone: isLinkGone(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [authLoading, request, token]);

  // Signing in keeps the recipes on screen while what they have is looked up.
  const current = read?.request === request ? read : null;
  const collection = current ? current.collection : (read?.collection ?? null);

  useEffect(() => {
    if (collection) navigation.setOptions({ title: collection.name });
  }, [collection, navigation]);

  const signUp = useCallback(
    (recipeId?: string) => {
      const returnTo = saveAfterSignInPath('c', token, recipeId);
      router.push({ pathname: '/auth', params: { mode: 'signup', reason: 'shared_collection', ...(returnTo ? { returnTo } : {}) } });
    },
    [token],
  );

  const saveAll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSavingAll(true);
    try {
      const { collectionId } = await saveSharedCollection(token);
      showToast(t('sharedCollection.allSaved'));
      router.dismissTo({ pathname: '/', params: { collection: collectionId } });
    } catch (err) {
      toastSaveFailed(err, t, isLinkGone(err) ? t('recipe.shareNotFound') : t('sharedCollection.saveFailed'));
    } finally {
      busy.current = false;
      setSavingAll(false);
    }
  }, [t, token]);

  // Someone who tapped Save all as a guest and then signed up gets them on return, without a second tap.
  const readyToSave = Boolean(userId && current?.collection && !current.collection.own);
  useEffect(() => {
    if (!readyToSave || !saveAfterAuth.current) return;
    saveAfterAuth.current = false;
    void saveAll();
  }, [readyToSave, saveAll]);

  // Shows at once, and is put back if it fails (ADR 037).
  function saveOne(id: string) {
    captureCollectionSaveTapped('one');
    if (!userId) return signUp(id);
    setSavedHere((saved) => ({ ...saved, [id]: null }));
    saveSharedCollectionRecipe(token, id).then(
      ({ recipeId }) => setSavedHere((saved) => ({ ...saved, [id]: recipeId })),
      (err: unknown) => {
        setSavedHere(({ [id]: _failed, ...rest }) => rest);
        toastSaveFailed(err, t, t('sharedCollection.saveFailed'));
      },
    );
  }
  function saveOf(item: SharedCollectionItem): CardSave {
    if (item.id in savedHere) return { saved: true, recipeId: savedHere[item.id] };
    return item.saved_id ? { saved: true, recipeId: item.saved_id } : { saved: false, onSave: () => saveOne(item.id) };
  }

  if (!collection) {
    const home = (variant: 'primary' | 'link') => (
      <Button variant={variant} trackId="shared_collection.go_home" onPress={() => router.dismissTo('/')}>
        {t('recipe.goToLibrary')}
      </Button>
    );
    return (
      <Screen edges={['bottom']}>
        <View style={{ flex: 1, padding: HOME_GUTTER, justifyContent: current ? 'center' : 'flex-start' }}>
          {!current ? (
            <RecipeCardsSkeleton columns={numColumns} />
          ) : current.gone ? (
            <EmptyState icon="unlink-outline" title={t('recipe.shareNotFound')} body={t('sharedCollection.goneBody')} action={home('primary')} />
          ) : (
            <ErrorState
              title={t('sharedCollection.loadFailed')}
              trackId="shared_collection.load_error"
              onRetry={() => {
                setRead(null);
                setAttempt((n) => n + 1);
              }}
              second={home('link')}
            />
          )}
        </View>
      </Screen>
    );
  }

  const { own, collection_id: ownId, recipes } = collection;
  const inset = { marginHorizontal: GRID_GAP / 2 };
  return (
    <Screen edges={['bottom']}>
      <FlatList
        key={`shared-${numColumns}`}
        data={recipes}
        extraData={savedHere}
        keyExtractor={(item) => item.id}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? { marginBottom: GRID_GAP } : undefined}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingTop: 8, paddingBottom: 18 }}>
            <View style={{ gap: 4 }}>
              <Text variant="h1">{collection.name}</Text>
              <Text tone="muted">
                {own ? t('sharedCollection.own') : `${t('sharedCollection.sharedWithYou')} · ${t('library.recipeCount', { count: recipes.length })}`}
              </Text>
            </View>
            {own ? (
              <Button
                size="lg"
                fullWidth
                variant="outline"
                trackId="shared_collection.open_own"
                onPress={() => router.dismissTo({ pathname: '/', params: { collection: ownId } })}
              >
                {t('sharedCollection.openOwn')}
              </Button>
            ) : recipes.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Button
                  size="lg"
                  fullWidth
                  icon="albums-outline"
                  trackId="shared_collection.save_all"
                  busy={savingAll}
                  onPress={() => {
                    captureCollectionSaveTapped('all');
                    if (userId) return void saveAll();
                    saveAfterAuth.current = true;
                    signUp();
                  }}
                >
                  {t('sharedCollection.saveAll')}
                </Button>
                <Text variant="bodySmall" tone="muted">
                  {t('sharedCollection.saveAllHint')}
                </Text>
              </View>
            ) : null}
          </View>
        }
        ListHeaderComponentStyle={numColumns > 1 ? inset : undefined}
        renderItem={({ item, index }) => (
          <View style={{ flex: 1, maxWidth: `${100 / numColumns}%`, paddingHorizontal: numColumns > 1 ? GRID_GAP / 2 : 0 }}>
            <RecipeCard
              trackId="shared_collection.recipe"
              recipe={sharedItemToListRecipe(item)}
              index={index}
              variant="card"
              animateEnter={false}
              save={own ? undefined : saveOf(item)}
              onOpenSaved={(recipeId) => router.push(`/recipe/${recipeId}`)}
              onPress={() => router.push({ pathname: '/c/[token]/[recipeId]', params: { token, recipeId: item.id } })}
            />
          </View>
        )}
        contentContainerStyle={{
          paddingHorizontal: numColumns > 1 ? HOME_GUTTER - GRID_GAP / 2 : HOME_GUTTER,
          paddingBottom: 28,
          flexGrow: 1,
        }}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  );
}
