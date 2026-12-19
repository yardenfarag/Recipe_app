"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { askIsLink, askPinchVisible, askStepAt, cleanAsk, type AskStep } from "@shared/lib/askPinch";
import type { Clarification, ClarifyingQuestion } from "@shared/lib/clarifyingQuestions";
import { requestSettledWithoutRecipe, snapOutcome } from "@shared/lib/snapOutcome";
import { askRecipe, askRequestKey, type AskResult } from "@shared/lib/supabase/askRecipe";
import { extractRecipeFromText, textRequestKey, type ExtractResult } from "@shared/lib/supabase/extractRecipe";
import { showToast } from "@shared/lib/toast";

import { useLanguage } from "@/components/LanguageProvider";
import { useIsAdmin } from "@/lib/admin/useIsAdmin";
import { captureRecipeExtracted } from "@/lib/analytics";
import { useCreditBalance } from "@/lib/credits/balance";
import { handToSnap } from "@/lib/snap/handoff";
import { autoSaveRecipe } from "@/lib/snap/autoSave";
import { clearSnapDraft, setSnapDraft } from "@/lib/snap/draft";
import { acknowledgeRequest, webExtractionContext } from "@/lib/snap/requestIds";

/** Where an ask stopped without a recipe. Each one is free. */
export type AskStop =
  | { kind: "refused"; reason?: string }
  | { kind: "link"; url: string }
  | { kind: "pasted" }
  | { kind: "credits" }
  | { kind: "daily" }
  | { kind: "notEnabled" }
  | { kind: "failed" };

export type AskState =
  | { phase: "idle" }
  | { phase: "working"; step: AskStep; importing: boolean }
  | { phase: "questions"; questions: ClarifyingQuestion[] }
  | { phase: "stopped"; stop: AskStop };

/**
 * Whether this account sees Ask Pinch: admins until the build's `NEXT_PUBLIC_ASK_PINCH` is `everyone`, the same
 * switch as the server's ASK_PINCH_ACCESS (docs/plan/ask-pinch-v1-assumptions.md §11).
 */
export function useAskVisible(): boolean {
  const { isAdmin } = useIsAdmin();
  // Written out in full so Next inlines it into the browser bundle.
  return askPinchVisible({ isAdmin, access: process.env.NEXT_PUBLIC_ASK_PINCH });
}

/** Sorts what ask-recipe answered into the next state, or "recipe" when the answer is a recipe to open. */
export function askAnswer(result: AskResult): AskState | "recipe" {
  if (result.status === "needs_clarification" && result.questions?.length) return { phase: "questions", questions: result.questions };
  if (result.code === "ask_refused") return { phase: "stopped", stop: { kind: "refused", reason: result.reason } };
  if (result.code === "ask_is_import") return { phase: "stopped", stop: { kind: "pasted" } };
  if (result.code === "not_enabled") return { phase: "stopped", stop: { kind: "notEnabled" } };
  if (result.code === "daily_limit") return { phase: "stopped", stop: { kind: "daily" } };
  const outcome = snapOutcome(result as ExtractResult, false);
  if (outcome.kind === "credits") return { phase: "stopped", stop: { kind: "credits" } };
  if (outcome.kind === "preview") return "recipe";
  return { phase: "stopped", stop: { kind: "failed" } };
}

/**
 * Ask Pinch from typing to the recipe page (PIN-65, PIN-211): read, maybe questions, then the recipe, saved straight
 * away as Snap does and opened. A link or a pasted recipe goes to the import instead. Credits are charged by the
 * server alone; the request id makes a retry safe.
 */
export function useAsk() {
  const { t } = useTranslation();
  const router = useRouter();
  const { language } = useLanguage();
  const { quota } = useCreditBalance();
  const [state, setState] = useState<AskState>({ phase: "idle" });
  const ask = useRef("");
  const running = useRef(false);
  const started = useRef(0);

  // The wait shows Pinch's steps by the time they usually take: the server doesn't stream (PIN-211).
  useEffect(() => {
    if (state.phase !== "working" || state.importing) return;
    const timer = setInterval(() => {
      const step = askStepAt((Date.now() - started.current) / 1000);
      setState((current) => (current.phase === "working" && current.step !== step ? { ...current, step } : current));
    }, 1000);
    return () => clearInterval(timer);
  }, [state]);

  /** A recipe to open: kept as the preview's draft, saved, then its page. */
  const openRecipe = useCallback(
    async (result: AskResult | ExtractResult, key: string, mode: "ask" | "extract") => {
      const recipe = result.recipe;
      if (!recipe || "id" in recipe) return;
      captureRecipeExtracted({ source: "ask", mode: mode === "ask" ? "invent" : "extract", recipe_platform: "unknown" });
      await setSnapDraft(recipe, { kitchenFailed: false, pending: result.request_id ? { key, requestId: result.request_id } : undefined });
      // As Snap: saved straight away, and the preview keeps its Save button if that failed.
      const savedId = await autoSaveRecipe(recipe);
      if (savedId) {
        clearSnapDraft();
        router.push(`/recipe/${savedId}?justSaved=1`);
      } else {
        router.push("/recipe/preview");
      }
    },
    [router],
  );

  const send = useCallback(
    async (clarification?: { answers: Clarification[]; skipped: boolean }) => {
      if (running.current) return;
      running.current = true;
      started.current = Date.now();
      setState({ phase: "working", step: "read", importing: false });
      const key = askRequestKey(ask.current);
      try {
        const result = await askRecipe(webExtractionContext, ask.current, language, clarification);
        const next = askAnswer(result);
        if (next === "recipe") {
          setState({ phase: "working", step: "draw", importing: false });
          await openRecipe(result, key, "ask");
          return;
        }
        // Questions keep the same id for the second call; anything else that ended without a recipe frees it.
        if (next.phase !== "questions" && result.request_id && requestSettledWithoutRecipe(result as ExtractResult)) {
          await acknowledgeRequest(key, result.request_id);
        }
        setState(next);
      } catch {
        setState({ phase: "stopped", stop: { kind: "failed" } });
      } finally {
        running.current = false;
      }
    },
    [language, openRecipe],
  );

  /** Starts an ask. A link alone goes to Snap's link import, before any call. */
  const start = useCallback(
    (text: string) => {
      const clean = cleanAsk(text);
      if (!clean) return;
      ask.current = clean;
      if (askIsLink(clean)) {
        setState({ phase: "stopped", stop: { kind: "link", url: clean } });
        return;
      }
      if (quota?.totalCredits === 0) {
        setState({ phase: "stopped", stop: { kind: "credits" } });
        return;
      }
      void send();
    },
    [quota?.totalCredits, send],
  );

  /** The answers, or null for "Surprise me" before the end. */
  const answer = useCallback((answers: Clarification[] | null) => void send({ answers: answers ?? [], skipped: answers === null }), [send]);

  /** A link: Snap imports it. */
  const importLink = useCallback(
    (url: string) => {
      handToSnap({ url });
      router.push("/add");
    },
    [router],
  );

  /** A pasted recipe: read as a written recipe (ADR 032), at an import's price. */
  const importText = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setState({ phase: "working", step: "write", importing: true });
    const key = textRequestKey(ask.current);
    try {
      const result = await extractRecipeFromText(webExtractionContext, ask.current);
      const outcome = snapOutcome(result, false);
      if (outcome.kind === "preview") {
        await openRecipe(result, key, "extract");
        return;
      }
      if (result.request_id && requestSettledWithoutRecipe(result)) await acknowledgeRequest(key, result.request_id);
      if (outcome.kind === "credits") setState({ phase: "stopped", stop: { kind: "credits" } });
      else {
        showToast(t("snap.notFound"), "error");
        setState({ phase: "stopped", stop: { kind: "failed" } });
      }
    } finally {
      running.current = false;
    }
  }, [openRecipe, t]);

  const reset = useCallback(() => {
    if (!running.current) setState({ phase: "idle" });
  }, []);

  /** The same ask again, with the same request id: never charged twice. */
  const retry = useCallback(() => void send(), [send]);

  return { state, start, answer, importLink, importText, retry, reset };
}
