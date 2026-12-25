/** The Library's month card on the phone (PIN-194). React Native Testing Library v14: renderHook is async. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Recipe } from '@shared/types/recipe';

import { useCookMonth } from './useCookMonth';

const h = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock('@shared/lib/supabase/cookHistory', () => ({ fetchCooks: h.fetch }));

const at = (day: string) => new Date(`${day}T12:00:00`).toISOString();
const cooks = [
  { recipe_id: 'soup', cooked_at: at('2026-12-02') },
  { recipe_id: 'pie', cooked_at: at('2026-11-20') },
];
const NONE: Recipe[] = [];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-03T12:00:00') });
  h.fetch.mockReset().mockResolvedValue(cooks);
  await AsyncStorage.clear();
});
afterEach(() => vi.useRealTimers());

describe('useCookMonth', () => {
  it('shows last month until it was seen, and remembers that for this cook', async () => {
    const { result } = await renderHook(() => useCookMonth('user-1', NONE, 'en'));
    await act(async () => {});
    expect(result.current.card).toMatchObject({ kind: 'recap', month: '2026-11', meals: 1 });

    await act(async () => result.current.seeRecap('2026-11'));
    expect(result.current.card).toMatchObject({ kind: 'now', month: '2026-12', meals: 1 });

    const again = await renderHook(() => useCookMonth('user-1', NONE, 'en'));
    await act(async () => {});
    expect(again.result.current.card).toMatchObject({ kind: 'now' });
    const other = await renderHook(() => useCookMonth('user-2', NONE, 'en'));
    await act(async () => {});
    expect(other.result.current.card).toMatchObject({ kind: 'recap' });
  });

  it('shows nothing signed out, or when the record cannot be read', async () => {
    const signedOut = await renderHook(() => useCookMonth(null, NONE, 'en'));
    await act(async () => {});
    expect(h.fetch).not.toHaveBeenCalled();
    expect(signedOut.result.current.card).toBeNull();

    h.fetch.mockRejectedValue(new Error('offline'));
    const offline = await renderHook(() => useCookMonth('user-1', NONE, 'en'));
    await act(async () => {});
    expect(offline.result.current.card).toBeNull();
  });
});
