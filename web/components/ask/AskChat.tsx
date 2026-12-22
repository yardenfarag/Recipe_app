"use client";

import { ArrowLeft, ArrowUp, Check, Pencil } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ASK_COUNTER_FROM, ASK_FAILURE_KEYS, ASK_LEFT_IN_KEYS, ASK_REFUSED_KEYS, ASK_STEP_KEYS, ASK_STEPS, MAX_ASK_CHARS, type AskStep, type AskStop } from "@shared/lib/askPinch";
import { MAX_ANSWER_LENGTH, type Clarification, type ClarifyingQuestion } from "@shared/lib/clarifyingQuestions";

import { CookieMark } from "@/components/CookieMark";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { cn } from "@/lib/cn";
import type { useAsk } from "@/lib/ask/useAsk";

type Flow = ReturnType<typeof useAsk>;

/** Pinch's side of the conversation: the cookie, and words straight on the page. */
function PinchSays({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="flex animate-fade-in items-start gap-3" data-testid={testId}>
      <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-on-primary">
        <CookieMark size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3 pt-1.5 text-[15px] leading-relaxed text-text">{children}</div>
    </div>
  );
}

/** The cook's side: what they typed or tapped, in a bubble at the end of the line. */
function CookSays({ children, onEdit }: { children: ReactNode; onEdit?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex animate-fade-in flex-col items-end gap-1 ps-12">
      <p dir="auto" className="max-w-full rounded-3xl rounded-ee-lg bg-primary-soft px-4 py-2.5 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-wrap text-text">
        {children}
      </p>
      {onEdit ? (
        <Button variant="ghost" size="sm" trackId="ask.chat.edit" onClick={onEdit} className="text-muted">
          <Pencil aria-hidden className="h-3.5 w-3.5" />
          {t("common.edit")}
        </Button>
      ) : null}
    </div>
  );
}

function TypingDots() {
  return (
    <span aria-hidden className="inline-flex items-center gap-1 ps-1.5 align-middle">
      {[0, 1, 2].map((dot) => (
        <span key={dot} className="typing-dot h-1.5 w-1.5 rounded-full bg-primary" />
      ))}
    </span>
  );
}

/** What Pinch is doing, one line at a time as it gets there (PIN-211: no streaming in v1). */
function Working({ step, importing }: { step: AskStep; importing: boolean }) {
  const { t } = useTranslation();
  const reached = importing ? [] : ASK_STEPS.slice(0, ASK_STEPS.indexOf(step) + 1);
  return (
    <PinchSays testId="ask-steps">
      <ol className="flex flex-col gap-2">
        {importing ? (
          <li className="font-semibold">
            {t("ask.importing")}
            <TypingDots />
          </li>
        ) : null}
        {reached.map((s) =>
          s === step ? (
            <li key={s} className="animate-fade-in font-semibold">
              {t(ASK_STEP_KEYS[s])}
              <TypingDots />
            </li>
          ) : (
            <li key={s} className="flex items-center gap-2 text-muted">
              <Check aria-hidden className="h-4 w-4 shrink-0 text-success" />
              {t(ASK_STEP_KEYS[s])}
            </li>
          ),
        )}
      </ol>
    </PinchSays>
  );
}

/** Why an ask ended without a recipe. The way on is there only for the last one (`flow`). */
function Stopped({ stop, flow }: { stop: AskStop; flow?: Flow }) {
  const { t } = useTranslation();
  switch (stop.kind) {
    case "refused":
      return (
        <PinchSays testId="ask-refused">
          <p>{t(ASK_REFUSED_KEYS[stop.reason ?? ""] ?? "ask.refusedNotFood")}</p>
          <p className="text-sm text-muted">{t("ask.refusedFree")}</p>
        </PinchSays>
      );
    // No Try again: the same words would be refused again.
    case "cantLeaveOut":
      return (
        <PinchSays testId="ask-cant-leave-out">
          <p>{t(ASK_LEFT_IN_KEYS[stop.problem], { items: stop.ingredients.join(", ") })}</p>
          <p className="text-sm text-muted">{t("ask.refusedFree")}</p>
        </PinchSays>
      );
    case "link":
      return (
        <PinchSays>
          <p>{t("ask.link")}</p>
          {flow ? (
            <Button size="sm" trackId="ask.import.link" onClick={() => flow.importLink(stop.url)}>
              {t("ask.importLink")}
            </Button>
          ) : null}
        </PinchSays>
      );
    case "pasted":
      return (
        <PinchSays>
          <p>{t("ask.pasted")}</p>
          {flow ? (
            <Button size="sm" trackId="ask.import.text" onClick={() => void flow.importText()}>
              {t("ask.importText")}
            </Button>
          ) : null}
        </PinchSays>
      );
    case "credits":
      return (
        <PinchSays>
          <p>{t("ask.noCredits")}</p>
          {flow ? (
            <Link href="/settings/credits" data-track="ask.credits" className={buttonClasses({ size: "sm" })}>
              {t("ask.buyCredits")}
            </Link>
          ) : null}
        </PinchSays>
      );
    case "daily":
      return <PinchSays>{t("ask.dailyLimit")}</PinchSays>;
    case "notEnabled":
      return <PinchSays>{t("ask.notEnabled")}</PinchSays>;
    case "failed":
    case "unsure":
      return (
        <PinchSays testId="ask-failed">
          <p>{t(ASK_FAILURE_KEYS[stop.kind])}</p>
          {flow ? (
            <Button variant="outline" size="sm" trackId="ask.retry" onClick={flow.retry}>
              {t("ask.tryAgain")}
            </Button>
          ) : null}
        </PinchSays>
      );
  }
}

/** Where the cook is in Pinch's questions. A skipped one is null. */
type Answering = { questions: ClarifyingQuestion[]; given: (Clarification | null)[] };

const EXAMPLES = ["ask.example1", "ask.example2", "ask.example3", "ask.example4"] as const;

/**
 * Ask Pinch as a conversation (PIN-65): the cook writes, Pinch asks when something isn't clear, says what it is doing,
 * and the recipe opens. One box is for everything: while Pinch asks, what is typed there answers the question. Snap's
 * Ask mode and the Library bar's sheet both show it.
 */
export function AskChat({ flow, inSheet = false }: { flow: Flow; inSheet?: boolean }) {
  const { t } = useTranslation();
  const { state, turn, past } = flow;
  const id = useId();
  const noteId = `${id}-note`;
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [answering, setAnswering] = useState<Answering | null>(null);

  const questions = state.phase === "questions" ? state.questions : null;
  // New questions start from the first one; the answers of an earlier round are not theirs.
  const given = questions && answering?.questions === questions ? answering.given : [];
  const question = questions?.[given.length];
  const busy = state.phase === "working";
  const max = question ? MAX_ANSWER_LENGTH : MAX_ASK_CHARS;
  const length = Array.from(text.trim()).length;
  const tooLong = length > max;
  const counting = length >= (question ? MAX_ANSWER_LENGTH - 15 : ASK_COUNTER_FROM);
  /** The answers to show as the cook's: the ones being given, or the ones already sent. */
  const answers = questions ? given : (turn?.answers ?? []);

  /** Nothing said yet: a greeting in the middle of the page, with the box under it. */
  const opening = !turn && !inSheet;
  const messages = `${turn?.id}|${past.length}|${state.phase}|${answers.length}|${state.phase === "working" ? state.step : ""}`;
  // Keeps the newest message in view. Not before the first one: the page opens at its top.
  useEffect(() => {
    if (turn) end.current?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when something new is said
  }, [messages]);

  const give = (next: Clarification | null) => {
    if (!questions) return;
    const all = [...given, next];
    setText("");
    if (all.length < questions.length) setAnswering({ questions, given: all });
    // A skipped question is told to the server: it may have been the one about an allergy.
    else flow.answer(all.filter((a): a is Clarification => a !== null), { skipped: all.includes(null), surprised: false });
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !text.trim() || tooLong) return;
    if (question) give({ question: question.question, answer: text.trim(), other: true });
    else {
      flow.start(text);
      setText("");
    }
  };

  /** Puts words in the box to change or send. Nothing is sent by a tap alone: a recipe costs a credit. */
  const fill = (words: string) => {
    setText(words);
    box.current?.focus();
  };

  return (
    <>
      <div role="log" aria-label={t("ask.chatLabel")} className={cn("flex flex-1 flex-col gap-5 pb-6", opening && "items-center justify-end pt-6 text-center")}>
        {opening ? (
          <>
            <span aria-hidden className="grid h-14 w-14 place-items-center rounded-2xl bg-primary text-on-primary">
              <CookieMark size={32} />
            </span>
            <div>
              <h2 className="font-display text-2xl leading-tight font-bold text-balance text-text sm:text-3xl">{t("ask.title")}</h2>
              <p className="mx-auto mt-2 max-w-md text-[15px] leading-relaxed text-balance text-muted">{t("ask.greetingHint")}</p>
            </div>
          </>
        ) : null}

        {past.map((earlier) => (
          <div key={earlier.id} className="flex flex-col gap-5">
            <CookSays>{earlier.ask}</CookSays>
            <Answers answers={earlier.answers} surprised={earlier.surprised} />
            <Stopped stop={earlier.stop} />
          </div>
        ))}

        {turn ? (
          <div key={turn.id} className="flex flex-col gap-5">
            <CookSays onEdit={state.phase === "stopped" && state.stop.kind !== "link" ? () => fill(turn.typed) : undefined}>{turn.ask}</CookSays>
            <Answers answers={answers} surprised={!questions && turn.surprised} />
            {question && questions ? (
              <PinchSays key={question.question} testId="ask-questions">
                <div>
                  {given.length === 0 ? <p className="mb-1 text-muted">{t("ask.questionsHint")}</p> : null}
                  <p className="font-display text-lg leading-snug font-bold" dir="auto">
                    {question.question}
                  </p>
                </div>
                <div role="group" aria-label={question.question} className="flex flex-wrap gap-2">
                  {question.options.map((option) => (
                    <Chip
                      key={option}
                      trackId="ask.question.option"
                      onClick={() => give({ question: question.question, answer: option, other: false })}
                      className="h-auto min-h-10 max-w-full py-2 text-start whitespace-normal"
                    >
                      <span dir="auto">{option}</span>
                    </Chip>
                  ))}
                </div>
                <div className="-ms-4 flex flex-wrap items-center">
                  {given.length > 0 ? (
                    <Button variant="ghost" size="sm" trackId="ask.question.back" className="text-muted" onClick={() => setAnswering({ questions, given: given.slice(0, -1) })}>
                      <ArrowLeft aria-hidden className="h-4 w-4 rtl:rotate-180" />
                      {t("ask.back")}
                    </Button>
                  ) : null}
                  {given.length + 1 < questions.length ? (
                    <Button variant="ghost" size="sm" trackId="ask.question.skip" className="text-muted" onClick={() => give(null)}>
                      {t("ask.skipOne")}
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="sm"
                    trackId="ask.question.surprise"
                    className="text-muted"
                    onClick={() => flow.answer(given.filter((a): a is Clarification => a !== null), { skipped: true, surprised: true })}
                  >
                    {t("ask.surprise")}
                  </Button>
                  {questions.length > 1 ? (
                    <span className="ps-4 text-xs font-semibold text-muted tabular-nums">
                      {t("ask.questionOf", { current: given.length + 1, total: questions.length })}
                    </span>
                  ) : null}
                </div>
              </PinchSays>
            ) : null}
            {state.phase === "working" ? <Working step={state.step} importing={state.importing} /> : null}
            {state.phase === "stopped" ? <Stopped stop={state.stop} flow={flow} /> : null}
          </div>
        ) : null}
      </div>

      <form noValidate onSubmit={send} className={cn("flex flex-col gap-2", opening && "mx-auto w-full max-w-2xl", inSheet && "sticky bottom-0 -mb-5 bg-surface pb-5")}>
        <div
          className={cn(
            "flex items-end gap-2 rounded-3xl border bg-surface p-1.5 ps-4 transition-colors focus-within:ring-4",
            tooLong ? "border-danger focus-within:ring-danger/15" : "border-border focus-within:border-primary focus-within:ring-primary/15",
            busy && "bg-element",
          )}
        >
          <textarea
            ref={box}
            id={id}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends; Shift+Enter is a new line. Not while a word is still being composed (Chinese, Japanese).
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            aria-label={t("ask.label")}
            placeholder={question ? t("ask.answerPlaceholder") : t("ask.placeholder")}
            rows={1}
            dir="auto"
            // Read-only rather than disabled while Pinch works, so the keyboard focus isn't lost.
            readOnly={busy}
            enterKeyHint="send"
            aria-invalid={tooLong || undefined}
            aria-describedby={noteId}
            className="field-sizing-content max-h-48 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 text-text outline-none placeholder:text-muted/80"
          />
          <Button
            type="submit"
            trackId={question ? "ask.question.other_send" : "ask.panel.start"}
            aria-label={t("ask.send")}
            disabled={busy || !text.trim() || tooLong}
            className="h-11 w-11 rounded-full p-0"
          >
            <ArrowUp aria-hidden className="h-5 w-5" />
          </Button>
        </div>
        <div className="flex min-h-5 flex-wrap items-center gap-x-3 gap-y-2 px-4 text-xs text-muted">
          <span id={noteId} aria-live={counting ? "polite" : undefined} className={cn(tooLong && "font-semibold text-danger", counting && "tabular-nums")}>
            {tooLong ? t("ask.tooLong", { max }) : counting ? t("ask.counter", { count: length, max }) : busy ? t("ask.waitHint") : t("ask.free")}
          </span>
          {tooLong && !question ? (
            <Button
              variant="secondary"
              size="sm"
              trackId="ask.panel.import_long"
              onClick={() => {
                flow.importLong(text);
                setText("");
              }}
            >
              {t("ask.importText")}
            </Button>
          ) : null}
        </div>
      </form>
      {opening ? (
        <div className="mx-auto flex max-w-2xl flex-1 flex-wrap content-start justify-center gap-2 pt-5 pb-2">
          {EXAMPLES.map((key) => (
            <Chip key={key} size="sm" trackId="ask.chat.example" onClick={() => fill(t(key))} className="h-auto min-h-9 max-w-full py-1.5 text-start whitespace-normal">
              {t(key)}
            </Chip>
          ))}
        </div>
      ) : null}
      {/* Room for the phone's tab bar, so the box is never behind it. */}
      <div ref={end} aria-hidden className="scroll-mb-28 md:scroll-mb-6" />
    </>
  );
}

/** The questions already answered, as they were said. */
function Answers({ answers, surprised }: { answers: (Clarification | null)[]; surprised: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      {answers.map((answer) =>
        answer ? (
          <div key={answer.question} className="flex flex-col gap-5">
            <PinchSays>
              <p dir="auto">{answer.question}</p>
            </PinchSays>
            <CookSays>{answer.answer}</CookSays>
          </div>
        ) : null,
      )}
      {surprised ? <CookSays>{t("ask.surprise")}</CookSays> : null}
    </>
  );
}
