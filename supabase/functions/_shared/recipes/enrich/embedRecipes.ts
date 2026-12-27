/**
 * Makes and stores the search vectors of a batch of recipes and Hub cards (PIN-117, ADR 052). embed-recipes runs it on
 * what the database queued, and backfill-embeddings on recipes from before the queue.
 *
 * It never throws for the model: a batch that fails stays in the queue (or null for the backfill) and is counted.
 * The database and the model are passed in, so this is tested without either (embedRecipes_test.ts).
 */

import { AppError } from '../../core/errors.ts';
import { type Db, toJson } from '../../core/supabaseAdmin.ts';
import { type Embeddings, embedTexts, RECIPE_EMBEDDING, RECIPE_EMBEDDING_NAME } from '../../llm/embeddings.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { recipeSearchText } from '../recipeSearchText.ts';

/** Recipes in one call to the model: at most 6,000 characters each, well inside its limit for a call. */
export const EMBED_BATCH = 20;
const TIMEOUT_MS = 30_000;

export type EmbeddingSource = 'recipes' | 'recipe_cards';

/** A row as claim_embedding_queue and recipes_without_embedding return it. */
export type EmbeddingRow = {
  source: string;
  id: string;
  title: string;
  ingredients: unknown;
  instructions: unknown;
  tags: string[] | null;
  /** What the row's text was when it was read; the save checks it hasn't changed. */
  text_key: string;
};

export type EmbedDeps = {
  embed: (texts: string[]) => Promise<Embeddings>;
  /** Returns how many were stored: a recipe that changed or was deleted meanwhile isn't. */
  save: (rows: { source: string; id: string; text_key: string; embedding: number[] }[]) => Promise<number>;
};

export type EmbedResult = {
  scanned: number;
  stored: number;
  /** Changed or deleted between the read and the save. */
  skipped: number;
  failed: number;
  /** The provider is out of credit: no more calls in this run. */
  outOfCredit: boolean;
  usages: LlmUsageSnapshot[];
  errors: string[];
};

const listOf = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Stored JSON can hold anything an old app wrote, so every part is checked. */
export function searchTextOf(row: EmbeddingRow): string {
  return recipeSearchText({
    title: text(row.title),
    ingredients: listOf(row.ingredients).map((item) => ({ name: text(item.name) })),
    instructions: listOf(row.instructions).map((step) => ({ text: text(step.text) })),
    tags: row.tags,
  }, 'steps');
}

export async function embedBatch(rows: EmbeddingRow[], deps: EmbedDeps): Promise<EmbedResult> {
  const result: EmbedResult = {
    scanned: rows.length,
    stored: 0,
    skipped: 0,
    failed: 0,
    outOfCredit: false,
    usages: [],
    errors: [],
  };
  const fail = (count: number, error: unknown) => {
    result.failed += count;
    result.errors.push((error instanceof Error ? error.message : String(error)).slice(0, 200));
  };

  const run = async (batch: EmbeddingRow[]): Promise<void> => {
    let made: Embeddings;
    try {
      made = await deps.embed(batch.map(searchTextOf));
    } catch (error) {
      const status = error instanceof AppError ? error.details?.status : undefined;
      if (status === 402) result.outOfCredit = true;
      // The provider refused the call for what is in it. One bad recipe must not hold back the rest.
      if ((status === 400 || status === 413) && batch.length > 1) {
        for (const row of batch) await run([row]);
        return;
      }
      fail(batch.length, error);
      return;
    }
    result.usages.push({
      model: RECIPE_EMBEDDING.model,
      kind: 'embedding',
      promptTokenCount: made.tokens,
      candidatesTokenCount: 0,
      thoughtsTokenCount: 0,
      totalTokenCount: made.tokens,
      costUsd: made.costUsd,
    });
    try {
      const stored = await deps.save(
        batch.map(({ source, id, text_key }, i) => ({ source, id, text_key, embedding: made.vectors[i] })),
      );
      result.stored += stored;
      result.skipped += batch.length - stored;
    } catch (error) {
      fail(batch.length, error);
    }
  };

  // A recipe with nothing in it can't be searched for.
  const readable = rows.filter((row) => searchTextOf(row));
  result.skipped += rows.length - readable.length;
  for (let i = 0; i < readable.length && !result.outOfCredit; i += EMBED_BATCH) {
    await run(readable.slice(i, i + EMBED_BATCH));
  }
  return result;
}

export function embedDeps(admin: Db): EmbedDeps {
  return {
    embed: (texts) =>
      embedTexts({ model: RECIPE_EMBEDDING, kind: 'document', texts, timeoutMs: TIMEOUT_MS, context: 'embed-recipes' }),
    async save(rows) {
      const { data, error } = await admin.rpc('save_recipe_embeddings', {
        p_model: RECIPE_EMBEDDING_NAME,
        p_rows: toJson(rows),
      });
      if (error) throw new Error(`save failed: ${error.message}`);
      return data ?? 0;
    },
  };
}
