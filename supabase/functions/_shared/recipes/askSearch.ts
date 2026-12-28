import { extractJsonLdBlocks, fetchHtml, findRecipeJsonLd } from '../extraction/webRecipe.ts';

/**
 * Ask Pinch's search (PIN-208, PIN-215): Brave, then each top page read for its schema.org Recipe and rating, best
 * rated first. Only the search query goes to Brave, never the ask, the profile or the account
 * (docs/plan/ask-pinch-v1-assumptions.md §8). It never throws: no key, an error or a timeout means no sources, and the
 * recipe is written without them. Pure helpers are exported for askSearch_test.ts.
 */

/** ISO 639-1. Brave's `search_lang` takes en, he, es, ru and ar. */
export type Language = string;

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
/** Pages read at most, in Brave's order: reading more costs time for little. */
export const PAGES_READ = 5;
/** The whole search, pages included (docs/plan/ask-pinch-v1-assumptions.md §3). */
export const SEARCH_BUDGET_MS = 15_000;
const BRAVE_TIMEOUT_MS = 5_000;
const PAGE_TIMEOUT_MS = 8_000;
export const MAX_SOURCE_CHARS = 3_500;
export const MIN_RATING = 3.5;

const BRAVE_LANGUAGES = new Set(['en', 'he', 'es', 'ru', 'ar']);

/** Brave has no `country=IL`, so Hebrew asks search everywhere with `search_lang=he`. Other languages search in English. */
export function braveUrl(query: string, language: Language): string {
  const lang = BRAVE_LANGUAGES.has(language) ? language : 'en';
  const params = new URLSearchParams({ q: query, count: String(SEARCH_COUNT), country: 'ALL', search_lang: lang });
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

/** A plain web search, for the recovery agent (PIN-251). Empty when there is no key, or the search fails. */
export async function searchWeb(query: string): Promise<{ url: string; title: string; description: string }[]> {
  const key = Deno.env.get('BRAVE_API_KEY')?.trim();
  if (!key || !query) return [];
  try {
    const language = /\p{Script=Hebrew}/u.test(query) ? 'he' : /\p{Script=Arabic}/u.test(query) ? 'ar'
      : /\p{Script=Cyrillic}/u.test(query) ? 'ru' : 'en';
    const res = await fetch(braveUrl(query, language), {
      headers: { Accept: 'application/json', 'X-Subscription-Token': key },
      signal: AbortSignal.timeout(BRAVE_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel();
      console.error('[searchWeb] failed', res.status);
      return [];
    }
    const body = await res.json();
    const results = (body as { web?: { results?: { url?: unknown; description?: unknown }[] } })?.web?.results ?? [];
    return braveHits(body).map((hit) => ({
      ...hit,
      description: text(results.find((r) => r?.url === hit.url)?.description),
    }));
  } catch (err) {
    console.error('[searchWeb] failed', err);
    return [];
  }
}

async function readPage(url: string, title: string, timeoutMs: number): Promise<Source> {
  const host = hostOf(url);
  const base: Source = { url, host, israeli: /\.il$/.test(host), title, rating: null };
  try {
    const ld = findRecipeJsonLd(extractJsonLdBlocks(await fetchHtml(url, timeoutMs)));
    const recipe = ld ? recipeText(ld) : null;
    if (!ld || !recipe) return base;
    return { ...base, title: text(ld.name) || title, rating: readRating(ld), recipe };
  } catch {
    // Blocked, gone or slow: the page simply isn't a source.
    return base;
  }
}

export type SearchOutcome = {
  /** Pages with a recipe, best first. Empty when the search failed or found none. */
  sources: Source[];
  pagesRead: number;
  /** Why there are no sources, for the log: no_key, http_<status>, timeout, error. Null when the search ran. */
  error: string | null;
  ms: number;
};

/** Searches Brave and reads the top pages in parallel, within SEARCH_BUDGET_MS. Never throws. */
export async function searchRecipes(query: string, language: Language): Promise<SearchOutcome> {
  const started = Date.now();
  const done = (sources: Source[], pagesRead: number, error: string | null): SearchOutcome =>
    ({ sources, pagesRead, error, ms: Date.now() - started });
  const key = Deno.env.get('BRAVE_API_KEY')?.trim();
  if (!key || !query) return done([], 0, key ? 'no_query' : 'no_key');
  try {
    const res = await fetch(braveUrl(query, language), {
      headers: { Accept: 'application/json', 'X-Subscription-Token': key },
      signal: AbortSignal.timeout(BRAVE_TIMEOUT_MS),
    });
    if (!res.ok) {
      await res.body?.cancel();
      return done([], 0, `http_${res.status}`);
    }
    const hits = braveHits(await res.json()).slice(0, PAGES_READ);
    const left = Math.max(1_000, SEARCH_BUDGET_MS - (Date.now() - started));
    const pages = await Promise.all(hits.map((hit) => readPage(hit.url, hit.title, Math.min(PAGE_TIMEOUT_MS, left))));
    return done(pages.filter((p) => p.recipe).sort((a, b) => score(b) - score(a)), pages.length, null);
  } catch (err) {
    const timedOut = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return done([], 0, timedOut ? 'timeout' : 'error');
  }
}
