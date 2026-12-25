"use client";

import { ViewTransition, type ReactNode } from "react";

import { OPENED_PHOTO, useIsOpenedCard, type OpenedPhoto } from "@/lib/recipe/openedPhoto";

/** Around a photo card, or the photo of a row: the one that was tapped grows into the recipe's page, and shrinks back (PIN-196). */
export function CardPhoto({ card, children }: { card: string; children: ReactNode }) {
  const opened = useIsOpenedCard(card);
  return (
    <ViewTransition name={opened ? OPENED_PHOTO : undefined} share={OPENED_PHOTO} default="none">
      {children}
    </ViewTransition>
  );
}

/** Around the photo at the top of the recipe's page, and around its place while the recipe loads. */
export function PagePhoto({ opened, children }: { opened: OpenedPhoto | null; children: ReactNode }) {
  return (
    <ViewTransition name={opened?.src ? OPENED_PHOTO : undefined} share={OPENED_PHOTO} default="none">
      {children}
    </ViewTransition>
  );
}
