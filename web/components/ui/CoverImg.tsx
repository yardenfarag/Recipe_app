"use client";

import type { ReactNode } from "react";

import type { CoverSize } from "@shared/lib/coverSizes";

import { useCoverSource } from "@/lib/useCoverSource";

/**
 * A recipe's photo in a small place: loads the copy made for it (PIN-258), and the full photo where there is none.
 * Give it its size in `className`, so nothing moves when it arrives. `fallback` shows when nothing loads.
 */
export function CoverImg({ src, size, fallback = null, className }: { src: string; size: CoverSize; fallback?: ReactNode; className?: string }) {
  const { source, onError } = useCoverSource(src, size);
  if (!source) return fallback;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={source} alt="" loading="lazy" decoding="async" onError={onError} className={className} />;
}
