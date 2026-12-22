/**
 * Ask Pinch on the phone (PIN-65): what happens when the cook leaves the screen during the wait, and what "Try again"
 * sends. React Native Testing Library v14: renderHook and act are async, always await them.
 */
import { act, renderHook } from '@testing-library/react-native';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAskPinch, useAskPinchVisible } from '@/hooks/useAskPinch';
import { initI18n } from '@/i18n/config';
import type { AskResult } from '@shared/lib/supabase/askRecipe';
import { hideToast, subscribeToast, type ToastMessage } from '@shared/lib/toast';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  ask: vi.fn(),
  save: vi.fn(),
  /** What the screen does when another one covers it. */
  blur: () => undefined as void,
}));

vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    router: { push: mocks.push, replace: mocks.replace },
    useFocusEffect: (effect: () => () => void) =>
      useEffect(() => {
        const cleanup = effect();
        mocks.blur = cleanup;
        return cleanup;
      }, [effect]),
  };
});
vi.mock('@/hooks/useLanguagePreference', () => ({ useLanguagePreference: () => ({ language: 'en' }) }));
vi.mock('@/hooks/useProfile', () => ({ useProfile: () => ({ totalCredits: 3, isAdmin: true }) }));
vi.mock('@/lib/extractionRequestId', () => ({ clearExtractionRequestId: vi.fn() }));
vi.mock('@/lib/autoSaveRecipe', () => ({ autoSaveRecipe: mocks.save }));
vi.mock('@/lib/analytics', () => ({ captureRecipeExtracted: vi.fn() }));
vi.mock('@/lib/recipeDraft', () => ({ setRecipeDraft: vi.fn() }));
vi.mock('@/lib/supabase/extractRecipe', () => ({ mobileExtractionContext: {} }));
vi.mock('@shared/lib/supabase/askRecipe', () => ({ askRecipe: mocks.ask, askRequestKey: (ask: string) => ask }));
vi.mock('@shared/lib/supabase/extractRecipe', () => ({
  extractRecipeFromText: vi.fn(),
  textRequestKey: (text: string) => text,
  NO_RESPONSE_CODE: 'no_response',
  extractionOutcomeIsUncertain: (code?: string) => code === 'no_response',
}));

const RECIPE = {
  status: 'full',
  platform: 'unknown',
  recipe: { title: 'Shakshuka', ingredients: [{ name: 'eggs' }], instructions: [{ step: 1, text: 'Cook.' }], extraction_status: 'full', extraction_source: 'invented', inspired_by: [] },
} as unknown as AskResult;
const QUESTIONS = { status: 'needs_clarification', platform: 'unknown', questions: [{ question: 'Meat or dairy?', options: ['Meat', 'Dairy'] }] } as AskResult;
const LOST = { status: 'failed', platform: 'unknown', code: 'no_response' } as AskResult;
const ANSWERS = [{ question: 'Meat or dairy?', answer: 'Dairy', other: false }];
const OPENED = { pathname: '/recipe/[id]', params: { id: 'r1', justSaved: '1' } };

describe('useAskPinchVisible', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is off on the phone, for admins too, until the build turns it on', async () => {
    for (const [value, visible] of [['', false], ['off', false], ['admins', true], ['everyone', true]] as const) {
      vi.stubEnv('EXPO_PUBLIC_ASK_PINCH', value);
      const { result } = await renderHook(() => useAskPinchVisible());
      expect(result.current, value).toBe(visible);
    }
  });
});

describe('useAskPinch', () => {
  let toasts: ToastMessage[] = [];
  let unsubscribe = () => undefined as void;

  beforeAll(async () => {
    await initI18n();
  });
  beforeEach(() => {
    mocks.save.mockResolvedValue('r1');
    toasts = [];
    unsubscribe = subscribeToast((toast) => {
      if (toast) toasts.push(toast);
    });
  });
  afterEach(() => {
    unsubscribe();
    hideToast();
    vi.resetAllMocks();
  });

  /** Starts an ask whose answer the test gives later. */
  async function startAsk() {
    let give: (result: AskResult) => void = () => undefined;
    mocks.ask.mockImplementationOnce(() => new Promise<AskResult>((resolve) => (give = resolve)));
    const hook = await renderHook(() => useAskPinch());
    await act(async () => hook.result.current.start('shakshuka'));
    return { hook, answer: (result: AskResult) => act(async () => give(result)) };
  }

  it('opens the recipe in place of the ask when the cook waited for it', async () => {
    const { answer } = await startAsk();
    await answer(RECIPE);
    expect(mocks.replace).toHaveBeenCalledWith(OPENED);
    expect(toasts).toEqual([]);
  });

  it('never replaces another screen: the recipe is saved and a toast offers it', async () => {
    const { hook, answer } = await startAsk();
    mocks.blur();
    await answer(RECIPE);
    expect(mocks.save).toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(hook.result.current.state).toEqual({ phase: 'idle' });
    expect(toasts.at(-1)).toMatchObject({ text: 'Your recipe is ready: Shakshuka', action: { label: 'Open it' } });
    toasts.at(-1)?.action?.onPress();
    expect(mocks.push).toHaveBeenCalledWith(OPENED);
  });

  it('does the same once the screen is closed', async () => {
    const { hook, answer } = await startAsk();
    await hook.unmount();
    await answer(RECIPE);
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(toasts.at(-1)?.text).toBe('Your recipe is ready: Shakshuka');
  });

  it("names what couldn't be left out, here and in a toast once the cook has left", async () => {
    const LEFT_IN: AskResult = { status: 'failed', platform: 'unknown', code: 'ask_cant_leave_out', problem: 'asked_without', ingredients: ['peanuts'] };
    const here = await startAsk();
    await here.answer(LEFT_IN);
    expect(here.hook.result.current.state).toEqual({ phase: 'stopped', stop: { kind: 'cantLeaveOut', problem: 'asked_without', ingredients: ['peanuts'] } });
    expect(toasts).toEqual([]);
    await here.hook.unmount();
    const away = await startAsk();
    mocks.blur();
    await away.answer(LEFT_IN);
    expect(toasts.at(-1)?.text).toBe("I couldn't make this without peanuts. Want to try a different dish?");
  });

  it('tries again with the answers already given', async () => {
    mocks.ask.mockResolvedValueOnce(QUESTIONS).mockResolvedValueOnce(LOST).mockResolvedValueOnce(LOST);
    const { result } = await renderHook(() => useAskPinch());
    await act(async () => result.current.start('dinner'));
    await act(async () => result.current.answer(ANSWERS, true));
    expect(result.current.state).toEqual({ phase: 'stopped', stop: { kind: 'unsure' } });
    await act(async () => result.current.retry());
    expect(mocks.ask.mock.calls.map((call) => call[3])).toEqual([undefined, { answers: ANSWERS, skipped: true }, { answers: ANSWERS, skipped: true }]);
  });
});
