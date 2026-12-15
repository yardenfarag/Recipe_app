import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createRecipeShare, getRecipeShare, getShareVersion, recipeShareLandingUrl } from './recipeShare';

const invoke = vi.hoisted(() => vi.fn());

// vi.mock is hoisted above the imports.
vi.mock('./client', () => ({ supabase: { functions: { invoke } } }));

beforeEach(() => invoke.mockReset());

const sent = () => invoke.mock.calls[0][1].body;

describe('recipeShareLandingUrl', () => {
  it('always uses the domain the apps claim for universal links', () => {
    expect(recipeShareLandingUrl('AbC_-123')).toBe('https://pinch-app.io/s/AbC_-123');
  });
});

describe('sharing your own version (PIN-238)', () => {
  it('sends what the cook chose, and nothing extra for an unchanged recipe', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', token: 'tok' }, error: null });
    await createRecipeShare('r1');
    expect(sent()).toEqual({ action: 'create', recipe_id: 'r1' });
    invoke.mockClear();
    await createRecipeShare('r1', { swaps: true, name: 'Dana' });
    expect(sent()).toEqual({ action: 'create', recipe_id: 'r1', version: { swaps: true, name: 'Dana' } });
  });

  it('reads what a link would show, and what was chosen before', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', shared: true, version: { swaps: [{ from: 'Cream', to: null }], choice: { swaps: true, name: 'Dana' } } }, error: null });
    expect(await getShareVersion('r1')).toEqual({
      status: 'ok',
      version: { swaps: [{ from: 'Cream', to: null }], choice: { swaps: true, name: 'Dana' } },
    });
    expect(sent()).toEqual({ action: 'status', recipe_id: 'r1' });

    invoke.mockResolvedValue({ data: { status: 'ok', shared: false, version: { swaps: [], choice: null } }, error: null });
    expect(await getShareVersion('r1')).toEqual({ status: 'ok', version: { swaps: [], choice: null } });
  });

  it('has nothing to choose when the server knows no version, or is from before this', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', shared: false }, error: null });
    expect(await getShareVersion('r1')).toEqual({ status: 'ok', version: null });
    invoke.mockResolvedValue({ data: null, error: new Error('offline') });
    expect(await getShareVersion('r1')).toMatchObject({ status: 'failed' });
  });

  it('gives a friend the version beside the recipe, and null on older links', async () => {
    const recipe = { title: 'Soup' };
    invoke.mockResolvedValue({ data: { status: 'ok', token: 'tok', recipe, version: { swaps: [], name: 'Dana' } }, error: null });
    expect(await getRecipeShare('tok')).toEqual({ status: 'ok', token: 'tok', recipe, version: { swaps: [], name: 'Dana' } });
    invoke.mockResolvedValue({ data: { status: 'ok', token: 'tok', recipe }, error: null });
    expect(await getRecipeShare('tok')).toMatchObject({ version: null });
  });
});
