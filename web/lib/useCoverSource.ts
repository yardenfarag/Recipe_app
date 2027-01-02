"use client";

import { useState } from "react";

import { coverFailed, coverSource, type CoverSize } from "@shared/lib/coverSizes";

/**
 * The address to load a recipe's photo from, for a place this size: a small copy when there is one, else the photo
 * (shared/lib/coverSizes.ts). Pass `onError` to the picture. `source` is null when nothing loads; `onGone` is called then.
 * The phone app has its own copy (src/hooks/useCoverSource.ts): shared code has no React.
 */
export function useCoverSource(url: string | null | undefined, size: CoverSize, onGone?: () => void) {
  const [tried, setTried] = useState<{ url: string; failed: string[] } | null>(null);
  // By address, so another photo starts again.
  const failed = tried && tried.url === url ? tried.failed : [];
  const source = coverSource(url, size, failed);

  function onError() {
    if (!url || !source) return;
    coverFailed(url, source);
    const next = [...failed, source];
    setTried({ url, failed: next });
    if (!coverSource(url, size, next)) onGone?.();
  }

  return { source, onError };
}
