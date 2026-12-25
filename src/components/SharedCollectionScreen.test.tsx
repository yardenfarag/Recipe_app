/** A shared collection on the phone (src/app/c/[token]/index.tsx, PIN-220). Here because files under src/app are routes. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import SharedCollectionScreen from '@/app/c/[token]/index';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import type { CardSave } from '@shared/lib/hubSaves';
import { CollectionShareError, fetchSharedCollection, saveSharedCollection, saveSharedCollectionRecipe } from '@shared/lib/supabase/collectionShare';

const h = vi.hoisted(() => ({
  router: { push: vi.fn(), dismissTo: vi.fn() },
  navigation: { setOptions: vi.fn() },
  params: { token: 'tok-1' } as Record<string, string>,
  session: { user: { id: 'u1' } } as { user: { id: string } } | null,
  opened: vi.fn(),
  tapped: vi.fn(),
  failed: vi.fn(),
  saves: {} as Record<string, unknown>,
}));
vi.mock('expo-router', () => ({ router: h.router, useNavigation: () => h.navigation, useLocalSearchParams: () => h.params }));
vi.mock('@shared/lib/supabase/collectionShare', async (original) => ({
  ...(await original<typeof import('@shared/lib/supabase/collectionShare')>()),
  fetchSharedCollection: vi.fn(),
  saveSharedCollection: vi.fn(),
  saveSharedCollectionRecipe: vi.fn(),
}));
vi.mock('@/lib/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ session: h.session, loading: false }) }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en', ready: true }) }));
vi.mock('@/hooks/useLibraryLayout', () => ({ useLibraryLayout: () => ({ layout: 'grid', numColumns: 2 }) }));
vi.mock('@/lib/analytics', () => ({ captureCollectionLinkOpened: h.opened, captureCollectionSaveTapped: h.tapped }));
vi.mock('@/lib/failureText', () => ({ toastSaveFailed: h.failed }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/components/HomeToolbar', () => ({ HOME_GUTTER: 16 }));
vi.mock('@/components/PageSkeletons', () => ({ RecipeCardsSkeleton: () => null }));
vi.mock('@/components/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/RecipeCard', () => ({
  RecipeCard: ({ recipe, save }: { recipe: { title: string }; save?: unknown }) => {
    h.saves[recipe.title] = save;
    return null;
  },
}));
vi.mock('@/components/ui/tokens', async (original) => ({
  ...(await original<typeof import('@/components/ui/tokens')>()),
  KitIcon: () => null,
}));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));

const collection = { name: 'Shabbat', own: false, recipes: [{ id: 'a', title: 'Soup' }, { id: 'b', title: 'Cake', saved_id: 'r2' }] };
const saveOf = (title: string) => h.saves[title] as CardSave;
async function open() {
  await render(<SharedCollectionScreen />);
  await act(async () => {});
}

beforeAll(() => {
  initI18n('en');
});
beforeEach(() => {
  for (const mock of [h.router.push, h.router.dismissTo, h.opened, h.tapped, h.failed]) mock.mockReset();
  h.params = { token: 'tok-1' };
  h.session = { user: { id: 'u1' } };
  h.saves = {};
  vi.mocked(fetchSharedCollection).mockReset().mockResolvedValue(collection);
  vi.mocked(saveSharedCollection).mockReset().mockResolvedValue({ collectionId: 'c9', added: 1 });
  vi.mocked(saveSharedCollectionRecipe).mockReset().mockResolvedValue({ recipeId: 'r1', added: true });
});

describe('a shared collection on the phone', () => {
  it('saves all and opens the new collection in the Library', async () => {
    await open();
    expect(screen.getByText('Shabbat')).toBeTruthy();
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Save all' })));
    expect(saveSharedCollection).toHaveBeenCalledWith('tok-1');
    expect(h.router.dismissTo).toHaveBeenCalledWith({ pathname: '/', params: { collection: 'c9' } });
    expect(h.opened).toHaveBeenCalledOnce();
    expect(h.tapped).toHaveBeenCalledWith('all');
  });

  it('sends a guest to sign up and back, saving nothing yet', async () => {
    h.session = null;
    await open();
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Save all' })));
    expect(h.router.push).toHaveBeenCalledWith({ pathname: '/auth', params: { mode: 'signup', reason: 'shared_collection', returnTo: '/c/tok-1?save=1' } });
    expect(saveSharedCollection).not.toHaveBeenCalled();
  });

  it('back from signing in, saves on its own, once', async () => {
    h.params = { token: 'tok-1', save: '1' };
    await open();
    expect(saveSharedCollection).toHaveBeenCalledOnce();
    // Whoever sent them here has counted them.
    expect(h.opened).not.toHaveBeenCalled();
  });

  it('saves one from its card at once, and puts it back when that fails', async () => {
    await open();
    expect(saveOf('Cake')).toEqual({ saved: true, recipeId: 'r2' });
    await act(async () => (saveOf('Soup') as { onSave: () => void }).onSave());
    expect(saveOf('Soup')).toEqual({ saved: true, recipeId: 'r1' });

    vi.mocked(saveSharedCollectionRecipe).mockRejectedValue(new Error('no'));
    await screen.unmount();
    await open();
    await act(async () => (saveOf('Soup') as { onSave: () => void }).onSave());
    expect(saveOf('Soup').saved).toBe(false);
    expect(h.failed).toHaveBeenCalledOnce();
  });

  it('offers the owner their collection instead of saving, and counts no visit', async () => {
    vi.mocked(fetchSharedCollection).mockResolvedValue({ ...collection, own: true, collection_id: 'mine' });
    await open();
    expect(screen.queryByRole('button', { name: 'Save all' })).toBeNull();
    expect(saveOf('Soup')).toBeUndefined();
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Open collection' })));
    expect(h.router.dismissTo).toHaveBeenCalledWith({ pathname: '/', params: { collection: 'mine' } });
    expect(h.opened).not.toHaveBeenCalled();
  });

  it('says a dead link is dead, and offers to try again otherwise', async () => {
    vi.mocked(fetchSharedCollection).mockRejectedValue(new CollectionShareError('gone', 'share_not_found'));
    await open();
    expect(screen.getByText("This link doesn't work anymore.")).toBeTruthy();
    vi.mocked(fetchSharedCollection).mockRejectedValue(new Error('offline'));
    await screen.unmount();
    await open();
    vi.mocked(fetchSharedCollection).mockResolvedValue(collection);
    await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Try again' })));
    expect(screen.getByText('Shabbat')).toBeTruthy();
  });
});
