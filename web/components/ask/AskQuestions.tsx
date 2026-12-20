"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { MAX_ANSWER_LENGTH, type Clarification, type ClarifyingQuestion } from "@shared/lib/clarifyingQuestions";

import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";

/**
 * Pinch's short questions, one at a time (PIN-211): chips, "Other…" with its own words (Enter sends), Back, and a
 * skip for each. The last skip label ends the questions early: "Surprise me" for Ask, "Just guess" for Guess
 * (PIN-64), which can use this sheet as it is.
 */
export function AskQuestions({
  questions,
  skipLabel,
  onDone,
}: {
  questions: ClarifyingQuestion[];
  skipLabel: string;
  /** The answers given so far, and whether the cook ended the questions early. */
  onDone: (answers: Clarification[], skippedRest: boolean) => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<(Clarification | null)[]>(() => questions.map(() => null));
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  const question = questions[index];
  const chosen = answers[index];

  const given = (list: (Clarification | null)[]) => list.filter((a): a is Clarification => a !== null);

  const move = (next: (Clarification | null)[], to: number) => {
    setAnswers(next);
    setOtherOpen(false);
    setOtherText("");
    if (to >= questions.length) onDone(given(next), false);
    else setIndex(to);
  };

  const choose = (answer: string, other: boolean) => {
    const next = [...answers];
    next[index] = { question: question.question, answer, other };
    move(next, index + 1);
  };

  return (
    <div className="flex flex-col gap-5" data-testid="ask-questions">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">
        {t("ask.questionOf", { current: index + 1, total: questions.length })}
      </p>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 font-display text-2xl font-bold text-text" dir="auto">
          {question.question}
        </legend>
        <div role="radiogroup" aria-label={question.question} className="flex flex-wrap gap-2">
          {question.options.map((option) => (
            <Chip
              key={option}
              kind="radio"
              selected={chosen?.answer === option && !chosen.other}
              trackId="ask.question.option"
              onClick={() => choose(option, false)}
            >
              {chosen?.answer === option && !chosen.other ? <Check aria-hidden className="h-3.5 w-3.5" /> : null}
              <span dir="auto">{option}</span>
            </Chip>
          ))}
          <Chip kind="radio" selected={otherOpen} trackId="ask.question.other" onClick={() => setOtherOpen((open) => !open)}>
            {t("ask.other")}
          </Chip>
        </div>
        {otherOpen ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (otherText.trim()) choose(otherText.trim(), true);
            }}
          >
            <input
              autoFocus
              aria-label={t("ask.otherPlaceholder")}
              maxLength={MAX_ANSWER_LENGTH}
              placeholder={t("ask.otherPlaceholder")}
              value={otherText}
              onChange={(event) => setOtherText(event.target.value)}
              dir="auto"
              enterKeyHint="send"
              className="h-12 min-w-0 flex-1 rounded-btn border border-border bg-surface px-4 text-base text-text placeholder:text-muted/80 focus:border-primary focus:ring-4 focus:ring-primary/15"
            />
            <Button type="submit" trackId="ask.question.other_send" disabled={!otherText.trim()} aria-label={t("ask.continue")}>
              <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </form>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        {index > 0 ? (
          <Button variant="ghost" trackId="ask.question.back" onClick={() => move(answers, index - 1)}>
            <ArrowLeft aria-hidden className="h-4 w-4 rtl:rotate-180" />
            {t("ask.back")}
          </Button>
        ) : null}
        {index + 1 < questions.length ? (
          <Button variant="ghost" trackId="ask.question.skip" onClick={() => move(answers, index + 1)}>
            {t("ask.skipOne")}
          </Button>
        ) : null}
        <Button variant="secondary" trackId="ask.question.surprise" onClick={() => onDone(given(answers), true)} className="ms-auto">
          {skipLabel}
        </Button>
      </div>
    </div>
  );
}
