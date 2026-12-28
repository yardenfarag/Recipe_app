/**
 * Turning text into search vectors: OpenRouter's embeddings endpoint (PIN-116, ADR 051). The fourth door to a model
 * call, next to `generateLlmJson`, `streamLlmText` and `streamSpeech`: same key, same provider, but what comes back is
 * a list of numbers that stands for the meaning of the text. Texts that mean the same land close together, in any
 * language.
 *
 * Nothing of the text is logged or put in an error: it is a cook's recipe or what they searched for.
 */

import { AppError, FetchError } from '../core/errors.ts';
import { resolveOpenRouterApiKey } from './llmClient.ts';

const OPENROUTER_EMBEDDINGS_URL = 'https://openrouter.ai/api/v1/embeddings';

export type EmbeddingKind = 'query' | 'document';

/**
 * How one model wants its text. A stored vector can only be compared with one made by the same model at the same
 * length, so changing any of these means making every stored vector again.
 */
export interface EmbeddingModel {
  model: string;
  /** Length of the vector. Unset: the model's own. */
  dimensions?: number;
  /** Sent as `input_type`, for models that treat a search and a stored text differently. */
  inputType?: Record<EmbeddingKind, string>;
  /** Written before the text, for models that want the difference in words. */
  prefix?: Partial<Record<EmbeddingKind, string>>;
}

/**
 * What recipe search uses (PIN-116, ADR 051), and the name its vectors are stored under. The name says everything a
 * vector depends on: the model, the length, and the version of the text (recipeSearchText). Change any of them and
 * the name changes too; the new vectors then need a backfill, and the Hub's an index of their own.
 */
export const RECIPE_EMBEDDING: EmbeddingModel = {
  model: 'mongodb/voyage-4-large',
  dimensions: 1024,
  inputType: { query: 'query', document: 'document' },
};
export const RECIPE_EMBEDDING_NAME = 'voyage-4-large:1024:v1';

/**
 * How near a recipe has to be to what was searched for to be an answer (cosine; 1 is the same). It belongs to this model,
 * and was set with `eval/cli.ts search-library --sweep` (ADR 053).
 */
export const SEARCH_FLOOR = 0.28;

export interface EmbedOptions {
  model: EmbeddingModel;
  kind: EmbeddingKind;
  texts: string[];
  timeoutMs: number;
  signal?: AbortSignal;
  /** Error context prefix, e.g. "embed-recipe". */
  context: string;
}

export type Embeddings = {
  /** One vector per text, in the order the texts were given. */
  vectors: number[][];
  tokens: number;
  costUsd: number;
};

/** Makes one vector per text. Throws when the provider refuses, fails, is too slow, or answers with fewer vectors. */
export async function embedTexts(options: EmbedOptions): Promise<Embeddings> {
  const { model, kind, texts, context } = options;
  if (texts.length === 0) return { vectors: [], tokens: 0, costUsd: 0 };
  const apiKey = resolveOpenRouterApiKey();
  if (!apiKey) throw new AppError(context, 'OPENROUTER_API_KEY is not set');

  const timeout = AbortSignal.timeout(options.timeoutMs);
  let res: Response;
  let payload: EmbeddingsPayload | null;
  try {
    res = await fetch(OPENROUTER_EMBEDDINGS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://pinch-app.io',
        'X-Title': 'Pinch',
      },
      body: JSON.stringify({
        model: model.model,
        input: texts.map((text) => `${model.prefix?.[kind] ?? ''}${text}`),
        ...(model.dimensions ? { dimensions: model.dimensions } : {}),
        ...(model.inputType ? { input_type: model.inputType[kind] } : {}),
        // The same rule as every other model call: only a provider that neither keeps nor trains on what it is sent.
        provider: { data_collection: 'deny' },
      }),
      signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    });
    payload = await res.json().catch((err) => {
      if (timeout.aborted || options.signal?.aborted) throw err;
      return null;
    });
  } catch (err) {
    // Only the kind of error: nothing of the text.
    throw new FetchError(context, `embeddings request failed: ${err instanceof Error ? err.name : 'error'}`);
  }
  if (!res.ok) throw new FetchError(context, `embeddings request failed with ${res.status}`, { status: res.status });

  const vectors: number[][] = new Array(texts.length);
  for (const [position, row] of (payload?.data ?? []).entries()) {
    const index = row.index ?? position;
    if (index >= 0 && index < texts.length && Array.isArray(row.embedding)) vectors[index] = row.embedding;
  }
  const length = model.dimensions ?? vectors[0]?.length;
  for (let i = 0; i < texts.length; i += 1) {
    // Some models ignore `dimensions`. A vector of another length can't be stored or compared.
    if (!vectors[i] || vectors[i].length === 0 || vectors[i].length !== length) {
      throw new FetchError(context, 'embeddings answer is missing a vector or has one of the wrong length');
    }
  }
  return { vectors, tokens: payload?.usage?.total_tokens ?? 0, costUsd: payload?.usage?.cost ?? 0 };
}

type EmbeddingsPayload = {
  data?: { index?: number; embedding?: number[] }[];
  usage?: { total_tokens?: number; cost?: number };
};
