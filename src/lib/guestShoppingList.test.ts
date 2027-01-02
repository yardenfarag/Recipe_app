import { expect, it, vi } from 'vitest';

import { getGuestShoppingList, setGuestShoppingList } from './guestShoppingList';

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
  },
}));

it('keeps the choice of line with the list (ADR 057)', async () => {
  const at = '2027-01-01T00:00:00.000Z';
  const item = (id: string, lineGroup?: string) => ({
    id,
    name: 'salt',
    quantity: null,
    unit: null,
    checked: false,
    created_at: at,
    updated_at: at,
    ...(lineGroup ? { lineGroup } : {}),
  });
  await setGuestShoppingList([item('a', 'separate'), item('b')]);
  const [kept, plain] = await getGuestShoppingList();
  expect(kept.lineGroup).toBe('separate');
  expect(plain).not.toHaveProperty('lineGroup');
});
