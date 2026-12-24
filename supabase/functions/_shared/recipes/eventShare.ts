/** The menu behind an event's link (PIN-223). Only what the guests may see leaves this module. */
import { HttpError } from '../core/httpError.ts';
import type { Db } from '../core/supabaseAdmin.ts';
import { withGuessesByRow } from './amountGuess.ts';
import { menuNotFound } from './eventShareRequest.ts';
import { publicSnapshot, snapshotFromRecipe } from './recipeShareSnapshot.ts';

const COURSES = ['starter', 'main', 'side', 'dessert'];

interface DishRow {
  course: string;
  position: number;
  title: string;
  recipe_id: string | null;
  card_id: string | null;
}

interface Translation {
  title: string;
  ingredients: unknown;
  instructions: unknown;
  language_code: string;
}

export interface SharedDish {
  course: string;
  title: string;
  image_url?: string;
  /** Only when the host shares the recipes too, and it still exists. */
  recipe?: ReturnType<typeof publicSnapshot>;
}

export interface SharedMenu {
  name: string;
  date: string;
  include_recipes: boolean;
  dishes: SharedDish[];
}

type Row = Record<string, unknown> & { id: string };
type Recipes = { rows: Map<string, Row>; translations: Map<string, Translation[]> };

const unavailable = () => new HttpError(500, 'menu_unavailable', 'Couldn’t load the menu. Try again.');

function check<T>(what: string, result: { data: T | null; error: unknown }): T | null {
  if (result.error) {
    console.error(`event-share ${what} failed:`, result.error);
    throw unavailable();
  }
  return result.data;
}

const FACTS = 'id, title, image_url, original_url, platform, ingredients, instructions, servings, calories, nutrition, estimated_time_minutes, tags, source_language, extraction_status';

async function readRecipes(admin: Db, ownerId: string, ids: string[], full: boolean): Promise<Recipes> {
  if (ids.length === 0) return { rows: new Map(), translations: new Map() };
  const [rows, translations] = await Promise.all([
    // The host's own recipes only: a dish can't be made to show somebody else's.
    admin.from('recipes').select(full ? FACTS : 'id, image_url').eq('user_id', ownerId).in('id', ids),
    full ? admin.from('recipe_translations').select('recipe_id, language_code, title, ingredients, instructions').in('recipe_id', ids) : { data: [], error: null },
  ]);
  return collect(check('recipes', rows), check('recipe translations', translations), 'recipe_id');
}

async function readCards(admin: Db, ids: string[], full: boolean): Promise<Recipes> {
  if (ids.length === 0) return { rows: new Map(), translations: new Map() };
  const [rows, translations] = await Promise.all([
    // A card taken out of the Hub (moderation) isn't shown here either.
    admin.from('recipe_cards').select(full ? FACTS : 'id, image_url').is('hidden_at', null).in('id', ids),
    full ? admin.from('recipe_card_translations').select('card_id, language_code, title, ingredients, instructions').in('card_id', ids) : { data: [], error: null },
  ]);
  return collect(check('cards', rows), check('card translations', translations), 'card_id');
}

function collect(rows: unknown, translations: unknown, idColumn: string): Recipes {
  const byId = new Map<string, Translation[]>();
  for (const row of (translations ?? []) as (Translation & Record<string, string>)[]) {
    byId.set(row[idColumn], [...(byId.get(row[idColumn]) ?? []), row]);
  }
  return { rows: new Map(((rows ?? []) as Row[]).map((row) => [row.id, row])), translations: byId };
}

/**
 * The recipe in the language the host reads it in. A dish keeps the title it had on their screen, so the translation
 * with that title is the one they saw.
 */
function asTheHostSees(row: Row, title: string, translations: Translation[] | undefined): Row {
  const seen = row.title === title ? undefined : translations?.find((one) => one.title === title);
  return seen
    ? { ...row, title: seen.title, ingredients: withGuessesByRow(seen.ingredients, row.ingredients), instructions: seen.instructions, source_language: seen.language_code }
    : row;
}

export async function sharedMenu(admin: Db, token: string): Promise<SharedMenu> {
  // Named columns, never *: `needs` and `people` stay out of reach of this function.
  const share = check(
    'share',
    await admin
      .from('event_shares')
      .select('include_recipes, events!inner(user_id, name, event_date, event_dishes(course, position, title, recipe_id, card_id))')
      .eq('token', token)
      .maybeSingle(),
  ) as { include_recipes: boolean; events: { user_id: string; name: string; event_date: string; event_dishes: DishRow[] } } | null;
  if (!share) throw menuNotFound();

  const { events: event, include_recipes: full } = share;
  const dishes = [...event.event_dishes].sort((a, b) => COURSES.indexOf(a.course) - COURSES.indexOf(b.course) || a.position - b.position);
  const ids = (column: 'recipe_id' | 'card_id') => [...new Set(dishes.flatMap((dish) => dish[column] ?? []))];
  const [recipes, cards] = await Promise.all([
    readRecipes(admin, event.user_id, ids('recipe_id'), full),
    readCards(admin, ids('card_id'), full),
  ]);

  return {
    name: event.name,
    date: event.event_date,
    include_recipes: full,
    dishes: dishes.map((dish): SharedDish => {
      const from = dish.recipe_id ? recipes : cards;
      const id = dish.recipe_id ?? dish.card_id;
      const row = id ? from.rows.get(id) : undefined;
      const shown: SharedDish = { course: dish.course, title: dish.title };
      if (typeof row?.image_url === 'string') shown.image_url = row.image_url;
      if (full && row && id) {
        try {
          shown.recipe = publicSnapshot(snapshotFromRecipe(asTheHostSees(row, dish.title, from.translations.get(id))));
        } catch {
          // A recipe that can't be shown leaves the dish with its name.
        }
      }
      return shown;
    }),
  };
}
