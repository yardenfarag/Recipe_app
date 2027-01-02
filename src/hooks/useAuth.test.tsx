/**
 * Who is signed in when the app opens without a connection (PIN-198): supabase-js can't renew an expired session
 * then and answers "nobody", which must not sign anyone out or delete their saved Library.
 * React Native Testing Library v14: renderHook is async, always await it.
 */
import { act, renderHook } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider, useAuth } from './useAuth';

const h = vi.hoisted(() => ({
  saved: null as unknown,
  getSession: vi.fn(),
  emit: (() => undefined) as (event: string, session: unknown) => void,
  forget: vi.fn(async () => undefined),
  forgetKitchen: vi.fn(async () => undefined),
  migrate: vi.fn(async () => undefined),
  forgetChats: vi.fn(),
  sweepOldChats: vi.fn(),
}));

vi.mock('@/lib/chat/chatControllers', () => ({ forgetChats: h.forgetChats, sweepOldChats: h.sweepOldChats }));

vi.mock('@/lib/interactionLog', () => ({ logAuth: vi.fn() }));
vi.mock('@/lib/migrateGuestData', () => ({ migrateGuestDataToSupabase: h.migrate }));
vi.mock('@/lib/purchases', () => ({ clearPurchasesUser: async () => undefined, configurePurchases: async () => undefined }));
vi.mock('@/lib/network', () => ({ subscribeOffline: () => () => undefined, isOffline: () => true }));
vi.mock('@/lib/recipeCache', () => ({ forgetSavedRecipes: h.forget, retryFailedReads: vi.fn() }));
vi.mock('@/lib/savedPantry', () => ({ forgetPantryCopy: async () => undefined }));
vi.mock('@/lib/savedKitchen', () => ({ forgetKitchenCopy: h.forgetKitchen }));
vi.mock('@/lib/savedSession', () => ({ readSavedSession: async () => h.saved, renewSessionNow: async () => undefined }));
vi.mock('@/lib/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: h.getSession,
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
        h.emit = callback;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
  },
}));

const session = { access_token: 'a', refresh_token: 'r', user: { id: 'user-1' } };
const open = () => renderHook(() => useAuth(), { wrapper: AuthProvider });

beforeEach(() => {
  vi.clearAllMocks();
  h.saved = session;
});

describe('opening the app', () => {
  it('shows the saved session before supabase-js has answered', async () => {
    h.getSession.mockReturnValue(new Promise(() => undefined));
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.user?.id).toBe('user-1'));
    expect(result.current.loading).toBe(false);
  });

  it('stays signed in when the session could not be renewed without a connection', async () => {
    h.getSession.mockResolvedValue({
      data: { session: null },
      error: { name: 'AuthRetryableFetchError', message: 'Network request failed', status: 0 },
    });
    const { result } = await open();
    await act(async () => h.emit('INITIAL_SESSION', null));
    await vi.waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user?.id).toBe('user-1');
    expect(h.forget).not.toHaveBeenCalled();
    expect(h.forgetChats).not.toHaveBeenCalled();
    // Still signed in, so only what is older than 24 hours goes.
    expect(h.sweepOldChats).toHaveBeenCalledOnce();
  });

  it('is signed out, with nothing kept, when nobody was signed in', async () => {
    h.saved = null;
    h.getSession.mockResolvedValue({ data: { session: null }, error: null });
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(h.forget).toHaveBeenCalled();
    expect(h.forgetChats).toHaveBeenCalled();
    expect(h.sweepOldChats).not.toHaveBeenCalled();
  });

  it('forgets the saved Library on sign-out', async () => {
    h.getSession.mockResolvedValue({ data: { session }, error: null });
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.user?.id).toBe('user-1'));
    expect(h.forget).not.toHaveBeenCalled();
    await act(async () => h.emit('SIGNED_OUT', null));
    expect(result.current.user).toBeNull();
    expect(h.forget).toHaveBeenCalledOnce();
    expect(h.forgetKitchen).toHaveBeenCalledOnce();
  });

  it('removes the Pinchat conversations kept on this phone on sign-out (PIN-245)', async () => {
    h.getSession.mockResolvedValue({ data: { session }, error: null });
    const { result } = await open();
    await vi.waitFor(() => expect(result.current.user?.id).toBe('user-1'));
    expect(h.forgetChats).not.toHaveBeenCalled();
    // Signed in as the app opens: conversations older than 24 hours go, once, whether or not Pinchat is opened.
    expect(h.sweepOldChats).toHaveBeenCalledOnce();
    await act(async () => h.emit('SIGNED_OUT', null));
    expect(h.forgetChats).toHaveBeenCalledOnce();
    expect(h.sweepOldChats).toHaveBeenCalledOnce();
  });
});
