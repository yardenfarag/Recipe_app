/**
 * When the Library asks "How did it turn out?" (PIN-193). React Native Testing Library v14: renderHook is async.
 */
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCookVerdict } from './useCookVerdict';

const h = vi.hoisted(() => ({ fetch: vi.fn(), save: vi.fn() }));
vi.mock('@shared/lib/supabase/cookPhotos', () => ({ fetchCookToAskAbout: h.fetch, saveCookVerdict: h.save }));

const soup = { id: 'c1', recipe: { id: 'r1', title: 'Soup' } };
const stew = { id: 'c2', recipe: { id: 'r2', title: 'Stew' } };
const MINUTE = 60 * 1000;
let comeBack: (state: AppStateStatus) => void = () => undefined;

beforeEach(() => {
  h.fetch.mockReset().mockResolvedValue(soup);
  h.save.mockReset().mockResolvedValue(undefined);
  vi.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    comeBack = listener as (state: AppStateStatus) => void;
    return { remove: vi.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => vi.restoreAllMocks());

describe('useCookVerdict', () => {
  it('one tap saves the answer and the card is gone', async () => {
    const { result } = await renderHook(() => useCookVerdict('user-1'));
    await act(async () => {});
    expect(result.current.cook).toEqual(soup);

    await act(async () => result.current.answer('up'));
    expect(h.save).toHaveBeenCalledWith('c1', 'up');
    expect(result.current.cook).toBeNull();
  });

  it('looks again when the app comes back after an hour, not after a minute', async () => {
    const { result } = await renderHook(() => useCookVerdict('user-1'));
    await act(async () => {});
    await act(async () => result.current.answer('skipped'));
    h.fetch.mockResolvedValue(stew);
    const start = Date.now();

    vi.spyOn(Date, 'now').mockReturnValue(start + MINUTE);
    await act(async () => comeBack('active'));
    expect(h.fetch).toHaveBeenCalledTimes(1);

    vi.spyOn(Date, 'now').mockReturnValue(start + 61 * MINUTE);
    await act(async () => comeBack('active'));
    expect(result.current.cook).toEqual(stew);
  });

  it('asks nothing signed out, or when the check fails', async () => {
    const signedOut = await renderHook(() => useCookVerdict(null));
    await act(async () => {});
    expect(h.fetch).not.toHaveBeenCalled();
    expect(signedOut.result.current.cook).toBeNull();

    h.fetch.mockRejectedValue(new Error('offline'));
    const offline = await renderHook(() => useCookVerdict('user-1'));
    await act(async () => {});
    expect(offline.result.current.cook).toBeNull();
  });
});
