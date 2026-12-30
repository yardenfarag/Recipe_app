import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../supabase/client', () => ({
  supabaseEndpoint: () => ({ url: 'https://example.test', key: 'anon' }),
  supabase: { rpc: mocks.rpc, auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } },
}));

import { setClientApp } from '../clientApp';
import { type ChatFetch, fetchAnswerSpeech, fetchChatEnabled, openChat, voteOnAnswer } from './api';

const recipe = { kind: 'library', id: '0b0e7c7e-1111-4111-8111-111111111111' } as const;
const on = { recipe, language: 'en', view: null } as const;

/** Every body sent to the function. */
function sent() {
  const bodies: Record<string, unknown>[] = [];
  const fetchImpl: ChatFetch = async (_url, init) => {
    bodies.push(JSON.parse(init.body) as Record<string, unknown>);
    return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'ok', suggestions: [], left: null }) };
  };
  return { bodies, fetchImpl };
}

describe('which app a Pinchat call comes from (the launch switch, ADR 046)', () => {
  afterEach(() => {
    setClientApp('phone');
    mocks.rpc.mockReset();
  });

  it('the web app says so on every call to the function', async () => {
    setClientApp('web');
    const { bodies, fetchImpl } = sent();
    await openChat(fetchImpl, on);
    await voteOnAnswer(fetchImpl, 'ticket', 'up');
    await fetchAnswerSpeech(fetchImpl, { ticket: 'ticket', answer: 'Stir it.', language: 'en' });
    expect(bodies.map((body) => [body.action, body.app])).toEqual([
      ['open', 'web'],
      ['vote', 'web'],
      ['speak', 'web'],
    ]);
  });

  it('a phone says nothing, like the builds already out', async () => {
    const { bodies, fetchImpl } = sent();
    await openChat(fetchImpl, on);
    await voteOnAnswer(fetchImpl, 'ticket', 'up');
    expect(bodies).toHaveLength(2);
    for (const body of bodies) expect('app' in body).toBe(false);
  });

  it('asks whether Pinchat is on for this app', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    setClientApp('web');
    expect(await fetchChatEnabled()).toBe(true);
    expect(mocks.rpc).toHaveBeenLastCalledWith('recipe_chat_enabled', { p_app: 'web' });

    setClientApp('phone');
    expect(await fetchChatEnabled()).toBe(true);
    expect(mocks.rpc).toHaveBeenLastCalledWith('recipe_chat_enabled');
  });

  it('a switch that cannot be read is off', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } });
    expect(await fetchChatEnabled()).toBe(false);
    mocks.rpc.mockRejectedValue(new Error('offline'));
    expect(await fetchChatEnabled()).toBe(false);
  });
});
