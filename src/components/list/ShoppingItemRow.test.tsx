/**
 * One line of the phone's shopping list, and the menu behind its "more" button (PIN-256).
 * React Native Testing Library v14: render is async, always await it.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeAll, expect, it, vi } from 'vitest';

import { ShoppingItemRow } from '@/components/list/ShoppingItemRow';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { shoppingLines } from '@shared/lib/shopping/lines';
import type { ShoppingListItem } from '@shared/types/shoppingList';

vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist' }),
}));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/components/household/HouseholdAvatar', () => ({ MemberAvatar: () => null }));
vi.mock('@/lib/haptics', () => ({ haptics: { tick: vi.fn() } }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));

const LONG = 'chickpeas, drained, rinsed and patted very dry with kitchen paper';
const lineOf = (...items: ShoppingListItem[]) => shoppingLines(items, { language: 'en' })[0];
const item: ShoppingListItem = {
  id: 'a',
  name: LONG,
  quantity: 400,
  unit: 'g',
  checked: false,
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
};

beforeAll(() => {
  initI18n('en');
});

it('ticks on a tap, opens the menu from its one button or a long press, and never cuts the name short', async () => {
  const on = { onToggle: vi.fn(), onMore: vi.fn(), onCombine: vi.fn(), onOriginals: vi.fn() };
  await render(<ShoppingItemRow line={lineOf(item)} amount="400 g" addedBy={null} {...on} />);
  const row = screen.getByRole('checkbox', { name: `${LONG}, 400 g` });
  await fireEvent.press(row);
  expect(on.onToggle).toHaveBeenCalledTimes(1);

  expect(screen.getAllByRole('button')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('button', { name: `More for ${LONG}` }));
  await fireEvent(row, 'longPress');
  await fireEvent(row, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
  expect(on.onMore).toHaveBeenCalledTimes(3);
  expect(screen.getByText(LONG).props.numberOfLines).toBeUndefined();
});

it('offers to combine with a line that may be the same thing', async () => {
  const onCombine = vi.fn();
  await render(
    <ShoppingItemRow
      line={{ ...lineOf(item), alike: ['b'] }}
      amount={null}
      addedBy={null}
      onToggle={vi.fn()}
      onMore={vi.fn()}
      onCombine={onCombine}
      onOriginals={vi.fn()}
    />,
  );
  await fireEvent.press(screen.getByText('Also listed · 2'));
  expect(onCombine).toHaveBeenCalledTimes(1);
});

it('says how many recipes a line came from, and opens them, also for a screen reader', async () => {
  const on = { onToggle: vi.fn(), onMore: vi.fn(), onCombine: vi.fn(), onOriginals: vi.fn() };
  const line = lineOf({ ...item, name: 'onion', sourceRecipeIds: ['r1'] }, { ...item, id: 'b', name: 'onion, diced', sourceRecipeIds: ['r2'] });
  await render(<ShoppingItemRow line={line} amount="800 g" addedBy={null} {...on} />);
  await fireEvent.press(screen.getByText('From 2 recipes'));
  await fireEvent(screen.getByRole('checkbox', { name: 'onion, 800 g, From 2 recipes' }), 'accessibilityAction', {
    nativeEvent: { actionName: 'originals' },
  });
  expect(on.onOriginals).toHaveBeenCalledTimes(2);
  expect(on.onToggle).not.toHaveBeenCalled();
});
