import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useProfile } from '@/hooks/useProfile';
import { clearExtractionRequestId } from '@/lib/extractionRequestId';
import { autoSaveRecipe } from '@/lib/autoSaveRecipe';
import { captureRecipeExtracted } from '@/lib/analytics';
import { setRecipeDraft } from '@/lib/recipeDraft';
import { mobileExtractionContext } from '@/lib/supabase/extractRecipe';
import { askAnswer, askIsLink, askPinchVisible, askStepAt, cleanAsk, type AskState } from '@shared/lib/askPinch';
import type { Clarification } from '@shared/lib/clarifyingQuestions';
import { requestSettledWithoutRecipe, snapOutcome } from '@shared/lib/snapOutcome';
import { askRecipe, askRequestKey, type AskResult } from '@shared/lib/supabase/askRecipe';
import { extractRecipeFromText, textRequestKey, type ExtractResult } from '@shared/lib/supabase/extractRecipe';

/**
 * Whether this account sees Ask Pinch: admins until the build's EXPO_PUBLIC_ASK_PINCH is `everyone`, the same switch as
 * the server's ASK_PINCH_ACCESS (docs/plan/ask-pinch-v1-assumptions.md §11).
 */
export function useAskPinchVisible(): boolean {
  const { isAdmin } = useProfile();
  return askPinchVisible({ isAdmin, access: process.env.EXPO_PUBLIC_ASK_PINCH });
}

/**
 * Ask Pinch on the phone (PIN-65), as on the web (web/lib/ask/useAsk.ts): read, maybe questions, then the recipe,
 * saved straight away as Snap does and opened. A link goes to Snap, a pasted recipe to the text import. Credits are
 * charged by the server alone; the request id makes a retry safe.
 */
export function useAskPinch() {
  const { language } = useLanguagePreference();
  const { totalCredits } = useProfile();
  const [state, setState] = useState<AskState>({ phase: 'idle' });
  const ask = useRef('');
  /** The whole text, for the import: an ask is cut at 500 characters, a pasted recipe isn't. */
  const pasted = useRef('');
  const running = useRef(false);
  const started = useRef(0);

  // The wait shows Pinch's steps by the time they usually take: the server doesn't stream (PIN-211).
  useEffect(() => {
    if (state.phase !== 'working' || state.importing) return;
    const timer = setInterval(() => {
      const step = askStepAt((Date.now() - started.current) / 1000);
      setState((current) => (current.phase === 'working' && current.step !== step ? { ...current, step } : current));
    }, 1000);
    return () => clearInterval(timer);
  }, [state]);

  const openRecipe = useCallback(async (result: AskResult | ExtractResult, key: string, mode: 'invent' | 'extract') => {
    const recipe = result.recipe;
    if (!recipe || 'id' in recipe) return;
    captureRecipeExtracted({ source: 'ask', mode, recipe_platform: 'unknown' });
    try {
      await setRecipeDraft(recipe, result.request_id ? { url: key, requestId: result.request_id } : undefined);
    } catch (error) {
      console.warn('[ask] draft persistence failed', error);
    }
    // As Snap: saved straight away; if that fails, the preview keeps the draft and its Save button.
    const savedId = await autoSaveRecipe(recipe);
    if (savedId) router.replace({ pathname: '/recipe/[id]', params: { id: savedId, justSaved: '1' } });
    else router.replace('/recipe/preview');
  }, []);

  const send = useCallback(
    async (clarification?: { answers: Clarification[]; skipped: boolean }) => {
      if (running.current) return;
      running.current = true;
      started.current = Date.now();
      setState({ phase: 'working', step: 'read', importing: false });
      const key = askRequestKey(ask.current);
      try {
        const result = await askRecipe(mobileExtractionContext, ask.current, language, clarification);
        const next = askAnswer(result);
        if (next === 'recipe') {
          setState({ phase: 'working', step: 'draw', importing: false });
          await openRecipe(result, key, 'invent');
          return;
        }
        // Questions keep the id for the second call; anything else that ended without a recipe frees it.
        if (next.phase !== 'questions' && result.request_id && requestSettledWithoutRecipe(result as ExtractResult)) {
          await clearExtractionRequestId(key, result.request_id);
        }
        setState(next);
      } catch {
        setState({ phase: 'stopped', stop: { kind: 'failed' } });
      } finally {
        running.current = false;
      }
    },
    [language, openRecipe],
  );

  const start = useCallback(
    (text: string) => {
      const clean = cleanAsk(text);
      if (!clean) return;
      ask.current = clean;
      pasted.current = text.trim();
      if (askIsLink(clean)) {
        setState({ phase: 'stopped', stop: { kind: 'link', url: clean } });
        return;
      }
      if (totalCredits === 0) {
        setState({ phase: 'stopped', stop: { kind: 'credits' } });
        return;
      }
      void send();
    },
    [send, totalCredits],
  );

  const answer = useCallback((answers: Clarification[] | null) => void send({ answers: answers ?? [], skipped: answers === null }), [send]);

  /** A link: Snap imports it. */
  const importLink = useCallback((url: string) => {
    router.replace({ pathname: '/(tabs)/add', params: { url } });
  }, []);

  /** A pasted recipe: read as a written recipe (ADR 032), at an import's price. */
  const importText = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState({ phase: 'working', step: 'write', importing: true });
    const key = textRequestKey(pasted.current || ask.current);
    try {
      const result = await extractRecipeFromText(mobileExtractionContext, pasted.current || ask.current);
      const outcome = snapOutcome(result, false);
      if (outcome.kind === 'preview') {
        await openRecipe(result, key, 'extract');
        return;
      }
      if (result.request_id && requestSettledWithoutRecipe(result)) await clearExtractionRequestId(key, result.request_id);
      setState({ phase: 'stopped', stop: { kind: outcome.kind === 'credits' ? 'credits' : 'failed' } });
    } finally {
      running.current = false;
    }
  }, [openRecipe]);

  /** Text over the ask's limit is a pasted recipe: it goes to the import whole, with no reading. */
  const importLong = useCallback(
    (text: string) => {
      ask.current = cleanAsk(text);
      pasted.current = text.trim();
      void importText();
    },
    [importText],
  );

  /** The same ask again, with the same request id: never charged twice. */
  const retry = useCallback(() => void send(), [send]);
  const reset = useCallback(() => {
    if (!running.current) setState({ phase: 'idle' });
  }, []);

  return { state, start, answer, importLink, importText, importLong, retry, reset };
}
