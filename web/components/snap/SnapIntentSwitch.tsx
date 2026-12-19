"use client";

import { MessageSquareText, ScanText, Sparkles } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/cn";
import type { SnapIntent } from "@/lib/snap/useSnap";

/** Snap's modes: the two imports, and Ask Pinch (PIN-65) for cooks who have it. */
export type SnapMode = SnapIntent | "ask";

/**
 * Snap a recipe, Guess the recipe or, with `withAsk`, Ask Pinch. Radio buttons, so arrow keys move between them. It looks like the kit's
 * SegmentedControl (components/ui/SegmentedControl.tsx) but keeps its own radios inside labels: the browser tests
 * click the label.
 */
export function SnapIntentSwitch({
  value,
  onChange,
  disabled,
  withAsk = false,
}: {
  value: SnapMode;
  onChange: (next: SnapMode) => void;
  disabled?: boolean;
  withAsk?: boolean;
}) {
  const { t } = useTranslation();
  const name = useId();
  const options = [
    { value: "extract" as const, label: t("snap.modeExtract"), Icon: ScanText },
    { value: "invent" as const, label: t("snap.modeInvent"), Icon: Sparkles },
    ...(withAsk ? [{ value: "ask" as const, label: t("ask.mode"), Icon: MessageSquareText }] : []),
  ];
  return (
    <div
      role="radiogroup"
      aria-label={t("tabs.snap")}
      // Three modes don't fit a phone's width in one line: there they share it equally and their labels may wrap.
      className={cn("w-full gap-1 rounded-btn bg-element p-1 sm:inline-flex sm:w-auto", withAsk ? "grid grid-cols-3" : "inline-flex")}
    >
      {options.map((option) => {
        const checked = value === option.value;
        return (
          <label
            key={option.value}
            className={cn(
              "relative flex min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] text-sm font-semibold transition-colors sm:h-10 sm:flex-none sm:px-3.5 sm:whitespace-nowrap",
              withAsk ? "min-h-10 px-2 py-1.5 text-center leading-tight" : "h-10 px-3.5 whitespace-nowrap",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary",
              checked ? "bg-surface text-text shadow-soft" : "text-muted hover:text-text",
              disabled && "pointer-events-none opacity-60",
            )}
          >
            <input
              type="radio"
              data-track={`snap.intent.${option.value}`}
              name={name}
              value={option.value}
              checked={checked}
              disabled={disabled}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            <option.Icon aria-hidden className={cn("h-4 w-4 shrink-0", withAsk && "max-sm:hidden", checked && (option.value === "extract" ? "text-primary-text" : "text-accent-text"))} />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
