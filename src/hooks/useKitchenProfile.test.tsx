/**
 * The cook's answers when they can't be read (PIN-266): the phone's copy still warns about allergies, and without one
 * the recipe says it wasn't checked. React Native Testing Library v14: renderHook is async, always await it.
 */
import { act, renderHook } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EMPTY_KITCHEN_PROFILE } from '@shared/lib/kitchenProfile';

const h = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null, fetch: vi.fn(), save: vi.fn(), store: new Map<string, string>() }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => h.store.get(key) ?? null,
    setItem: async (key: string, value: string) => void h.store.set(key, value),
    removeItem: async (key: string) => void h.store.delete(key),
  },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock('@/lib/supabase/kitchen', () => ({ fetchCloudKitchenProfile: h.fetch, saveCloudKitchenProfile: h.save }));
vi.mock('@/lib/interactionLog', () => ({ logKitchenChanges: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const peanuts = { ...EMPTY_KITCHEN_PROFILE, allergies: ['peanuts' as const] };
/** A fresh start of the app: nothing in memory, only what is on the phone. */
async function open() {
  vi.resetModules();
  const { useKitchenProfile } = await import('./useKitchenProfile');
  return renderHook(() => useKitchenProfile());
}

beforeEach(() => {
  h.store.clear();
  h.user = { id: 'u1' };
  h.fetch.mockReset().mockResolvedValue(peanuts);
  h.save.mockReset().mockResolvedValue(undefined);
});

describe('useKitchenProfile', () => {
  it('uses the copy on the phone when the account cannot be read, without calling it known', async () => {
    const online = await open();
    await vi.waitFor(() => expect(online.result.current.known).toBe(true));
    h.fetch.mockRejectedValue(new Error('offline'));
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current).toMatchObject({ known: false, ready: true, failed: false, profile: { allergies: ['peanuts'] } });
  });

  it('does not wait for the account: the copy shows at once, and without one it says so after three seconds', async () => {
    h.store.set('pinch:saved-kitchen', JSON.stringify({ userId: 'u1', profile: peanuts }));
    h.fetch.mockReturnValue(new Promise(() => undefined));
    const withCopy = await open();
    await vi.waitFor(() => expect(withCopy.result.current).toMatchObject({ loading: true, ready: true, profile: { allergies: ['peanuts'] } }));
    h.store.clear();
    let answer: (profile: typeof peanuts) => void = () => undefined;
    h.fetch.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const without = await open();
    expect(without.result.current).toMatchObject({ ready: false, failed: false });
    await vi.waitFor(() => expect(without.result.current.failed).toBe(true), { timeout: 4000 });
    await act(async () => answer(peanuts));
    expect(without.result.current).toMatchObject({ known: true, failed: false, profile: { allergies: ['peanuts'] } });
  });

  it('says it failed without a copy, or with only someone else’s, until a retry works', async () => {
    h.store.set('pinch:saved-kitchen', JSON.stringify({ userId: 'u2', profile: peanuts }));
    h.fetch.mockRejectedValue(new Error('offline'));
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.profile.allergies).toEqual([]);
    await act(async () => expect(await result.current.reload()).toBe(false));
    h.fetch.mockResolvedValue(peanuts);
    await act(async () => expect(await result.current.reload()).toBe(true));
    expect(result.current).toMatchObject({ known: true, failed: false, profile: { allergies: ['peanuts'] } });
  });

  it('keeps the copy up to date with what the cook saves, and nothing for a guest', async () => {
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.known).toBe(true));
    await act(async () => void (await result.current.persist({ ...peanuts, allergies: ['milk'] })));
    expect(JSON.parse(h.store.get('pinch:saved-kitchen')!).profile.allergies).toEqual(['milk']);
    h.store.clear();
    h.user = null;
    const guest = await open();
    await vi.waitFor(() => expect(guest.result.current.loading).toBe(false));
    expect(guest.result.current.failed).toBe(false);
    expect(h.store.has('pinch:saved-kitchen')).toBe(false);
  });
});
