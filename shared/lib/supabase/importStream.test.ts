import { beforeEach, describe, expect, it, vi } from 'vitest';

import { extractRecipe, type ImportProgress, NO_RESPONSE_CODE } from './extractRecipe';
import type { StreamFetch } from './importStream';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), session: vi.fn() }));

vi.mock('./client', () => ({
  supabase: { functions: { invoke: mocks.invoke }, auth: { getSession: mocks.session } },
  supabaseEndpoint: () => ({ url: 'https://x.test', key: 'anon' }),
}));

const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const full = { status: 'full', platform: 'web', recipe: { title: 'מרק' }, tokens_charged: 1 };
const result = event({ type: 'result', http_status: 200, body: full });

/** A fetch that answers with these pieces. `drop`: the connection breaks after them. */
function answering(pieces: string[], { ok = true, drop = false } = {}) {
  const chunks = pieces.map((piece) => new TextEncoder().encode(piece));
  return vi.fn<StreamFetch>(async () => ({
    ok,
    text: async () => pieces.join(''),
    body: {
      getReader: () => ({
        read: async () => {
          const value = chunks.shift();
          if (value) return { done: false, value };
          if (drop) throw new Error('dropped');
          return { done: true };
        },
      }),
    },
  }));
}

const url = 'https://example.com/soup';
const importWith = async (streamFetch: StreamFetch) => {
  const seen: ImportProgress[] = [];
  const context = { getOrCreateRequestId: async () => 'request-1', getAppLanguage: () => 'he', streamFetch };
  const answer = await extractRecipe(context, url, { onProgress: (now) => seen.push(now) });
  return { answer, seen };
};

describe('an import that reports its stages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue({ data: { session: { access_token: 'token' } } });
    mocks.invoke.mockResolvedValue({ data: full, error: null });
  });

  it('reports the stages and the draft, then gives the same answer as before', async () => {
    const send = answering([
      ': ok\n\n',
      event({ type: 'stage', stage: 'reading' }),
      event({ type: 'stage', stage: 'writing' }) + event({ type: 'draft', title: 'מרק', ingredients: ['כרישה', 3] }),
      result,
    ]);
    const { answer, seen } = await importWith(send);
    expect(seen).toEqual([
      { stage: 'reading', draft: null },
      { stage: 'writing', draft: null },
      { stage: 'writing', draft: { title: 'מרק', ingredients: ['כרישה'] } },
    ]);
    expect(answer).toEqual({ ...full, request_id: 'request-1' });
    expect(mocks.invoke).not.toHaveBeenCalled();
    const [target, init] = send.mock.calls[0];
    expect(target).toBe('https://x.test/functions/v1/extract-recipe');
    expect(init.headers.accept).toBe('text/event-stream');
    expect(JSON.parse(init.body)).toEqual({ url, request_id: 'request-1', app_language: 'he' });
  });

  it('reads an answer cut in the middle of a letter', async () => {
    const bytes = new TextEncoder().encode(result);
    const pieces = [...bytes].map((byte) => new Uint8Array([byte]));
    const { answer } = await importWith(async () => ({
      ok: true,
      text: async () => '',
      body: { getReader: () => ({ read: async () => (pieces.length ? { done: false, value: pieces.shift() } : { done: true }) }) },
    }));
    expect(answer.recipe?.title).toBe('מרק');
  });

  it('never goes back a stage, and ignores what it does not know', async () => {
    const { seen } = await importWith(
      answering([event({ type: 'stage', stage: 'writing' }), event({ type: 'stage', stage: 'reading' }), event({ type: 'new' }), result]),
    );
    expect(seen).toEqual([{ stage: 'writing', draft: null }]);
  });

  it('says when the recipe is being translated as well, and when only that is left (PIN-252)', async () => {
    const translated = { ...full, translation: { status: 'ok', language: 'he', translation_version: 2, recipe: { title: 'מרק', ingredients: [], instructions: [] } } };
    const { answer, seen } = await importWith(
      answering([
        event({ type: 'stage', stage: 'finishing' }),
        event({ type: 'translation', from: 'en', to: 'he' }),
        event({ type: 'translation', from: 'en' }),
        event({ type: 'stage', stage: 'translating' }),
        event({ type: 'result', http_status: 200, body: translated }),
      ]),
    );
    expect(seen).toEqual([
      { stage: 'finishing', draft: null },
      { stage: 'finishing', draft: null, translation: { from: 'en', to: 'he' } },
      { stage: 'translating', draft: null, translation: { from: 'en', to: 'he' } },
    ]);
    expect(answer.translation).toEqual(translated.translation);
  });

  it('keeps a refusal’s code and credits', async () => {
    const { answer } = await importWith(
      answering([event({ type: 'result', http_status: 402, body: { status: 'failed', code: 'insufficient_credits', message: 'No credits', total_credits: 0 } })]),
    );
    expect(answer).toMatchObject({ status: 'failed', code: 'insufficient_credits', total_credits: 0, request_id: 'request-1' });
  });

  it('keeps the request id and does not send again when the connection drops', async () => {
    const send = answering([event({ type: 'stage', stage: 'writing' })], { drop: true });
    const { answer } = await importWith(send);
    expect(answer).toMatchObject({ status: 'failed', code: NO_RESPONSE_CODE, request_id: 'request-1' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('keeps an answer that arrived just before the connection dropped', async () => {
    const { answer } = await importWith(answering([result], { drop: true }));
    expect(answer.status).toBe('full');
  });

  it('reads the plain JSON of a function from before the stages', async () => {
    expect((await importWith(answering([JSON.stringify(full)]))).answer.status).toBe('full');
    const refused = answering([JSON.stringify({ status: 'failed', code: 'daily_limit', message: 'daily_limit' })], { ok: false });
    expect((await importWith(refused)).answer.code).toBe('daily_limit');
    expect((await importWith(answering(['<html>504</html>'], { ok: false }))).answer.code).toBe(NO_RESPONSE_CODE);
  });

  it('goes the usual way when nobody is signed in, or nothing listens', async () => {
    mocks.session.mockResolvedValue({ data: { session: null } });
    const send = answering([result]);
    await importWith(send);
    await extractRecipe({ getOrCreateRequestId: async () => 'request-2', getAppLanguage: () => 'he', streamFetch: send }, url);
    expect(send).not.toHaveBeenCalled();
    expect(mocks.invoke).toHaveBeenCalledTimes(2);
  });

  it('shows a second screen where the first one’s import is', async () => {
    let finish = () => {};
    const held = new Promise<void>((resolve) => (finish = resolve));
    const parts = [event({ type: 'stage', stage: 'checking' }), result];
    const send = vi.fn<StreamFetch>(async () => ({
      ok: true,
      text: async () => '',
      body: {
        getReader: () => ({
          read: async () => {
            if (parts.length === 1) await held;
            const part = parts.shift();
            return part ? { done: false, value: new TextEncoder().encode(part) } : { done: true };
          },
        }),
      },
    }));
    const first = importWith(send);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = importWith(send);
    await new Promise((resolve) => setTimeout(resolve, 5));
    finish();
    expect((await first).seen).toEqual([{ stage: 'checking', draft: null }]);
    expect((await second).seen).toEqual([{ stage: 'checking', draft: null }]);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
