"use client";

import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { useEffect, useState } from "react";

import { hideToast, subscribeToast, type ToastMessage } from "@shared/lib/toast";

const ICONS = { success: CircleCheck, info: Info, error: CircleAlert } as const;

/**
 * Shows the brief messages raised with `showToast("Link copied")` (shared/lib/toast.ts). One at a time,
 * near the bottom where the eye already is, read out politely. Above the phone's bottom bar. A failure
 * (`showToast(text, "error")`) gets an alert icon and stays up longer; the pill is inverted, so the shape
 * carries the meaning rather than a colour. A toast with an action ("See it") gets a button, the one part of the
 * toast that takes the pointer.
 *
 * Over the recipe page's fixed Start bar on a phone (`data-fixed-bar`, PIN-259) the page fades out behind the toast, down
 * to the bar's buttons, so the message has a place of its own instead of lying across tags and links. Not while a
 * dialog is open: then the page isn't what is behind it.
 */
export function ToastHost() {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  useEffect(() => subscribeToast(setToast), []);
  const Icon = toast ? ICONS[toast.icon] : null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-8"
    >
      {toast ? (
        <div
          aria-hidden
          data-testid="toast-backing"
          // The bar's buttons start 54 px above its bottom padding (RecipeView), a little under this box.
          className="absolute inset-x-0 -top-10 bottom-[calc(max(env(safe-area-inset-bottom),1rem)-env(safe-area-inset-bottom)-2.125rem)] hidden bg-linear-to-b from-bg/0 to-bg to-[2rem] max-md:[body:has([data-fixed-bar]):not(:has([role=dialog]))_&]:block"
        />
      ) : null}
      {toast && Icon ? (
        <div
          key={toast.id}
          role="status"
          data-kind={toast.icon}
          className="relative flex max-w-md animate-pop-in items-center gap-2.5 rounded-2xl bg-text px-5 py-3 text-start text-[15px] font-semibold text-surface shadow-lift"
        >
          <Icon aria-hidden className="h-5 w-5 shrink-0" />
          {toast.text}
          {toast.action ? (
            <button
              type="button"
              onClick={() => {
                toast.action?.onPress();
                hideToast();
              }}
              className="pointer-events-auto -my-1 ms-1 min-h-[36px] shrink-0 rounded-full px-3 text-[15px] font-bold underline underline-offset-4 hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-surface"
            >
              {toast.action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
