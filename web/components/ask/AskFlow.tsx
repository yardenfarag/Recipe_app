"use client";

import { Check, CircleDashed, Loader2 } from "lucide-react";
import Link from "next/link";
import { useTranslation } from "react-i18next";

import { ASK_STEPS, type AskStep } from "@shared/lib/askPinch";

import { AskQuestions } from "@/components/ask/AskQuestions";
import { ErrorAlert } from "@/components/ui/Alert";
import { Button, buttonClasses } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { AskStop, useAsk } from "@/lib/ask/useAsk";

const STEP_KEYS: Record<AskStep, string> = {
  read: "ask.stepRead",
  search: "ask.stepSearch",
  write: "ask.stepWrite",
  draw: "ask.stepDraw",
};

const REFUSED_KEYS: Record<string, string> = {
  not_food: "ask.refusedNotFood",
  harmful: "ask.refusedHarmful",
  instructions_only: "ask.refusedInstructions",
  gibberish: "ask.refusedGibberish",
  cannabis: "ask.refusedCannabis",
  other_pet: "ask.refusedOtherPet",
};

/** What Pinch is doing, as a checklist (PIN-211: no streaming in v1). */
function AskSteps({ step }: { step: AskStep }) {
  const { t } = useTranslation();
  const current = ASK_STEPS.indexOf(step);
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-3" aria-live="polite" data-testid="ask-steps">
        {ASK_STEPS.map((s, i) => (
          <li key={s} className={cn("flex items-center gap-3 text-[15px]", i > current ? "text-muted" : "text-text")}>
            <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-element">
              {i < current ? (
                <Check className="h-4 w-4 text-success" />
              ) : i === current ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary-text" />
              ) : (
                <CircleDashed className="h-3.5 w-3.5" />
              )}
            </span>
            <span className={cn(i === current && "font-semibold")}>{t(STEP_KEYS[s])}</span>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted">{t("ask.waitHint")}</p>
    </div>
  );
}

/** Why the ask stopped, and the way on. Every stop is free. */
function AskStopped({ stop, flow }: { stop: AskStop; flow: ReturnType<typeof useAsk> }) {
  const { t } = useTranslation();
  switch (stop.kind) {
    case "refused":
      return (
        <div className="flex flex-col gap-2" data-testid="ask-refused">
          <ErrorAlert>{t(REFUSED_KEYS[stop.reason ?? ""] ?? "ask.refusedNotFood")}</ErrorAlert>
          <p className="text-sm text-muted">{t("ask.refusedFree")}</p>
        </div>
      );
    case "link":
      return (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] text-text">{t("ask.link")}</p>
          <Button trackId="ask.import.link" onClick={() => flow.importLink(stop.url)}>
            {t("ask.importLink")}
          </Button>
        </div>
      );
    case "pasted":
      return (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] text-text">{t("ask.pasted")}</p>
          <Button trackId="ask.import.text" onClick={() => void flow.importText()}>
            {t("ask.importText")}
          </Button>
        </div>
      );
    case "credits":
      return (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[15px] text-text">{t("ask.noCredits")}</p>
          <Link href="/settings/credits" data-track="ask.credits" className={buttonClasses({ variant: "primary" })}>
            {t("ask.buyCredits")}
          </Link>
        </div>
      );
    case "daily":
      return <p className="text-[15px] text-text">{t("ask.dailyLimit")}</p>;
    case "notEnabled":
      return <p className="text-[15px] text-text">{t("ask.notEnabled")}</p>;
    case "failed":
      return (
        <div className="flex flex-col items-start gap-3">
          <ErrorAlert>{t("ask.failed")}</ErrorAlert>
          <Button variant="outline" trackId="ask.retry" onClick={flow.retry}>
            {t("ask.tryAgain")}
          </Button>
        </div>
      );
  }
}

/** The ask once it is sent: the wait, the questions, or where it stopped. Nothing while idle. */
export function AskFlow({ flow }: { flow: ReturnType<typeof useAsk> }) {
  const { t } = useTranslation();
  const { state } = flow;
  if (state.phase === "working") return <AskSteps step={state.step} />;
  if (state.phase === "questions") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">{t("ask.questionsHint")}</p>
        <AskQuestions questions={state.questions} skipLabel={t("ask.surprise")} onDone={flow.answer} />
      </div>
    );
  }
  if (state.phase === "stopped") return <AskStopped stop={state.stop} flow={flow} />;
  return null;
}
