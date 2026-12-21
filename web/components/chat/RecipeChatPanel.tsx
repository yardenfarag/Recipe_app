"use client";

import { ArrowUp, AudioLines, ChevronDown, CloudUpload, ImagePlus, Info, Lock, Mic, RotateCcw, Square, TriangleAlert, Volume2, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { ASSISTANT_NAME } from "@shared/constants/assistant";
import { APP_LANGUAGES } from "@shared/lib/appLanguages";
import { speechLanguageTag, voiceAvailability } from "@shared/lib/readAloud";
import type { Reading, SpokenPiece } from "@shared/lib/recipeChat/answerVoice";
import type { AskContext, ChatPhotoInput, ChatWatch } from "@shared/lib/recipeChat/controller";
import { answerLanguage, canAddPhoto, isBusy, leftNotice, nextChatReset, spokenCharsPerSecond, type ChatMessage } from "@shared/lib/recipeChat/conversation";
import { fixedText } from "@shared/lib/recipeChat/fixedTexts";
import {
  CHAT_COUNTER_FROM,
  CHAT_DAILY_PHOTOS,
  CHAT_DAILY_QUESTIONS,
  chatLanguageOf,
  MAX_CHAT_QUESTION_CHARS,
  MAX_CHAT_REPORT_NOTE_CHARS,
  type ChatLanguage,
  type RecipeRef,
} from "@shared/lib/recipeChat/types";
import { showToast } from "@shared/lib/toast";

import { ChatFace } from "@/components/chat/AskChatButton";
import { ChatTurn, type AnswerTools } from "@/components/chat/ChatMessages";
import { useLanguage } from "@/components/LanguageProvider";
import { ErrorAlert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog, DialogClose, DialogContent } from "@/components/ui/Dialog";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { Skeleton, SkeletonGroup } from "@/components/ui/Skeleton";
import { prepareChatPhoto } from "@/lib/chat/chatPhoto";
import { keepListenLanguage, keptListenLanguage } from "@/lib/chat/listenLanguage";
import { useRecipeChat } from "@/lib/chat/useRecipeChat";
import { useAnswerVoice } from "@/lib/chat/useAnswerVoice";
import { useTalk } from "@/lib/chat/useTalk";
import { cn } from "@/lib/cn";
import { primeSpeech, useReadAloud } from "@/lib/cook/useReadAloud";
import { LEGAL_URLS } from "@/lib/legal";

const GENERAL = ["recipeChat.general1", "recipeChat.general2", "recipeChat.general3"] as const;

/** One sentence of an answer, and how far into the answer's text it ends. */
type ArrivedPiece = SpokenPiece & { upTo: number };

export type RecipeChatPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipe: RecipeRef;
  recipeTitle: string;
  /** The language the recipe is shown in, when that is one the server can answer about. */
  view: ChatLanguage | null;
  /** The servings set on the page, when they differ from the recipe's own. */
  servings: number | null;
  /** Where cook mode is, when the panel was opened from it. */
  step: { current: number; total: number } | null;
};

/** "02:00", as this language writes a time of day. Null for a date that isn't one. */
function clockTime(at: Date, language: string): string | null {
  if (Number.isNaN(at.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }).format(at);
  } catch {
    return null;
  }
}

/**
 * Pinchat (PIN-245, ADR 046): questions about the recipe on screen, answered as text. A panel over the recipe and
 * over cook mode, which stays as it was underneath: the same step, the timers running.
 *
 * The panel shows its outline while the kept conversation is read, then the conversation, with questions to try
 * while it is empty. What is sent and kept is one tap away, behind the "About" button and "What gets sent?".
 *
 * The microphone in the box turns on conversation mode, where the browser can listen: the cook asks out loud, the
 * answer is read out sentence by sentence as it is written, and it listens again (shared/lib/recipeChat/talk.ts).
 */
export function RecipeChatPanel({ open, onOpenChange, recipe, recipeTitle, view, servings, step }: RecipeChatPanelProps) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const appLanguage = chatLanguageOf(language);
  const session = useRecipeChat(recipe);
  const chat = session?.chat;
  const state = session?.state;
  const name = ASSISTANT_NAME;
  const id = useId();
  const noteId = `${id}-note`;

  const context: AskContext = useMemo(
    () => ({ recipe, language: appLanguage, view, servings, step: step?.current ?? null }),
    // `recipe` is a new object on every render of the page; the conversation is already keyed by it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chat, appLanguage, view, servings, step?.current],
  );

  useEffect(() => {
    if (open && chat) void chat.open(context);
    // Opening is what asks; a new step or servings count while it is open does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, chat]);

  // ── The box ─────────────────────────────────────────────────────────────────────────────────
  const box = useRef<HTMLTextAreaElement | null>(null);
  // With a keyboard at hand the box is ready to type in as it appears. Not on a touch screen: the keyboard would
  // rise over the questions to try.
  const setBox = useCallback((element: HTMLTextAreaElement | null) => {
    box.current = element;
    if (element && window.matchMedia("(hover: hover) and (pointer: fine)").matches) element.focus({ preventScroll: true });
  }, []);
  const file = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<ChatPhotoInput | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  // Answers to questions asked from now on are typed out; older ones are simply there.
  const [openedAt] = useState(() => Date.now());

  const messages = state?.messages ?? [];
  const busy = isBusy(messages);
  const length = Array.from(text.trim()).length;
  const tooLong = length > MAX_CHAT_QUESTION_CHARS;
  const counting = length >= CHAT_COUNTER_FROM;
  const photosAllowed = canAddPhoto(state?.left);
  const canSend = !busy && !tooLong && !photoBusy && (text.trim().length > 0 || photo != null);

  // ── Keeping the newest words in view, unless the cook scrolled up to read ────────────────────
  const body = useRef<HTMLDivElement | null>(null);
  const stick = useRef(true);
  const toEnd = useCallback(() => {
    const element = body.current;
    if (!element || !stick.current) return;
    // An emergency text is read from its first line. When it is taller than the panel, that line is what shows.
    const turns = element.querySelectorAll('[data-testid="chat-turn"]');
    const alert = turns[turns.length - 1]?.querySelector<HTMLElement>('[role="alert"]');
    if (alert && alert.offsetHeight > element.clientHeight - 24) {
      element.scrollTop += alert.getBoundingClientRect().top - element.getBoundingClientRect().top - 12;
      return;
    }
    element.scrollTop = element.scrollHeight;
  }, []);
  // The panel's scrolling part arrives a render after `open` (the dialog mounts it), so it is taken as it arrives.
  const setBody = useCallback(
    (element: HTMLDivElement | null) => {
      body.current = element;
      if (!element) return;
      // Only the cook moving up lets go of the end. Measuring the distance alone is not enough: a block that arrives
      // whole (an emergency text) makes the page longer before the browser reports our own scroll to the end, and
      // that looked like the cook had scrolled away, so the text stayed half hidden under the box.
      let last = element.scrollTop;
      const onScroll = () => {
        const top = element.scrollTop;
        if (element.scrollHeight - top - element.clientHeight < 96) stick.current = true;
        else if (top < last - 4) stick.current = false;
        last = top;
      };
      element.addEventListener("scroll", onScroll, { passive: true });
      stick.current = true;
      toEnd();
      return () => {
        element.removeEventListener("scroll", onScroll);
        body.current = null;
      };
    },
    [toEnd],
  );
  // The conversation grows as an answer is typed out: follow it.
  const setLog = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element || typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(toEnd);
      observer.observe(element);
      return () => observer.disconnect();
    },
    [toEnd],
  );

  // ── The sentences of each answer, as they arrived ────────────────────────────────────────────
  // Each has a pass from the server, which lets Pinchat's voice read it before the answer is whole. They are held for
  // this visit only: after a reload an answer is read whole, on its ticket.
  // `upTo`: how far into the answer's text the sentence ends.
  const sentences = useRef(new Map<string, ArrivedPiece[]>());
  const keepSentence = (event: Parameters<ChatWatch>[0], messageId: string): ArrivedPiece | null => {
    if (event.type !== "text" || !event.text.trim()) return null;
    const arrived = sentences.current.get(messageId) ?? [];
    const upTo = chat?.getState().messages.find((message) => message.id === messageId)?.text.length ?? 0;
    const piece: ArrivedPiece = { key: `${messageId}:${arrived.length}`, proof: event.say ?? null, text: event.text.trim(), upTo };
    sentences.current.set(messageId, [...arrived, piece]);
    return piece;
  };

  const send = async (question: string) => {
    if (!chat || busy) return;
    const asked = question.trim();
    const sentPhoto = photo;
    if (!asked && !sentPhoto) return;
    setText("");
    setPhoto(null);
    setPhotoError(false);
    stick.current = true;
    const outcome = await chat.ask(asked, sentPhoto, context, (event, messageId) => void keepSentence(event, messageId));
    // Stopped before a word came: the question is back in the box, to change or send again.
    if (outcome === "dropped") {
      setText((current) => current || asked);
      setPhoto((current) => current ?? sentPhoto);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (canSend) void send(text);
  };

  const pickPhoto = async (picked: File | undefined) => {
    if (!picked) return;
    setPhotoBusy(true);
    setPhotoError(false);
    const prepared = await prepareChatPhoto(picked);
    setPhotoBusy(false);
    if (!prepared) {
      setPhotoError(true);
      return;
    }
    setPhoto(prepared);
    box.current?.focus();
  };

  // ── Reading an answer aloud ──────────────────────────────────────────────────────────────────
  const readAloud = useReadAloud(open);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  // While conversation mode reads an answer that is new on screen, its words appear as the voice reaches them.
  const [following, setFollowing] = useState<{ id: string; upTo: number; pace: number } | null>(null);
  const { queue } = readAloud;
  // Pinchat's own voice, made by the server. The device's voice reads what it can't: a fixed text, a failure.
  const ownVoice = useAnswerVoice(open);
  useEffect(() => {
    if (!speakingId) return;
    const timer = window.setInterval(() => {
      if (queue.isSpeaking() || ownVoice?.isSpeaking()) return;
      setSpeakingId(null);
      setFollowing(null);
    }, 400);
    return () => window.clearInterval(timer);
  }, [speakingId, queue, ownVoice]);
  // Closing the panel stops the voice (useReadAloud does); the button follows.
  const speaking = open ? speakingId : null;

  /** What is read for an answer, and the voices that can read it. `own`: Pinchat's own voice will. */
  const spokenOf = (message: ChatMessage) => {
    const words = [message.fixed ? fixedText(message.fixed.topic, message.fixed.language) : "", message.text].filter(Boolean).join(" ");
    const spoken = message.fixed?.language ?? answerLanguage(words, appLanguage);
    // Only an answer the AI wrote: a text of ours has no ticket for its words.
    const whole: SpokenPiece = { key: message.id, proof: !message.fixed && message.outcome === "answered" ? message.ticket : null, text: words };
    return { words, spoken, voice: voiceAvailability(readAloud.voices, spoken), whole, own: ownVoice?.canRead(whole) === true };
  };

  /** How the device's own voice reads one piece of text in `spoken`, for when Pinchat's voice can't. */
  const deviceReader = (spoken: ChatLanguage) => {
    const voice = voiceAvailability(readAloud.voices, spoken);
    return (text: string, done: () => void) => {
      // No voice on this device for the language: nothing is read, and whoever waits goes on.
      if (!readAloud.supported || voice.status === "missing") done();
      else queue.say(text, spoken, voice.status === "ready" ? voice.voice : null, done);
    };
  };

  // The reading that began while its answer was still being written (conversation mode).
  const early = useRef<{ id: string; reading: Reading; finished: boolean; whenDone: (() => void) | null } | null>(null);

  const hush = () => {
    early.current = null;
    // Nothing is being said any more, so there is nothing to wait for: the whole answer shows.
    setFollowing(null);
    ownVoice?.stop();
    queue.stop();
  };

  /** Reads an answer: in Pinchat's voice, or in the device's when that can't be had. `onDone`: read to the end. */
  const sayAnswer = (message: ChatMessage, onDone?: () => void) => {
    const { words, spoken, whole } = spokenOf(message);
    const byDevice = deviceReader(spoken);
    hush();
    if (!ownVoice) {
      byDevice(words, onDone ?? (() => undefined));
      return;
    }
    // Sentence by sentence when each came with its pass, so the first is heard sooner; whole otherwise.
    const arrived = message.fixed ? undefined : sentences.current.get(message.id);
    const pieces = arrived && arrived.length > 0 && arrived.every((piece) => piece.proof !== null) ? arrived : [whole];
    const reading = ownVoice.read({ language: spoken, fallback: byDevice, onDone });
    for (const piece of pieces) reading.add(piece);
    reading.end();
  };

  // ── Conversation mode: the cook asks out loud, the answer is read out, and it listens again ──
  // A browser listens in one language at a time and can't tell which is spoken. It listens in the one the cook chose
  // on the bar (kept on this device); until they choose, in the language of their last question, or the app's.
  const [listenChoice, setListenChoice] = useState<ChatLanguage | null>(keptListenLanguage);
  const lastQuestion = messages.findLast((message) => message.question.trim().length > 0)?.question;
  const listenLanguage = listenChoice ?? (lastQuestion ? answerLanguage(lastQuestion, appLanguage) : appLanguage);


  const {
    supported: canHear,
    state: talkState,
    talk,
  } = useTalk(open, {
    language: speechLanguageTag(listenLanguage),
    ask: async (question, reading) => {
      if (!chat) return "not_answered";
      if (Array.from(question).length > MAX_CHAT_QUESTION_CHARS) {
        // Too long to send: it goes in the box, to shorten by hand.
        setText(question);
        return "too_long";
      }
      stick.current = true;
      const watch: ChatWatch = (event, messageId) => {
        const piece = keepSentence(event, messageId);
        if (!piece || !ownVoice) return;
        const current = early.current;
        if (current?.id === messageId) {
          current.reading.add(piece);
          return;
        }
        // The first sentence, in Pinchat's voice: it is read now, while the rest is written. (Not from a later one:
        // when the first can't be read early, the answer is read whole at its end, in order.) A short first sentence
        // ("No.") says little about its language, so the question's breaks the tie.
        if (!ownVoice.canRead(piece) || (sentences.current.get(messageId)?.length ?? 0) > 1) return;
        const spoken = answerLanguage(piece.text, answerLanguage(question, appLanguage));
        hush();
        setSpeakingId(messageId);
        // The first sentence shows at once, at the voice's pace; each one after it when the voice gets there.
        setFollowing({ id: messageId, upTo: piece.upTo, pace: spokenCharsPerSecond(spoken) });
        const begun: NonNullable<typeof early.current> = {
          id: messageId,
          finished: false,
          whenDone: null,
          reading: ownVoice.read({
            language: spoken,
            fallback: deviceReader(spoken),
            onPiece: ({ key }) => {
              const upTo = sentences.current.get(messageId)?.find((arrived) => arrived.key === key)?.upTo;
              if (upTo) setFollowing((current) => (current?.id === messageId ? { ...current, upTo: Math.max(current.upTo, upTo) } : current));
            },
            onDone: () => {
              begun.finished = true;
              setSpeakingId(null);
              setFollowing(null);
              begun.whenDone?.();
            },
          }),
        };
        early.current = begun;
        begun.reading.add(piece);
        reading();
      };
      let outcome = await chat.ask(question, null, context, watch);
      // The cook cut in while the last answer was still being written: this question waits for that text to finish,
      // for as long as the conversation is still waiting for it.
      for (let waited = 0; outcome === "busy" && waited < 20_000 && talk.getState().phase === "thinking"; waited += 200) {
        await new Promise((resolve) => window.setTimeout(resolve, 200));
        outcome = await chat.ask(question, null, context, watch);
      }
      // Every sentence is here: the reading ends after the last one.
      early.current?.reading.end();
      const all = chat.getState().messages;
      const last = all[all.length - 1];
      return outcome === "sent" && last?.phase === "done" && !last.problem ? "answered" : "not_answered";
    },
    read: (done) => {
      const all = chat?.getState().messages ?? [];
      const last = all[all.length - 1];
      // Already being read since its first sentence: wait for its end.
      const begun = early.current;
      if (last && begun?.id === last.id) {
        if (begun.finished) done();
        else begun.whenDone = done;
        return;
      }
      const answer = last ? spokenOf(last) : null;
      // No voice for this language: the answer is on screen, and the conversation goes on.
      if (!last || !answer || (!answer.own && answer.voice.status === "missing")) {
        done();
        return;
      }
      setSpeakingId(last.id);
      sayAnswer(last, () => {
        setSpeakingId(null);
        done();
      });
    },
    hush: () => {
      hush();
      setSpeakingId(null);
    },
  });
  const talking = talkState.phase !== "off";
  const canTalk = canHear && (readAloud.supported || ownVoice !== null);
  // A new language to listen in applies at once: what it was hearing in the old one is dropped.
  useEffect(() => {
    talk.listenAgain();
  }, [listenLanguage, talk]);
  const startTalking = () => {
    hush();
    setSpeakingId(null);
    setPhotoError(false);
    // The tap is what lets Safari read the answer out later, in either voice.
    primeSpeech();
    ownVoice?.prime();
    talk.start();
  };

  const speechFor = (message: ChatMessage): AnswerTools["speech"] => {
    const { spoken, voice, own } = spokenOf(message);
    if (!readAloud.supported && !own) return null;
    return {
      speaking: speaking === message.id,
      // Pinchat's own voice reads every language, whatever voices the device has.
      missingVoice: !own && voice.status === "missing" ? t("recipeChat.noVoice", { language: t(`languages.${spoken}`) }) : null,
      toggle: () => {
        // Choosing what is read by hand ends conversation mode, which would otherwise wait for a reading that was cut.
        if (talking) talk.stop();
        if (speaking === message.id) {
          hush();
          setSpeakingId(null);
          return;
        }
        // From the tap, so Safari lets the clip play when it arrives a moment later.
        if (own) ownVoice?.prime();
        sayAnswer(message);
        setSpeakingId(message.id);
      },
    };
  };

  // ── Votes, reports, starting over ────────────────────────────────────────────────────────────
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [confirmingStartOver, setConfirmingStartOver] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const reporting = reportingId ? (messages.find((message) => message.id === reportingId) ?? null) : null;

  const vote = async (message: ChatMessage, next: "up" | "down") => {
    if (!chat || message.vote === next) return;
    const first = message.vote == null;
    const saved = await chat.vote(message.id, next);
    if (!saved) showToast(t("recipeChat.voteFailed"), "error");
    else if (first) showToast(t("recipeChat.voteThanks", { name }));
  };

  // ── What the line under the box says ─────────────────────────────────────────────────────────
  const left = leftNotice(state?.left);
  const [now] = useState(() => Date.now());
  const resets = left?.kind === "none" ? clockTime(state?.resetsAt ? new Date(state.resetsAt) : nextChatReset(now), language) : null;
  const note = tooLong
    ? { tone: "danger" as const, text: t("recipeChat.tooLong", { max: MAX_CHAT_QUESTION_CHARS }) }
    : photoError
      ? { tone: "danger" as const, text: t("recipeChat.photoUnreadable") }
      : talkState.ended === "no_mic"
        ? { tone: "danger" as const, text: t("recipeChat.talkNoMic") }
        : talkState.ended === "quiet"
          ? { tone: "strong" as const, text: t("recipeChat.talkQuiet", { name }) }
          : left?.kind === "none"
            ? { tone: "strong" as const, text: resets ? t("recipeChat.noneLeft", { max: CHAT_DAILY_QUESTIONS, time: resets }) : t("recipeChat.noneLeftNoTime", { max: CHAT_DAILY_QUESTIONS }) }
            : left?.kind === "few"
              ? { tone: "strong" as const, text: t("recipeChat.left", { count: left.count }) }
              : !photosAllowed
                ? { tone: "quiet" as const, text: t("recipeChat.noPhotosLeft", { max: CHAT_DAILY_PHOTOS }) }
                : { tone: "quiet" as const, text: t("recipeChat.disclaimer", { name }) };

  if (!chat || !state) return null;

  const showChat = state.ready && !state.blocked;
  const suggestions = state.suggestions && state.suggestions.length > 0 ? state.suggestions : GENERAL.map((key) => t(key));
  const description = step ? `${t("recipeChat.onStep", step)} · ${recipeTitle}` : recipeTitle;

  const footer = showChat ? (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-2">
      <div
        className={cn(
          // No ring around the box: it has the focus nearly all the time, and the caret shows it. The buttons and the
          // language choice inside draw their own for a keyboard.
          "flex flex-col rounded-3xl border bg-surface transition-colors",
          tooLong ? "border-danger" : "border-border",
        )}
      >
        {talking ? (
          <div className="flex items-center gap-x-3 gap-y-1 p-1.5 max-sm:flex-wrap" data-testid="chat-talk" data-phase={talkState.phase}>
            {talkState.phase === "speaking" ? (
              <button
                type="button"
                aria-label={t("recipeChat.talkCutIn")}
                data-track="recipe_chat.talk.cut_in"
                onClick={talk.cutIn}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text transition-[filter] hover:brightness-95"
              >
                <AudioLines aria-hidden className="h-5 w-5" />
              </button>
            ) : (
              <span aria-hidden className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
                {talkState.phase === "listening" ? <span className="absolute inset-0 rounded-full bg-accent opacity-25 motion-safe:animate-ping" /> : null}
                {talkState.phase === "thinking" ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                ) : (
                  <Mic className="relative h-5 w-5" />
                )}
              </span>
            )}
            {/* On a phone what was heard gets a line of its own under the bar: beside the language and End there is no room for it. */}
            <div className="min-w-0 flex-1 max-sm:contents">
              <p role="status" className="text-sm leading-5 font-semibold text-text max-sm:min-w-0 max-sm:flex-1 max-sm:truncate">
                {talkState.phase === "listening" ? t("recipeChat.talkListening") : talkState.phase === "thinking" ? t("recipeChat.waiting") : t("recipeChat.talkSpeaking")}
              </p>
              <p dir="auto" className="truncate text-[15px] leading-6 text-muted max-sm:order-last max-sm:basis-full max-sm:px-2.5 max-sm:pb-1" data-testid="chat-talk-heard">
                {talkState.phase === "speaking" ? t("recipeChat.talkSpeakingHint") : talkState.heard || t("recipeChat.talkListeningHint")}
              </p>
            </div>
            <label className="relative inline-flex shrink-0 items-center">
              <span className="sr-only">{t("recipeChat.talkLanguage")}</span>
              <select
                value={listenLanguage}
                data-testid="chat-talk-language"
                data-track="recipe_chat.talk.language"
                // A browser counts a list picked from with the mouse as keyboard focus and leaves a ring on it.
                onPointerDown={(event) => event.currentTarget.setAttribute("data-by-pointer", "")}
                onBlur={(event) => event.currentTarget.removeAttribute("data-by-pointer")}
                onChange={(event) => {
                  const chosen = chatLanguageOf(event.target.value);
                  setListenChoice(chosen);
                  keepListenLanguage(chosen);
                }}
                className="h-11 max-w-26 cursor-pointer appearance-none truncate rounded-full border border-border bg-surface ps-3 pe-6.5 text-sm font-semibold text-text transition-colors hover:bg-element data-by-pointer:outline-none"
              >
                {APP_LANGUAGES.filter((lang) => chatLanguageOf(lang.code) === lang.code).map((lang) => (
                  <option key={lang.code} value={lang.code} lang={lang.code}>
                    {lang.nativeLabel}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute end-2 h-4 w-4 text-muted" />
            </label>
            <Button variant="secondary" trackId="recipe_chat.talk.end" aria-label={t("recipeChat.talkEndLong", { name })} onClick={talk.stop} className="h-11 rounded-full px-4">
              {t("recipeChat.talkEnd")}
            </Button>
          </div>
        ) : null}
        {!talking && photo ? (
          <div className="relative ms-3 mt-3 w-fit" data-testid="chat-photo-preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.thumbnail ?? ""} alt={t("recipeChat.photoAlt")} className="h-16 w-16 rounded-2xl border border-border object-cover" />
            <button
              type="button"
              aria-label={t("recipeChat.removePhoto")}
              data-track="recipe_chat.photo.remove"
              onClick={() => {
                setPhoto(null);
                box.current?.focus();
              }}
              className="absolute -end-2 -top-2 grid h-7 w-7 place-items-center rounded-full border border-border bg-surface text-text shadow-soft hover:bg-element"
            >
              <X aria-hidden className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
        <div className={cn("flex items-end gap-1 p-1.5", talking && "hidden")}>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            data-testid="chat-photo-input"
            onChange={(event) => {
              void pickPhoto(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <IconButton
            label={photosAllowed ? t("recipeChat.addPhoto") : t("recipeChat.noPhotosLeft", { max: CHAT_DAILY_PHOTOS })}
            trackId="recipe_chat.photo.add"
            aria-disabled={!photosAllowed || busy || undefined}
            onClick={!photosAllowed || busy || photoBusy ? undefined : () => file.current?.click()}
            className={cn("rounded-full", (!photosAllowed || busy) && "opacity-50 hover:bg-transparent hover:text-muted")}
            icon={photoBusy ? <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <ImagePlus aria-hidden className="h-5 w-5" />}
          />
          <textarea
            ref={setBox}
            id={id}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              // Typing puts away the note about why listening stopped.
              if (talkState.ended) talk.stop();
            }}
            onKeyDown={(event) => {
              // Enter sends; Shift+Enter is a new line. Not while a word is still being composed (Chinese, Japanese).
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            aria-label={t("recipeChat.inputLabel", { name })}
            placeholder={t("recipeChat.placeholder")}
            rows={1}
            dir="auto"
            enterKeyHint="send"
            aria-invalid={tooLong || undefined}
            aria-describedby={noteId}
            className="field-sizing-content max-h-36 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 text-text outline-none placeholder:text-muted/80"
          />
          {canTalk && !busy ? (
            <IconButton
              label={t("recipeChat.talk", { name })}
              trackId="recipe_chat.talk.start"
              onClick={startTalking}
              className="rounded-full"
              icon={<Mic aria-hidden className="h-5 w-5" />}
            />
          ) : null}
          {busy ? (
            <Button variant="secondary" trackId="recipe_chat.stop" aria-label={t("recipeChat.stop")} onClick={() => chat.stop()} className="h-11 w-11 rounded-full p-0">
              <Square aria-hidden className="h-4 w-4 fill-current" />
            </Button>
          ) : (
            <Button type="submit" trackId="recipe_chat.send" aria-label={t("recipeChat.send")} disabled={!canSend} className="h-11 w-11 rounded-full p-0">
              <ArrowUp aria-hidden className="h-5 w-5" />
            </Button>
          )}
        </div>
      </div>
      <div className="flex min-h-4 items-start justify-between gap-3 px-3 text-xs leading-snug text-muted">
        <span
          id={noteId}
          role={note.tone === "quiet" ? undefined : "status"}
          data-testid="chat-note"
          className={cn(note.tone === "danger" && "font-semibold text-danger", note.tone === "strong" && "font-semibold text-text")}
        >
          {note.text}
        </span>
        {counting ? (
          <span aria-live="polite" className={cn("shrink-0 tabular-nums", tooLong && "font-semibold text-danger")}>
            {t("recipeChat.counter", { count: length, max: MAX_CHAT_QUESTION_CHARS })}
          </span>
        ) : null}
      </div>
    </form>
  ) : null;

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          testId="recipe-chat"
          title={name}
          description={description}
          icon={<ChatFace size="lg" />}
          headerActions={
            <>
              {/* Start over comes and goes before "About", so nothing that stays moves. */}
              {showChat && messages.length > 0 ? (
                <IconButton label={t("recipeChat.startOver")} trackId="recipe_chat.start_over" icon={<RotateCcw className="h-[18px] w-[18px]" />} onClick={() => setConfirmingStartOver(true)} />
              ) : null}
              <IconButton label={t("recipeChat.about", { name })} trackId="recipe_chat.about" aria-haspopup="dialog" icon={<Info className="h-[18px] w-[18px]" />} onClick={() => setAboutOpen(true)} />
            </>
          }
          bodyRef={setBody}
          bodyClassName="mt-4 border-t border-border px-5 sm:px-6"
          footer={footer}
          footerClassName="px-4 pt-2 pb-4 sm:px-5"
          // A phone keeps one height, so the panel doesn't jump as an answer grows.
          className="h-[88dvh] sm:h-auto"
        >
          {!state.ready ? (
            <SkeletonGroup className="flex flex-col gap-4">
              <Skeleton className="ms-auto h-10 w-2/3 rounded-3xl" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="ms-auto h-10 w-1/2 rounded-3xl" />
            </SkeletonGroup>
          ) : state.blocked ? (
            <p role="status" className="py-10 text-center text-[15px] leading-relaxed text-muted" data-testid="chat-blocked">
              {t(`recipeChat.problems.${state.blocked}`, { name })}
            </p>
          ) : (
            <div ref={setLog} role="log" aria-label={t("recipeChat.panelLabel", { name })} className="flex min-h-full flex-col gap-6">
              {messages.length === 0 ? (
                <div className="flex flex-1 flex-col justify-end gap-5 pb-1" data-testid="chat-empty">
                  <div>
                    <h3 className="font-display text-2xl leading-tight font-bold text-balance text-text">{t("recipeChat.greetingTitle")}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-pretty text-muted">{t("recipeChat.greetingBody")}</p>
                  </div>
                  <div role="group" aria-label={t("recipeChat.suggestionsLabel")} className="flex flex-col items-start gap-2">
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        dir="auto"
                        data-track="recipe_chat.suggestion"
                        data-testid="chat-suggestion"
                        onClick={() => {
                          // A tapped question while it listens: the tap wins, and the conversation by voice ends.
                          if (talking) talk.stop();
                          void send(suggestion);
                        }}
                        className="max-w-full rounded-2xl border border-border px-4 py-2.5 text-start text-[15px] leading-snug font-semibold text-text transition-colors hover:bg-element active:bg-selected"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    {t("recipeChat.keptNote")}{" "}
                    <button
                      type="button"
                      data-track="recipe_chat.what_is_sent"
                      aria-haspopup="dialog"
                      onClick={() => setAboutOpen(true)}
                      className="font-semibold text-primary-text underline-offset-4 hover:underline"
                    >
                      {t("recipeChat.whatIsSent")}
                    </button>
                  </p>
                </div>
              ) : (
                messages.map((message) => (
                  <ChatTurn
                    key={message.id}
                    message={message}
                    live={message.at >= openedAt}
                    spoken={following?.id === message.id ? following : undefined}
                    tools={{ speech: speechFor(message), onVote: (next) => void vote(message, next), onReport: () => setReportingId(message.id) }}
                    onRetry={message.photo && !chat.hasPhotoFor(message.id) ? undefined : () => void chat.retry(message.id, context)}
                  />
                ))
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmingStartOver}
        onOpenChange={setConfirmingStartOver}
        title={t("recipeChat.startOverTitle")}
        description={t("recipeChat.startOverBody")}
        confirmLabel={t("recipeChat.startOver")}
        trackId="recipe_chat.start_over"
        onConfirm={async () => {
          talk.stop();
          hush();
          setSpeakingId(null);
          sentences.current.clear();
          await chat.startOver();
          stick.current = true;
        }}
      />

      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent
          title={t("recipeChat.about", { name })}
          footer={
            <DialogClose asChild>
              <Button trackId="recipe_chat.about.close">{t("recipeChat.noticeAccept")}</Button>
            </DialogClose>
          }
        >
          <div className="flex flex-col gap-5" data-testid="chat-about">
            <ul className="flex flex-col gap-4 text-[15px] leading-relaxed text-text">
              <li className="flex items-start gap-3">
                <CloudUpload aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary-text" />
                {t("recipeChat.noticeSent")}
              </li>
              <li className="flex items-start gap-3">
                <Lock aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary-text" />
                {t("recipeChat.noticeKept")}
              </li>
              {canTalk ? (
                <li className="flex items-start gap-3">
                  <Mic aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary-text" />
                  {t("recipeChat.noticeTalk", { name })}
                </li>
              ) : null}
              {ownVoice ? (
                <li className="flex items-start gap-3">
                  <Volume2 aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary-text" />
                  {t("recipeChat.noticeVoice", { name })}
                </li>
              ) : null}
              <li className="flex items-start gap-3">
                <TriangleAlert aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary-text" />
                {t("recipeChat.noticeWrong", { name })}
              </li>
            </ul>
            <a
              href={LEGAL_URLS.privacy}
              target="_blank"
              rel="noopener noreferrer"
              data-track="recipe_chat.about.privacy"
              className="self-start text-sm font-semibold text-primary-text underline-offset-4 hover:underline"
            >
              {t("settings.privacyPolicy")}
            </a>
          </div>
        </DialogContent>
      </Dialog>

      {reporting ? (
        <ReportDialog
          key={reporting.id}
          canIncludePhoto={reporting.photo != null && chat.hasPhotoFor(reporting.id)}
          onClose={() => setReportingId(null)}
          onSend={(input) => chat.report(reporting.id, input)}
        />
      ) : null}
    </>
  );
}

/**
 * "Report this answer": says what is sent before anything is (this question and this answer, nothing else), and the
 * photo goes only when its box is ticked.
 */
function ReportDialog({
  canIncludePhoto,
  onClose,
  onSend,
}: {
  canIncludePhoto: boolean;
  onClose: () => void;
  onSend: (input: { note: string; includePhoto: boolean }) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [note, setNote] = useState("");
  const [includePhoto, setIncludePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async () => {
    setBusy(true);
    setFailed(false);
    const sent = await onSend({ note, includePhoto: canIncludePhoto && includePhoto });
    setBusy(false);
    if (!sent) {
      setFailed(true);
      return;
    }
    showToast(t("recipeChat.reportSent"));
    onClose();
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent
        title={t("recipeChat.report")}
        description={t("recipeChat.reportBody")}
        footer={
          <>
            <DialogClose asChild>
              <Button variant="ghost" trackId="recipe_chat.report.cancel" disabled={busy}>
                {t("common.cancel")}
              </Button>
            </DialogClose>
            <Button trackId="recipe_chat.report.send" busy={busy} onClick={() => void send()}>
              {t("recipeChat.reportSend")}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4" data-testid="chat-report">
          {failed ? <ErrorAlert>{t("recipeChat.reportFailed")}</ErrorAlert> : null}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-note`} className="text-sm font-semibold text-text">
              {t("recipeChat.reportNoteLabel")}
            </label>
            <textarea
              id={`${id}-note`}
              value={note}
              maxLength={MAX_CHAT_REPORT_NOTE_CHARS}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t("recipeChat.reportNotePlaceholder")}
              rows={3}
              dir="auto"
              className="w-full resize-none rounded-btn border border-border bg-surface px-3.5 py-2.5 text-[15px] leading-relaxed text-text outline-none placeholder:text-muted/80 focus:border-primary focus:ring-4 focus:ring-primary/15"
            />
          </div>
          {canIncludePhoto ? (
            <label className="flex cursor-pointer items-start gap-3 text-[15px] text-text">
              <input
                type="checkbox"
                checked={includePhoto}
                onChange={(event) => setIncludePhoto(event.target.checked)}
                data-track="recipe_chat.report.include_photo"
                className="mt-1 h-5 w-5 shrink-0 accent-primary"
              />
              <span>
                <span className="font-semibold">{t("recipeChat.reportPhoto")}</span>
                <span className="block text-sm text-muted">{t("recipeChat.reportPhotoHint")}</span>
              </span>
            </label>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
