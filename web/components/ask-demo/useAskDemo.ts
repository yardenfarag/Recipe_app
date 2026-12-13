"use client";

/**
 * PIN-65 demo: drives the `ask-recipe-demo` function one step at a time, so the wait shows what is really happening:
 * read → (questions) → search → write → draw. Shown only with NEXT_PUBLIC_ASK_DEMO=1 (see AskDemo).
 */
import { useCallback, useRef, useState } from "react";

import { type Clarification, type ClarifyingQuestion, sanitizeClarifyingQuestions } from "@shared/lib/clarifyingQuestions";
import type { ExtractedRecipe } from "@shared/types/recipe";

import { getSupabase } from "@/lib/supabase";

export type AskSource = {
  url: string;
  host: string;
  rating: { value: number; count: number } | null;
  /** The page's recipe as text. Only pages with one are shown and sent to the writer. */
  recipe?: string;
};

export const ASK_PHASES = ["idle", "reading", "questions", "searching", "writing", "drawing", "done", "refused", "error"] as const;
export type AskPhase = (typeof ASK_PHASES)[number];

/** Which line of the wait's checklist is running: read, search, write, draw; 4 when all are done. */
export function phaseStage(phase: AskPhase): number {
  return { idle: 0, reading: 0, questions: 0, refused: 0, error: 0, searching: 1, writing: 2, drawing: 3, done: 4 }[phase];
}

/** How many sources the writer reads, as in askRecipe.ts. */
const GROUNDING = 3;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Sources with an https URL and a host; anything else is dropped. */
export function sanitizeSources(value: unknown): AskSource[] {
  const list = record(value).sources;
  if (!Array.isArray(list)) return [];
  return list.flatMap((raw) => {
    const s = record(raw);
    const url = str(s.url);
    const host = str(s.host);
    if (!/^https:\/\//.test(url) || !host) return [];
    const rating = record(s.rating);
    const value = Number(rating.value);
    const count = Number(rating.count);
    return [
      {
        url,
        host,
        rating: Number.isFinite(value) && Number.isFinite(count) && count > 0 ? { value, count } : null,
        ...(str(s.recipe) ? { recipe: str(s.recipe) } : {}),
      },
    ];
  });
}

/** The written recipe when it has a title, ingredients and steps; otherwise null. */
export function sanitizeRecipe(value: unknown): ExtractedRecipe | null {
  const recipe = record(record(value).recipe);
  if (!str(recipe.title) || !Array.isArray(recipe.ingredients) || !Array.isArray(recipe.instructions)) return null;
  if (recipe.ingredients.length === 0 || recipe.instructions.length === 0) return null;
  return recipe as unknown as ExtractedRecipe;
}

async function call(body: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await getSupabase().functions.invoke("ask-recipe-demo", { body });
  if (error) throw error;
  return data;
}

export function useAskDemo(language: string) {
  const lang = language.startsWith("he") ? "he" : "en";
  const [phase, setPhase] = useState<AskPhase>("idle");
  const [questions, setQuestions] = useState<ClarifyingQuestion[]>([]);
  const [sources, setSources] = useState<AskSource[]>([]);
  const [recipe, setRecipe] = useState<ExtractedRecipe | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const ask = useRef("");
  const started = useRef(0);

  const finish = useCallback(
    async (dish: string, query: string, answers: { question: string; answer: string }[]) => {
      setPhase("searching");
      const found = sanitizeSources(await call({ action: "search", language: lang, query: query || dish || ask.current }));
      setSources(found);
      setPhase("writing");
      const grounding = found.filter((s) => s.recipe).slice(0, GROUNDING);
      const written = sanitizeRecipe(await call({ action: "write", language: lang, ask: ask.current, dish, answers, sources: grounding }));
      if (!written) throw new Error("no recipe");
      setRecipe(written);
      setPhase("drawing");
      const drawBody = { action: "draw", title: written.title, ingredients: written.ingredients.map((i) => i.name) };
      // One retry, then the recipe stands without its drawing.
      const drawn = await call(drawBody)
        .catch(() => call(drawBody))
        .catch(() => null);
      const imageUrl = str(record(drawn).image_url);
      setRecipe(imageUrl ? { ...written, image_url: imageUrl, image_generated: true } : written);
      setSeconds(Math.round((Date.now() - started.current) / 1000));
      setPhase("done");
    },
    [lang],
  );

  const run = useCallback(async (step: () => Promise<void>) => {
    try {
      await step();
    } catch (error) {
      console.error("[ask-demo]", error);
      setPhase("error");
    }
  }, []);

  const start = useCallback(
    (text: string) =>
      run(async () => {
        ask.current = text;
        started.current = Date.now();
        setSources([]);
        setRecipe(null);
        setSeconds(null);
        setPhase("reading");
        const reading = record(await call({ action: "read", language: lang, ask: text }));
        if (reading.verdict === "refuse") return setPhase("refused");
        const asked = sanitizeClarifyingQuestions(reading.questions);
        if (reading.verdict === "ask" && asked.length > 0) {
          setQuestions(asked);
          return setPhase("questions");
        }
        await finish(str(reading.dish), str(reading.query), []);
      }),
    [finish, lang, run],
  );

  const answer = useCallback(
    (picked: Clarification[] | null) =>
      run(async () => {
        const answers = (picked ?? []).map(({ question, answer: value }) => ({ question, answer: value }));
        setPhase("reading");
        const reading = record(await call({ action: "read", language: lang, ask: ask.current, answers }));
        await finish(str(reading.dish), str(reading.query), answers);
      }),
    [finish, lang, run],
  );

  return { phase, questions, sources, recipe, seconds, start, answer };
}
