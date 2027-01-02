"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";

import { IconButton } from "@/components/ui/IconButton";
import { useDialogFocus } from "@/components/ui/returnFocus";
import { cn } from "@/lib/cn";

export const Sheet = RadixDialog.Root;
export const SheetTrigger = RadixDialog.Trigger;
export const SheetClose = RadixDialog.Close;

/**
 * A panel for longer content (filters, a form). It rises from the bottom on phones, where thumbs are, and slides in
 * from the end edge on wider screens, beside the page. Behaves like a dialog: focus stays inside, Escape closes.
 *
 * A conversation (Pinchat) uses the extras: a mark beside the title, a button in the header, the scrolling part's
 * element (to keep the newest message in view) and a footer that is its own layout.
 */
export function SheetContent({
  title,
  description,
  children,
  footer,
  className,
  icon,
  headerActions,
  bodyRef,
  bodyClassName,
  footerClassName,
  testId,
  overlayClassName,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** A small mark before the title. */
  icon?: ReactNode;
  /** Buttons beside the close button. */
  headerActions?: ReactNode;
  /** The part that scrolls. */
  bodyRef?: Ref<HTMLDivElement>;
  bodyClassName?: string;
  /** Replaces the footer's own row of buttons. */
  footerClassName?: string;
  testId?: string;
  /** Over a view that is itself above the page (cook mode), to lift the shade over it too. */
  overlayClassName?: string;
}) {
  const { t } = useTranslation();
  const returnFocus = useDialogFocus();
  return (
    <RadixDialog.Portal>
      <RadixDialog.Overlay className={cn("fixed inset-0 z-40 animate-fade-in bg-overlay backdrop-blur-[2px]", overlayClassName)} />
      <RadixDialog.Content
        {...returnFocus}
        data-testid={testId}
        className={cn(
          "fixed z-50 flex flex-col bg-surface shadow-lift outline-none",
          // Phones: from the bottom, rounded on top, at most most of the screen.
          "inset-x-0 bottom-0 max-h-[88dvh] animate-slide-up rounded-t-tile pb-[env(safe-area-inset-bottom)]",
          // Wider: a full-height panel on the end side.
          "sm:inset-x-auto sm:inset-y-0 sm:end-0 sm:max-h-none sm:w-full sm:max-w-md sm:animate-slide-in-end sm:rounded-none sm:rounded-s-tile sm:pb-0",
          className,
        )}
      >
        <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-border sm:hidden" />
        <div className="flex items-start justify-between gap-4 px-6 pt-4 sm:pt-6">
          <div className={cn("min-w-0", icon && "flex items-center gap-3")}>
            {icon}
            <div className="min-w-0">
              <RadixDialog.Title className="text-lg font-bold text-text">{title}</RadixDialog.Title>
              {description ? (
                <RadixDialog.Description className={cn("text-[15px] text-muted", icon ? "truncate" : "mt-1")}>{description}</RadixDialog.Description>
              ) : (
                <RadixDialog.Description className="sr-only">{title}</RadixDialog.Description>
              )}
            </div>
          </div>
          <div className="-me-2 flex shrink-0 items-center">
            {headerActions}
            <RadixDialog.Close asChild>
              <IconButton label={t("common.close")} trackId="dialog.close" icon={<X className="h-5 w-5" />} tooltip={false} />
            </RadixDialog.Close>
          </div>
        </div>
        <div ref={bodyRef} className={cn("min-h-0 flex-1 overflow-y-auto px-6 py-5", bodyClassName)}>
          {children}
        </div>
        {footer ? <div className={footerClassName ?? "flex gap-2 border-t border-border px-6 py-4"}>{footer}</div> : null}
      </RadixDialog.Content>
    </RadixDialog.Portal>
  );
}
