"use client";

import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { cn } from "@/lib/cn";

/**
 * One grey shape standing in for something that is still loading (PIN-198): give it the size and the corners of the
 * real thing. It pulses gently, and holds still with reduced motion. Wrap a page's shapes in a SkeletonGroup.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden data-skeleton className={cn("rounded-2xl bg-element motion-safe:animate-pulse", className)} />;
}

/** The outline of a whole page or list. A screen reader hears one "Loading", not a pile of empty boxes. */
export function SkeletonGroup({ label, className, children }: { label?: string; className?: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">{label ?? t("a11y.loading")}</span>
      <div aria-hidden className={className}>
        {children}
      </div>
    </div>
  );
}
