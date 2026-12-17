/**
 * The treats for dogs and cats (PIN-243, src/app/hub/treats.tsx): the three choices, the outline while they load, no
 * treats, a failed read, and whether the Hub shows the way there. Tests can't live in src/app, where files are routes.
 * React Native Testing Library v14: render and fireEvent are async, always await them.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getThemePackColors } from '@shared/constants/themes';
import type { RecipeCard } from '@shared/types/recipeCard';

import PetTreatsScreen from '@/app/hub/treats';
import { forgetPetTreats, usePetTreatsAvailable } from '@/hooks/usePetTreats';
import { initI18n } from '@/i18n/config';

const h = vi.hoisted(() => ({
  fetchPetTreats: vi.fn(),
  petTreatsAvailable: vi.fn(),
  push: vi.fn(),
  dismissTo: vi.fn(),
  cards: [] as Record<string, any>[],
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return { router: { push: h.push, dismissTo: h.dismissTo }, useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
vi.mock('@shared/lib/supabase/cookingHub', () => ({ fetchPetTreats: h.fetchPetTreats, petTreatsAvailable: h.petTreatsAvailable }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en', ready: true }) }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/hooks/useLibraryLayout', () => ({ useLibraryLayout: () => ({ layout: 'grid', numColumns: 2 }) }));
vi.mock('@/hooks/useSavedHubCards', () => ({ useSavedHubCards: () => () => ({ saved: false, onSave: vi.fn() }) }));
vi.mock('@/lib/interactionLog', () => ({ logTap: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptics: { refresh: vi.fn() } }));
vi.mock('@/lib/failureText', () => ({ toastSaveFailed: vi.fn() }));
vi.mock('@/components/HomeToolbar', () => ({ HOME_GUTTER: 16 }));
vi.mock('@/components/Screen', () => ({ Screen: ({ children }: { children?: unknown }) => children }));
vi.mock('@/components/PageSkeletons', async () => {
  const { View } = await import('react-native');
  return { RecipeCardsSkeleton: () => <View testID="outline" /> };
});
vi.mock('@/components/RecipeCard', async () => {
  const { Pressable, Text } = await import('react-native');
  return {
    RecipeCard: (props: Record<string, any>) => {
      h.cards.push(props);
      return (
        <Pressable onPress={props.onPress}>
          <Text>{props.recipe.title}</Text>
        </Pressable>
      );
    },
  };
});
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));

const card = (id: string, treat_for: string[]) =>
  ({ id, title: `Treat ${id}`, servings: 10, treat_for, ingredients: [], instructions: [], tags: [], created_at: '2026-12-17' }) as unknown as RecipeCard;

beforeAll(() => {
  initI18n('en');
});
beforeEach(() => {
  vi.clearAllMocks();
  h.cards.length = 0;
  forgetPetTreats();
});

describe('the treats page', () => {
  it('shows the outline, then every treat, marked for its pet and without a diet or allergy fit', async () => {
    let answer: (page: unknown) => void = () => undefined;
    h.fetchPetTreats.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    await render(<PetTreatsScreen />);
    expect(screen.getByTestId('outline')).toBeTruthy();
    expect(h.fetchPetTreats).toHaveBeenCalledWith({ pet: null, language: 'en', limit: 40 });

    await act(async () => answer({ cards: [card('a', ['dog']), card('b', ['cat'])], hasMore: false }));
    expect(screen.queryByTestId('outline')).toBeNull();
    expect(h.cards.find((props) => props.recipe.id === 'a')).toMatchObject({ recipe: { treat_for: ['dog'] } });
    expect(h.cards.every((props) => props.flag === undefined)).toBe(true);

    await fireEvent.press(screen.getByText('Treat a'));
    expect(h.push).toHaveBeenCalledWith('/hub/a');
  });

  it('reads one pet’s treats, and drops a late answer for the choice before', async () => {
    let late: (page: unknown) => void = () => undefined;
    h.fetchPetTreats.mockReturnValueOnce(new Promise((resolve) => (late = resolve)));
    h.fetchPetTreats.mockResolvedValueOnce({ cards: [card('c', ['cat'])], hasMore: false });
    await render(<PetTreatsScreen />);
    await fireEvent.press(screen.getByText('Cats'));
    expect(h.fetchPetTreats).toHaveBeenLastCalledWith({ pet: 'cat', language: 'en', limit: 40 });
    await act(async () => late({ cards: [card('a', ['dog'])], hasMore: false }));
    expect(screen.getByText('Treat c')).toBeTruthy();
    expect(screen.queryByText('Treat a')).toBeNull();
  });

  it('offers all of them when one pet has none, and the Hub when there are none at all', async () => {
    h.fetchPetTreats.mockResolvedValue({ cards: [], hasMore: false });
    await render(<PetTreatsScreen />);
    await fireEvent.press(screen.getByText('Back to Hub'));
    expect(h.dismissTo).toHaveBeenCalledWith('/hub');

    await fireEvent.press(screen.getByText('Dogs'));
    expect(screen.getByText('No treats here yet')).toBeTruthy();
    await fireEvent.press(screen.getByText('Show all treats'));
    expect(h.fetchPetTreats).toHaveBeenLastCalledWith({ pet: null, language: 'en', limit: 40 });
  });

  it('says when they could not be read, and tries again', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    h.fetchPetTreats.mockRejectedValueOnce(new Error('offline'));
    await render(<PetTreatsScreen />);
    expect(screen.getByText('Couldn’t load the treats')).toBeTruthy();
    h.fetchPetTreats.mockResolvedValueOnce({ cards: [card('a', ['dog'])], hasMore: false });
    await fireEvent.press(screen.getByText('Try again'));
    expect(screen.getByText('Treat a')).toBeTruthy();
  });
});

describe('the way there from the Hub', () => {
  it('is there only when there are enough treats, and is asked about once', async () => {
    h.petTreatsAvailable.mockResolvedValueOnce(false);
    const none = await renderHook(() => usePetTreatsAvailable());
    expect(none.result.current).toBe(false);

    h.petTreatsAvailable.mockResolvedValueOnce(true);
    const some = await renderHook(() => usePetTreatsAvailable());
    expect(some.result.current).toBe(true);
    const again = await renderHook(() => usePetTreatsAvailable());
    expect(again.result.current).toBe(true);
    expect(h.petTreatsAvailable).toHaveBeenCalledTimes(2);
  });
});
