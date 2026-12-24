import { supabase } from './client';
import { sqlNullable } from './dbTypes';
import { hubAvoidIsEmpty, type HubAvoid } from '../hubAvoid';
import { PET_TREATS_SHOWN_FROM } from '../petTreats';
import type { PetKey } from '../petFoods';
import { isHubPlatform } from '../recipeCardKey';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';
import { fetchRecipeCardTitles } from './recipeCardTranslations';
import type { HubPlatform, RecipeCard } from '../../types/recipeCard';

const PAGE_SIZE = 40;

export type HubSort = 'popular' | 'newest' | 'protein';

/** The sorts the Filter panel offers, with the key of each one's name. */
export const HUB_SORT_OPTIONS: { key: HubSort; labelKey: string }[] = [
  { key: 'popular', labelKey: 'hub.sortPopular' },
  { key: 'newest', labelKey: 'hub.sortNewest' },
  { key: 'protein', labelKey: 'library.sort.protein_desc' },
];

export interface FetchHubCardsOptions {
  search?: string;
  platform?: HubPlatform | 'all';
  tags?: string[];
  sort?: HubSort;
  offset?: number;
  limit?: number;
  /** Exact count is only needed for the first page. Later pages use an extra row. */
  includeCount?: boolean;
  /** Kitchen-profile diets; cards that fit more of them come first (PIN-83). */
  diets?: string[];
  /** The cook's avoid list (hubAvoidOf): allergies go last, dislikes lower (PIN-180). */
  avoid?: HubAvoid;
  /**
   * The app language: cards written in another one get `display_title` from their translation into it (PIN-77).
   * Search matches both the card as written and its translated titles, in the database.
   */
  language?: string;
  /** Only cards that take this long or less (PIN-226). */
  maxMinutes?: number;
  /** Only cards checked to fit at least one of these diets (PIN-226). */
  fitsDiets?: string[];
  /** Only cards with at least this many grams of protein in a serving (PIN-166). */
  minProtein?: number;
}

function orNull<T>(list: T[] | undefined): T[] | null {
  return list && list.length > 0 ? list : null;
}

function sanitizeSearch(value: string): string {
  return value.replace(/[%_]/g, '').trim().slice(0, 80);
}

function mapCard(row: RecipeCard): RecipeCard {
  return {
    ...row,
    ingredients: Array.isArray(row.ingredients) ? row.ingredients : [],
    instructions: Array.isArray(row.instructions) ? row.instructions : [],
    tags: Array.isArray(row.tags) ? row.tags : [],
    save_count: typeof row.save_count === 'number' ? row.save_count : 0,
    extract_hit_count: typeof row.extract_hit_count === 'number' ? row.extract_hit_count : 0,
  };
}

export async function fetchHubCards(
  options: FetchHubCardsOptions = {},
): Promise<{ cards: RecipeCard[]; hasMore: boolean; total: number | null }> {
  const limit = options.limit ?? PAGE_SIZE;
  const offset = options.offset ?? 0;
  const search = options.search ? sanitizeSearch(options.search) : '';
  const sort = options.sort ?? 'popular';
  const includeCount = options.includeCount ?? offset === 0;
  const platform =
    options.platform && options.platform !== 'all' && isHubPlatform(options.platform)
      ? options.platform
      : null;
  const tags = options.tags && options.tags.length > 0 ? options.tags : null;

  // Sent only when asked for, so a list without them works on a database that doesn't know them yet.
  const narrowing = {
    ...(options.maxMinutes != null ? { p_max_minutes: options.maxMinutes } : {}),
    ...(options.fitsDiets?.length ? { p_fits_diets: options.fitsDiets } : {}),
    ...(options.minProtein != null ? { p_min_protein: options.minProtein } : {}),
  };
  const narrowed = Object.keys(narrowing).length > 0;

  const shared = {
    p_diets: sqlNullable(orNull(options.diets)),
    p_platform: sqlNullable(platform),
    p_search: sqlNullable(search || null),
    p_tags: sqlNullable(tags),
    p_sort: sort,
    p_offset: offset,
    p_limit: limit + 1,
  };
  const avoid = options.avoid && !hubAvoidIsEmpty(options.avoid) ? options.avoid : null;

  // hub_cards_for_cook does the filtering, the ordering for the cook (diets first, PIN-83; allergies last and
  // dislikes lower, PIN-180) and the paging. It returns one extra row so the page can tell if more exist.
  const rowsQuery = async () => {
    const result = await supabase.rpc('hub_cards_for_cook', {
      ...shared,
      p_allergens: sqlNullable(orNull(avoid?.allergens)),
      p_dislikes: sqlNullable(orNull(avoid?.dislikes)),
      p_allergy_words: sqlNullable(orNull(avoid?.allergyWords)),
      p_dislike_words: sqlNullable(orNull(avoid?.dislikeWords)),
      ...narrowing,
    });
    // A database without it yet (the app can ship before the migration runs): the diet-first list. Not for a filter
    // it can't apply: showing every recipe as "Vegetarian" is worse than an error.
    if (!narrowed && result.error?.code === 'PGRST202') return supabase.rpc('hub_cards', shared);
    return result;
  };

  const [rowsResult, total] = await Promise.all([
    rowsQuery(),
    includeCount ? countHubCards({ platform, search, tags, narrowing }) : Promise.resolve(null),
  ]);
  if (rowsResult.error) throw rowsResult.error;

  const rows = ((rowsResult.data ?? []) as unknown as RecipeCard[]).map(mapCard);
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const cards = options.language ? await withCardTitles(page, options.language) : page;
  return { cards, hasMore, total };
}

/**
 * Cards with their titles in `language` where a translation into it exists, in one query. If that query fails the
 * cards keep their own titles: the list still works.
 */
export async function withCardTitles(cards: RecipeCard[], language: string): Promise<RecipeCard[]> {
  const other = cards.filter((card) => resolveRecipeSourceLanguage(card) !== language);
  if (other.length === 0) return cards;
  const titles = await fetchRecipeCardTitles(
    language,
    other.map((card) => card.id),
  ).catch(() => ({}) as Record<string, string>);
  return cards.map((card) => (titles[card.id] ? { ...card, display_title: titles[card.id] } : card));
}

/**
 * Total cards for the current filters. Diets and the avoid list only change the order, so they don't count here.
 * hub_cards_count searches the translated titles too, like the list; a database without it counts title matches.
 */
async function countHubCards(filters: {
  platform: HubPlatform | null;
  search: string;
  tags: string[] | null;
  narrowing?: { p_max_minutes?: number; p_fits_diets?: string[]; p_min_protein?: number };
}): Promise<number | null> {
  const counted = await supabase.rpc('hub_cards_count', {
    p_platform: sqlNullable(filters.platform),
    p_search: sqlNullable(filters.search || null),
    p_tags: sqlNullable(filters.tags),
    ...filters.narrowing,
  });
  if (!counted.error) return typeof counted.data === 'number' ? counted.data : null;
  if (counted.error.code !== 'PGRST202') throw counted.error;

  let query = supabase.from('recipe_cards').select('id', { count: 'exact', head: true });
  if (filters.platform) query = query.eq('platform', filters.platform);
  if (filters.search) query = query.ilike('title', `%${filters.search}%`);
  if (filters.tags) query = query.overlaps('tags', filters.tags);
  const { count, error } = await query;
  if (error) throw error;
  return typeof count === 'number' ? count : null;
}

export type HubPeek = { count: number; photos: string[] };

/** How many of the most saved recipes to look through for two with a photo of their own. */
const PEEK_WINDOW = 40;

/**
 * What the Hub button on the home page shows (PIN-226): how many recipes there are, and photos of two popular ones. The
 * photos come from the Hub's own list, which leaves treats for pets out in the database (PIN-243), so nothing here names
 * a column that may not be there yet.
 */
export async function fetchHubPeek(): Promise<HubPeek> {
  const [count, popular] = await Promise.all([
    countHubCards({ platform: null, search: '', tags: null }),
    supabase
      .rpc('hub_cards_for_cook', { p_sort: 'popular', p_limit: PEEK_WINDOW })
      // A function's rows can only be sorted by columns that are selected.
      .select('id, image_url, save_count, created_at')
      .not('image_url', 'is', null)
      .eq('image_generated', false)
      .order('save_count', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .limit(2),
  ]);
  if (popular.error) throw popular.error;
  return { count: count ?? 0, photos: (popular.data ?? []).map((row) => row.image_url).filter((url): url is string => Boolean(url)) };
}

/**
 * Treats for dogs and cats (PIN-243), most saved first. `hub_treats` is the only list that returns them; fetchHubCards
 * never does. `pet` left out means both.
 */
export async function fetchPetTreats(
  options: { pet?: PetKey | null; language?: string; offset?: number; limit?: number } = {},
): Promise<{ cards: RecipeCard[]; hasMore: boolean }> {
  const limit = options.limit ?? PAGE_SIZE;
  const { data, error } = await supabase.rpc('hub_treats', {
    p_pet: sqlNullable(options.pet ?? null),
    p_offset: options.offset ?? 0,
    p_limit: limit + 1,
  });
  if (error) throw error;
  const rows = ((data ?? []) as unknown as RecipeCard[]).map(mapCard);
  const page = rows.slice(0, limit);
  return { cards: options.language ? await withCardTitles(page, options.language) : page, hasMore: rows.length > limit };
}

/** Whether there are enough treats for the Hub to show the way to them. False when that can't be found out. */
export async function petTreatsAvailable(): Promise<boolean> {
  return fetchPetTreats({ limit: PET_TREATS_SHOWN_FROM }).then(({ cards }) => cards.length >= PET_TREATS_SHOWN_FROM, () => false);
}

/** Which of these cards are already in the cook's Library: card id → recipe id. */
export async function fetchSavedHubCards(cardIds: string[]): Promise<Record<string, string>> {
  // The function looks at the first 200 it is given.
  const parts = Array.from({ length: Math.ceil(cardIds.length / 200) }, (_, index) => cardIds.slice(index * 200, (index + 1) * 200));
  const answers = await Promise.all(parts.map((part) => supabase.rpc('library_recipes_for_cards', { p_card_ids: part })));
  for (const { error } of answers) if (error) throw error;
  return Object.fromEntries(answers.flatMap(({ data }) => data ?? []).map((row) => [row.card_id, row.recipe_id]));
}

export async function fetchHubTags(platform: HubPlatform | 'all' = 'all'): Promise<string[]> {
  const { data, error } = await supabase.rpc('hub_popular_tags', {
    p_platform: sqlNullable(platform === 'all' ? null : platform),
    p_limit: 12,
  });
  if (error) throw error;
  const rows = (data ?? []) as Array<{ tag?: string } | string>;
  const tags: string[] = [];
  for (const row of rows) {
    const tag = typeof row === 'string' ? row : row.tag;
    if (tag?.trim()) tags.push(tag);
  }
  return tags;
}

export async function fetchLibraryRecipeForCard(cardId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('library_recipe_for_card', { p_card_id: cardId });
  if (error) throw error;
  return typeof data === 'string' && data ? data : null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Loads a card by id, or by its public slug when opened from pinch-app.io/r/<slug> (PIN-124). */
export async function fetchHubCard(idOrSlug: string): Promise<RecipeCard | null> {
  const column = UUID_PATTERN.test(idOrSlug) ? 'id' : 'public_slug';
  const value = column === 'id' ? idOrSlug : idOrSlug.toLowerCase();
  const { data, error } = await supabase.from('recipe_cards').select('*').eq(column, value).maybeSingle();
  if (error) {
    if (error.code === 'PGRST116') return null;
    throw error;
  }
  return data ? mapCard(data as unknown as RecipeCard) : null;
}

export async function claimHubCard(cardId: string): Promise<string> {
  const { data, error } = await supabase.rpc('claim_recipe_card', { p_card_id: cardId });
  if (error) throw error;
  if (typeof data !== 'string' || !data) {
    throw new Error('Could not add this recipe to your library.');
  }
  return data;
}

export async function fetchContributeToHub(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('profiles')
    .select('contribute_to_hub')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.contribute_to_hub !== false;
}

export async function setContributeToHub(userId: string, value: boolean): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ contribute_to_hub: value })
    .eq('id', userId);
  if (error) throw error;
}
