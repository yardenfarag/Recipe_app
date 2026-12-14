import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Recipe, RecipeCheckNote } from '../types/recipe';
import { recipeNotesIn, watchForLateNotes } from './recipeNotes';

vi.mock('./supabase/recipes', () => ({ fetchRecipeNotes: vi.fn() }));

const heat: RecipeCheckNote = {
  kind: 'missing_heat',
  message: "The recipe doesn't say how hot the oven should be.",
  translations: { he: 'לא כתוב באיזו טמפרטורה לאפות.' },
};

describe('recipeNotesIn', () => {
  it("gives the app's language, or the recipe's own words without a translation", () => {
    expect(recipeNotesIn({ check_notes: [heat] }, 'he')).toEqual(['לא כתוב באיזו טמפרטורה לאפות.']);
    expect(recipeNotesIn({ check_notes: [heat] }, 'ru')).toEqual([heat.message]);
  });

  it('has nothing to show for a recipe that was not checked, is fine, or was dismissed', () => {
    expect(recipeNotesIn({}, 'en')).toEqual([]);
    expect(recipeNotesIn({ check_notes: null }, 'en')).toEqual([]);
    expect(recipeNotesIn({ check_notes: [] }, 'en')).toEqual([]);
  });

  it('skips what it cannot read', () => {
    expect(recipeNotesIn({ check_notes: [null, {}, { message: ' ' }, heat] as never }, 'en')).toEqual([heat.message]);
    expect(recipeNotesIn({ check_notes: 'salt' as never }, 'en')).toEqual([]);
  });
});

describe('watchForLateNotes', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const justSaved = (over: Partial<Recipe> = {}) => ({
    id: 'r1',
    extraction_status: 'full' as const,
    created_at: new Date().toISOString(),
    ...over,
  });

  it('asks once for a recipe saved a moment ago', async () => {
    const onNotes = vi.fn();
    const fetchNotes = vi.fn().mockResolvedValue([heat]);
    watchForLateNotes(justSaved(), onNotes, fetchNotes);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchNotes).toHaveBeenCalledExactlyOnceWith('r1');
    expect(onNotes).toHaveBeenCalledExactlyOnceWith([heat]);
  });

  it('does not ask for a checked, partial or older recipe', async () => {
    const fetchNotes = vi.fn().mockResolvedValue([heat]);
    const older = new Date(Date.now() - 5 * 60_000).toISOString();
    for (const recipe of [{ check_notes: [] }, { extraction_status: 'partial' as const }, { created_at: older }, { created_at: undefined }]) {
      watchForLateNotes(justSaved(recipe), vi.fn(), fetchNotes);
    }
    await vi.advanceTimersByTimeAsync(30_000);
    expect(fetchNotes).not.toHaveBeenCalled();
  });

  it('says nothing when the page is gone, the check found nothing, or the read fails', async () => {
    const onNotes = vi.fn();
    watchForLateNotes(justSaved(), onNotes, vi.fn().mockResolvedValue([heat]))();
    watchForLateNotes(justSaved(), onNotes, vi.fn().mockResolvedValue([]));
    watchForLateNotes(justSaved(), onNotes, vi.fn().mockRejectedValue(new Error('offline')));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onNotes).not.toHaveBeenCalled();
  });
});
