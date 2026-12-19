import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FunctionsHttpError } from '@supabase/supabase-js';

import { askRecipe, askRequestKey } from './askRecipe';
import { NO_RESPONSE_CODE } from './extractRecipe';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('./client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));

const keys: string[] = [];
const context = {
  getOrCreateRequestId: async (key: string) => {
    keys.push(key);
    return 'request-1';
  },
  getAppLanguage: () => 'he',
};

describe('askRecipe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    keys.length = 0;
  });

  it('sends the cleaned ask, the request id and the language, and keeps one id for the same words', async () => {
    mocks.invoke.mockResolvedValue({ data: { status: 'full', platform: 'unknown', recipe: { title: 'x' } }, error: null });
    const result = await askRecipe(context, '  Shakshuka for 2 ', 'he');
    expect(mocks.invoke).toHaveBeenCalledWith('ask-recipe', {
      body: { ask: 'Shakshuka for 2', request_id: 'request-1', language: 'he' },
      signal: expect.any(AbortSignal),
    });
    expect(keys).toEqual([askRequestKey('shakshuka for 2')]);
    expect(result.request_id).toBe('request-1');
  });

  it('sends the answers on the second call', async () => {
    mocks.invoke.mockResolvedValue({ data: { status: 'full', platform: 'unknown' }, error: null });
    const clarification = { answers: [{ question: 'Meat or dairy?', answer: 'Meat', other: false }], skipped: false };
    await askRecipe(context, 'something for Friday', 'en', clarification);
    expect(mocks.invoke.mock.calls[0][1].body.clarification).toEqual(clarification);
  });

  it('keeps only questions that are real choices', async () => {
    mocks.invoke.mockResolvedValue({
      data: { status: 'needs_clarification', platform: 'unknown', questions: [{ question: 'Hot?', options: ['Yes'] }, { question: 'Meat or dairy?', options: ['Meat', 'Dairy'] }] },
      error: null,
    });
    const result = await askRecipe(context, 'something', 'en');
    expect(result.questions).toEqual([{ question: 'Meat or dairy?', options: ['Meat', 'Dairy'] }]);
  });

  it('questions with no usable choice are no answer, not an empty sheet', async () => {
    mocks.invoke.mockResolvedValue({ data: { status: 'needs_clarification', platform: 'unknown', questions: [] }, error: null });
    expect((await askRecipe(context, 'something', 'en')).code).toBe(NO_RESPONSE_CODE);
  });

  it('turns an error answer into a failed result with its code', async () => {
    const response = new Response(JSON.stringify({ status: 'failed', code: 'daily_limit', message: 'daily_limit' }), { status: 429 });
    mocks.invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(response) });
    const result = await askRecipe(context, 'soup', 'en');
    expect([result.status, result.code, result.request_id]).toEqual(['failed', 'daily_limit', 'request-1']);
  });

  it('never throws', async () => {
    mocks.invoke.mockRejectedValue(new Error('offline'));
    expect((await askRecipe(context, 'soup', 'en')).code).toBe(NO_RESPONSE_CODE);
  });
});
