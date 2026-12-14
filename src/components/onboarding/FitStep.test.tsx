/**
 * The "Make every recipe yours?" step and the Library card's "Your version" mark, with the real English strings.
 * React Native Testing Library v14: render is async, always await it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { RecipeCard } from '@/components/RecipeCard';
import { FitStep } from '@/components/onboarding/FitStep';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { EMPTY_KITCHEN_PROFILE } from '@shared/lib/kitchenProfile';
import type { Recipe } from '@shared/types/recipe';

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/components/RecipeImage', () => ({ RecipeImage: () => null }));
vi.mock('@/components/CookieMark', () => ({ CookieMark: () => null }));
vi.mock('@/lib/recipeImageSource', () => ({ recipeImageSource: () => null }));
// The animation isn't under test: it ends on the swap's plain words.
vi.mock('@/components/recipe/SwapMoment', async () => {
  const { Text } = await import('react-native');
  return {
    SwapMoment: ({ swaps }: { swaps: { from: string; to: string | null }[] }) => (
      <Text>{swaps.map(({ from, to }) => `${from} > ${to}`).join()}</Text>
    ),
  };
});
vi.mock('react-native-reanimated', async () => {
  const { View } = await import('react-native');
  const entering: Record<string, () => unknown> = {};
  for (const step of ['duration', 'delay', 'springify', 'damping', 'stiffness']) entering[step] = () => entering;
  return { default: { View }, FadeInDown: entering, useReducedMotion: () => true };
});
vi.mock('expo-image', async () => {
  const { View } = await import('react-native');
  return { Image: (props: object) => <View {...props} /> };
});
vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native');
  return { LinearGradient: (props: object) => <View {...props} /> };
});
vi.mock('@expo/vector-icons/Ionicons', async () => {
  const { Text } = await import('react-native');
  return { default: () => <Text /> };
});
vi.mock('@expo/vector-icons/MaterialCommunityIcons', async () => {
  const { Text } = await import('react-native');
  return { default: () => <Text /> };
});

beforeAll(() => {
  initI18n('en');
});

describe('FitStep', () => {
  const vegan = { ...EMPTY_KITCHEN_PROFILE, diets: ['vegan' as const] };

  it('shows the sample recipe changed by their answers, and chooses nothing for them', async () => {
    await render(<FitStep profile={vegan} choice={null} onChoose={vi.fn()} />);
    expect(screen.getAllByText(/ > /).length).toBeGreaterThan(1);
    const [always, ask] = screen.getAllByRole('radio');
    expect(always.props.accessibilityState).toMatchObject({ checked: false });
    expect(ask.props.accessibilityState).toMatchObject({ checked: false });
    expect(always.props.accessibilityLabel).toContain('Recommended');
  });

  it('hands over the choice', async () => {
    const onChoose = vi.fn();
    await render(<FitStep profile={vegan} choice onChoose={onChoose} />);
    const [always, ask] = screen.getAllByRole('radio');
    expect(always.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(ask);
    expect(onChoose).toHaveBeenCalledWith(false);
  });
});

describe('RecipeCard: “Your version”', () => {
  const recipe = { id: 'r1', title: 'Creamy pasta', ingredients: [], instructions: [], total_time_minutes: 20 } as unknown as Recipe;

  it.each(['row', 'card'] as const)('is on a %s the cook made their own, and only there', async (variant) => {
    const { rerender } = await render(<RecipeCard recipe={recipe} variant={variant} onPress={vi.fn()} />);
    // On a photo the mark itself is hidden from a screen reader: the card's label says it.
    const mark = () => screen.queryByText('Your version', { includeHiddenElements: true });
    expect(mark()).toBeNull();
    await rerender(<RecipeCard recipe={{ ...recipe, own_version: true }} variant={variant} onPress={vi.fn()} />);
    expect(mark()).toBeTruthy();
    expect(screen.getByLabelText(/Creamy pasta.*Your version/)).toBeTruthy();
  });
});
