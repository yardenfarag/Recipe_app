"use client";

import { ArrowRight, FileText, Link2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import {
  guessStatusLines,
  importEtaAt,
  importSteps,
  NO_STAGE,
  nextStageMark,
  snapEtaText,
  snapStatusKeyAt,
  snapTimingKind,
  stageProgressAt,
  withTranslation,
  type ImportStage,
  type ImportStep,
  type SnapStatusLine,
  type SnapTimingKind,
} from "@shared/lib/snapProgress";
import type { ImportProgress } from "@shared/lib/supabase/extractRecipe";

import { CookieMark } from "@/components/CookieMark";
import { Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import type { SnapJob } from "@/lib/snap/useSnap";

/** How often the ring and the countdown move. The ring eases between steps, so it looks continuous. */
export const TICK_MS = 250;

const RADIUS = 44;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** The most ingredients put on the page before the recipe opens. How many rows of them show is set in DraftPreview. */
const DRAFT_SHOWN = 12;

/** What is being read (the link, the PDF's name): a block inside the tile. */
const sourceLine = "flex max-w-full items-center gap-2 rounded-2xl bg-element px-4 py-2.5 text-sm text-muted";

/**
 * Seconds since the wait started, updated every tick. `startedAt` (ms since the epoch) is for a wait that began
 * before this screen opened, such as a remix the cook left and came back to; left out, it starts now.
 */
function useElapsedSeconds(startedAt?: number): number {
  const [elapsed, setElapsed] = useState(() => (startedAt ? Math.max(0, (Date.now() - startedAt) / 1000) : 0));
  useEffect(() => {
    const started = startedAt ?? Date.now();
    const id = setInterval(() => setElapsed(Math.max(0, (Date.now() - started) / 1000)), TICK_MS);
    return () => clearInterval(id);
  }, [startedAt]);
  return elapsed;
}

/**
 * While Pinch reads the link or photo: a ring filling around the cookie, its steps ticked off one by one, the time
 * left, and what it is reading. The ring and the steps follow `progress`, the stages the import reports (PIN-200).
 * Guess the recipe reports none: it has one line at a time, which follows how long a guess usually takes, as the
 * countdown always does (shared/lib/snapProgress.ts). `finished` fills the ring while the result opens. A recipe in
 * another language than the app's is translated on this same wait, as a fourth step (PIN-252).
 */
export function SnapProgress({ job, finished = false, progress }: { job: SnapJob; finished?: boolean; progress?: ImportProgress | null }) {
  const url = job.source.type === "url" ? job.source.url : null;
  const pdf = job.source.type === "pdf";
  const kind = snapTimingKind(job.intent, url, pdf);
  const lines = useMemo(() => guessStatusLines(url), [url]);
  const stage = progress?.stage ?? null;
  const translation = progress?.translation;

  return (
    <ProgressWait
      kind={kind}
      lines={lines}
      finished={finished}
      steps={job.intent === "extract" ? { stage, list: importSteps(stage, url, pdf, finished, Boolean(translation)), translation } : undefined}
    >
      {progress?.draft ? (
        <DraftPreview draft={progress.draft} />
      ) : job.source.type === "photo" ? (
        // eslint-disable-next-line @next/next/no-img-element -- a local photo, already shrunk
        <img
          src={`data:${job.source.mimeType};base64,${job.source.base64}`}
          alt=""
          className="h-28 w-28 rounded-[22px] object-cover"
        />
      ) : job.source.type === "pdf" ? (
        <p className={sourceLine}>
          <FileText aria-hidden className="h-4 w-4 shrink-0" />
          <span className="truncate">{job.source.name}</span>
        </p>
      ) : (
        <p className={sourceLine}>
          <Link2 aria-hidden className="h-4 w-4 shrink-0" />
          <span dir="ltr" className="truncate">
            {job.source.url}
          </span>
        </p>
      )}
    </ProgressWait>
  );
}

/**
 * The recipe's title and ingredients, shown while the last checks run. In the recipe's own language and direction.
 * The ingredients keep to two rows on a phone and three on a wider screen, and the rest are cut off, so the tile stays
 * about as tall as it was. A row is 2rem and the space between two is 0.5rem, which is what the heights add up to.
 */
function DraftPreview({ draft }: { draft: NonNullable<ImportProgress["draft"]> }) {
  return (
    <div className="grid w-full max-w-md justify-items-center gap-3">
      <p dir="auto" className="line-clamp-2 animate-fade-in font-display text-lg font-bold text-balance text-text">
        {draft.title}
      </p>
      <ul className="flex max-h-[4.5rem] flex-wrap justify-center gap-2 overflow-hidden sm:max-h-28">
        {draft.ingredients.slice(0, DRAFT_SHOWN).map((name, index) => (
          <li
            key={`${index}-${name}`}
            dir="auto"
            className="max-w-full animate-fade-in truncate rounded-full bg-element px-3 py-1.5 text-sm text-text"
            style={{ animationDelay: `${Math.min(index * 60, 700)}ms`, animationFillMode: "backwards" }}
          >
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The check of a step that was just done. It pops, draws itself and sends out one ring (globals.css, `step-*`). */
function StepTick() {
  return (
    <span className="relative grid h-6 w-6 shrink-0 place-items-center">
      <span className="step-ripple absolute inset-0 rounded-full bg-primary" />
      <span className="step-pop relative grid h-6 w-6 place-items-center rounded-full bg-primary text-on-primary">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
          <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} strokeDasharray="1" className="step-draw" />
        </svg>
      </span>
    </span>
  );
}

/** The two languages of a translation, by name: "English → Hebrew". Nothing for a language the app has no name for. */
function TranslationLanguages({ from, to }: { from: string; to: string }) {
  const { t } = useTranslation();
  const source = t(`languages.${from}`, { defaultValue: "" });
  const target = t(`languages.${to}`, { defaultValue: "" });
  if (!source || !target) return null;
  return (
    <span data-testid="snap-translation" className="ms-2 inline-flex items-center gap-1.5 rounded-full bg-element px-2.5 py-0.5 align-middle text-xs font-medium text-muted">
      <span>{source}</span>
      <ArrowRight aria-hidden className="h-3 w-3 shrink-0 rtl:rotate-180" />
      <span className="text-text">{target}</span>
    </span>
  );
}

/**
 * The steps of an import: done ones ticked, the one under way in bold. Read out through the status line instead. The
 * translating step says which languages.
 */
function StepList({ steps, translation }: { steps: ImportStep[]; translation?: { from: string; to: string } }) {
  const { t } = useTranslation();
  return (
    <ol aria-hidden className="mx-auto mb-2 grid gap-3 text-start">
      {steps.map(({ key, state }) => (
        <li key={key} data-state={state} className="flex animate-fade-in items-center gap-3">
          {state === "done" ? (
            <StepTick />
          ) : (
            <span
              className={cn(
                "grid h-6 w-6 shrink-0 place-items-center rounded-full border-2",
                state === "now" ? "border-primary" : "border-border",
              )}
            >
              {state === "now" ? <span className="h-2 w-2 rounded-full bg-primary motion-safe:animate-pulse" /> : null}
            </span>
          )}
          <span className={cn("text-base", state === "now" ? "font-semibold text-text" : "text-muted")}>
            {t(key)}
            {translation && key === "snap.stepTranslating" ? <TranslationLanguages {...translation} /> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The Snap wait itself, for any AI job timed in shared/lib/snapProgress.ts: the ring around the cookie, the status
 * line and the time left, with `children` underneath (what is being read, a hint). Used by Snap and by Remix
 * (PIN-204). `startedAt` continues a wait that began earlier.
 */
export function ProgressWait({
  kind,
  lines,
  startedAt,
  finished = false,
  steps,
  children,
  className,
}: {
  kind: SnapTimingKind;
  lines: SnapStatusLine[];
  startedAt?: number;
  finished?: boolean;
  /**
   * The stage the job reports and its steps, shown instead of the lines. Left out, the wait follows the estimate.
   * `translation`: the recipe is being translated as well, between these two languages.
   */
  steps?: { stage: ImportStage | null; list: ImportStep[]; translation?: { from: string; to: string } };
  children?: ReactNode;
  className?: string;
}) {
  const { t } = useTranslation();
  const elapsed = useElapsedSeconds(startedAt);

  const [mark, setMark] = useState(NO_STAGE);
  const stage = steps?.stage;
  let marked = steps?.translation ? withTranslation(kind, mark, elapsed) : mark;
  if (stage && stage !== marked.stage) marked = nextStageMark(kind, marked, stage, elapsed);
  if (marked !== mark) setMark(marked);

  const progress = finished ? 1 : stageProgressAt(kind, mark, elapsed);
  const line = t(steps ? (steps.list.find((step) => step.state === "now") ?? steps.list[steps.list.length - 1]).key : snapStatusKeyAt(lines, progress));
  const eta = finished ? "" : snapEtaText(importEtaAt(kind, mark, elapsed), t);

  return (
    <Tile
      as="section"
      aria-busy="true"
      className={cn("flex min-h-[26rem] flex-col items-center justify-center gap-7 px-6 py-12 text-center", className)}
    >
      <div
        role="progressbar"
        aria-label={line}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
        aria-valuetext={eta || line}
        className="relative grid h-40 w-40 place-items-center"
      >
        <svg aria-hidden viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="6" className="stroke-primary-soft" />
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
            className={`transition-[stroke-dashoffset,stroke] duration-300 ease-linear ${finished ? "stroke-success" : "stroke-primary"}`}
          />
        </svg>
        <span aria-hidden className="relative text-primary-text motion-safe:animate-pulse">
          <CookieMark size={64} />
        </span>
      </div>

      <div className="grid gap-1.5">
        {steps ? <StepList steps={steps.list} translation={steps.translation} /> : null}
        {/* The lines go in order and never loop, so each one is read out once. With steps, only screen readers need it. */}
        <p
          role="status"
          aria-live="polite"
          className={steps ? "sr-only" : "font-display text-xl font-bold text-balance text-text md:text-[26px] md:leading-tight"}
        >
          <span key={line} className="inline-block animate-fade-in">
            {line}
          </span>
        </p>
        <p className="min-h-5 text-sm text-muted tabular-nums">{eta}</p>
      </div>

      {children}
    </Tile>
  );
}
