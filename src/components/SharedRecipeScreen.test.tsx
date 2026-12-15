/**
 * The shared recipe screen (src/app/s/[token].tsx): what it passes to the recipe, and where "Make it yours" leads. The
 * test is here because every file under src/app is a route. React Native Testing Library v14: render is async.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import SharedRecipeScreen from '@/app/s/[token]';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { claimRecipeShare, getRecipeShare } from '@shared/lib/supabase/recipeShare';

const h = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  params: { token: 'tok-1' } as Record<string, string>,
  user: { id: 'u1' } as { id: string } | null,
  recipeView: {} as Record<string, unknown>,
  opened: vi.fn(),
  saveTapped: vi.fn(),
}));
vi.mock('expo-router', () => ({ router: h.router, useLocalSearchParams: () => h.params }));
vi.mock('@shared/lib/supabase/recipeShare', () => ({ claimRecipeShare: vi.fn(), getRecipeShare: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ session: h.user ? { user: h.user } : null, loading: false }) }));
vi.mock('@/lib/analytics', () => ({ captureShareLinkOpened: h.opened, captureShareSaveTapped: h.saveTapped }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/components/PageSkeletons', () => ({ RecipeSkeleton: () => null }));
vi.mock('@/components/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/RecipeView', () => ({
  RecipeView: (props: { topNotice?: React.ReactNode; footer?: React.ReactNode }) => {
    h.recipeView = props;
    return (
      <>
        {props.topNotice}
        {props.footer}
      </>
    );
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

const recipe = { title: 'Soup', ingredients: [], instructions: [] } as never;
const button = () => screen.getByRole('button', { name: 'Make it yours' });

async function open() {
  await render(<SharedRecipeScreen />);
  await act(async () => {});
}

beforeAll(() => {
  initI18n('en');
});
beforeEach(() => {
  h.router.push.mockReset();
  h.router.replace.mockReset();
  h.opened.mockReset();
  h.saveTapped.mockReset();
  h.params = { token: 'tok-1' };
  h.user = { id: 'u1' };
  vi.mocked(getRecipeShare).mockReset().mockResolvedValue({ status: 'ok', token: 'tok-1', recipe, version: null });
  vi.mocked(claimRecipeShare).mockReset().mockResolvedValue({ status: 'ok', recipeId: 'r9', alreadyClaimed: false });
});

describe('a shared recipe on the phone', () => {
  it('“Make it yours” saves it and opens the copy, ready to be fitted', async () => {
    await open();
    await act(async () => void fireEvent.press(button()));
    expect(claimRecipeShare).toHaveBeenCalledWith('tok-1');
    expect(h.router.replace).toHaveBeenCalledWith('/recipe/r9?fromShare=1');
    expect(h.opened).toHaveBeenCalledOnce();
    expect(h.saveTapped).toHaveBeenCalledOnce();
  });

  it('a copy they already had opens as it is', async () => {
    vi.mocked(claimRecipeShare).mockResolvedValue({ status: 'ok', recipeId: 'r3', alreadyClaimed: true });
    await open();
    await act(async () => void fireEvent.press(button()));
    expect(h.router.replace).toHaveBeenCalledWith('/recipe/r3');
  });

  it('sends a guest to sign up and back, with the same button', async () => {
    h.user = null;
    await open();
    expect(screen.getByText('Sign up to save this recipe')).toBeTruthy();
    await act(async () => void fireEvent.press(button()));
    expect(h.router.push).toHaveBeenCalledWith({
      pathname: '/auth',
      params: { mode: 'signup', reason: 'shared_recipe', returnTo: '/s/tok-1?save=1' },
    });
    expect(claimRecipeShare).not.toHaveBeenCalled();
  });

  it('opened from the page’s button (?save=1), it saves by itself', async () => {
    h.params = { token: 'tok-1', save: '1' };
    await open();
    expect(h.router.replace).toHaveBeenCalledWith('/recipe/r9?fromShare=1');
    // The page they came from counted them.
    expect(h.opened).not.toHaveBeenCalled();
    expect(h.saveTapped).not.toHaveBeenCalled();
  });

  it('says whose version it is, beside the recipe and not in it', async () => {
    const version = { name: 'Dana', swaps: [{ from: 'Peanuts', to: null }] };
    vi.mocked(getRecipeShare).mockResolvedValue({ status: 'ok', token: 'tok-1', recipe, version });
    await open();
    const normalizer = (content: string) => content.replace(/[\u2068\u2069]/g, '');
    expect(screen.getByText('Dana’s version', { normalizer })).toBeTruthy();
    expect(screen.getByText('no peanuts', { normalizer })).toBeTruthy();
    expect(h.recipeView.recipe).toBe(recipe);
  });

  it('says nothing on a recipe that was not changed', async () => {
    await open();
    expect(h.recipeView.topNotice).toBeNull();
  });
});
