"use client";

import { ArrowRight } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { ASK_COUNTER_FROM, MAX_ASK_CHARS } from "@shared/lib/askPinch";

import { AskFlow } from "@/components/ask/AskFlow";
import { Button } from "@/components/ui/Button";
import { Tile } from "@/components/ui/Tile";
import { cn } from "@/lib/cn";
import { useAsk } from "@/lib/ask/useAsk";

/** Snap's third mode (PIN-211): type what you want, and Pinch writes the recipe. */
export function AskPanel() {
  const { t } = useTranslation();
  const flow = useAsk();
  const [text, setText] = useState("");
  const id = useId();
  const counterId = `${id}-counter`;
  const length = Array.from(text).length;
  const tooLong = length > MAX_ASK_CHARS;
  const busy = flow.state.phase === "working";
  const idle = flow.state.phase === "idle" || flow.state.phase === "stopped";

  return (
    <Tile as="section" className="flex flex-col gap-4 p-5 md:p-6" data-testid="ask-panel">
      {idle ? (
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!tooLong && text.trim()) flow.start(text);
          }}
        >
          <label htmlFor={id} className="text-sm font-semibold text-text">
            {t("ask.label")}
          </label>
          <textarea
            id={id}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends; Shift+Enter is a new line.
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={t("ask.placeholder")}
            rows={3}
            dir="auto"
            enterKeyHint="send"
            aria-invalid={tooLong || undefined}
            aria-describedby={length >= ASK_COUNTER_FROM ? counterId : undefined}
            className={cn(
              "w-full resize-none rounded-btn border bg-surface px-4 py-3 text-base text-text placeholder:text-muted/80",
              "hover:border-muted/60 focus:border-primary focus:ring-4 focus:ring-primary/15",
              tooLong ? "border-danger focus:border-danger focus:ring-danger/15" : "border-border",
            )}
          />
          <div className="flex flex-wrap items-center gap-3">
            {length >= ASK_COUNTER_FROM ? (
              <span id={counterId} aria-live="polite" className={cn("text-xs font-semibold tabular-nums", tooLong ? "text-danger" : "text-muted")}>
                {tooLong ? t("ask.tooLong", { max: MAX_ASK_CHARS }) : t("ask.counter", { count: length, max: MAX_ASK_CHARS })}
              </span>
            ) : (
              <span className="text-sm text-muted">{t("ask.free")}</span>
            )}
            {tooLong ? (
              <Button variant="secondary" trackId="ask.panel.import_long" disabled={busy} onClick={() => flow.importLong(text)}>
                {t("ask.importText")}
              </Button>
            ) : null}
            <Button type="submit" size="lg" trackId="ask.panel.start" disabled={!text.trim() || tooLong || busy} className={tooLong ? undefined : "ms-auto"}>
              {t("ask.submit")}
              <ArrowRight aria-hidden className="h-4 w-4 rtl:rotate-180" />
            </Button>
          </div>
        </form>
      ) : null}
      <AskFlow flow={flow} />
    </Tile>
  );
}
