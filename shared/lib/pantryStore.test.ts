import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PantryItem } from '../types/pantry';

const server = vi.hoisted(() => ({
  fetchPantryItems: vi.fn(),
  upsertPantryItems: vi.fn(),
  deletePantryItems: vi.fn(),
  movePantryItem: vi.fn(),
  renamePantryItem: vi.fn(),
}));
vi.mock('./supabase/pantry', () => server);

import { createPantryStore } from './pantryStore';

const item = (id: string, name: string, more: Partial<PantryItem> = {}): PantryItem => ({
  id,
  name,
  nameEn: '',
  brand: '',
  place: 'fridge',
  aisle: 'other',
  source: 'manual',
  addedAt: 'x',
  lastSeenAt: 'x',
  ...more,
});

beforeEach(() => {
  for (const mock of Object.values(server)) mock.mockReset().mockResolvedValue(undefined);
  server.fetchPantryItems.mockResolvedValue([item('1', 'milk')]);
  server.upsertPantryItems.mockImplementation(async (_user: string, rows: { name: string }[]) =>
    rows.map((row) => item(`saved-${row.name}`, row.name)),
  );
});

async function openPantry() {
  const pantry = createPantryStore('me');
  await pantry.refresh();
  return pantry;
}
const eggs = { name: 'eggs', place: 'fridge' as const, source: 'manual' as const };

describe('createPantryStore', () => {
  it('shows an added item at once, then the saved one in its place', async () => {
    const pantry = await openPantry();
    const save = pantry.add([eggs]);
    expect(pantry.get().map((row) => row.name)).toEqual(['milk', 'eggs']);
    await save;
    expect(pantry.get().map((row) => row.id)).toEqual(['1', 'saved-eggs']);
  });

  it('does not show a product twice when it is there already', async () => {
    server.upsertPantryItems.mockResolvedValue([item('1', 'milk', { lastSeenAt: 'now' })]);
    const pantry = await openPantry();
    const save = pantry.add([{ ...eggs, name: 'Milk' }]);
    expect(pantry.get()).toHaveLength(1);
    await save;
    expect(pantry.get().map((row) => row.lastSeenAt)).toEqual(['now']);
  });

  it('an item removed before it was saved is removed under its real id, and never comes back on screen', async () => {
    const pantry = await openPantry();
    const save = pantry.add([eggs]);
    const temporary = pantry.get()[1].id;
    const seen: string[][] = [];
    pantry.subscribe(() => seen.push(pantry.get().map((row) => row.name)));
    const remove = pantry.remove([temporary]);
    await Promise.all([save, remove]);
    expect(server.deletePantryItems).toHaveBeenCalledWith(['saved-eggs']);
    expect(seen.every((names) => names.join() === 'milk')).toBe(true);
  });

  it('puts a removed or moved item back when saving fails', async () => {
    const offline = new TypeError('Failed to fetch');
    const pantry = await openPantry();
    server.deletePantryItems.mockRejectedValue(offline);
    server.movePantryItem.mockRejectedValue(offline);
    const remove = pantry.remove(['1']);
    expect(pantry.get()).toEqual([]);
    await expect(remove).rejects.toBe(offline);
    const move = pantry.move('1', 'freezer');
    expect(pantry.get()[0].place).toBe('freezer');
    await expect(move).rejects.toBe(offline);
    expect(pantry.get()).toEqual([item('1', 'milk')]);
  });
});
