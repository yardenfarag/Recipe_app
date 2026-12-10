import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';

/** iOS: how long a change waits for the sheet to report that it has gone before it is applied anyway. */
export const AFTER_DISMISS_FALLBACK_MS = 1000;

export type AfterSheetDismiss = {
  /** Runs `change` once the sheet has gone on iOS; at once on Android and the web. Close the sheet right after. */
  run: (change: () => void) => void;
  /** Pass to the sheet's `onDismiss` (`SheetModal` or a native `Modal`). */
  onDismiss: () => void;
};

/**
 * Holds a change to the screen behind a sheet until the sheet has gone (PIN-207).
 *
 * On iOS, re-rendering a big screen (a recipe, the week's plan) while a native page sheet is still sliding away can
 * stall React Native's timers and network calls until the app goes to the background. Remix hit this on 4 Dec 2026
 * (PIN-204, PR #176): after "Use this one" the next remix's wait ring froze and no request left the phone.
 *
 * Do any work that can fail (a network call, a save) while the sheet is open, so its error shows in the sheet. Then
 * hand only the on-screen change to `run` and close the sheet. Changes wait for the sheet's `onDismiss`, or
 * `AFTER_DISMISS_FALLBACK_MS` if it never comes; a late `onDismiss` doesn't run them twice. If the sheet unmounts
 * first, they run then.
 */
export function useAfterSheetDismiss(): AfterSheetDismiss {
  const pending = useRef<(() => void)[]>([]);
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (fallback.current) {
      clearTimeout(fallback.current);
      fallback.current = null;
    }
    const changes = pending.current;
    pending.current = [];
    for (const change of changes) change();
  }, []);

  const run = useCallback(
    (change: () => void) => {
      if (Platform.OS !== 'ios') {
        change();
        return;
      }
      pending.current.push(change);
      if (!fallback.current) fallback.current = setTimeout(flush, AFTER_DISMISS_FALLBACK_MS);
    },
    [flush],
  );

  useEffect(() => flush, [flush]);

  return useMemo(() => ({ run, onDismiss: flush }), [run, flush]);
}
