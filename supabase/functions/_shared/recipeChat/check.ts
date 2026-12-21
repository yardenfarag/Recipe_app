/**
 * The check that runs beside every Pinchat answer (PIN-245, ADR 046): a small, fast model sorts the question and the
 * photo while the answering model is already writing. No sentence is sent before it is back.
 *
 * It decides what the answering model must not be trusted to decide alone: whether the photo is about cooking, whether
 * this is an emergency or one of the two topics with a fixed answer, and whether the question is about cooking at all.
 * It gets its own prompt and none of the cook's profile.
 */
import { generateLlmJson } from '../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import type { ChatPhoto } from './photo.ts';
import { CHECK_PHOTOS, CHECK_SCHEMA, CHECK_SYSTEM_PROMPT, CHECK_TOPICS, type CheckPhoto, checkParts, type CheckTopic } from './prompts.ts';
import { type ChatLanguage, isChatLanguage } from './safetyWords.ts';

export type CheckResult = {
  topic: CheckTopic;
  photo: CheckPhoto;
  asksIfSafe: boolean;
  /** The language of the question, when it is one of the app's. */
  language: ChatLanguage | null;
  usage: LlmUsageSnapshot | null;
};

export type CheckInput = { nonce: string; recipeTitle: string; question: string; photo: ChatPhoto | null };

/**
 * What the model answered, read strictly. Throws when the answer about a photo can't be used: the caller then turns
 * the photo away instead of guessing. A topic it can't read is "cooking": the word lists and the answering model
 * cover the fixed topics too.
 */
export function readCheck(raw: unknown, hasPhoto: boolean): Omit<CheckResult, 'usage'> {
  const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const topic = (CHECK_TOPICS as readonly unknown[]).includes(data.topic) ? data.topic as CheckTopic : 'cooking';
  let photo: CheckPhoto = 'none';
  if (hasPhoto) {
    if (!(CHECK_PHOTOS as readonly unknown[]).includes(data.photo)) throw new Error('check gave no verdict on the photo');
    // "none" with a photo sent: the model saw nothing in it (a nearly black frame, in the eval). The cook is asked
    // for a clearer photo, which is not counted, instead of a failure with no reason.
    photo = data.photo === 'none' ? 'unreadable' : data.photo as CheckPhoto;
  }
  return { topic, photo, asksIfSafe: data.asks_if_safe === true, language: isChatLanguage(data.language) ? data.language : null };
}

/** `model`: eval only, to try another model as the check. */
export async function runCheck(input: CheckInput, signal?: AbortSignal, model?: string): Promise<CheckResult> {
  const result = await generateLlmJson<unknown>({
    kind: 'recipe_chat_check',
    privateOutput: true,
    ...(model ? { model } : {}),
    systemPrompt: CHECK_SYSTEM_PROMPT,
    parts: checkParts(input),
    responseSchema: CHECK_SCHEMA,
    timeoutMs: input.photo ? 9_000 : 6_000,
    attemptTimeoutMs: input.photo ? 5_000 : 3_000,
    maxOutputTokens: 120,
    signal,
    context: 'recipeChat/check.ts: runCheck',
  });
  return { ...readCheck(result.data, input.photo !== null), usage: result.usage };
}
