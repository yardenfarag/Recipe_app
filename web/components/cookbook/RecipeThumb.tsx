"use client";

import type { CoverSize } from "@shared/lib/coverSizes";

import { CookieMark } from "@/components/CookieMark";
import { CoverImg } from "@/components/ui/CoverImg";
import { cn } from "@/lib/cn";

/** A recipe's photo as a small square, or the cookie when it has none (or it will not load). `size`: "card" where it is large. */
export function RecipeThumb({ src, size = "row", className }: { src?: string | null; size?: CoverSize; className?: string }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl bg-primary-soft text-primary-text", className)}>
      {src ? (
        <CoverImg src={src} size={size} fallback={<CookieMark size={20} />} className="h-full w-full object-cover" />
      ) : (
        <CookieMark size={20} />
      )}
    </span>
  );
}
