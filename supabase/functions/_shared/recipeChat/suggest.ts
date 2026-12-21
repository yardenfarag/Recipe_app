/**
 * Suggested questions for a recipe (PIN-245, ADR 046). The first cook to open Pinchat on a recipe has a cheap model
 * write a few; they are kept and shown to everyone who opens the same recipe text in the same language.
 *
 * They are written from the recipe only, never from the cook's profile or note, because other cooks will see them.
 * They are kept under a key made of exactly the text the model is shown (`suggestionsKey`), so a changed ingredient or
 * step gets new ones, only someone who could load the recipe can work out the key, and nobody can have questions
 * written from one text and kept under another's key. The table itself is closed to the apps.
 */
import { type Db, toJson } from '../core/supabaseAdmin.ts';
import { generateLlmJson } from '../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import { newNonce, SUGGEST_SCHEMA, SUGGESTION_COUNT, suggestParts, suggestSystemPrompt } from './prompts.ts';
import type { ChatRecipe } from './recipe.ts';
import { cleanLine } from './request.ts';
import type { ChatLanguage } from './safetyWords.ts';
import { checkSentence } from './sentenceCheck.ts';

/** Raised when the prompt changes enough that kept questions should be written again. */
export const SUGGESTIONS_VERSION = 1;
const MAX_SUGGESTION_CHARS = 80;
const MIN_SUGGESTIONS = 3;

const NOTHING_TO_AVOID = { avoid: { allergies: [], otherAllergies: [], dislikes: [] }, pets: [], baby: false, guardDoneness: false };

/**
 * What a model wrote, made fit to show as buttons: short single lines, no links or markup, no repeats. Fewer than
 * three good ones is none: the app then keeps its general questions.
 */
export function cleanSuggestions(raw: unknown, nonce = ''): string[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { questions?: unknown }).questions)
    ? (raw as { questions: unknown[] }).questions
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const line = cleanLine(item.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, '').replace(/^["“”'«]+|["“”'»]+$/g, ''), 200);
    if (!line || [...line].length > MAX_SUGGESTION_CHARS) continue;
    const checked = checkSentence(line, { ...NOTHING_TO_AVOID, nonce });
    if (checked.dropped || checked.text !== line) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
    if (out.length >= SUGGESTION_COUNT) break;
  }
  return out.length >= MIN_SUGGESTIONS ? out : [];
}

/**
 * The key the questions for this recipe are kept under: a hash of the whole text the model writes them from. Two
 * recipes share questions only when that text is the same to the letter.
 */
export async function suggestionsKey(recipe: ChatRecipe): Promise<string> {
  const shown = suggestParts('', recipe).map((part) => ('text' in part ? part.text : '')).join('\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(shown));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function writeSuggestions(recipe: ChatRecipe, language: ChatLanguage): Promise<{ questions: string[]; usage: LlmUsageSnapshot }> {
  const nonce = newNonce();
  const result = await generateLlmJson<unknown>({
    kind: 'recipe_chat_suggest',
    // A Library recipe is the cook's own.
    privateOutput: true,
    systemPrompt: suggestSystemPrompt(language),
    parts: suggestParts(nonce, recipe),
    responseSchema: SUGGEST_SCHEMA,
    timeoutMs: 8_000,
    attemptTimeoutMs: 5_000,
    maxOutputTokens: 300,
    context: 'recipeChat/suggest.ts: writeSuggestions',
  });
  return { questions: cleanSuggestions(result.data, nonce), usage: result.usage };
}

export async function loadSuggestions(admin: Db, contentKey: string, language: ChatLanguage): Promise<string[] | null> {
  const { data, error } = await admin
    .from('recipe_chat_suggestions')
    .select('questions, version')
    .eq('content_key', contentKey)
    .eq('language_code', language)
    .maybeSingle();
  if (error || !data || data.version !== SUGGESTIONS_VERSION) return null;
  const questions = Array.isArray(data.questions) ? data.questions.filter((q): q is string => typeof q === 'string') : [];
  return questions.length >= MIN_SUGGESTIONS ? questions.slice(0, SUGGESTION_COUNT) : null;
}

export async function saveSuggestions(admin: Db, contentKey: string, language: ChatLanguage, questions: string[]): Promise<void> {
  const { error } = await admin
    .from('recipe_chat_suggestions')
    .upsert(
      { content_key: contentKey, language_code: language, questions: toJson(questions), version: SUGGESTIONS_VERSION, created_at: new Date().toISOString() },
      { onConflict: 'content_key,language_code' },
    );
  // The text of an error from the database holds no recipe text.
  if (error) console.error('[recipe-chat] suggestions not kept', error.code ?? 'error');
}
