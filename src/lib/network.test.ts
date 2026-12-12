/** Whether the phone is offline, judged by our own requests (PIN-198). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createTrackedFetch, isOffline, resetNetworkForTests, subscribeOffline } from './network';

const URL_ = 'https://project.supabase.co';
const KEY = 'public-key';
const NO_ANSWER = new TypeError('Network request failed');

let up = true;
const send = vi.fn(async (_input: unknown, _init?: RequestInit) => {
  if (!up) throw NO_ANSWER;
  return new Response('[]');
});
let signedIn = true;
const make = () => createTrackedFetch({ url: URL_, key: KEY, signedIn: () => signedIn, fetch: send as typeof fetch });
const withToken = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

beforeEach(() => {
  vi.clearAllMocks();
  resetNetworkForTests();
  up = true;
  signedIn = true;
});

describe('offline', () => {
  it('turns on when a request and the check get no answer, and off with the next answer', async () => {
    const tracked = make();
    const changed = vi.fn();
    const stop = subscribeOffline(changed);
    up = false;
    await expect(tracked(`${URL_}/rest/v1/recipes`, withToken('me'))).rejects.toThrow();
    await vi.waitFor(() => expect(isOffline()).toBe(true));
    up = true;
    await tracked(`${URL_}/rest/v1/recipes`, withToken('me'));
    expect(isOffline()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
  });

  it('stays off when only one request failed', async () => {
    const tracked = make();
    send.mockRejectedValueOnce(NO_ANSWER);
    await expect(tracked(`${URL_}/rest/v1/recipes`, withToken('me'))).rejects.toThrow();
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await Promise.resolve();
    expect(isOffline()).toBe(false);
  });
});

describe('a signed-in phone whose session could not be renewed', () => {
  it("doesn't ask the database as a stranger", async () => {
    await expect(make()(`${URL_}/rest/v1/recipes`, withToken(KEY))).rejects.toThrow('Network request failed');
    expect(send).not.toHaveBeenCalled();
  });

  it('still may, signed out', async () => {
    signedIn = false;
    await make()(`${URL_}/rest/v1/recipes`, withToken(KEY));
    expect(send).toHaveBeenCalledOnce();
  });
});
