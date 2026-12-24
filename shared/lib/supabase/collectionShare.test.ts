import { FunctionsHttpError } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { homeCounts } from '../homeCounts';
import { fetchSharedCollection, isLinkGone, saveSharedCollection, saveSharedCollectionRecipe, shareCollection } from './collectionShare';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ supabase: { functions: { invoke } } }));

const answer = (data: unknown) => invoke.mockResolvedValue({ data, error: null });
const refuse = (code: string) =>
  invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(new Response(JSON.stringify({ status: 'failed', code, message: 'No' }), { status: 404 })) });

beforeEach(() => {
  invoke.mockReset();
  vi.restoreAllMocks();
});

describe('the link to a collection', () => {
  it('is on the site, with how many recipes are on it', async () => {
    answer({ token: 'tok', count: 50, total: 57 });
    expect(await shareCollection('c1')).toEqual({ url: 'https://pinch-app.io/c/tok', count: 50, total: 57 });
    expect(invoke).toHaveBeenCalledWith('collection-share', { body: { action: 'share', collection_id: 'c1' } });
  });

  it('tells a link that is gone from one that could not be read', async () => {
    refuse('share_not_found');
    expect(await fetchSharedCollection('tok').catch(isLinkGone)).toBe(true);
    refuse('share_unavailable');
    expect(await fetchSharedCollection('tok').catch(isLinkGone)).toBe(false);
    invoke.mockResolvedValue({ data: null, error: new Error('offline') });
    expect(await fetchSharedCollection('tok').catch(isLinkGone)).toBe(false);
  });

  it('saving counts only the recipes that are new', async () => {
    const bump = vi.spyOn(homeCounts, 'bump').mockImplementation(() => undefined);
    answer({ recipe_ids: ['r1', 'r2', 'r3'], added: 2, collection_id: 'c9' });
    expect(await saveSharedCollection('tok')).toEqual({ collectionId: 'c9', added: 2 });
    expect(bump).toHaveBeenCalledWith(2);
    answer({ recipe_ids: ['r1'], added: 0, collection_id: null });
    expect(await saveSharedCollectionRecipe('tok', 'x')).toEqual({ recipeId: 'r1', added: false });
    expect(invoke).toHaveBeenLastCalledWith('collection-share', { body: { action: 'save', token: 'tok', recipe_id: 'x' } });
  });
});
