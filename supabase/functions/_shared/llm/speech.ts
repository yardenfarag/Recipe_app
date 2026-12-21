/**
 * Text read out by a voice model: OpenRouter's speech endpoint (PIN-245, ADR 046). The third door to a model call,
 * next to `generateLlmJson` and `streamLlmText`: same key, same provider, but what comes back is sound.
 *
 * The sound is passed on as it arrives and kept nowhere. Nothing that is read out is logged here: it is a cook's
 * answer.
 */

import { AppError, FetchError } from '../core/errors.ts';
import { resolveOpenRouterApiKey } from './llmClient.ts';

const OPENROUTER_SPEECH_URL = 'https://openrouter.ai/api/v1/audio/speech';

/**
 * USD per character read, as OpenRouter lists each model (21 December 2026). The speech endpoint answers with sound
 * and no bill, so the usage record is worked out from the length of the text.
 */
const SPEECH_USD_PER_CHAR: Record<string, number> = {
  'elevenlabs/eleven-v4-turbo': 0.00004,
  'elevenlabs/eleven-v4': 0.00008,
};

/** What reading `chars` characters costs. Zero for a model that is not in the table. */
export function estimateSpeechCostUsd(model: string, chars: number): number {
  return Math.max(0, chars) * (SPEECH_USD_PER_CHAR[model] ?? 0);
}

export interface SpeechOptions {
  model: string;
  /** The voice's id at the model's provider. */
  voice: string;
  text: string;
  /** How long the provider gets to start answering. */
  timeoutMs: number;
  /** Lets the caller give the call up: the cook closed the panel. */
  signal?: AbortSignal;
  /** Error context prefix, e.g. "recipe-chat: speak". */
  context: string;
}

export type Speech = {
  /** MP3, as it is made. Cancelling it stops the provider's work. */
  audio: ReadableStream<Uint8Array>;
  contentType: string;
};

/** Asks for `text` as MP3 sound. Throws when the provider refuses, fails or is too slow to start. */
export async function streamSpeech(options: SpeechOptions): Promise<Speech> {
  const apiKey = resolveOpenRouterApiKey();
  if (!apiKey) throw new AppError(options.context, 'OPENROUTER_API_KEY is not set');

  // The time limit is on the wait for the first answer, not on the sound itself, which the app reads at its own pace.
  const waiting = new AbortController();
  const onGone = () => waiting.abort();
  options.signal?.addEventListener('abort', onGone, { once: true });
  if (options.signal?.aborted) waiting.abort();
  const timer = setTimeout(() => waiting.abort(), options.timeoutMs);

  let res: Response;
  try {
    res = await fetch(OPENROUTER_SPEECH_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://pinch-app.io',
        'X-Title': 'Pinch',
      },
      // The same rule as every other model call: only a provider that neither keeps nor trains on what it is sent.
      body: JSON.stringify({
        model: options.model,
        input: options.text,
        voice: options.voice,
        response_format: 'mp3',
        provider: { data_collection: 'deny' },
      }),
      signal: waiting.signal,
    });
  } catch (err) {
    options.signal?.removeEventListener('abort', onGone);
    // Only the kind of error: nothing of the text.
    throw new FetchError(options.context, `speech request failed: ${err instanceof Error ? err.name : 'error'}`);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok || !res.body) {
    options.signal?.removeEventListener('abort', onGone);
    await res.body?.cancel().catch(() => null);
    throw new FetchError(options.context, `speech request failed with ${res.status}`, { status: res.status });
  }
  return { audio: res.body, contentType: res.headers.get('content-type')?.split(';')[0]?.trim() || 'audio/mpeg' };
}
