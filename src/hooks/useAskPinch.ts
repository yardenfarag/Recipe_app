import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useLanguagePreference } from '@/hooks/useLanguagePreference';
import { useProfile } from '@/hooks/useProfile';
import { clearExtractionRequestId } from '@/lib/extractionRequestId';
import { autoSaveRecipe } from '@/lib/autoSaveRecipe';
import { captureRecipeExtracted } from '@/lib/analytics';
import { setRecipeDraft } from '@/lib/recipeDraft';
import { mobileExtractionContext } from '@/lib/supabase/extractRecipe';
import { askAnswer, ASK_FAILURE_KEYS, askFailure, ASK_LEFT_IN_KEYS, askIsLink, askPinchVisible, askStepAt, cleanAsk, type AskState } from '@shared/lib/askPinch';
import type { Clarification, ClarificationReply } from '@shared/lib/clarifyingQuestions';
import { requestSettledWithoutRecipe, snapOutcome } from '@shared/lib/snapOutcome';
import { askRecipe, askRequestKey, type AskResult } from '@shared/lib/supabase/askRecipe';
import { extractRecipeFromText, textRequestKey, type ExtractResult } from '@shared/lib/supabase/extractRecipe';
import { showToast } from '@shared/lib/toast';

/**
 * Whether this account sees Ask Pinch. Web only for now (Yarden, 2026-12-20): without the build's EXPO_PUBLIC_ASK_PINCH
 * nobody sees it on the phone, admins included. `admins` or `everyone` turns it on
 * (docs/plan/ask-pinch-v1-assumptions.md §11).
 */
export function useAskPinchVisible(): boolean {
  const { isAdmin } = useProfile();
  return askPinchVisible({ isAdmin, access: process.env.EXPO_PUBLIC_ASK_PINCH || 'off' });
}

/**
 * Ask Pinch on the phone (PIN-65), as on the web (web/lib/ask/useAsk.ts): read, maybe questions, then the recipe,
 * saved straight away as Snap does and opened. A link goes to Snap, a pasted recipe to the text import. Credits are
 * charged by the server alone; the request id makes a retry safe.
 *
 * An ask takes about a minute, and the cook may go to another screen meanwhile. The recipe then waits in the Library, and
 * a toast offers to open it: the screen they are on is never replaced.
 */
export function useAskPinch() {
  const { t } = useTranslation();
  const { language } = useLanguagePreference();
  const { totalCredits } = useProfile();
  const [state, setState] = useState<AskState>({ phase: 'idle' });
  const ask = useRef('');
  /** The answers to its questions, kept so trying again doesn't ask them again. */
  const clarification = useRef<ClarificationReply | undefined>(undefined);
  /** What "Try again" runs: the ask, or the import of a pasted recipe. */
  const lastRun = useRef<'ask' | 'import'>('ask');
  const inFront = useRef(true);
  /** The whole text, for the import: an ask is cut at MAX_ASK_CHARS, a pasted recipe isn't. */
  const pasted = useRef('');
  const running = useRef(false);
  const started = useRef(0);

  // False when another screen covers this one, and after it is closed.
  useFocusEffect(
    useCallback(() => {
      inFront.current = true;
      return () => {
        inFront.current = false;
      };
    }, []),
  );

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
    const href = savedId ? ({ pathname: '/recipe/[id]', params: { id: savedId, justSaved: '1' } } as const) : '/recipe/preview';
    if (inFront.current) {
      router.replace(href);
      return;
    }
    // Back to the empty box, for when they return to this screen.
    setState({ phase: 'idle' });
    showToast(t('ask.ready', { title: recipe.title }), 'success', { action: { label: t('ask.open'), onPress: () => router.push(href) } });
  }, [t]);

  /** A run that ended without a recipe. When the cook is on another screen, a toast says it failed. */
  const stop = useCallback(
    (next: AskState) => {
      setState(next);
      if (inFront.current || next.phase !== 'stopped') return;
      if (next.stop.kind === 'failed' || next.stop.kind === 'unsure') showToast(t(ASK_FAILURE_KEYS[next.stop.kind]), 'error');
      else if (next.stop.kind === 'cantLeaveOut') {
        showToast(t(ASK_LEFT_IN_KEYS[next.stop.problem], { items: next.stop.ingredients.join(', ') }), 'error');
      }
    },
    [t],
  );

  const send = useCallback(
    async () => {
      if (running.current) return;
      running.current = true;
      lastRun.current = 'ask';
      started.current = Date.now();
      setState({ phase: 'working', step: 'read', importing: false });
      const key = askRequestKey(ask.current);
      try {
        const result = await askRecipe(mobileExtractionContext, ask.current, language, clarification.current);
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
        stop(next);
      } catch {
        // After the answer: it may have been a recipe that was paid for.
        stop({ phase: 'stopped', stop: { kind: 'unsure' } });
      } finally {
        running.current = false;
      }
    },
    [language, openRecipe, stop],
  );

  const start = useCallback(
    (text: string) => {
      const clean = cleanAsk(text);
      // One ask at a time: a second one would take over the first one's answers and request id.
      if (!clean || running.current) return;
      ask.current = clean;
      clarification.current = undefined;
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

  /** The answers so far, and whether a question was left without one. */
  const answer = useCallback(
    (answers: Clarification[], skipped: boolean) => {
      clarification.current = { answers, skipped };
      void send();
    },
    [send],
  );

  /** A link: Snap imports it. */
  const importLink = useCallback((url: string) => {
    router.replace({ pathname: '/(tabs)/add', params: { url } });
  }, []);

  /** A pasted recipe: read as a written recipe (ADR 032), at an import's price. */
  const importText = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    lastRun.current = 'import';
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
      stop({ phase: 'stopped', stop: outcome.kind === 'credits' ? { kind: 'credits' } : askFailure(result.code) });
    } catch {
      stop({ phase: 'stopped', stop: { kind: 'unsure' } });
    } finally {
      running.current = false;
    }
  }, [openRecipe, stop]);

  /** Text over the ask's limit is a pasted recipe: it goes to the import whole, with no reading. */
  const importLong = useCallback(
    (text: string) => {
      if (running.current) return;
      ask.current = cleanAsk(text);
      pasted.current = text.trim();
      void importText();
    },
    [importText],
  );

  /** The same again, with the same answers and request id: never charged twice. */
  const retry = useCallback(() => void (lastRun.current === 'import' ? importText() : send()), [importText, send]);
  const reset = useCallback(() => {
    if (!running.current) setState({ phase: 'idle' });
  }, []);

  return { state, start, answer, importLink, importText, importLong, retry, reset };
}
