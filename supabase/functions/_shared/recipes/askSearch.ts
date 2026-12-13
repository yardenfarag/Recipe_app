import { HttpError } from '../core/httpError.ts';
import { extractJsonLdBlocks, fetchHtml, findRecipeJsonLd } from '../extraction/webRecipe.ts';

/**
 * PIN-65 demo: Brave web search, then each top page read for its schema.org Recipe and rating (PIN-208, PIN-215).
 * Pure helpers are exported for askSearch_test.ts.
 */

export type Language = 'en' | 'he';

export interface Source {
  url: string;
  host: string;
  /** Under .il. Every Israeli recipe site in the PIN-208 table is. */
  israeli: boolean;
  title: string;
  /** Stars with a count above zero, and only from 3.5 up: a poorly rated page is not a best-loved version. */
  rating: { value: number; count: number } | null;
  /** The page's own recipe as plain text for the writer. Absent when the page has no schema.org Recipe. */
  recipe?: string;
}

const SEARCH_COUNT = 8;
const SEARCH_TIMEOUT_MS = 15_000;
const PAGE_TIMEOUT_MS = 8_000;
export const MAX_SOURCE_CHARS = 3_500;
export const MIN_RATING = 3.5;

/** Brave has no `country=IL`, so Hebrew asks search everywhere with `search_lang=he`. */
export function braveUrl(query: string, language: Language): string {
  const params = new URLSearchParams({ q: query, count: String(SEARCH_COUNT), country: 'ALL', search_lang: language });
  return `https://api.search.brave.com/res/v1/web/search?${params}`;
}

/** The https results Brave returned, at most SEARCH_COUNT. */
export function braveHits(body: unknown): { url: string; title: string }[] {
  const results = (body as { web?: { results?: unknown } })?.web?.results;
  if (!Array.isArray(results)) return [];
  return results
    .map((r) => (r && typeof r === 'object' ? r as Record<string, unknown> : {}))
    .filter((r) => typeof r.url === 'string' && /^https:\/\//.test(r.url))
    .slice(0, SEARCH_COUNT)
    .map((r) => ({ url: r.url as string, title: typeof r.title === 'string' ? text(r.title) : '' }));
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function toNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** A rating worth showing: a numeric ratingValue of at least MIN_RATING, and a ratingCount or reviewCount above zero. */
export function readRating(recipe: Record<string, unknown>): { value: number; count: number } | null {
  const agg = recipe.aggregateRating;
  const node = Array.isArray(agg) ? agg[0] : agg;
  if (!node || typeof node !== 'object') return null;
  const record = node as Record<string, unknown>;
  const value = toNumber(record.ratingValue);
  const count = toNumber(record.ratingCount) ?? toNumber(record.reviewCount);
  if (value == null || count == null || count <= 0 || value < MIN_RATING) return null;
  return { value, count };
}

/** Plain text from a JSON-LD value: strings, lists, HowToStep and HowToSection. */
export function text(value: unknown): string {
  if (typeof value === 'string') return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (Array.isArray(value)) return value.map(text).filter(Boolean).join('\n');
  if (value && typeof value === 'object') {
    const node = value as Record<string, unknown>;
    if (node.itemListElement) return text(node.itemListElement);
    return text(node.text ?? node.name ?? '');
  }
  return '';
}

/** A schema.org Recipe as the plain text the writer reads, or null when it lists no ingredients. */
export function recipeText(ld: Record<string, unknown>): string | null {
  const ingredients = text(ld.recipeIngredient);
  if (!ingredients) return null;
  return [
    `Title: ${text(ld.name)}`,
    ld.recipeYield ? `Yield: ${text(ld.recipeYield)}` : '',
    ld.totalTime ? `Total time: ${text(ld.totalTime)}` : '',
    `Ingredients:\n${ingredients}`,
    `Steps:\n${text(ld.recipeInstructions)}`,
  ].filter(Boolean).join('\n').slice(0, MAX_SOURCE_CHARS);
}

/** Rated recipes first (stars weighted by how many people rated), then unrated recipes, then pages with none. */
export function score(source: Source): number {
  if (!source.recipe) return 0;
  if (!source.rating) return 1;
  return 2 + source.rating.value * Math.log10(10 + source.rating.count);
}

async function readPage(url: string, title: string): Promise<Source> {
  const host = hostOf(url);
  const base: Source = { url, host, israeli: /\.il$/.test(host), title, rating: null };
  try {
    const ld = findRecipeJsonLd(extractJsonLdBlocks(await fetchHtml(url, PAGE_TIMEOUT_MS)));
    const recipe = ld ? recipeText(ld) : null;
    if (!ld || !recipe) return base;
    return { ...base, title: text(ld.name) || title, rating: readRating(ld), recipe };
  } catch {
    // Blocked, gone or slow: the page simply isn't a source.
    return base;
  }
}

/** Searches Brave and reads every result in parallel; best sources first. */
export async function searchRecipes(query: string, language: Language): Promise<Source[]> {
  const key = Deno.env.get('BRAVE_API_KEY')?.trim();
  if (!key) throw new HttpError(500, 'no_search_key', 'BRAVE_API_KEY is not set');
  const res = await fetch(braveUrl(query, language), {
    headers: { Accept: 'application/json', 'X-Subscription-Token': key },
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new HttpError(502, 'search_failed', `Brave returned ${res.status}`);
  }
  const pages = await Promise.all(braveHits(await res.json()).map((hit) => readPage(hit.url, hit.title)));
  return pages.sort((a, b) => score(b) - score(a));
}
