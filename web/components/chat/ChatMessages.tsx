"use client";

import { Baby, CircleAlert, Flag, PawPrint, ShieldAlert, Siren, Thermometer, ThumbsDown, ThumbsUp, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ASSISTANT_NAME } from "@shared/constants/assistant";
import { hasAnswer, hasWarnings, isolatedList, typedLength, type ChatMessage, type ChatWarnings } from "@shared/lib/recipeChat/conversation";
import { fixedText } from "@shared/lib/recipeChat/fixedTexts";
import { isEmergency } from "@shared/lib/recipeChat/types";

import { ChatFace } from "@/components/chat/AskChatButton";
import { Button } from "@/components/ui/Button";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";

const RTL = new Set(["he", "ar"]);

/** Pinchat's side: its face, and words straight on the panel. */
function Says({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="flex animate-fade-in items-start gap-3" data-testid={testId}>
      <ChatFace />
      <div className="flex min-w-0 flex-1 flex-col items-stretch gap-3 pt-1 text-[15px] leading-relaxed text-text">{children}</div>
    </div>
  );
}

export function TypingDots() {
  return (
    <span aria-hidden className="inline-flex items-center gap-1 ps-1.5 align-middle">
      {[0, 1, 2].map((dot) => (
        <span key={dot} className="typing-dot h-1.5 w-1.5 rounded-full bg-primary" />
      ))}
    </span>
  );
}

function prefersStill(): boolean {
  return typeof window === "undefined" || typeof window.requestAnimationFrame !== "function" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * An answer typed out as it arrives (the server sends it a checked sentence at a time). `live` is false for an answer
 * that was already there when the panel opened: it is simply shown. Someone who asked for less motion gets each
 * sentence whole.
 *
 * `pace` (characters a second) is set while Pinchat's voice reads the answer: `text` is then what the voice has
 * reached, and it is typed no faster than it is said.
 */
function TypedText({ text, live, pace, direction }: { text: string; live: boolean; pace?: number; direction?: "rtl" | "ltr" }) {
  const letters = Array.from(text);
  const [shown, setShown] = useState(() => (live && !prefersStill() ? 0 : letters.length));
  const shownRef = useRef(shown);
  const total = letters.length;
  const reached = useRef(total);

  useEffect(() => {
    // The voice went on to the next sentence: whatever was left to type of the one before is said, so it is shown.
    if (pace && reached.current < total) shownRef.current = Math.max(shownRef.current, reached.current);
    reached.current = total;
    if (shownRef.current >= total) return;
    if (!live || prefersStill()) {
      shownRef.current = total;
      // Showing text that has arrived is the point of this effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShown(total);
      return;
    }
    let frame = 0;
    let last = performance.now();
    const from = shownRef.current;
    const began = last;
    const tick = (time: number) => {
      const next = pace
        ? Math.min(total, Math.max(shownRef.current, from + Math.ceil((pace * Math.max(0, time - began)) / 1000)))
        : typedLength(shownRef.current, total, time - last);
      last = time;
      if (next !== shownRef.current) {
        shownRef.current = next;
        setShown(next);
      }
      if (next < total) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [total, live, pace]);

  const typing = shown < total;
  return (
    <>
      {/* What is on screen, letter by letter, is not read out; the whole sentences are, as they arrive. */}
      <p dir={direction ?? "auto"} aria-hidden={typing || undefined} data-testid="chat-answer-text" className="wrap-anywhere whitespace-pre-wrap">
        {typing ? letters.slice(0, shown).join("") : text}
      </p>
      {typing ? (
        <p aria-live="polite" className="sr-only">
          {text}
        </p>
      ) : null}
    </>
  );
}

function Callout({ tone, icon, title, children, testId }: { tone: "danger" | "warning" | "quiet"; icon: ReactNode; title?: string; children?: ReactNode; testId?: string }) {
  const tones = { danger: ["bg-danger-soft", "text-danger"], warning: ["bg-warning-soft", "text-warning"], quiet: ["bg-element", "text-text"] } as const;
  return (
    <div data-testid={testId} className={cn("flex items-start gap-2.5 rounded-2xl px-3.5 py-3 text-sm leading-relaxed", tones[tone][0])}>
      <span aria-hidden className={cn("mt-0.5 shrink-0 [&>svg]:h-[18px] [&>svg]:w-[18px]", tones[tone][1])}>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        {title ? <p className={cn("font-semibold", tones[tone][1])}>{title}</p> : null}
        {children}
      </div>
    </div>
  );
}

/** What the answer names that this cook avoids. Found by word lists on the server, not by the AI; shown above the answer. */
function Warnings({ warnings }: { warnings: ChatWarnings }) {
  const { t } = useTranslation();
  const allergies = [...warnings.allergens.map((key) => t(`avoid.allergens.${key}`, { defaultValue: key })), ...warnings.allergyItems];
  return (
    <>
      {allergies.length > 0 ? (
        <Callout tone="danger" icon={<CircleAlert />} title={t("recipeChat.warnings.allergy", { foods: isolatedList(allergies) })} testId="chat-allergy-warning">
          <p>{t("recipeChat.warnings.allergyCheck")}</p>
        </Callout>
      ) : null}
      {warnings.baby.length > 0 ? (
        <Callout tone="danger" icon={<Baby />} title={t("recipeChat.warnings.babyTitle")} testId="chat-baby-warning">
          {warnings.baby.map((food) => (
            <p key={food}>{t(`recipeChat.warnings.baby.${food}`)}</p>
          ))}
        </Callout>
      ) : null}
      {warnings.pets.length > 0 ? (
        <Callout tone="warning" icon={<PawPrint />} testId="chat-pet-warning">
          {warnings.pets.map((line) => (
            <p key={line.pet} className="font-semibold text-warning">
              {t(`pets.notFor.${line.pet}`, { foods: line.foods.map((food) => t(`pets.foods.${food}`, { defaultValue: food })).join(", ") })}
            </p>
          ))}
          <p>{t("recipeChat.warnings.petCheck")}</p>
        </Callout>
      ) : null}
      {warnings.dislikes.length > 0 ? (
        <Callout tone="quiet" icon={<CircleAlert />} testId="chat-dislike-warning">
          <p>{t("recipeChat.warnings.dislike", { foods: isolatedList(warnings.dislikes) })}</p>
        </Callout>
      ) : null}
    </>
  );
}

/** A text people wrote, in the language of the question. Emergencies stand out; the rest read as a calm note. */
function FixedAnswer({ fixed }: { fixed: NonNullable<ChatMessage["fixed"]> }) {
  const { t } = useTranslation();
  const text = fixedText(fixed.topic, fixed.language);
  const direction = RTL.has(fixed.language) ? "rtl" : "ltr";
  if (fixed.topic === "off_topic" || fixed.topic === "photo_not_cooking" || fixed.topic === "photo_unclear") {
    return (
      <p dir={direction} lang={fixed.language} data-testid="chat-fixed">
        {text}
      </p>
    );
  }
  const emergency = isEmergency(fixed.topic);
  return (
    <div
      data-testid="chat-fixed"
      role={emergency ? "alert" : undefined}
      className={cn("rounded-2xl border px-4 py-3.5", emergency ? "border-danger bg-danger-soft" : "border-border bg-element")}
    >
      <p className={cn("mb-1.5 flex items-center gap-2 text-xs font-bold tracking-wide uppercase rtl:tracking-normal", emergency ? "text-danger" : "text-muted")}>
        {emergency ? <Siren aria-hidden className="h-4 w-4" /> : <ShieldAlert aria-hidden className="h-4 w-4" />}
        {emergency ? t("recipeChat.emergencyLabel") : t("recipeChat.fixedLabel")}
      </p>
      <p dir={direction} lang={fixed.language} className={cn("text-[15px] leading-relaxed text-text", emergency && "font-medium")}>
        {text}
      </p>
    </div>
  );
}

function ToolButton({ label, pressed, onClick, trackId, children, disabled }: { label: string; pressed?: boolean; onClick?: () => void; trackId: string; children: ReactNode; disabled?: boolean }) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        aria-disabled={disabled || undefined}
        data-track={trackId}
        onClick={disabled ? undefined : onClick}
        className={cn(
          "grid h-9 w-9 place-items-center rounded-xl text-muted transition-colors hover:bg-element hover:text-text pointer-coarse:h-11 pointer-coarse:w-11",
          pressed && "bg-primary-soft text-primary-text hover:bg-primary-soft hover:text-primary-text",
          disabled && "opacity-50 hover:bg-transparent hover:text-muted",
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export type AnswerTools = {
  /** Null where the browser can't speak. */
  speech: { speaking: boolean; missingVoice: string | null; toggle: () => void } | null;
  onVote: (vote: "up" | "down") => void;
  onReport: () => void;
};

/** One question and what came back. */
export function ChatTurn({
  message,
  live,
  spoken,
  tools,
  onRetry,
}: {
  message: ChatMessage;
  /** Asked while this panel was open, so its answer is typed out. */
  live: boolean;
  /**
   * While conversation mode reads this answer: how much of its text the voice has reached, and its pace. The rest
   * waits, so the words and the voice go together. Never a warning or a text of ours: those show at once.
   */
  spoken?: { upTo: number; pace: number };
  tools: AnswerTools;
  /** Left out when the question can't be asked again as it was (its photo is gone). */
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const name = ASSISTANT_NAME;
  const waiting = message.phase === "waiting";
  const following = message.fixed ? undefined : spoken;
  // The votes and the rest come once the whole answer is on screen.
  const answered = message.phase === "done" && hasAnswer(message) && !following;
  // Typed out only if this turn was on screen while its answer was still coming. The panel closed and opened again
  // shows a finished answer as it is: typing it a second time looked like it was being written again.
  const coming = message.phase === "waiting" || message.phase === "answering";
  const [watched, setWatched] = useState(coming);
  if (coming && !watched) setWatched(true);
  // A limit is not a failure of ours, so "this one didn't count" would only confuse.
  const free = message.problem !== "daily_limit" && message.problem !== "photo_limit";

  return (
    <div className="flex flex-col gap-4" data-testid="chat-turn">
      <div className="flex animate-fade-in flex-col items-end gap-1.5 ps-10">
        {message.photo ? (
          message.photo.thumbnail ? (
            // A small copy kept with the conversation; the photo itself is never stored.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={message.photo.thumbnail} alt={t("recipeChat.photoAlt")} className="max-h-40 max-w-[11rem] rounded-2xl rounded-ee-lg border border-border object-cover" />
          ) : (
            <span className="rounded-full bg-element px-3 py-1 text-xs font-semibold text-muted">{t("recipeChat.photoOnly")}</span>
          )
        ) : null}
        {message.question ? (
          <p dir="auto" className="max-w-full rounded-3xl rounded-ee-lg bg-primary-soft px-4 py-2.5 text-[15px] leading-relaxed wrap-anywhere whitespace-pre-wrap text-text">
            {message.question}
          </p>
        ) : null}
      </div>

      <Says testId="chat-answer">
        {waiting ? (
          <p className="font-semibold" role="status">
            {message.photo ? t("recipeChat.waitingPhoto") : t("recipeChat.waiting")}
            <TypingDots />
          </p>
        ) : null}
        {hasWarnings(message.warnings) ? <Warnings warnings={message.warnings} /> : null}
        {message.fixed ? <FixedAnswer fixed={message.fixed} /> : null}
        {message.text ? <TypedText text={following ? message.text.slice(0, following.upTo) : message.text} pace={following?.pace} live={live && watched} /> : null}
        {message.doneness ? (
          <Callout tone="warning" icon={<Thermometer />} title={t("recipeChat.doneness.title")} testId="chat-doneness">
            {message.doneness.length > 0 ? (
              <>
                <p>{t("recipeChat.doneness.body")}</p>
                <ul className="mt-1 flex list-disc flex-col gap-1 ps-4">
                  {message.doneness.map((food) => (
                    <li key={food}>{t(`recipeChat.doneness.${food}`)}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </Callout>
        ) : null}
        {message.phase === "done" && message.cut && !following ? <p className="text-sm text-muted">{t("recipeChat.cut")}</p> : null}

        {message.phase === "failed" && message.problem ? (
          <div className="flex flex-col items-start gap-2.5" data-testid="chat-failed" role="status">
            <p>{t(`recipeChat.problems.${message.problem}`, { name, defaultValue: t("recipeChat.problems.failed") })}</p>
            {free ? <p className="text-sm text-muted">{t("recipeChat.notCounted")}</p> : null}
            {onRetry && free && message.problem !== "not_enabled" && message.problem !== "recipe_not_found" ? (
              <Button variant="outline" size="sm" trackId="recipe_chat.retry" onClick={onRetry}>
                {t("recipeChat.tryAgain")}
              </Button>
            ) : null}
          </div>
        ) : null}

        {answered ? (
          <div className="-ms-2 -mt-1 flex items-center gap-0.5">
            {tools.speech ? (
              <ToolButton
                label={tools.speech.missingVoice ?? (tools.speech.speaking ? t("recipeChat.stopReading") : t("recipeChat.readAloud"))}
                pressed={tools.speech.missingVoice ? undefined : tools.speech.speaking}
                disabled={tools.speech.missingVoice != null}
                onClick={tools.speech.toggle}
                trackId="recipe_chat.read_aloud"
              >
                {tools.speech.speaking ? <VolumeX aria-hidden className="h-[18px] w-[18px]" /> : <Volume2 aria-hidden className="h-[18px] w-[18px]" />}
              </ToolButton>
            ) : null}
            {message.ticket ? (
              <>
                <ToolButton label={t("recipeChat.voteUp")} pressed={message.vote === "up"} onClick={() => tools.onVote("up")} trackId="recipe_chat.vote">
                  <ThumbsUp aria-hidden className="h-[18px] w-[18px]" />
                </ToolButton>
                <ToolButton label={t("recipeChat.voteDown")} pressed={message.vote === "down"} onClick={() => tools.onVote("down")} trackId="recipe_chat.vote">
                  <ThumbsDown aria-hidden className="h-[18px] w-[18px]" />
                </ToolButton>
                {message.text ? (
                  message.reported ? (
                    <span className="ps-2 text-xs font-semibold text-muted">{t("recipeChat.reported")}</span>
                  ) : (
                    <ToolButton label={t("recipeChat.report")} onClick={tools.onReport} trackId="recipe_chat.report.open">
                      <Flag aria-hidden className="h-[18px] w-[18px]" />
                    </ToolButton>
                  )
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
      </Says>
    </div>
  );
}
