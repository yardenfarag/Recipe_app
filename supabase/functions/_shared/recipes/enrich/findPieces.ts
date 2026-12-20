import { generateLlmJson } from '../../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { PIECES_REQUIRED, PIECES_SCHEMA_PROPERTIES, piecesOf, type StoredPieces } from '../pieces.ts';

/** Reads the number of pieces from a recipe saved before imports kept it (backfill-pieces). */

const SYSTEM_PROMPT = `You read a saved recipe and say how many separate pieces the whole recipe makes: nuggets, meatballs, cookies, rolls, muffins, pancakes, dumplings.

Rules:
- Use only a number written in the title or the steps ("form 20-25 nuggets", "divide into 12 balls", "fill a 12-cup muffin tin"). Never work one out from weights, and never guess.
- It is the number of finished pieces in the whole recipe. Not the pieces an ingredient is cut into, not how many go in the pan at a time, not servings, minutes, degrees or sizes.
- When the steps say how to shape them but not how many, or the dish is not made in pieces (soup, salad, pasta, a cake, a loaf), pieces_min is 0.
- Return ONLY data matching the schema.`;

const SCHEMA = { type: 'object', properties: PIECES_SCHEMA_PROPERTIES, required: PIECES_REQUIRED };

export async function findPieces(recipe: {
  title: string;
  instructions: unknown;
}): Promise<{ pieces: StoredPieces; usage: LlmUsageSnapshot | null }> {
  const steps = (Array.isArray(recipe.instructions) ? recipe.instructions : [])
    .map((step, i) => `${i + 1}. ${String((step as { text?: unknown } | null)?.text ?? '')}`);
  const { data, usage } = await generateLlmJson<Record<string, unknown>>({
    systemPrompt: SYSTEM_PROMPT,
    parts: [{ text: [`Title: ${recipe.title}`, 'Steps:', ...steps].join('\n') }],
    responseSchema: SCHEMA,
    timeoutMs: 30_000,
    maxOutputTokens: 512,
    kind: 'recipe_estimates',
    context: 'findPieces.ts: findPieces',
  });
  return { pieces: piecesOf(data), usage };
}
