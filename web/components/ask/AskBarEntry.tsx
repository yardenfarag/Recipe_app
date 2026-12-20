"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { askIsLink, cleanAsk } from "@shared/lib/askPinch";

import { AskChat } from "@/components/ask/AskChat";
import { Sheet, SheetContent } from "@/components/ui/Sheet";
import { useAsk, useAskVisible } from "@/lib/ask/useAsk";

/**
 * "Ask Pinch for …" under the Library's bar (PIN-211, variant B): text that isn't a link can be asked for, and search
 * stays as it is. The ask runs in a sheet. Nothing shows for cooks who don't have Ask yet.
 */
export function AskBarEntry({ text }: { text: string }) {
  const { t } = useTranslation();
  const visible = useAskVisible();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const flow = useAsk({
    looking: open,
    // The Library stays alive in the other sections (KeptLibrary), and this with it.
    reopen: (onPage) => {
      if (!onPage) router.push("/");
      setOpen(true);
    },
    done: () => setOpen(false),
  });
  const ask = cleanAsk(text);
  if (!visible) return null;
  const { state, turn } = flow;
  const busy = state.phase === "working";

  return (
    <>
      {ask && !askIsLink(ask) ? (
        <button
          type="button"
          data-track="ask.bar.start"
          data-testid="ask-bar-entry"
          onClick={() => {
            setOpen(true);
            // While one is being written this only opens it again (the hook runs one ask at a time), and so it does while
            // Pinch waits for an answer about this one.
            if (!(state.phase === "questions" && turn?.ask === ask)) flow.start(ask);
          }}
          className="mt-2 flex min-h-13 w-full items-center gap-3 rounded-2xl border border-border bg-surface px-4 text-start transition-colors hover:bg-element"
        >
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-text" dir="auto">
            {t("ask.entry", { text: ask.slice(0, 80) })}
          </span>
          <span className="shrink-0 text-xs text-muted">{t("ask.cost")}</span>
        </button>
      ) : null}

      <Sheet
        open={open}
        onOpenChange={(next) => {
          // The ask keeps running if the sheet closes; a toast says when there is a recipe or a question.
          setOpen(next);
          if (!next && !busy) flow.reset();
        }}
      >
        <SheetContent title={t("ask.mode")}>
          <AskChat flow={flow} inSheet />
        </SheetContent>
      </Sheet>
    </>
  );
}
