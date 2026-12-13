"use client";

/**
 * PIN-65 demo: the question sheet PIN-211 picked. One question at a time; a chip answers and moves on. Each question
 * has "Other…" for a typed answer, and the skip ("Surprise me") sends no answers. Built to serve Guess too: the skip
 * label is a prop.
 */
import { ArrowRight, Check } from "lucide-react";
import { useState } from "react";

import type { Clarification, ClarifyingQuestion } from "@shared/lib/clarifyingQuestions";

import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";

export type AskQuestionsCopy = {
  questionOf: (index: number, total: number) => string;
  other: string;
  otherPlaceholder: string;
  continue: string;
};

export function AskQuestions({
  questions,
  skipLabel,
  copy,
  onDone,
}: {
  questions: ClarifyingQuestion[];
  /** "Surprise me" for Ask, "Just guess" for Guess. */
  skipLabel: string;
  copy: AskQuestionsCopy;
  /** The answers, or null when skipped. */
  onDone: (answers: Clarification[] | null) => void;
}) {
  const [answers, setAnswers] = useState<Record<number, Clarification>>({});
  const [otherOpen, setOtherOpen] = useState(false);
  const [current, setCurrent] = useState(0);
  const question = questions[current];

  const next = (all: Record<number, Clarification>) => {
    setOtherOpen(false);
    if (current + 1 < questions.length) setCurrent(current + 1);
    else onDone(Object.values(all));
  };

  const pick = (value: string, other: boolean) => {
    const all = { ...answers, [current]: { question: question.question, answer: value, other } };
    setAnswers(all);
    // A tapped chip moves on after a beat, so the tick shows; a typed answer waits for Continue.
    if (!other) setTimeout(() => next(all), 180);
  };

  const typed = answers[current]?.other ? answers[current].answer : "";
  return (
    <div className="flex flex-col gap-6">
      <fieldset key={question.question} className="flex flex-col gap-3">
        <span className="text-xs font-semibold tracking-wide text-muted uppercase">{copy.questionOf(current + 1, questions.length)}</span>
        <legend className="font-display text-2xl font-bold text-text">{question.question}</legend>
        <div role="radiogroup" aria-label={question.question} className="flex flex-wrap gap-2">
          {question.options.map((option) => {
            const selected = answers[current]?.answer === option && !answers[current]?.other;
            return (
              <Chip key={option} kind="radio" selected={selected} onClick={() => pick(option, false)}>
                {selected ? <Check aria-hidden className="h-3.5 w-3.5" /> : null}
                {option}
              </Chip>
            );
          })}
          <Chip kind="radio" selected={otherOpen} onClick={() => setOtherOpen(!otherOpen)}>
            {copy.other}
          </Chip>
        </div>
        {otherOpen ? (
          <input
            id={`ask-other-${current}`}
            autoFocus
            maxLength={60}
            aria-label={copy.other}
            placeholder={copy.otherPlaceholder}
            defaultValue={typed}
            onChange={(event) => pick(event.target.value, true)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && event.currentTarget.value.trim()) next(answers);
            }}
            className="h-12 rounded-btn border border-border bg-surface px-4 text-[15px] text-text outline-none focus:border-primary"
          />
        ) : null}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        {otherOpen ? (
          <Button onClick={() => next(answers)} disabled={!typed.trim()}>
            {copy.continue}
            <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
          </Button>
        ) : null}
        <Button variant="ghost" onClick={() => onDone(null)}>
          {skipLabel}
        </Button>
      </div>
    </div>
  );
}
