"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { askAnswer, ASK_FAILURE_KEYS, askFailure, askIsLink, ASK_LEFT_IN_KEYS, ASK_REFUSED_KEYS, askPinchVisible, askStepAt, cleanAsk, type AskState, type AskStop } from "@shared/lib/askPinch";
import type { Clarification, ClarificationReply } from "@shared/lib/clarifyingQuestions";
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

/**
 * Whether this account sees Ask Pinch: admins until the build's `NEXT_PUBLIC_ASK_PINCH` is `everyone`, the same
 * switch as the server's ASK_PINCH_ACCESS (docs/plan/ask-pinch-v1-assumptions.md §11).
 */
export function useAskVisible(): boolean {
  const { isAdmin } = useIsAdmin();
  // Written out in full so Next inlines it into the browser bundle.
  return askPinchVisible({ isAdmin, access: process.env.NEXT_PUBLIC_ASK_PINCH });
}

/** One thing the cook asked for, and the answers they gave: what the conversation shows as theirs. */
export type AskTurn = {
  id: number;
  ask: string;
  /** All they typed, to edit: a pasted recipe is longer than an ask may be. */
  typed: string;
  answers: Clarification[];
  /** They ended the questions with "Surprise me". */
  surprised: boolean;
};
/** An earlier one that ended without a recipe, kept above the one under way. */
export type PastAsk = AskTurn & { stop: AskStop };

type AskPlace = { looking?: boolean; reopen?: (onPage: boolean) => void; done?: () => void };

/**
 * Ask Pinch from typing to the recipe page (PIN-65, PIN-211): read, maybe questions, then the recipe, saved straight
 * away as Snap does and opened. A link or a pasted recipe goes to the import instead. Credits are charged by the
 * server alone; the request id makes a retry safe.
 *
 * An ask takes about a minute, and the cook may go elsewhere meanwhile. The recipe then waits in the Library, and a toast
 * offers to open it: a page they chose is never replaced. A question or a failure is told the same way.
 *
 * The Library's sheet can be closed while its page is still there: `looking` is false then, `reopen` opens it again, and
 * `done` closes it for good. Without them the conversation goes with its page, and a question is asked again in Snap.
 */
export function useAsk({ looking = true, reopen, done }: AskPlace = {}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { language } = useLanguage();
  const { quota } = useCreditBalance();
  const [state, setState] = useState<AskState>({ phase: "idle" });
  /** The ask under way, or the last one. Null before the first. */
  const [turn, setTurn] = useState<AskTurn | null>(null);
  const [past, setPast] = useState<PastAsk[]>([]);
  const ask = useRef("");
  /** The answers to its questions, kept so trying again doesn't ask them again. */
  const clarification = useRef<ClarificationReply | undefined>(undefined);
  /** What "Try again" runs: the ask, or the import of a pasted recipe. */
  const lastRun = useRef<"ask" | "import">("ask");
  const onPage = useRef(true);
  /** The whole text, for the import: an ask is cut at MAX_ASK_CHARS, a pasted recipe isn't. */
  const pasted = useRef("");
  const running = useRef(false);
  const started = useRef(0);

  const shown = useRef({ looking, reopen, done });
  useEffect(() => {
    shown.current = { looking, reopen, done };
  }, [done, looking, reopen]);
  /** Whether the cook has the conversation in front of them. */
  const inFront = useCallback(() => onPage.current && shown.current.looking, []);

  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  // The wait shows Pinch's steps by the time they usually take: the server doesn't stream (PIN-211).
  useEffect(() => {
    if (state.phase !== "working" || state.importing) return;
    const timer = setInterval(() => {
      const step = askStepAt((Date.now() - started.current) / 1000);
      setState((current) => (current.phase === "working" && current.step !== step ? { ...current, step } : current));
    }, 1000);
    return () => clearInterval(timer);
  }, [state]);

  /** The conversation ended: one that stays on its page is closed and starts empty next time. */
  const finish = useCallback(() => {
    if (!shown.current.done) return;
    shown.current.done();
    setState({ phase: "idle" });
    setTurn(null);
    setPast([]);
  }, []);

  /** A recipe to open: kept as the preview's draft, saved, then its page. */
  const openRecipe = useCallback(
    async (result: AskResult | ExtractResult, key: string, mode: "ask" | "extract") => {
      const recipe = result.recipe;
      if (!recipe || "id" in recipe) return;
      captureRecipeExtracted({ source: "ask", mode: mode === "ask" ? "invent" : "extract", recipe_platform: "unknown" });
      await setSnapDraft(recipe, { kitchenFailed: false, pending: result.request_id ? { key, requestId: result.request_id } : undefined });
      // As Snap: saved straight away, and the preview keeps its Save button if that failed.
      const savedId = await autoSaveRecipe(recipe);
      if (savedId) clearSnapDraft();
      const href = savedId ? `/recipe/${savedId}?justSaved=1` : "/recipe/preview";
      if (inFront()) router.push(href);
      else showToast(t("ask.ready", { title: recipe.title }), "success", { action: { label: t("ask.open"), onPress: () => router.push(href) } });
      finish();
    },
    [finish, inFront, router, t],
  );

  /** A run that ended without a recipe. A cook who isn't looking is told in a toast. */
  const stop = useCallback(
    (next: AskState) => {
      setState(next);
      if (inFront()) return;
      if (next.phase === "questions") {
        const asked = ask.current;
        const onPress = () => {
          if (shown.current.reopen) {
            shown.current.reopen(onPage.current);
            return;
          }
          handToSnap({ ask: asked });
          router.push("/add");
        };
        showToast(t("ask.hasQuestion"), "info", { action: { label: t("ask.answerIt"), onPress } });
        return;
      }
      if (next.phase !== "stopped") return;
      const { stop: end } = next;
      if (end.kind === "failed" || end.kind === "unsure") showToast(t(ASK_FAILURE_KEYS[end.kind]), "error");
      else if (end.kind === "refused") showToast(t(ASK_REFUSED_KEYS[end.reason ?? ""] ?? "ask.refusedNotFood"), "error");
      else if (end.kind === "cantLeaveOut") showToast(t(ASK_LEFT_IN_KEYS[end.problem], { items: end.ingredients.join(", ") }), "error");
    },
    [inFront, router, t],
  );

  const send = useCallback(
    async () => {
      if (running.current) return;
      running.current = true;
      lastRun.current = "ask";
      started.current = Date.now();
      setState({ phase: "working", step: "read", importing: false });
      const key = askRequestKey(ask.current);
      try {
        const result = await askRecipe(webExtractionContext, ask.current, language, clarification.current);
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
        stop(next);
      } catch {
        // After the answer: it may have been a recipe that was paid for.
        stop({ phase: "stopped", stop: { kind: "unsure" } });
      } finally {
        running.current = false;
      }
    },
    [language, openRecipe, stop],
  );

  /** A new message: the one before it, which ended without a recipe, stays in the conversation. */
  const open = useCallback(
    (text: string, typed: string) => {
      if (turn && state.phase === "stopped") setPast((earlier) => [...earlier, { ...turn, stop: state.stop }]);
      setTurn({ id: (turn?.id ?? 0) + 1, ask: text, typed, answers: [], surprised: false });
    },
    [state, turn],
  );

  /** Starts an ask. A link alone goes to Snap's link import, before any call. */
  const start = useCallback(
    (text: string) => {
      const clean = cleanAsk(text);
      // One ask at a time: a second one would take over the first one's answers and request id.
      if (!clean || running.current) return;
      ask.current = clean;
      open(clean, text.trim());
      clarification.current = undefined;
      pasted.current = text.trim();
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
    [open, quota?.totalCredits, send],
  );

  /** The answers, whether a question was left without one, and whether "Surprise me" ended them. */
  const answer = useCallback(
    (answers: Clarification[], { skipped, surprised }: { skipped: boolean; surprised: boolean }) => {
      clarification.current = { answers, skipped };
      setTurn((current) => (current ? { ...current, answers, surprised } : current));
      void send();
    },
    [send],
  );

  /** A link: Snap imports it. */
  const importLink = useCallback(
    (url: string) => {
      handToSnap({ url });
      router.push("/add");
      finish();
    },
    [finish, router],
  );

  /** A pasted recipe: read as a written recipe (ADR 032), at an import's price. */
  const importText = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    lastRun.current = "import";
    setState({ phase: "working", step: "write", importing: true });
    const key = textRequestKey(pasted.current || ask.current);
    try {
      const result = await extractRecipeFromText(webExtractionContext, pasted.current || ask.current);
      const outcome = snapOutcome(result, false);
      if (outcome.kind === "preview") {
        await openRecipe(result, key, "extract");
        return;
      }
      if (result.request_id && requestSettledWithoutRecipe(result)) await acknowledgeRequest(key, result.request_id);
      if (outcome.kind === "credits") stop({ phase: "stopped", stop: { kind: "credits" } });
      else stop({ phase: "stopped", stop: askFailure(result.code) });
    } catch {
      stop({ phase: "stopped", stop: { kind: "unsure" } });
    } finally {
      running.current = false;
    }
  }, [openRecipe, stop]);

  const reset = useCallback(() => {
    if (running.current) return;
    setState({ phase: "idle" });
    setTurn(null);
    setPast([]);
  }, []);

  /** Text over the ask's limit is a pasted recipe: it goes to the import whole, with no reading. */
  const importLong = useCallback(
    (text: string) => {
      if (running.current) return;
      ask.current = cleanAsk(text);
      open(ask.current, text.trim());
      pasted.current = text.trim();
      void importText();
    },
    [importText, open],
  );

  /** The same again, with the same answers and request id: never charged twice. */
  const retry = useCallback(() => void (lastRun.current === "import" ? importText() : send()), [importText, send]);

  return { state, turn, past, start, answer, importLink, importText, importLong, retry, reset };
}
