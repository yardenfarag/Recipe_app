import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  REMIX_CLIENT_TIMEOUT_MS,
  REMIX_RECOVER_AFTER_MS,
  REMIX_RECOVER_EVERY_MS,
  setRemixFetch,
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
