/**
 * The recipe's ingredient rows when an ingredient is listed twice in a recipe without headings.
 * React Native Testing Library v14: render is async, always await it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, expect, it, vi } from 'vitest';

import { RecipeIngredientList, type IngredientRowData } from '@/components/recipe/RecipeIngredientList';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/components/recipe/SnapReveal', () => ({ RevealView: () => null }));
// These import native modules, or ship JSX in .js that Vitest can't parse.
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));

const row = (name: string, amount: string, extra: Partial<IngredientRowData> = {}): IngredientRowData => ({
  key: `${name}-${amount}`, name, amount, isPinch: false, avoid: null, updating: false, heading: null, alsoIn: [], repeatOf: null, note: null, ...extra,
});

beforeAll(() => {
  initI18n('en');
});

it('shows a repeat under the first row, and swaps it by its own place in the recipe', async () => {
  const onSwap = vi.fn();
  await render(
    <RecipeIngredientList
      rows={[
        row('soy sauce, divided', '1 cup'),
        row('gochujang', '1½ tbsp'),
        row('salt', '1 tsp'),
        row('soy sauce (for marinade)', '½ cup', { repeatOf: 0, note: 'for marinade' }),
        row('gochujang', '½ tbsp', { key: 'again', repeatOf: 1 }),
        row('salt', '', { key: 'salt again', repeatOf: 2 }),
      ]}
      direction="ltr"
      rowDirection="row"
      onSwap={onSwap}
      updatingLabel=""
    />,
  );
  // The name once, then what the second amount is for. Only an amount without a note reads as extra.
  expect(screen.getAllByText('gochujang')).toHaveLength(1);
  expect(screen.queryByText('soy sauce (for marinade)')).toBeNull();
  expect(screen.getByText('for marinade')).toBeTruthy();
  expect(screen.getByText('½ cup', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText('+ ½ tbsp', { includeHiddenElements: true })).toBeTruthy();
  // A repeat with no amount and no note adds no line.
  const swaps = screen.getAllByRole('button');
  expect(swaps).toHaveLength(5);
  await fireEvent.press(swaps[1]);
  expect(onSwap).toHaveBeenCalledWith(3);
});
