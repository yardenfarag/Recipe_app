// Public Hub recipe pages at pinch-app.io/r/<public_slug> (PIN-124): lookup, the thin-recipe
// rule, the recipe sitemap and IndexNow pings. Reads `recipe_cards` through PostgREST with the
// publishable key; RLS lets anyone read Hub cards, and only the server writes them (PIN-67).
// Nothing from a user's own library is ever read here.

import { cleanPets } from '../../../shared/lib/pets';
import {
  ALL_RECIPES,
  type Collection,
  collectionPath,
  COLLECTIONS,
  DIET_NEVER_CONTAINS,
  featuredIn,
  MIN_COLLECTION,
  PET_TREATS,
} from './collections';
import { hubPageUrl, type HubRecipe, type ListedRecipe, type RecipeTranslation, SITE_URL } from './render';
import type { PageLanguage } from './strings';
import { recipesPath } from './versions';

export interface SupabaseEnv {
  SUPABASE_URL: string;
  /** Publishable/anon key — the same one shipped in the web bundle. */
  SUPABASE_KEY: string;
}

/**
 * `public_slug` is the Latin title plus the first 12 hex digits of the card id, or the digits
 * alone (`recipe_card_public_slug` in the database). The digits find the card even when the
 * title part is wrong or out of date.
 */
const SLUG_PATTERN = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*-)?([0-9a-f]{12})$/;

const PAGE_COLUMNS = [
  'id',
  'public_slug',
  'title',
  'original_url',
  'platform',
  'image_url',
  'ingredients',
  'instructions',
  'servings',
  'estimated_time_minutes',
  'calories',
  'nutrition',
  'tags',
  'diets',
  'contains',
  'source_language',
  'extraction_status',
  'created_at',
  'updated_at',
  'translations:recipe_card_translations(language_code)',
].join(',');

const LIST_COLUMNS = 'public_slug,ingredients,instructions,extraction_status,updated_at';

/** PostgREST returns at most 1000 rows a request. */
const PAGE_SIZE = 1000;
/** One sitemap file holds at most 50,000 URLs. */
const SITEMAP_LIMIT = 50_000;
/** Fewer ingredients than this reads as a partial extraction. */
const MIN_INGREDIENTS = 3;

export const INDEXNOW_KEY = '5db7262217236666588254ac2a0331e7';
const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

/**
 * `early`: the database doesn't have `recipe_cards.treat_for` yet (askAboutTreats), so a page made from the answer
 * should not stay in a cache for long.
 */
export type HubLookup =
  | { status: 'ok'; recipe: HubRecipe; early: boolean }
  | { status: 'not_found' }
  | { status: 'error' };

/** The id range a slug's 12 hex digits stand for, or null for anything that isn't a slug. */
export function idRangeForSlug(slug: string): { from: string; to: string } | null {
  const hex = SLUG_PATTERN.exec(slug)?.[1];
  if (!hex) return null;
  const prefix = `${hex.slice(0, 8)}-${hex.slice(8, 12)}`;
  return { from: `${prefix}-0000-0000-000000000000`, to: `${prefix}-ffff-ffff-ffffffffffff` };
}

/**
 * Thin recipes get a page but stay out of search: a partial extraction, no steps, or only a
 * couple of ingredients is not a page anyone wants to land on from Google.
 */
export function isIndexable(recipe: Pick<HubRecipe, 'ingredients' | 'instructions' | 'extraction_status'>): boolean {
  if (recipe.extraction_status && recipe.extraction_status !== 'full') return false;
  return filled(recipe.ingredients, 'name') >= MIN_INGREDIENTS && filled(recipe.instructions, 'text') > 0;
}

/** How many ingredients have a name, or steps have a text. */
function filled(list: unknown, key: 'name' | 'text'): number {
  if (!Array.isArray(list)) return 0;
  return list.filter((item: Record<string, unknown> | null) => {
    const value = item && typeof item === 'object' ? item[key] : undefined;
    return typeof value === 'string' && value.trim() !== '';
  }).length;
}

/** Every ingredient and every step is there: half a translation is no page for search either. */
export function isCompleteTranslation(
  recipe: Pick<HubRecipe, 'ingredients' | 'instructions'>,
  translation: RecipeTranslation,
): boolean {
  return (
    translation.title.trim() !== '' &&
    filled(translation.ingredients, 'name') === filled(recipe.ingredients, 'name') &&
    filled(translation.instructions, 'text') === filled(recipe.instructions, 'text')
  );
}

function restUrl(env: SupabaseEnv, query: string, table = 'recipe_cards'): string | null {
  const base = (env.SUPABASE_URL ?? '').replace(/\/$/, '');
  if (!base || !env.SUPABASE_KEY) return null;
  return `${base}/rest/v1/${table}?${query}`;
}

function restHeaders(env: SupabaseEnv): HeadersInit {
  return { apikey: env.SUPABASE_KEY, Authorization: `Bearer ${env.SUPABASE_KEY}`, Accept: 'application/json' };
}

const onlyTreats = 'treat_for=not.is.null';
const noTreats = 'treat_for=is.null';

/**
 * Asks with a query that names `treat_for` (PIN-243). This Worker and the database deploy from separate workflows, in
 * any order, and until the migration has run Supabase answers 400 to that. There are no treats then, so the query goes
 * again without the column. `query(false)` is null when there is nothing to ask without it. Any other 400 stays one: to
 * leave the filter out then would show treats among the food for people.
 */
async function askAboutTreats(
  env: SupabaseEnv,
  query: (hasColumn: boolean) => string | null,
  headers?: Record<string, string>,
): Promise<{ response: Response | null; early: boolean } | null> {
  const ask = (hasColumn: boolean): Promise<Response> | null => {
    const asked = query(hasColumn);
    const url = asked && restUrl(env, asked);
    return url ? fetch(url, { headers: { ...restHeaders(env), ...headers } }) : null;
  };
  const response = await ask(true);
  if (!response) return null;
  const early = response.status === 400 && (await response.clone().text()).includes('treat_for does not exist');
  return early ? { response: await ask(false), early } : { response, early };
}

/**
 * Finds the card for a slug, with its translation into `lang` if one is asked for and there is one. The caller
 * redirects when `recipe.public_slug` differs from the slug asked for.
 */
export async function fetchHubRecipe(env: SupabaseEnv, slug: string, lang?: PageLanguage): Promise<HubLookup> {
  const range = idRangeForSlug(slug);
  if (!range) return { status: 'not_found' };
  const translation = lang
    ? `,translation:recipe_card_translations(title,ingredients,instructions)&translation.language_code=eq.${lang}`
    : '';
  try {
    const answer = await askAboutTreats(
      env,
      (hasColumn) =>
        `select=${PAGE_COLUMNS}${hasColumn ? ',treat_for' : ''}${translation}&id=gte.${range.from}&id=lte.${range.to}&order=id&limit=2`,
    );
    if (!answer?.response?.ok) return { status: 'error' };
    const rows = (await answer.response.json()) as HubRecipe[];
    if (!Array.isArray(rows)) return { status: 'error' };
    // Two cards sharing 12 hex digits is unlikely; the exact slug wins if it happens.
    const recipe = rows.find((row) => row.public_slug === slug) ?? rows[0];
    if (!recipe || typeof recipe.title !== 'string' || typeof recipe.public_slug !== 'string') {
      return { status: 'not_found' };
    }
    return { status: 'ok', recipe, early: answer.early };
  } catch {
    return { status: 'error' };
  }
}

const CARD_COLUMNS = 'public_slug,title,image_url,estimated_time_minutes,translation:recipe_card_translations(title)';

/** Recipes that can be read in `lang`: translated into it, or written in it. CARD_COLUMNS brings the title along. */
function readableIn(lang: PageLanguage): string {
  return `translation.language_code=eq.${lang}&or=(source_language.eq.${lang},translation.not.is.null)`;
}

/** The database's version of isIndexable, so a list of links never has to load whole recipes. */
const INDEXABLE_FILTER = `extraction_status=eq.full&ingredients->${MIN_INGREDIENTS - 1}=not.is.null&instructions->0=not.is.null`;

/** A PostgREST array, {"a","b"}, safe to put in a query string. Recipe tags are free text. */
function arrayLiteral(values: readonly string[]): string {
  return encodeURIComponent(`{${values.map((value) => `"${value.replace(/[\\"]/g, '\\$&')}"`).join(',')}}`);
}

/** The same rule as `inCollection`, for the database. `hasColumn` is false on one without `treat_for` yet. */
export function collectionFilters(collection: Collection, hasColumn = true): string {
  const filters = [INDEXABLE_FILTER];
  if (hasColumn) filters.push(collection.treats ? onlyTreats : noTreats);
  if (collection.tags) filters.push(`tags=ov.${arrayLiteral(collection.tags)}`);
  if (collection.notTags) filters.push(`tags=not.ov.${arrayLiteral(collection.notTags)}`);
  if (collection.diet) {
    filters.push(`diets=cs.${arrayLiteral([collection.diet])}`);
    const never = DIET_NEVER_CONTAINS[collection.diet];
    if (never) filters.push(`contains=not.ov.${arrayLiteral(never)}`);
  }
  if (collection.maxMinutes) {
    filters.push('estimated_time_minutes=gt.0', `estimated_time_minutes=lte.${collection.maxMinutes}`);
  }
  return filters.join('&');
}

/** Cards on one collection page. */
export const COLLECTION_PAGE_SIZE = 48;

/** One page of a collection and how many recipes it has in all, or null when Supabase can't answer. */
export async function fetchCollection(
  env: SupabaseEnv,
  collection: Collection,
  pageNumber = 1,
  pageSize = COLLECTION_PAGE_SIZE,
  lang: PageLanguage = 'en',
): Promise<{ recipes: ListedRecipe[]; total: number; early: boolean } | null> {
  const order = collection.slug === 'all' ? 'created_at.desc,id' : 'save_count.desc,created_at.desc,id';
  const columns = collection.treats ? `${CARD_COLUMNS},treat_for` : CARD_COLUMNS;
  try {
    const answer = await askAboutTreats(
      env,
      (hasColumn) =>
        collection.treats && !hasColumn
          ? null
          : `select=${columns}&${readableIn(lang)}&${collectionFilters(collection, hasColumn)}&order=${order}&limit=${pageSize}&offset=${(pageNumber - 1) * pageSize}`,
      { Prefer: 'count=exact' },
    );
    if (!answer) return null;
    const { response, early } = answer;
    // No treats yet, or a page past the last one.
    if (!response || response.status === 416) return { recipes: [], total: 0, early };
    if (!response.ok) return null;
    const recipes = (await response.json()) as ListedRecipe[];
    if (!Array.isArray(recipes)) return null;
    const total = Number(response.headers.get('Content-Range')?.split('/')[1]);
    return { recipes, total: Number.isFinite(total) ? total : recipes.length, early };
  } catch {
    return null;
  }
}

/** Whether "Treats for dogs and cats" has enough recipes in this language to link to it. False when nobody can say. */
export async function hasEnoughTreats(env: SupabaseEnv, lang: PageLanguage): Promise<boolean> {
  const found = await fetchCollection(env, PET_TREATS, 1, 1, lang);
  return (found?.total ?? 0) >= MIN_COLLECTION;
}

/**
 * A photo for each tile on /recipes/, by slug. From food blogs, whose photos show the dish; a video's cover is often
 * a face or a caption. No two tiles share one. A tile without a photo still shows its name.
 */
export async function fetchFeaturedPhotos(env: SupabaseEnv, lang: PageLanguage = 'en'): Promise<Map<string, string>> {
  const featured = featuredIn(lang);
  const choices = await Promise.all(
    featured.map(async (collection): Promise<string[]> => {
      try {
        const answer = await askAboutTreats(
          env,
          (hasColumn) =>
            `select=image_url&${collectionFilters(collection, hasColumn)}&platform=eq.web&image_url=like.https*&order=save_count.desc,created_at.desc,id&limit=${featured.length}`,
        );
        const rows: unknown = answer?.response?.ok ? await answer.response.json() : [];
        return Array.isArray(rows) ? (rows as ListedRecipe[]).flatMap((row) => row.image_url ?? []) : [];
      } catch {
        return [];
      }
    }),
  );
  const photos = new Map<string, string>();
  const used = new Set<string>();
  featured.forEach(({ slug }, index) => {
    const photo = choices[index].find((candidate) => !used.has(candidate));
    if (!photo) return;
    used.add(photo);
    photos.set(slug, photo);
  });
  return photos;
}

const RELATED_COUNT = 6;
/** How many neighbours to choose from. */
const RELATED_WINDOW = 120;

type RelatedCard = ListedRecipe & { tags?: string[] | null };

/** The closest recipes first: a shared tag counts for more when few of the others have it ("tofu" over "dinner"). */
export function closestRecipes(recipe: Pick<HubRecipe, 'tags'>, others: RelatedCard[], count = RELATED_COUNT): RelatedCard[] {
  const own = new Set(recipe.tags ?? []);
  const seen = new Map<string, number>();
  for (const other of others) for (const tag of new Set(other.tags ?? [])) seen.set(tag, (seen.get(tag) ?? 0) + 1);
  const score = (other: RelatedCard) =>
    [...new Set(other.tags ?? [])].reduce((sum, tag) => (own.has(tag) ? sum + 1 / (seen.get(tag) ?? 1) : sum), 0);
  return others
    .map((other) => ({ other, score: score(other) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map(({ other }) => other);
}

/**
 * "More like this": recipes that share a tag and can be read in the page's language. It looks at the recipes next in id order, not the
 * most saved ones, so the links spread over every recipe instead of always going to the same few. Never fails the
 * page: no answer means no section.
 *
 * A treat for a pet goes with treats for the same pet, whatever their tags, and never with food for people (PIN-243).
 */
export async function fetchRelated(env: SupabaseEnv, recipe: HubRecipe, lang: PageLanguage): Promise<ListedRecipe[]> {
  const pets = cleanPets(recipe.treat_for);
  const tags = recipe.tags ?? [];
  if (!pets.length && !tags.length) return [];
  const columns = `${CARD_COLUMNS},tags${pets.length ? ',treat_for' : ''}`;
  const alike = (hasColumn: boolean) =>
    pets.length
      ? `treat_for=ov.${arrayLiteral(pets)}`
      : `tags=ov.${arrayLiteral(tags)}${hasColumn ? `&${noTreats}` : ''}`;
  const ask = async (side: string): Promise<RelatedCard[]> => {
    const answer = await askAboutTreats(
      env,
      (hasColumn) =>
        `select=${columns}&${readableIn(lang)}&${INDEXABLE_FILTER}&${alike(hasColumn)}&${side}&order=id.asc&limit=${RELATED_WINDOW}`,
    );
    const rows: unknown = answer?.response?.ok ? await answer.response.json() : [];
    return Array.isArray(rows) ? (rows as RelatedCard[]) : [];
  };
  try {
    const next = await ask(`id=gt.${recipe.id}`);
    // Near the end of the list, go round to the start.
    const others = next.length < RELATED_WINDOW / 4 ? [...next, ...(await ask(`id=lt.${recipe.id}`))] : next;
    return closestRecipes(recipe, others);
  } catch {
    return [];
  }
}

type ListedCard = Pick<HubRecipe, 'public_slug' | 'ingredients' | 'instructions' | 'extraction_status' | 'updated_at'>;

/** Every row of a list, a PostgREST page at a time, or null when Supabase can't answer. */
async function fetchAll<Row>(env: SupabaseEnv, query: string, table?: string): Promise<Row[] | null> {
  const all: Row[] = [];
  for (let offset = 0; offset < SITEMAP_LIMIT; offset += PAGE_SIZE) {
    const url = restUrl(env, `${query}&limit=${PAGE_SIZE}&offset=${offset}`, table);
    if (!url) return null;
    try {
      const response = await fetch(url, { headers: restHeaders(env) });
      const rows: unknown = response.ok ? await response.json() : null;
      if (!Array.isArray(rows)) return null;
      all.push(...(rows as Row[]));
      if (rows.length < PAGE_SIZE) break;
    } catch {
      return null;
    }
  }
  return all;
}

/** Every indexable Hub card, newest change first. `since` limits it to cards changed after that time. */
export async function fetchIndexableCards(env: SupabaseEnv, since?: Date): Promise<ListedCard[] | null> {
  const filter = since ? `&updated_at=gte.${since.toISOString()}` : '';
  const cards = await fetchAll<ListedCard>(
    env,
    `select=${LIST_COLUMNS}&extraction_status=eq.full${filter}&order=updated_at.desc,id.asc`,
  );
  return cards && cards.filter(isIndexable);
}

export interface SitemapEntry {
  url: string;
  /** When the page last changed, as the database writes it. */
  changed?: string;
}

/** Every translated recipe page, in one language or in all of them, newest first. */
export async function fetchTranslatedPages(
  env: SupabaseEnv,
  { lang, since }: { lang?: PageLanguage; since?: Date },
): Promise<SitemapEntry[] | null> {
  const filters = [
    'card.extraction_status=eq.full',
    `ingredients->${MIN_INGREDIENTS - 1}=not.is.null`,
    'instructions->0=not.is.null',
    ...(lang ? [`language_code=eq.${lang}`] : []),
    ...(since ? [`created_at=gte.${since.toISOString()}`] : []),
  ];
  const rows = await fetchAll<{ language_code: PageLanguage; created_at: string; card: { public_slug: string } }>(
    env,
    `select=language_code,created_at,card:recipe_cards!inner(public_slug)&${filters.join('&')}&order=created_at.desc,card_id.asc,language_code.asc`,
    'recipe_card_translations',
  );
  return rows && rows.map((row) => ({ url: hubPageUrl(row.card, row.language_code), changed: row.created_at }));
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function sitemapXml(entries: SitemapEntry[]): string {
  const urls = entries.map(({ url, changed }) => {
    const lastmod = changed ? `\n    <lastmod>${escapeXml(changed.slice(0, 10))}</lastmod>` : '';
    return `  <url>\n    <loc>${escapeXml(url)}</loc>${lastmod}\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}

function browsePages(lang: PageLanguage, treats: boolean): SitemapEntry[] {
  const collections = [ALL_RECIPES, ...COLLECTIONS, ...(treats ? [PET_TREATS] : [])];
  const paths = [recipesPath(lang), ...collections.map((collection) => collectionPath(collection, lang))];
  return paths.map((path) => ({ url: `${SITE_URL}${path}` }));
}

/**
 * /sitemap-recipes.xml lists the recipes as they were written and the English collections. The translated recipes and
 * the other collections have a sitemap per language (/sitemap-recipes-he.xml), so Search Console can show how each
 * language is doing. The English one holds the recipes translated into English.
 */
export async function recipeSitemap(env: SupabaseEnv, lang?: PageLanguage): Promise<string | null> {
  if (lang) {
    const [translated, treats] = await Promise.all([
      fetchTranslatedPages(env, { lang }),
      lang !== 'en' && hasEnoughTreats(env, lang),
    ]);
    return translated && sitemapXml([...(lang === 'en' ? [] : browsePages(lang, treats)), ...translated]);
  }
  const [cards, treats] = await Promise.all([fetchIndexableCards(env), hasEnoughTreats(env, 'en')]);
  if (!cards) return null;
  return sitemapXml([
    ...browsePages('en', treats),
    ...cards.map((card) => ({ url: hubPageUrl(card), changed: card.updated_at })),
  ]);
}

/** Tells Bing and the other IndexNow engines about Hub pages that changed since `since`. */
export async function submitChangedRecipes(env: SupabaseEnv, since: Date): Promise<string> {
  const [cards, translated] = await Promise.all([fetchIndexableCards(env, since), fetchTranslatedPages(env, { since })]);
  if (!cards || !translated) throw new Error('IndexNow: could not list Hub cards');
  const urls = [...cards.map((card) => hubPageUrl(card)), ...translated.map(({ url }) => url)];
  if (urls.length === 0) return 'IndexNow: no changed recipes';
  // IndexNow takes up to 10,000 URLs a request.
  for (let i = 0; i < urls.length; i += 10_000) {
    const response = await fetch(INDEXNOW_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(SITE_URL).host,
        key: INDEXNOW_KEY,
        keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
        urlList: urls.slice(i, i + 10_000),
      }),
    });
    // 200 = accepted, 202 = accepted while the key is still being checked.
    if (!response.ok) throw new Error(`IndexNow: ${response.status} ${await response.text()}`);
  }
  return `IndexNow: sent ${urls.length} recipe URL(s)`;
}
