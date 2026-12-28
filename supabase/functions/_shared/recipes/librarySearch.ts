/**
 * Searching a cook's Library by meaning (PIN-118, ADR 053): the search text becomes a vector, and the database finds
 * the cook's recipes nearest to it. The app merges the answer with its own word search and checks the conditions
 * ("without eggs", "under 30 minutes"); shared/lib/librarySearch.ts has that half.
 *
 * What a cook searches for is never logged or stored.
 */

import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { type Embeddings, embedTexts, RECIPE_EMBEDDING, RECIPE_EMBEDDING_NAME, SEARCH_FLOOR } from '../llm/embeddings.ts';

/** The app cuts its text at the same length (MAX_SEARCH_CHARS). */
export const MAX_SEARCH_CHARS = 200;
/** More than any search shows: the app still leaves out what breaks a condition or isn't in the open collection. */
const MOST = 200;
/** The cook is looking at the list: later than this, the words' answers have to do. */
const EMBED_TIMEOUT_MS = 5_000;

export type LibrarySearchRequest = { query: string };
export type LibrarySearchHit = { id: string; score: number };

export function parseLibrarySearchRequest(raw: unknown): LibrarySearchRequest {
  const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const query = typeof body.query === 'string' ? body.query.replace(/\s+/g, ' ').trim() : '';
  if (!query) throw new HttpError(400, 'invalid_input', 'query is required');
  if (query.length > MAX_SEARCH_CHARS) throw new HttpError(400, 'invalid_input', 'query is too long');
  return { query };
}

export type LibrarySearchDeps = {
  embed: (text: string) => Promise<Embeddings>;
  nearest: (vector: number[]) => Promise<LibrarySearchHit[]>;
};

export async function searchLibrary(query: string, deps: LibrarySearchDeps): Promise<LibrarySearchHit[]> {
  const { vectors } = await deps.embed(query);
  const hits = await deps.nearest(vectors[0]);
  // Four digits are plenty to order by, and a third of the size.
  return hits.map(({ id, score }) => ({ id, score: Math.round(score * 10_000) / 10_000 }));
}

/** `cook`: the cook's own client, so row level security applies. */
export function librarySearchDeps(cook: Db): LibrarySearchDeps {
  return {
    embed: (text) =>
      embedTexts({ model: RECIPE_EMBEDDING, kind: 'query', texts: [text], timeoutMs: EMBED_TIMEOUT_MS, context: 'search-library' }),
    async nearest(vector) {
      const { data, error } = await cook.rpc('search_recipes', {
        p_embedding: JSON.stringify(vector),
        p_model: RECIPE_EMBEDDING_NAME,
        p_min_score: SEARCH_FLOOR,
        p_limit: MOST,
      });
      if (error) throw new Error(`search_recipes failed: ${error.message}`);
      return (data ?? []).map((row) => ({ id: row.recipe_id, score: row.score }));
    },
  };
}
