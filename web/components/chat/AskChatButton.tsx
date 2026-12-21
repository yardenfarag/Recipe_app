"use client";

import { useTranslation } from "react-i18next";

import { ASSISTANT_NAME } from "@shared/constants/assistant";
import { ASSISTANT_MARK } from "@shared/constants/assistantMark";

import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/**
 * Pinchat's mark: a speech bubble with the Pinch cookie inside and two sparks at its open corner. The sparks twinkle
 * a few times when the mark appears (`.chat-spark` in globals.css). Decorative: the name is always beside it.
 */
export function ChatMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox={ASSISTANT_MARK.viewBox} fill="none" aria-hidden className={className}>
      <path d={ASSISTANT_MARK.bubble} stroke="currentColor" strokeWidth={ASSISTANT_MARK.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      <path d={ASSISTANT_MARK.cookie} fill="currentColor" fillRule="evenodd" />
      <path d={ASSISTANT_MARK.spark} fill="currentColor" className="chat-spark" />
      <path d={ASSISTANT_MARK.glint} fill="currentColor" className="chat-spark chat-spark-late" />
    </svg>
  );
}

/**
 * Pinchat's face: its mark on a tile that runs from the accent colour to the brand colour. The same one opens the
 * panel, heads it and answers in it.
 */
export function ChatFace({ size = "md", className }: { size?: "sm" | "md" | "button" | "lg"; className?: string }) {
  const look = {
    sm: { box: "h-6 w-6 rounded-lg", mark: 18 },
    md: { box: "h-8 w-8 rounded-[10px]", mark: 24 },
    // On the big "Ask" button: as large as the button's height allows, so the cookie reads.
    button: { box: "h-9 w-9 rounded-[11px]", mark: 28 },
    lg: { box: "h-10 w-10 rounded-[13px]", mark: 30 },
  }[size];
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center bg-linear-to-br from-accent to-primary text-on-primary", look.box, className)}>
      <ChatMark size={look.mark} />
    </span>
  );
}

/**
 * The one way into Pinchat (PIN-245), on the recipe page and in cook mode. It has its own colour, the accent, so it
 * is not lost between "Start cooking" and the quiet buttons beside it; and it is named, not only a mark, because
 * nobody would guess a new thing from an icon.
 */
export function AskChatButton({
  onClick,
  trackId = "recipe_chat.open",
  size = "lg",
  short = false,
  className,
}: {
  onClick: () => void;
  trackId?: string;
  size?: "sm" | "lg";
  /**
   * "Ask", where there is no room for the name: always, only on a narrow window, or ("tight") only while the row it
   * sits in is narrow; that row must be an `@container`. Screen readers still hear the whole of it.
   */
  short?: boolean | "narrow" | "tight";
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="secondary"
      size={size}
      aria-haspopup="dialog"
      aria-label={t("recipeChat.openLong", { name: ASSISTANT_NAME })}
      trackId={trackId}
      onClick={onClick}
      className={cn("ask-chat bg-accent-soft text-accent-text", size === "lg" ? "gap-2.5 ps-2.5 pe-5" : "gap-2 ps-2.5 pe-3.5", className)}
    >
      <ChatFace size={size === "lg" ? "button" : "sm"} />
      {short ? <span className={cn(short === "narrow" && "sm:hidden", short === "tight" && "@lg:hidden")}>{t("recipeChat.openShort")}</span> : null}
      {short === true ? null : (
        <span className={cn(short === "narrow" && "max-sm:hidden", short === "tight" && "@max-lg:hidden")}>{t("recipeChat.open", { name: ASSISTANT_NAME })}</span>
      )}
    </Button>
  );
}
