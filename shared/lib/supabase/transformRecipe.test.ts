import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  partialTakesOf,
  REMIX_CLIENT_TIMEOUT_MS,
  REMIX_RECOVER_AFTER_MS,
  REMIX_RECOVER_EVERY_MS,
  REMIX_STREAM_READ_AFTER_MS,
  REMIX_STREAM_READ_EVERY_MS,
  setRemixFetch,
  type RemixTake,
  transformRecipe,
  type RemixFetch,
  type TransformRecipeResult,
} from './transformRecipe';

// vi.mock is hoisted above the imports, so ./transformRecipe gets this client.
const functions = vi.hoisted(() => ({ invoke: vi.fn() }));
const query = vi.hoisted(() => {
  const chain: Record<string, ReturnType<typeof vi.fn>> = {};
  for (const method of ['select', 'eq', 'abortSignal']) chain[method] = vi.fn(() => chain);
  chain.maybeSingle = vi.fn();
  return chain;
});
const from = vi.hoisted(() => vi.fn(() => query));
const auth = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock('./client', () => ({
  supabase: { functions, from, auth },
  supabaseEndpoint: () => ({ url: 'https://project.supabase.co', key: 'publishable-key' }),
}));

const RECIPE = { title: 'Soup', servings: 2, ingredients: [{ name: 'tomato', quantity: 2, unit: '' }], instructions: [] };
const OK: TransformRecipeResult = {
  status: 'ok',
  recipe: { ingredients: [], instructions: [], servings: 2, summary: 'Vegan.' },
};
const never = () => new Promise(() => undefined);

describe('transformRecipe: a lost answer (PIN-204)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('sends a request id and returns the answer as before', async () => {
    functions.invoke.mockResolvedValue({ data: OK, error: null });
    await expect(transformRecipe('vegan', RECIPE, undefined, { takes: 3 })).resolves.toEqual(OK);
    const body = functions.invoke.mock.calls[0][1].body;
    expect(body.request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.takes).toBe(3);
    expect(from).not.toHaveBeenCalled();
  });

  it('asks for a translation of the adapted text only with translateTo (PIN-218)', async () => {
    functions.invoke.mockResolvedValue({ data: OK, error: null });
    const recipe = { ...RECIPE, source_language: 'en' };
    await transformRecipe('vegan', recipe, 'Vegan', { kitchenAutoApply: true, translateTo: 'he' });
    expect(functions.invoke.mock.calls[0][1].body).toMatchObject({ translate_to: 'he', recipe: { source_language: 'en' } });
    await transformRecipe('vegan', recipe, 'Vegan', { kitchenAutoApply: true });
    expect(functions.invoke.mock.calls[1][1].body).not.toHaveProperty('translate_to');
  });

  it('reads the kept answer when the response never arrives', async () => {
    functions.invoke.mockImplementation(never);
    query.maybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { response: OK }, error: null });
    const result = transformRecipe('vegan', RECIPE, undefined, { takes: 3 });
    await vi.advanceTimersByTimeAsync(REMIX_RECOVER_AFTER_MS + REMIX_RECOVER_EVERY_MS + 100);
    await expect(result).resolves.toEqual(OK);
    expect(from).toHaveBeenCalledWith('remix_results');
    expect(query.eq).toHaveBeenCalledWith('request_id', functions.invoke.mock.calls[0][1].body.request_id);
  });

  it('keeps reading when a read hangs, and times out when nothing ever comes', async () => {
    functions.invoke.mockImplementation(never);
    query.maybeSingle.mockImplementation(never);
    const result = transformRecipe('vegan', RECIPE);
    await vi.advanceTimersByTimeAsync(REMIX_CLIENT_TIMEOUT_MS + 100);
    await expect(result).resolves.toMatchObject({ status: 'failed', code: 'client_timeout' });
    expect(query.maybeSingle.mock.calls.length).toBeGreaterThan(3);
  });

  it('does not read before the answer is due', async () => {
    let answer: (value: unknown) => void = () => undefined;
    functions.invoke.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    const result = transformRecipe('vegan', RECIPE);
    await vi.advanceTimersByTimeAsync(REMIX_RECOVER_AFTER_MS - 1000);
    answer({ data: OK, error: null });
    await expect(result).resolves.toEqual(OK);
    expect(from).not.toHaveBeenCalled();
  });
});

describe('transformRecipe through the app own fetch (PIN-204)', () => {
  const response = (status: number, body: unknown) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    auth.getSession.mockResolvedValue({ data: { session: { access_token: 'user-token' } } });
  });
  afterEach(() => {
    setRemixFetch(null);
    vi.useRealTimers();
  });

  it('posts to the function with the user token and returns the answer', async () => {
    const fetchImpl = vi.fn<RemixFetch>(async () => response(200, OK));
    setRemixFetch(fetchImpl);
    await expect(transformRecipe('vegan', RECIPE, undefined, { takes: 3 })).resolves.toEqual(OK);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://project.supabase.co/functions/v1/transform-recipe');
    expect(init.method).toBe('POST');
    expect(init.headers.authorization).toBe('Bearer user-token');
    expect(init.headers.apikey).toBe('publishable-key');
    expect(JSON.parse(init.body!)).toMatchObject({ variant: 'vegan', takes: 3, request_id: expect.any(String) });
    expect(functions.invoke).not.toHaveBeenCalled();
  });

  it('reads the kept answer through the same fetch when the answer is lost', async () => {
    const fetchImpl = vi.fn<RemixFetch>(async (url) =>
      url.includes('/functions/') ? new Promise(() => undefined) : response(200, [{ response: OK }]),
    );
    setRemixFetch(fetchImpl);
    const result = transformRecipe('vegan', RECIPE);
    await vi.advanceTimersByTimeAsync(REMIX_RECOVER_AFTER_MS + 100);
    await expect(result).resolves.toEqual(OK);
    const read = fetchImpl.mock.calls.find(([url]) => url.includes('/rest/v1/remix_results'));
    expect(read?.[0]).toMatch(/request_id=eq\.[0-9a-f-]{36}$/);
    expect(from).not.toHaveBeenCalled();
  });

  it('turns an error body into a failed result with its code', async () => {
    setRemixFetch(async () => response(429, { code: 'recipe_limit', message: 'recipe_limit' }));
    await expect(transformRecipe('vegan', RECIPE)).resolves.toMatchObject({ status: 'failed', code: 'recipe_limit' });
  });

  it('asks the cook to sign in when there is no session', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    setRemixFetch(vi.fn<RemixFetch>());
    await expect(transformRecipe('vegan', RECIPE)).resolves.toMatchObject({ status: 'failed', code: 'auth_required' });
  });
});

describe('transformRecipe: takes as they arrive (PIN-206)', () => {
  const take = (id: string, name: string): RemixTake => ({
    id,
    name,
    summary: `${name}.`,
    key_swaps: [],
    recipe: { ingredients: [], instructions: [], servings: 2, summary: `${name}.` },
  });
  const T1 = take('t1', 'Crispy tofu');
  const T2 = take('t2', 'Seitan tenders');

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('asks the server to stream, and passes on each longer list of takes once', async () => {
    let answer: (value: unknown) => void = () => undefined;
    functions.invoke.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    query.maybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { response: null, partial_takes: [T1] }, error: null })
      .mockResolvedValueOnce({ data: { response: null, partial_takes: [T1] }, error: null })
      .mockResolvedValue({ data: { response: null, partial_takes: [T1, T2] }, error: null });
    const onTakes = vi.fn();
    const result = transformRecipe('vegan', RECIPE, undefined, { takes: 3, onTakes });
    expect(functions.invoke.mock.calls[0][1].body.stream).toBe(true);
    await vi.advanceTimersByTimeAsync(REMIX_STREAM_READ_AFTER_MS + REMIX_STREAM_READ_EVERY_MS * 4 + 100);
    expect(query.select).toHaveBeenCalledWith('response,partial_takes');
    expect(onTakes.mock.calls.map(([takes]) => takes.map((t: RemixTake) => t.id))).toEqual([['t1'], ['t1', 't2']]);
    const whole = { ...OK, takes: [T1, T2] };
    answer({ data: whole, error: null });
    await expect(result).resolves.toEqual(whole);
  });

  it('ends with the whole answer from the kept row once it is there', async () => {
    functions.invoke.mockImplementation(never);
    const whole = { ...OK, takes: [T1, T2] };
    query.maybeSingle
      .mockResolvedValueOnce({ data: { response: null, partial_takes: [T1] }, error: null })
      .mockResolvedValue({ data: { response: whole, partial_takes: [T1, T2] }, error: null });
    const result = transformRecipe('vegan', RECIPE, undefined, { takes: 3, onTakes: vi.fn() });
    await vi.advanceTimersByTimeAsync(REMIX_STREAM_READ_AFTER_MS + REMIX_STREAM_READ_EVERY_MS + 100);
    await expect(result).resolves.toEqual(whole);
  });

  it('keeps the takes it saw when the whole answer never comes', async () => {
    functions.invoke.mockImplementation(never);
    query.maybeSingle
      .mockResolvedValueOnce({ data: { response: null, partial_takes: [T1] }, error: null })
      .mockImplementation(never);
    const result = transformRecipe('vegan', RECIPE, undefined, { takes: 3, onTakes: vi.fn() });
    await vi.advanceTimersByTimeAsync(REMIX_CLIENT_TIMEOUT_MS + 100);
    await expect(result).resolves.toEqual({ status: 'ok', variant: 'vegan', recipe: T1.recipe, takes: [T1] });
  });

  it('does not stream one take, or without onTakes', async () => {
    functions.invoke.mockResolvedValue({ data: OK, error: null });
    await transformRecipe('custom', RECIPE, 'no nuts', { takes: 1, onTakes: vi.fn() });
    await transformRecipe('vegan', RECIPE, undefined, { takes: 3 });
    for (const [, { body }] of functions.invoke.mock.calls) expect(body.stream).toBeUndefined();
  });

  it('partialTakesOf takes only a list of takes in the app shape', () => {
    expect(partialTakesOf([T1])).toEqual([T1]);
    expect(partialTakesOf([])).toBeNull();
    expect(partialTakesOf(null)).toBeNull();
    expect(partialTakesOf([{ id: 't1' }])).toBeNull();
    expect(partialTakesOf({ takes: [T1] })).toBeNull();
  });
});
