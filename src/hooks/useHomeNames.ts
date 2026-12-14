import { useCallback, useMemo } from 'react';

import { usePantry, useSavedPantry } from '@/hooks/usePantry';
import { useStaples } from '@/hooks/useStaples';
import { pantryHomeNames } from '@shared/lib/pantry';

/**
 * Every name for what's at home, for the "I have most of it at home" filter. The pantry is read only while `wanted`
 * (the Filter sheet is open, or the filter is on), so a plain visit to the Library costs no request. `names` is null
 * until it is known; the copy on the phone from last time is good enough when the read fails.
 */
export function useHomeNames(wanted: boolean): { names: string[] | null; failed: boolean; retry: () => void } {
  const { status, reload } = usePantry(wanted);
  const { items, ready } = useSavedPantry();
  const { staples } = useStaples();
  const names = useMemo(() => (items ? pantryHomeNames(items, staples) : null), [items, staples]);
  const retry = useCallback(() => void reload(), [reload]);
  return { names, failed: ready && names == null && status === 'failed', retry };
}
