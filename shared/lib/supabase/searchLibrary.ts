import { FunctionsHttpError } from '@supabase/supabase-js';

import type { MeaningHit } from '../librarySearch';
import { supabase } from './client';

/** Today's searches by meaning are used up. The word search has no limit. */
export class SearchLimitError extends Error {}

/** The cook's own recipes nearest in meaning to `query`, best first (`search-library`, PIN-118). Throws when it can't. */
export async function searchLibraryByMeaning(query: string, signal: AbortSignal): Promise<MeaningHit[]> {
  const { data, error } = await supabase.functions.invoke<{ hits?: unknown }>('search-library', { body: { query }, signal });
  if (error instanceof FunctionsHttpError && (error.context as Response).status === 429) throw new SearchLimitError('daily_limit');
  if (error) throw error;
  const hits = Array.isArray(data?.hits) ? data.hits : [];
  return hits.filter(
    (hit): hit is MeaningHit => typeof hit?.id === 'string' && typeof hit?.score === 'number' && Number.isFinite(hit.score),
  );
}
