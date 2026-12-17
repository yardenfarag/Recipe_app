/** Picking from the Library for a meal plan or an event (PIN-243): treats for pets are never among the choices. */
import { renderHook } from '@testing-library/react-native';
import { describe, expect, it, vi } from 'vitest';

import { useWholeLibrary } from './useWholeLibrary';

const library = vi.hoisted(() => ({
  recipes: [{ id: 'soup' }, { id: 'biscuits', treat_for: ['dog'] }, { id: 'stew', treat_for: null }],
  loading: false,
  hasMore: false,
  error: null,
  ensureAllLoaded: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('@/hooks/useRecipes', () => ({ useRecipes: () => library }));

describe('useWholeLibrary', () => {
  it('leaves treats for pets out of the list and out of what it waits for', async () => {
    const { result } = await renderHook(() => useWholeLibrary());
    expect(result.current.recipes.map((recipe) => recipe.id)).toEqual(['soup', 'stew']);
    expect((await result.current.whenLoaded()).map((recipe) => recipe.id)).toEqual(['soup', 'stew']);
  });
});
