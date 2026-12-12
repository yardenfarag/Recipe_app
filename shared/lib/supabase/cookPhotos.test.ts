import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addCookPhoto, fetchCookToAskAbout, removeCookPhoto } from './cookPhotos';

const mocks = vi.hoisted(() => {
  const calls: [string, unknown[]][] = [];
  const answer = { rows: [] as unknown[], error: null as unknown };
  const node: Record<string, unknown> = {};
  for (const method of ['select', 'is', 'not', 'gte', 'lte', 'order']) {
    node[method] = (...args: unknown[]) => {
      calls.push([method, args]);
      return node;
    };
  }
  node.limit = () => Promise.resolve({ data: answer.error ? null : answer.rows, error: answer.error });
  return { calls, answer, from: vi.fn(() => node), invoke: vi.fn() };
});

vi.mock('./client', () => ({ supabase: { from: mocks.from, functions: { invoke: mocks.invoke } } }));

beforeEach(() => {
  mocks.calls.length = 0;
  mocks.answer.rows = [];
  mocks.answer.error = null;
  mocks.invoke.mockReset();
});

describe('cook photos', () => {
  it('sends the photo for the recipe and returns what it shows now', async () => {
    mocks.invoke.mockResolvedValue({ data: { status: 'ok', cook_photo_url: 'https://x/mine.jpg', cook_photo_is_cover: false }, error: null });
    expect(await addCookPhoto('r1', 'abc')).toEqual({ cook_photo_url: 'https://x/mine.jpg', cook_photo_is_cover: false });
    expect(mocks.invoke).toHaveBeenCalledWith('cook-photo', { body: { action: 'add', recipe_id: 'r1', image_base64: 'abc' } });
  });

  it('throws when the server refuses or says nothing', async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: new Error('409') });
    await expect(addCookPhoto('r1', 'abc')).rejects.toThrow('409');
    mocks.invoke.mockResolvedValue({ data: null, error: null });
    await expect(removeCookPhoto('r1')).rejects.toThrow();
  });
});

describe('fetchCookToAskAbout', () => {
  it('asks about the last unanswered cook between an hour and three days old', async () => {
    const recipe = { id: 'r1', title: 'Shakshuka' };
    mocks.answer.rows = [{ id: 'c1', recipe }];
    expect(await fetchCookToAskAbout(new Date('2026-12-12T20:00:00Z'))).toEqual({ id: 'c1', recipe });
    expect(mocks.calls).toContainEqual(['is', ['verdict', null]]);
    expect(mocks.calls).toContainEqual(['gte', ['cooked_at', '2026-12-09T20:00:00.000Z']]);
    expect(mocks.calls).toContainEqual(['lte', ['cooked_at', '2026-12-12T19:00:00.000Z']]);
  });

  it('is null with nothing to ask', async () => {
    expect(await fetchCookToAskAbout()).toBeNull();
  });
});
