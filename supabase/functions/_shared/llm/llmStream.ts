/**
 * A model answer as it is written: OpenRouter chat completions with `stream: true` (PIN-245, ADR 046). The second door
 * to a model call, next to `generateLlmJson`: same task table (TASK_MODELS), same provider rules, same usage record,
 * but plain text that arrives piece by piece.
 *
 * A model that sends nothing within `firstTextTimeoutMs`, or fails before its first text, is tried again on the next
 * fallback. Once text has gone out there is no second try: the caller has already shown it.
 *
 * Nothing the model reads or writes is logged here: prompts and answers can hold a cook's question and photo.
 */

import { AppError, FetchError } from '../core/errors.ts';
import {
  evalOverrides,
  type LlmPart,
  partsToOpenRouterContent,
  providerIgnoreFor,
  resolveOpenRouterApiKey,
  resolveTaskModel,
} from './llmClient.ts';
import type { LlmUsageSnapshot } from './pricing.ts';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export interface StreamLlmTextOptions {
  /** Picks the row in TASK_MODELS. */
  kind: string;
  systemPrompt: string;
  parts: LlmPart[];
  maxOutputTokens: number;
  /** How long a model gets to send its first text before the next fallback is tried. */
  firstTextTimeoutMs: number;
  /** The whole call, every try included. */
  timeoutMs: number;
  /** Lets the caller give the call up: the cook closed the panel, or another check already decided the answer. */
  signal?: AbortSignal;
  /** Error context prefix, e.g. "pinchatAnswer.ts: streamAnswer". */
  context: string;
  /** Eval only: this model and nothing else, so a result belongs to exactly that model. */
  model?: string;
  /** Eval only: the reasoning effort for `model`. */
  reasoning?: string;
}

export type LlmTextEvent =
  | { type: 'text'; text: string }
  | {
    type: 'end';
    usage: LlmUsageSnapshot;
    model: string;
    finishReason: string;
    /** From the start of the call to the first text, every failed try included. Null when no text came. */
    firstTextMs: number | null;
    durationMs: number;
  };

/** One `data:` payload of the stream, as OpenRouter sends it. */
type StreamChunk = {
  model?: string;
  choices?: { delta?: { content?: unknown }; finish_reason?: string | null }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cost?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
  };
  error?: { message?: string; code?: unknown };
};

/**
 * The `data:` payloads of a server-sent-event body, parsed. Comment lines (OpenRouter's keep-alives) and the closing
 * `[DONE]` are skipped. A payload that isn't JSON is skipped too: one bad line must not end an answer.
 */
export async function* sseJson(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      if (done) buffer += '\n';
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          yield JSON.parse(data);
        } catch {
          // Skipped.
        }
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

function deltaText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
      .join('');
  }
  return '';
}

class NoTextYet extends Error {}

/**
 * Streams one answer. Yields `text` events and then exactly one `end`. Throws `FetchError` when every model failed
 * before any text, or when the stream breaks after text has gone out (the caller decides what the cook sees).
 */
export async function* streamLlmText(options: StreamLlmTextOptions): AsyncGenerator<LlmTextEvent> {
  const apiKey = resolveOpenRouterApiKey();
  if (!apiKey) throw new AppError(options.context, 'OPENROUTER_API_KEY is not configured');

  const task = resolveTaskModel(options.kind);
  const pinned = evalOverrides();
  const only = pinned.model ?? options.model;
  const chain = only ? [only] : [task.model, ...task.fallbacks.filter((m) => m !== task.model)];
  const reasoning = pinned.reasoning ?? options.reasoning ?? task.reasoning;
  const started = Date.now();
  let lastError: unknown = null;

  for (let i = 0; i < chain.length; i += 1) {
    const remainingMs = options.timeoutMs - (Date.now() - started);
    if (remainingMs < 2_000 || options.signal?.aborted) break;
    const model = chain[i];
    const rest = chain.slice(i + 1);
    let sentText = false;
    try {
      for await (
        const event of oneStream(options, apiKey, { model, fallbacks: rest, reasoning, timeoutMs: remainingMs, started })
      ) {
        if (event.type === 'text') sentText = true;
        yield event;
      }
      return;
    } catch (err) {
      lastError = err;
      if (sentText || options.signal?.aborted) throw toFetchError(options, err, model, started);
      console.warn('[openrouter] stream failed before any text', {
        kind: options.kind,
        model,
        next: rest[0] ?? null,
        ms: Date.now() - started,
        reason: err instanceof NoTextYet ? 'no_text_in_time' : err instanceof Error ? err.name : 'error',
      });
    }
  }
  throw toFetchError(options, lastError ?? new Error('no model answered'), chain[chain.length - 1], started);
}

function toFetchError(options: StreamLlmTextOptions, err: unknown, model: string, started: number): FetchError {
  if (err instanceof FetchError) return err;
  const abandoned = options.signal?.aborted === true;
  return new FetchError(options.context, 'OpenRouter stream failed', {
    model,
    ms: Date.now() - started,
    timedOut: !abandoned && (err instanceof NoTextYet || (err instanceof Error && err.name === 'AbortError')),
    ...(abandoned ? { abandoned: true } : {}),
    originalError: err instanceof Error ? err.message.slice(0, 200) : String(err).slice(0, 200),
  });
}

async function* oneStream(
  options: StreamLlmTextOptions,
  apiKey: string,
  attempt: { model: string; fallbacks: string[]; reasoning: string; timeoutMs: number; started: number },
): AsyncGenerator<LlmTextEvent> {
  const { model, fallbacks, reasoning } = attempt;
  const ignore = providerIgnoreFor([model]);
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: options.systemPrompt },
      { role: 'user', content: partsToOpenRouterContent(options.parts) },
    ],
    max_tokens: options.maxOutputTokens,
    reasoning: { effort: reasoning },
    stream: true,
    usage: { include: true },
    provider: {
      allow_fallbacks: true,
      data_collection: 'deny',
      ...(ignore.length > 0 ? { ignore } : {}),
    },
  };

  const controller = new AbortController();
  const abandon = () => controller.abort();
  if (options.signal?.aborted) abandon();
  else options.signal?.addEventListener('abort', abandon, { once: true });
  const whole = setTimeout(abandon, attempt.timeoutMs);
  // Only a model with another one behind it is given up for being slow to start.
  let noTextYet = false;
  const first = fallbacks.length > 0
    ? setTimeout(() => {
      noTextYet = true;
      controller.abort();
    }, Math.min(options.firstTextTimeoutMs, attempt.timeoutMs))
    : null;

  const hasImage = options.parts.some((p) => 'imageBase64' in p);
  console.log('[openrouter] stream start', { kind: options.kind, model, reasoning, hasImage, maxOutputTokens: options.maxOutputTokens });

  try {
    let res: Response;
    try {
      res = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://pinch-app.io',
          'X-Title': 'Pinch',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      throw noTextYet ? new NoTextYet() : err;
    }
    if (!res.ok || !res.body) {
      // The provider's own error text: it never holds the prompt.
      const errText = await res.text().catch(() => '');
      throw new FetchError(options.context, 'OpenRouter API returned an error', {
        status: res.status,
        body: errText.slice(0, 300),
        model,
      });
    }

    let usedModel = model;
    let finishReason = 'unknown';
    let usage: StreamChunk['usage'];
    let firstTextMs: number | null = null;
    try {
      for await (const raw of sseJson(res.body)) {
        const chunk = raw as StreamChunk;
        if (chunk.error) {
          throw new FetchError(options.context, 'OpenRouter stream returned an error', {
            model,
            code: String(chunk.error.code ?? ''),
            message: String(chunk.error.message ?? '').slice(0, 200),
          });
        }
        if (typeof chunk.model === 'string' && chunk.model.trim()) usedModel = chunk.model.trim();
        if (chunk.usage) usage = chunk.usage;
        const choice = chunk.choices?.[0];
        if (choice?.finish_reason) finishReason = choice.finish_reason;
        const text = deltaText(choice?.delta?.content);
        if (!text) continue;
        if (firstTextMs === null) {
          firstTextMs = Date.now() - attempt.started;
          if (first) clearTimeout(first);
        }
        yield { type: 'text', text };
      }
    } catch (err) {
      throw noTextYet && firstTextMs === null ? new NoTextYet() : err;
    }
    if (firstTextMs === null && fallbacks.length > 0) {
      // A refusal or a filter: finished without a word. The next model gets the question.
      throw new FetchError(options.context, 'OpenRouter returned no content', { model: usedModel, finishReason });
    }

    const promptTokenCount = Number(usage?.prompt_tokens ?? 0) || 0;
    const candidatesTokenCount = Number(usage?.completion_tokens ?? 0) || 0;
    const costUsd = Number(usage?.cost);
    console.log('[openrouter] stream end', {
      kind: options.kind,
      model: usedModel,
      finishReason,
      firstTextMs,
      ms: Date.now() - attempt.started,
      completionTokens: candidatesTokenCount,
    });
    yield {
      type: 'end',
      model: usedModel,
      finishReason,
      firstTextMs,
      durationMs: Date.now() - attempt.started,
      usage: {
        model: usedModel,
        kind: options.kind,
        promptTokenCount,
        candidatesTokenCount,
        thoughtsTokenCount: Number(usage?.completion_tokens_details?.reasoning_tokens ?? 0) || 0,
        totalTokenCount: Number(usage?.total_tokens ?? 0) || promptTokenCount + candidatesTokenCount,
        ...(Number.isFinite(costUsd) ? { costUsd } : {}),
      },
    };
  } finally {
    clearTimeout(whole);
    if (first) clearTimeout(first);
    options.signal?.removeEventListener('abort', abandon);
    // Stops the provider writing (and billing) an answer nobody will read.
    controller.abort();
  }
}
