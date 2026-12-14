/**
 * PIN-223: events someone cooks for, their menus and their links. The host's own rows, under RLS. Guests only read a
 * menu through the event-share function, which never returns who the guests are or what they can't eat.
 */
import { FunctionsHttpError } from '@supabase/supabase-js';

import type { CookEvent, EventDetails, EventDish, EventNeed } from '../../types/event';
import { EVENT_COURSES } from '../../types/event';
import type { ExtractedRecipe, Ingredient, RecipeCourse } from '../../types/recipe';
import { isAllergenKey } from '../avoidList';
import type { EventCard } from '../events/menu';
import { cleanNeeds } from '../events/needs';
import { supabase } from './client';
import type { Json } from './dbTypes';
import { SHARE_LINK_ORIGIN } from './recipeShare';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';

type DishRow = {
  id: string;
  course: string;
  position: number;
  title: string;
  recipe_id: string | null;
  card_id: string | null;
  added_by_host: boolean;
  listed_at: string | null;
  listed_times: number | null;
};
type ShareRow = { token: string; include_recipes: boolean };
type EventRow = {
  id: string;
  name: string;
  event_date: string;
  people: number;
  needs: unknown;
  courses: unknown;
  missing_appliances: string[] | null;
  event_dishes: DishRow[] | null;
  /** One per event, which PostgREST gives as an object (or as a list, before it knows it is unique). */
  event_shares: ShareRow | ShareRow[] | null;
};

const DISH_COLUMNS = 'id, course, position, title, recipe_id, card_id, added_by_host, listed_at, listed_times';
const COLUMNS = `id, name, event_date, people, needs, courses, missing_appliances, event_dishes(${DISH_COLUMNS}), event_shares(token, include_recipes)`;

export function cleanCourses(value: unknown): Record<RecipeCourse, number> {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(
    EVENT_COURSES.map((course) => {
      const count = raw[course];
      return [course, typeof count === 'number' && Number.isInteger(count) ? Math.min(6, Math.max(0, count)) : 0];
    }),
  ) as Record<RecipeCourse, number>;
}

function toDish(row: DishRow): EventDish {
  return {
    id: row.id,
    course: row.course as RecipeCourse,
    position: row.position,
    title: row.title,
    recipeId: row.recipe_id,
    cardId: row.card_id,
    addedByHost: row.added_by_host,
    listedAt: row.listed_at,
    listedTimes: row.listed_times,
  };
}

function toEvent(row: EventRow): CookEvent {
  const share = Array.isArray(row.event_shares) ? row.event_shares[0] : row.event_shares;
  return {
    id: row.id,
    name: row.name,
    date: row.event_date,
    people: row.people,
    needs: cleanNeeds(row.needs, row.people),
    courses: cleanCourses(row.courses),
    missingAppliances: row.missing_appliances ?? [],
    dishes: (row.event_dishes ?? []).map(toDish),
    share: share ? { token: share.token, includeRecipes: share.include_recipes } : null,
  };
}

/** Every event, the next one first and past ones after. */
export async function fetchEvents(): Promise<CookEvent[]> {
  const { data, error } = await supabase.from('events').select(COLUMNS).order('event_date');
  if (error) throw error;
  return ((data ?? []) as unknown as EventRow[]).map(toEvent);
}

function detailsRow(details: EventDetails) {
  return {
    name: details.name,
    event_date: details.date,
    people: details.people,
    needs: details.needs as unknown as Json,
    courses: details.courses as unknown as Json,
    missing_appliances: details.missingAppliances,
  };
}

export async function insertEvent(userId: string, id: string, details: EventDetails): Promise<void> {
  const { error } = await supabase.from('events').insert({ id, user_id: userId, ...detailsRow(details) });
  if (error) throw error;
}

export async function updateEvent(id: string, details: EventDetails): Promise<void> {
  const { error } = await supabase.from('events').update(detailsRow(details)).eq('id', id);
  if (error) throw error;
}

/** Deletes the event with its menu, and turns its link off. */
export async function deleteEvent(id: string): Promise<void> {
  const { error } = await supabase.from('events').delete().eq('id', id);
  if (error) throw error;
}

/** Writes dishes, new or changed, and takes others away. The new ones first: a failure never leaves an empty menu. */
export async function saveEventDishes(eventId: string, dishes: EventDish[], removed: string[]): Promise<void> {
  if (dishes.length > 0) {
    const { error } = await supabase.from('event_dishes').upsert(
      dishes.map((dish) => ({
        id: dish.id,
        event_id: eventId,
        course: dish.course,
        position: dish.position,
        title: dish.title.slice(0, 300),
        recipe_id: dish.recipeId,
        card_id: dish.cardId,
        added_by_host: dish.addedByHost,
        listed_at: dish.listedAt,
        listed_times: dish.listedTimes,
      })),
    );
    if (error) throw error;
  }
  if (removed.length > 0) {
    const { error } = await supabase.from('event_dishes').delete().in('id', removed);
    if (error) throw error;
  }
}

/** `times`: for how many times the recipe each dish went on the list. */
export async function markDishesListed(times: Record<string, number>, at: string): Promise<void> {
  const byTimes = new Map<number, string[]>();
  for (const [id, amount] of Object.entries(times)) byTimes.set(amount, [...(byTimes.get(amount) ?? []), id]);
  // Updates, not an upsert: a dish taken out meanwhile stays out.
  const answers = await Promise.all([...byTimes].map(([amount, ids]) => supabase.from('event_dishes').update({ listed_at: at, listed_times: amount }).in('id', ids)));
  for (const { error } of answers) if (error) throw error;
}

// ── What there is to cook ───────────────────────────────────────────────────

const CARD_COLUMNS =
  'id, title, image_url, ingredients, tags, courses, diets, contains, appliances, estimated_time_minutes, servings, save_count, original_url, canonical_url, source_language';
const PER_COURSE = 80;
const PER_NEED = 40;

/** Hub recipes with this course, the most saved first, that the labels say fit these needs. The menu checks again. */
async function fetchCourseCards(course: RecipeCourse, needs: EventNeed[], limit: number, extra: { without?: string; diet?: string } = {}): Promise<EventCard[]> {
  const diets = [...needs.flatMap((need) => (need.kind === 'diet' ? [need.key as string] : [])), ...(extra.diet ? [extra.diet] : [])];
  const allergens = [...needs.flatMap((need) => (need.kind === 'allergy' && isAllergenKey(need.key) ? [need.key as string] : [])), ...(extra.without ? [extra.without] : [])];
  let query = supabase.from('recipe_cards').select(CARD_COLUMNS).contains('courses', [course]);
  if (diets.length > 0) query = query.contains('diets', diets);
  // A card nobody checked has null here, and null overlaps nothing either way: it stays out.
  if (allergens.length > 0) query = query.not('contains', 'ov', `{${allergens.join(',')}}`);
  const { data, error } = await query.order('save_count', { ascending: false }).order('id').limit(limit);
  if (error) throw error;
  return (data ?? []) as unknown as EventCard[];
}

/**
 * Hub recipes to choose an event's menu from. The most saved recipes for each course, and, so a vegan guest isn't left
 * with what happens to be popular, the most saved ones for each need of some guests too.
 */
export async function fetchEventCards(courses: RecipeCourse[], needs: EventNeed[]): Promise<EventCard[]> {
  const everyone = needs.filter((need) => need.guests == null);
  const some = needs.filter((need) => need.guests != null && need.kind !== 'other');
  const kosher = needs.some((need) => need.kind === 'diet' && need.key === 'kosher');
  const lists = await Promise.all(
    [...new Set(courses)].flatMap((course) => [
      fetchCourseCards(course, everyone, PER_COURSE),
      ...some.map((need) => fetchCourseCards(course, [...everyone, { ...need, guests: null }], PER_NEED)),
      // Both sides of a kosher menu: without dairy, and without meat.
      ...(kosher ? [fetchCourseCards(course, everyone, PER_NEED, { without: 'milk' }), fetchCourseCards(course, everyone, PER_NEED, { diet: 'pescatarian' })] : []),
    ]),
  );
  return [...new Map(lists.flat().map((card) => [card.id, card])).values()];
}

/** The Hub recipes on a menu, with their titles in the app language. */
export async function fetchEventCardsById(ids: string[], language: string): Promise<EventCard[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('recipe_cards').select(CARD_COLUMNS).in('id', ids);
  if (error) throw error;
  return inLanguage((data ?? []) as unknown as EventCard[], language);
}

/** Ids go in the address, which has a limit. */
const IDS_AT_ONCE = 100;

/**
 * Hub recipes with their titles and ingredient names in the app language, where there is a translation. Throws when
 * the translations can't be read: without them a typed allergy isn't found, and nobody would know.
 */
export async function inLanguage(cards: EventCard[], language: string): Promise<EventCard[]> {
  // A card's own language is read from its words. The steps aren't fetched here, and it looks at them.
  const isOther = (card: EventCard) => resolveRecipeSourceLanguage({ ...card, ingredients: card.ingredients ?? [], instructions: [] }) !== language;
  const ids = cards.filter(isOther).map((card) => card.id);
  const parts = Array.from({ length: Math.ceil(ids.length / IDS_AT_ONCE) }, (_, index) => ids.slice(index * IDS_AT_ONCE, (index + 1) * IDS_AT_ONCE));
  const answers = await Promise.all(
    parts.map((part) => supabase.from('recipe_card_translations').select('card_id, title, ingredients').eq('language_code', language).in('card_id', part)),
  );
  for (const { error } of answers) if (error) throw error;
  const translations = new Map(answers.flatMap(({ data }) => data ?? []).map((row) => [row.card_id, row]));
  const others = new Set(ids);
  return cards.map((card) => {
    if (!others.has(card.id)) return { ...card, display_title: undefined, app_names: [] };
    const row = translations.get(card.id);
    const names = Array.isArray(row?.ingredients) ? (row.ingredients as unknown as Ingredient[]).flatMap((one) => one?.name?.trim() || []) : [];
    return { ...card, display_title: row?.title?.trim() || undefined, app_names: names.length > 0 ? names : null };
  });
}

/** What the host's own recipes contain, for those still the same as their Hub recipe. The others aren't checked. */
export async function fetchRecipeAllergens(): Promise<Record<string, string[]>> {
  const { data, error } = await supabase.rpc('event_recipe_allergens');
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((row) => [row.recipe_id, row.contains ?? []]));
}

/** A Hub recipe's ingredients in the app language, where it is translated. */
export async function fetchCardIngredients(ids: string[], language: string): Promise<Record<string, Ingredient[]>> {
  if (ids.length === 0) return {};
  const { data, error } = await supabase.from('recipe_card_translations').select('card_id, ingredients').eq('language_code', language).in('card_id', ids);
  // Without translations the list is in the recipe's own words.
  if (error) return {};
  return Object.fromEntries((data ?? []).flatMap((row) => (Array.isArray(row.ingredients) ? [[row.card_id, row.ingredients as unknown as Ingredient[]]] : [])));
}

// ── The link ────────────────────────────────────────────────────────────────

export function eventMenuUrl(token: string): string {
  return `${SHARE_LINK_ORIGIN}/m/${encodeURIComponent(token)}`;
}

/** A menu as its guests get it (the event-share function): never who they are or what they can't eat. */
export type SharedMenu = {
  name: string;
  date: string;
  dishes: { course: RecipeCourse; title: string; image_url?: string; recipe?: ExtractedRecipe }[];
};

/** The menu behind a link. Null when it isn't shared any more; throws when it couldn't be read. */
export async function fetchSharedMenu(token: string): Promise<SharedMenu | null> {
  const { data, error } = await supabase.functions.invoke<{ event?: SharedMenu }>('event-share', { body: { token } });
  if (error instanceof FunctionsHttpError && error.context.status === 404) return null;
  if (error) throw error;
  if (!data?.event) throw new Error('No menu');
  return data.event;
}

/** Turns the link on, or changes what it shows. An event has one link, which stays the same. */
export async function shareEvent(eventId: string, includeRecipes: boolean): Promise<{ token: string; includeRecipes: boolean }> {
  const { data, error } = await supabase
    .from('event_shares')
    .upsert({ event_id: eventId, include_recipes: includeRecipes }, { onConflict: 'event_id' })
    .select('token, include_recipes')
    .single();
  if (error) throw error;
  return { token: data.token, includeRecipes: data.include_recipes };
}
