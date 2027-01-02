/**
 * The phone's shopping list (src/app/(tabs)/list.tsx): taking an item off and putting it back (PIN-256), and lines made
 * of several rows (PIN-257). Tests can't live
 * in src/app, where files are routes. React Native Testing Library v14: render and fireEvent are async.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

import ShoppingListScreen from '@/app/(tabs)/list';
import { initI18n } from '@/i18n/config';
import { getThemePackColors } from '@shared/constants/themes';
import { hideToast, subscribeToast, type ToastMessage } from '@shared/lib/toast';
import type { ShoppingListItem } from '@shared/types/shoppingList';

const h = vi.hoisted(() => ({
  kept: [] as ShoppingListItem[],
  /** The phone's storage is out of reach. */
  fail: false,
  keepStaple: vi.fn(),
  dropStaple: vi.fn(),
  library: { recipes: [] as unknown[] },
}));

vi.mock('expo-router', () => ({ router: { push: vi.fn(), navigate: vi.fn() } }));
vi.mock('@react-navigation/native', async () => {
  const { useEffect } = await import('react');
  return { useFocusEffect: (effect: () => void) => useEffect(effect, [effect]) };
});
vi.mock('react-native-safe-area-context', async () => {
  const { View } = await import('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});
// A guest's list, kept on the phone: no server at all.
vi.mock('@shared/lib/supabase/shoppingList', () => ({}));
vi.mock('@/lib/guestShoppingList', () => ({
  getGuestShoppingList: async () => h.kept,
  setGuestShoppingList: async (items: ShoppingListItem[]) => {
    if (h.fail) throw new Error('full');
    h.kept = items;
  },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null, migrationStatus: 'idle' }) }));
vi.mock('@/hooks/useHousehold', () => ({
  useHousehold: () => ({ household: null, refresh: vi.fn() }),
  useHouseholdChange: vi.fn(),
}));
vi.mock('@/hooks/useStaples', () => ({
  useStaples: () => ({ staples: [], keepStaple: h.keepStaple, dropStaple: h.dropStaple, stapleSaved: () => false }),
}));
vi.mock('@/hooks/usePantry', () => ({ usePantry: () => ({ items: [], reload: vi.fn(), add: vi.fn() }) }));
vi.mock('@/hooks/useRecipes', () => ({ useRecipes: () => h.library }));
vi.mock('@/hooks/useCollections', () => ({ useCollections: () => ({ collections: [] }) }));
vi.mock('@/hooks/useMeasurementPreference', () => ({ useMeasurementPreference: () => ({ system: 'original' }) }));
vi.mock('@/hooks/useUnitSystemPreference', () => ({ useUnitSystemPreference: () => ({ units: 'metric' }) }));
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en', ready: true }) }));
vi.mock('@/hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ isMediumUp: false }) }));
vi.mock('@/hooks/useThemePreference', () => ({
  useThemePreference: () => ({ colors: getThemePackColors('mist', 'light'), packId: 'mist', scheme: 'light' }),
}));
vi.mock('@/lib/interactionLog', () => ({ logTap: vi.fn() }));
vi.mock('@/lib/haptics', () => ({ haptics: { tick: vi.fn() } }));
vi.mock('@/lib/network', () => ({ isOffline: () => false }));
vi.mock('@/components/Screen', () => ({ Screen: ({ children }: { children?: unknown }) => children }));
vi.mock('@/components/ui/TopBar', () => ({ TopBar: () => null }));
vi.mock('@/components/PageSkeletons', () => ({ ShoppingListSkeleton: () => null }));
vi.mock('@/components/household/HouseholdAvatar', () => ({ MemberAvatar: () => null }));
vi.mock('@/components/household/ListHousehold', () => ({ HouseholdStrip: () => null, ShopTogetherPromo: () => null }));
vi.mock('@/components/SelectRecipesForShoppingListModal', () => ({ SelectRecipesForShoppingListModal: () => null }));
vi.mock('@/components/ConfirmDialog', () => ({ ConfirmDialog: () => null }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: () => null }));
vi.mock('@expo/vector-icons/MaterialCommunityIcons', () => ({ default: () => null }));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));

const line = (id: string, name: string): ShoppingListItem => ({
  id,
  name,
  quantity: null,
  unit: null,
  checked: false,
  created_at: `2026-12-01T00:00:0${id}.000Z`,
  updated_at: '2026-12-01T00:00:00.000Z',
});

let toast: ToastMessage | null = null;
beforeAll(() => {
  initI18n('en');
  subscribeToast((next) => {
    toast = next;
  });
});
beforeEach(() => {
  vi.clearAllMocks();
  hideToast();
  h.kept = [line('1', 'milk'), line('2', 'bread')];
  h.fail = false;
  h.library = { recipes: [] };
  vi.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(false);
});

async function choose(name: string, action: string) {
  await fireEvent.press(await screen.findByRole('button', { name: `More for ${name}` }));
  await fireEvent.press(screen.getByRole('button', { name: action }));
}
const row = (name: string) => screen.queryByRole('checkbox', { name });

it('takes an item off from its menu, and Undo puts it back, saved on the phone', async () => {
  await render(<ShoppingListScreen />);
  await choose('milk', 'Remove');
  await waitFor(() => expect(row('milk')).toBeNull());
  await waitFor(() => expect(toast).toMatchObject({ text: 'milk removed.', action: { label: 'Undo' } }));
  expect(h.kept.map((item) => item.name)).toEqual(['bread']);

  await act(async () => toast!.action!.onPress());
  expect(row('milk')).toBeTruthy();
  await waitFor(() => expect(h.kept.map((item) => item.name).sort()).toEqual(['bread', 'milk']));
});

it('undoing "I keep this" also takes it off the things kept at home', async () => {
  await render(<ShoppingListScreen />);
  await choose('bread', 'I keep this, Leave it off the list next time');
  await waitFor(() => expect(row('bread')).toBeNull());
  expect(h.keepStaple).toHaveBeenCalledWith('bread');
  await waitFor(() => expect(toast?.action?.label).toBe('Undo'));
  await act(async () => toast!.action!.onPress());
  expect(row('bread')).toBeTruthy();
  expect(h.dropStaple).toHaveBeenCalledWith('bread');
});

it('with a screen reader the offer waits above the list instead of going after a few seconds', async () => {
  vi.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValue(true);
  await render(<ShoppingListScreen />);
  await choose('milk', 'Remove');
  await fireEvent.press(await screen.findByText('Undo'));
  expect(toast).toBeNull();
  expect(row('milk')).toBeTruthy();
  expect(screen.queryByText('Undo')).toBeNull();
});

it('a removal that could not be saved is put back and says so, without an Undo', async () => {
  await render(<ShoppingListScreen />);
  await screen.findByRole('checkbox', { name: 'milk' });
  h.fail = true;
  await choose('milk', 'Remove');
  await waitFor(() => expect(toast).toMatchObject({ icon: 'error' }));
  expect(toast?.action).toBeUndefined();
  expect(row('milk')).toBeTruthy();
});

const boxes = () => screen.getAllByRole('checkbox').map((box) => box.props.accessibilityLabel);

it('one line for salt from three recipes: ticked whole, and taken apart for good', async () => {
  h.library = { recipes: [{ id: 'r1', title: 'Soup', source_language: 'en', ingredients: [{ name: 'Salt, for taste', quantity: 0, unit: 'to taste' }] }] };
  h.kept = [
    { ...line('1', 'Salt, for taste'), quantity: 2, unit: 'to taste', sourceRecipeIds: ['r1'] },
    { ...line('2', 'finely ground sea salt'), quantity: 1, unit: 'tsp', sourceRecipeIds: ['r2'] },
    { ...line('3', 'Fine sea salt'), quantity: 2, unit: 'tsp', sourceRecipeIds: ['r3'] },
  ];
  const { unmount } = await render(<ShoppingListScreen />);
  await waitFor(() => expect(boxes()).toEqual(['Fine sea salt, 3 tsp, From 3 recipes']));
  expect(screen.getByText('1 left · 0 checked')).toBeTruthy();

  await fireEvent.press(screen.getByRole('checkbox'));
  await waitFor(() => expect(h.kept.every((item) => item.checked)).toBe(true));
  await fireEvent.press(screen.getByRole('checkbox'));
  await waitFor(() => expect(h.kept.some((item) => item.checked)).toBe(false));

  await fireEvent.press(screen.getByText('From 3 recipes'));
  expect(screen.getByLabelText('Salt, for taste, to taste, Soup')).toBeTruthy();
  expect(screen.getByLabelText('Fine sea salt, 2 tsp, A recipe')).toBeTruthy();
  await fireEvent.press(screen.getByText('Keep separate'));
  // On iOS the list changes once the sheet has gone.
  await waitFor(() => expect(h.kept.map((item) => item.lineGroup)).toEqual(['separate', 'separate', 'separate']), { timeout: 3000 });
  expect(boxes()).toHaveLength(3);

  // The app opened again.
  await unmount();
  await render(<ShoppingListScreen />);
  await waitFor(() => expect(boxes()).toHaveLength(3));
});

it('typing something already listed joins its line, and the notice can take it apart', async () => {
  h.kept = [{ ...line('1', 'fine sea salt'), quantity: 1, unit: 'tsp' }, line('2', 'bread')];
  await render(<ShoppingListScreen />);
  await screen.findByRole('checkbox', { name: 'bread' });
  await fireEvent.changeText(screen.getByLabelText('Item name'), 'Salt');
  expect(screen.getByText('Already on your list: fine sea salt')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add item' }));
  expect(boxes()).toEqual(['bread', 'fine sea salt, 1 tsp, 2 lines in one']);
  await fireEvent.press(screen.getByText('Keep separate'));
  await waitFor(() => expect(boxes()).toHaveLength(3));
});

it('shows a recipe’s items in the app’s language, and removes a line with everything in it', async () => {
  h.library = {
    recipes: [
      {
        id: 'r1',
        title: 'מרק',
        source_language: 'he',
        ingredients: [{ name: 'גזר לבן, קצוץ', quantity: 2, unit: '' }],
        translations: { en: { title: 'Soup', ingredients: [{ name: 'parsnip, chopped', quantity: 2, unit: '' }] } },
      },
    ],
  };
  h.kept = [
    { ...line('1', 'גזר לבן, קצוץ'), quantity: 2, sourceRecipeIds: ['r1'] },
    { ...line('2', 'parsnip, chopped'), quantity: 2, sourceRecipeIds: ['r1'] },
  ];
  await render(<ShoppingListScreen />);
  await waitFor(() => expect(boxes()).toEqual(['parsnip, 4, 2 lines in one']));
  await choose('parsnip', 'Remove');
  await waitFor(() => expect(h.kept).toEqual([]));
  await act(async () => toast!.action!.onPress());
  await waitFor(() => expect(h.kept).toHaveLength(2));
});
