/**
 * The menu of an event (PIN-223): which recipes to suggest, and what there is to say about a menu. In code, without a
 * model, like the weekly planner (mealPlan/fillWeek.ts).
 *
 * - Something everyone needs (an allergy, unless the host said otherwise) is a rule for every dish. A recipe that
 *   isn't checked for it is left out, and it is never loosened to fill the menu.
 * - Something some guests need doesn't limit the menu, but every course has a dish they can eat.
 * - Kosher is judged on the whole menu: no meat next to dairy.
 * - The dishes go together: nothing nearly the same, not everything in the oven, nothing the kitchen can't make.
 * - The host's own dishes always stay. The menu says when one doesn't fit.
 */
import type { CookEvent, EventDetails, EventNeed } from '../../types/event';
import { EVENT_COURSES } from '../../types/event';
import type { Recipe, RecipeCourse } from '../../types/recipe';
import type { RecipeCard } from '../../types/recipeCard';
import { APPLIANCE_KEYS, isApplianceKey, type ApplianceKey, type RecipeAppliance } from '../appliances';
import { translatedIngredientNames } from '../cachedTranslation';
import { mealFit } from '../mealPlan/mealKinds';
import { checkKitchen } from '../ownedAppliances';
import { foodWords } from '../pantry';
import { recipeDisplayTitle } from '../recipeDisplayTitle';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';
import { amountFor, onlyDishFor, portionsFor, TOO_MANY_BATCHES, usesOven, type DishAmount } from './amounts';
import { fitsNeed, kosherKind, needId, suitedDiets, type Fit, type FoodLabels } from './needs';
import type { KitchenDietKey } from '../kitchenProfile';

/** A recipe the menu can use. `key` is `r:<recipe id>` or `c:<card id>`. */
export type EventCandidate = FoodLabels & {
  key: string;
  source: 'library' | 'hub';
  id: string;
  /** In the app language, when there is a translation. */
  title: string;
  imageUrl: string | null;
  courses: RecipeCourse[] | null;
  appliances: RecipeAppliance[] | null;
  minutes: number | null;
  servings: number;
  tags: string[];
  favorite: boolean;
  saves: number;
  /** Where it came from, to know a Hub recipe the host already has. */
  urls: string[];
};

export const recipeKey = (id: string) => `r:${id}`;
export const cardKey = (id: string) => `c:${id}`;
export function dishKey(dish: { recipeId: string | null; cardId: string | null }): string | null {
  return dish.recipeId ? recipeKey(dish.recipeId) : dish.cardId ? cardKey(dish.cardId) : null;
}

const named = (names: (string | null | undefined)[]) => names.filter((name): name is string => !!name?.trim());

/** `contains`: from event_recipe_allergens, for a recipe still the same as its Hub card. */
export function candidateFromLibrary(recipe: Recipe, language: string, contains: string[] | null): EventCandidate {
  const translated = translatedIngredientNames(recipe, language);
  return {
    key: recipeKey(recipe.id),
    source: 'library',
    id: recipe.id,
    title: recipeDisplayTitle(recipe, language),
    imageUrl: recipe.image_url ?? null,
    diets: recipe.diets ?? null,
    contains,
    names: named([...(recipe.ingredients ?? []).map((row) => row.name), ...(translated ?? [])]),
    namesInAppLanguage: translated != null || resolveRecipeSourceLanguage({ ...recipe, ingredients: recipe.ingredients ?? [], instructions: recipe.instructions ?? [] }) === language,
    courses: recipe.courses ?? null,
    appliances: recipe.appliances ?? null,
    minutes: recipe.estimated_time_minutes ?? null,
    servings: recipe.servings > 0 ? recipe.servings : 1,
    tags: recipe.tags ?? [],
    favorite: !!recipe.is_favorite,
    saves: 0,
    urls: named([recipe.original_url]),
  };
}

export type EventCard = Pick<
  RecipeCard,
  | 'id' | 'title' | 'display_title' | 'image_url' | 'ingredients' | 'tags' | 'courses' | 'diets' | 'contains' | 'appliances'
  | 'estimated_time_minutes' | 'servings' | 'save_count' | 'original_url' | 'canonical_url' | 'source_language'
> & {
  /** Its ingredient names in the app language: none when they are written in it. Null or left out: not known. */
  app_names?: string[] | null;
};

export function candidateFromHub(card: EventCard): EventCandidate {
  return {
    key: cardKey(card.id),
    source: 'hub',
    id: card.id,
    title: card.display_title?.trim() || card.title,
    imageUrl: card.image_url ?? null,
    diets: card.diets ?? null,
    contains: card.contains ?? null,
    names: named([...(card.ingredients ?? []).map((row) => row.name), ...(card.app_names ?? [])]),
    namesInAppLanguage: card.app_names != null,
    courses: card.courses ?? null,
    appliances: card.appliances ?? null,
    minutes: card.estimated_time_minutes ?? null,
    servings: card.servings > 0 ? card.servings : 1,
    tags: card.tags ?? [],
    favorite: false,
    saves: card.save_count ?? 0,
    urls: named([card.original_url, card.canonical_url]),
  };
}

/** The Library and the Hub together, without Hub recipes the host has saved. */
export function allCandidates(library: EventCandidate[], hub: EventCandidate[]): EventCandidate[] {
  const mine = new Set(library.flatMap((candidate) => candidate.urls));
  return [...library, ...hub.filter((candidate) => !candidate.urls.some((url) => mine.has(url)))];
}

// ── Rules ───────────────────────────────────────────────────────────────────

const everyoneNeeds = (needs: EventNeed[]) => needs.filter((need) => need.guests == null);
const someNeeds = (needs: EventNeed[]) => needs.filter((need) => need.guests != null);
/**
 * Whether a dish is something for a guest with a need of their own. One with nuts in it isn't, when nobody at the
 * table can have nuts: a vegan guest can't be told it's their main.
 */
const feeder = (needs: EventNeed[], can: (candidate: EventCandidate, need: EventNeed) => boolean) => (candidate: EventCandidate, need: EventNeed) =>
  can(candidate, need) && !everyoneNeeds(needs).some((other) => fitsNeed(candidate, other) === 'no');
const isKosher = (need: EventNeed) => need.kind === 'diet' && need.key === 'kosher';

/** A kosher menu is either without dairy or without meat. Null: nobody asked for kosher. */
type KosherSide = 'noDairy' | 'noMeat' | null;

function kosherSides(needs: EventNeed[]): KosherSide[] {
  return needs.some(isKosher) ? ['noDairy', 'noMeat'] : [null];
}

function suits(food: FoodLabels, need: EventNeed, side: KosherSide): Fit {
  const fit = fitsNeed(food, need);
  if (fit !== 'yes' || !isKosher(need) || !side) return fit;
  const { meat, dairy } = kosherKind(food);
  return (side === 'noDairy' ? dairy : meat) ? 'no' : 'yes';
}

function kitchenWithout(missing: string[]): { owned: ApplianceKey[]; notOwned: ApplianceKey[] } {
  const notOwned = missing.filter(isApplianceKey);
  return { owned: APPLIANCE_KEYS.filter((key) => !notOwned.includes(key)), notOwned };
}

/** What a recipe needs that isn't there, and that it has no way around. */
export function missingFor(candidate: Pick<EventCandidate, 'appliances'>, missingAppliances: string[]): ApplianceKey[] {
  return missingAppliances.length === 0 ? [] : checkKitchen(candidate.appliances, kitchenWithout(missingAppliances)).missing;
}

/** Words that say nothing about what a dish is. */
const FILLER = new Set(
  ['with', 'and', 'the', 'a', 'in', 'of', 'for', 'on', 'easy', 'best', 'quick', 'simple', 'homemade', 'recipe', 'style', 'vegan', 'vegetarian', 'healthy', 'creamy', 'crispy', 'classic', 'roasted', 'baked', 'grilled', 'fresh', 'ultimate', 'perfect', 'con', 'de', 'y', 'עם', 'с', 'и', 'مع', 'free', 'gluten', 'dairy', 'minute', 'one', 'pan', 'pot'],
);
const PLAIN = new Set(['salt', 'water', 'oil', 'olive oil', 'pepper', 'black pepper', 'sugar', 'flour', 'garlic', 'onion', 'butter', 'egg', 'lemon', 'lemon juice', 'vegetable oil', 'all purpose flour', 'vanilla extract', 'baking powder', 'baking soda']);

type Shape = { words: Set<string>; foods: Set<string>; type: string | null };

function shapeOf(candidate: EventCandidate): Shape {
  return {
    words: new Set(foodWords(candidate.title).filter((word) => !FILLER.has(word) && !/^\d+$/.test(word))),
    foods: new Set(candidate.names.map((name) => foodWords(name).join(' ')).filter((name) => name && !PLAIN.has(name))),
    type: mealFit(candidate.tags).dishType,
  };
}

const shared = <T>(a: Set<T>, b: Set<T>) => [...a].filter((item) => b.has(item)).length;

/** Two dishes nobody would serve together: the same thing under another name. */
function nearlyTheSame(a: Shape, b: Shape): boolean {
  const words = Math.min(a.words.size, b.words.size);
  if (words > 0 && shared(a.words, b.words) / words >= 0.6) return true;
  const foods = Math.min(a.foods.size, b.foods.size);
  return foods >= 4 && shared(a.foods, b.foods) / foods >= 0.6;
}

// ── Picking ─────────────────────────────────────────────────────────────────

/** A number from text, the same every time (FNV-1a), from 0 to 1. */
function chance(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return ((value >>> 0) % 1000) / 1000;
}

export type MenuPick = { course: RecipeCourse; candidate: EventCandidate };

export type PickInput = {
  event: Pick<EventDetails, 'people' | 'needs' | 'missingAppliances'>;
  candidates: EventCandidate[];
  /** Dishes already on the menu. They stay. `candidate` is null when the recipe is gone. */
  kept: { course: RecipeCourse; candidate: EventCandidate | null }[];
  /** The courses to find a dish for, one entry per dish. */
  wanted: RecipeCourse[];
  /** Candidate keys not to suggest again. */
  exclude?: Iterable<string>;
  seed: string;
};

export type PickResult = {
  picked: MenuPick[];
  /** Courses no recipe was left for, one entry per dish. */
  missing: RecipeCourse[];
};

/** Counts for more than everything else about a dish together. */
const COVERS_SOMEONE = 100;

export function pickMenu(input: PickInput): PickResult {
  const { needs, people, missingAppliances } = input.event;
  const exclude = new Set(input.exclude ?? []);
  for (const dish of input.kept) if (dish.candidate) exclude.add(dish.candidate.key);

  const usable = input.candidates.filter(
    (candidate) =>
      !exclude.has(candidate.key) &&
      (candidate.courses ?? []).some((course) => input.wanted.includes(course)) &&
      missingFor(candidate, missingAppliances).length === 0,
  );
  const shapes = new Map<string, Shape>();
  const shape = (candidate: EventCandidate) => {
    const known = shapes.get(candidate.key) ?? shapeOf(candidate);
    shapes.set(candidate.key, known);
    return known;
  };

  let best: (PickResult & { rank: number[] }) | null = null;
  for (const side of kosherSides(needs)) {
    const fits = new Map<string, boolean>();
    const can = (candidate: EventCandidate, need: EventNeed) => {
      const key = `${candidate.key}|${needId(need)}`;
      const known = fits.get(key) ?? suits(candidate, need, side) === 'yes';
      fits.set(key, known);
      return known;
    };
    const feeds = feeder(needs, can);
    const pool = usable.filter((candidate) => everyoneNeeds(needs).every((need) => can(candidate, need)));
    const some = someNeeds(needs);
    const menu: { course: RecipeCourse; candidate: EventCandidate }[] = input.kept.flatMap((dish) =>
      dish.candidate ? [{ course: dish.course, candidate: dish.candidate }] : [],
    );
    const picked: MenuPick[] = [];
    const missing: RecipeCourse[] = [];
    let score = 0;

    // The course with the least to choose from goes first, so the others work around it.
    const choice = (course: RecipeCourse) => pool.filter((candidate) => candidate.courses!.includes(course)).length;
    const order = [...input.wanted].sort((a, b) => choice(a) - choice(b) || EVENT_COURSES.indexOf(a) - EVENT_COURSES.indexOf(b));
    for (const course of order) {
      const inCourse = menu.filter((dish) => dish.course === course);
      const hungry = some.filter((need) => !inCourse.some((dish) => feeds(dish.candidate, need)));
      const dishesInCourse = input.kept.filter((dish) => dish.course === course).length + input.wanted.filter((c) => c === course).length;
      let top: { candidate: EventCandidate; score: number } | null = null;
      for (const candidate of pool) {
        if (!candidate.courses!.includes(course) || menu.some((dish) => nearlyTheSame(shape(candidate), shape(dish.candidate)))) continue;
        if (picked.some((dish) => dish.candidate.key === candidate.key)) continue;
        const value =
          hungry.filter((need) => can(candidate, need)).length * COVERS_SOMEONE +
          taste(candidate, course, menu, shape) -
          (amountFor(candidate, portionsFor({ people, dishesInCourse, onlyDishFor: 0 })).batches - 1) * 2 +
          chance(`${input.seed}|${candidate.key}`) * 4;
        if (!top || value > top.score) top = { candidate, score: value };
      }
      if (!top) {
        missing.push(course);
        continue;
      }
      menu.push({ course, candidate: top.candidate });
      picked.push({ course, candidate: top.candidate });
      score += top.score;
    }
    // A host's meat main settles the side: what goes with it counts before how many dishes there are.
    const against = input.kept.filter((dish) => dish.candidate && everyoneNeeds(needs).some((need) => fitsNeed(dish.candidate!, need) === 'yes' && !can(dish.candidate!, need))).length;
    const rank = [against, missing.length, uncoveredNeeds(needs, menu, feeds).length, -score];
    if (!best || isBefore(rank, best.rank)) best = { picked, missing, rank };
  }
  const byCourse = (a: RecipeCourse, b: RecipeCourse) => EVENT_COURSES.indexOf(a) - EVENT_COURSES.indexOf(b);
  return {
    picked: best!.picked.sort((a, b) => byCourse(a.course, b.course)),
    missing: best!.missing.sort(byCourse),
  };
}

/** Whether the first difference between two lists of numbers is in `a`'s favour (lower). */
function isBefore(a: number[], b: number[]): boolean {
  const index = a.findIndex((value, at) => value !== b[at]);
  return index >= 0 && a[index] < b[index];
}

/** How well a dish goes with the ones already there. */
function taste(
  candidate: EventCandidate,
  course: RecipeCourse,
  menu: { course: RecipeCourse; candidate: EventCandidate }[],
  shape: (candidate: EventCandidate) => Shape,
): number {
  let value = candidate.source === 'library' ? 3 : Math.min(3, Math.log2(1 + candidate.saves) * 0.6);
  if (candidate.favorite) value += 1.5;
  // The menu is shown and shared with its pictures.
  if (candidate.imageUrl) value += 2;
  // The course it was made for, before one it can also pass as.
  if (candidate.courses![0] !== course) value -= 1.5;
  if (candidate.minutes != null && candidate.minutes > 120) value -= 2;
  const mine = shape(candidate);
  for (const dish of menu) {
    const other = shape(dish.candidate);
    value -= shared(mine.words, other.words) * 3;
    if (mine.type && mine.type === other.type) value -= 5;
    value -= Math.min(2, Math.max(0, shared(mine.foods, other.foods) - 2));
  }
  if (course !== 'dessert' && usesOven(candidate)) {
    const inOven = menu.filter((dish) => dish.course !== 'dessert' && usesOven(dish.candidate)).length;
    value -= inOven === 0 ? 0 : inOven === 1 ? 6 : 20;
  }
  return value;
}

function uncoveredNeeds(
  needs: EventNeed[],
  menu: { course: RecipeCourse; candidate: EventCandidate }[],
  feeds: (candidate: EventCandidate, need: EventNeed) => boolean,
): { need: EventNeed; courses: RecipeCourse[] }[] {
  return someNeeds(needs).flatMap((need) => {
    const courses = EVENT_COURSES.filter((course) => {
      const dishes = menu.filter((dish) => dish.course === course);
      return dishes.length > 0 && !dishes.some((dish) => feeds(dish.candidate, need));
    });
    return courses.length > 0 ? [{ need, courses }] : [];
  });
}

// ── The menu as it stands ───────────────────────────────────────────────────

export type MenuDish = {
  id: string;
  course: RecipeCourse;
  title: string;
  /** Null when its recipe is gone, or hasn't been read yet. */
  candidate: EventCandidate | null;
  addedByHost: boolean;
  listedAt: string | null;
  listedTimes: number | null;
  portions: number;
  amount: DishAmount;
  /** Diets to name on the dish. */
  diets: KitchenDietKey[];
  /** What everyone needs that this dish doesn't give them: it has the food, or it isn't checked. */
  problems: { need: EventNeed; fit: 'no' | 'unknown' }[];
  missingAppliances: ApplianceKey[];
  /** So many goes that another dish is the better idea. */
  tooMuch: boolean;
};

export type MenuNote =
  /** Nothing with this allergy or against this diet was found in any dish. */
  | { key: 'everyone'; need: EventNeed }
  /** Those guests have something in every course. */
  | { key: 'covered'; need: EventNeed }
  | { key: 'kosher' }
  /** Dessert can be baked the day before, so the oven is free. */
  | { key: 'bakeAhead' };

export type MenuWarning =
  /** Fewer dishes than asked for: too few recipes fit. */
  | { key: 'short'; course: RecipeCourse; missing: number }
  /** Those guests have nothing in these courses. */
  | { key: 'uncovered'; need: EventNeed; courses: RecipeCourse[] }
  /** Meat and dairy in a kosher menu. */
  | { key: 'meatAndDairy' }
  /** More than two dishes want the oven at dinner time. */
  | { key: 'oven'; dishes: number };

export type MenuView = { courses: { course: RecipeCourse; dishes: MenuDish[] }[]; dishes: MenuDish[]; notes: MenuNote[]; warnings: MenuWarning[] };

/** The menu to show: how much of each dish to make, who it suits, and what is right or wrong with it as a whole. */
export function viewMenu(event: Pick<CookEvent, 'people' | 'needs' | 'courses' | 'missingAppliances' | 'dishes'>, find: (key: string) => EventCandidate | null | undefined): MenuView {
  const rows = [...event.dishes]
    .sort((a, b) => EVENT_COURSES.indexOf(a.course) - EVENT_COURSES.indexOf(b.course) || a.position - b.position)
    .map((dish) => {
      const key = dishKey(dish);
      return { dish, candidate: (key && find(key)) || null };
    });
  const known = rows.flatMap(({ dish, candidate }) => (candidate ? [{ id: dish.id, course: dish.course, candidate }] : []));
  const byId = new Map(known.map((row) => [row.id, row.candidate]));

  // Kosher: the side that leaves the fewest problems is the one the menu is on.
  const everyone = everyoneNeeds(event.needs);
  const judged = kosherSides(event.needs).map((side) => {
    const can = (candidate: EventCandidate, need: EventNeed) => suits(candidate, need, side) === 'yes';
    const clashes = everyone.some(isKosher) ? known.filter((row) => fitsNeed(row.candidate, { kind: 'diet', key: 'kosher', guests: null }) === 'yes' && !can(row.candidate, everyone.find(isKosher)!)).length : 0;
    const feeds = feeder(event.needs, can);
    return { feeds, clashes, uncovered: uncoveredNeeds(event.needs, known, feeds) };
  });
  const { feeds, clashes, uncovered } = judged.sort((a, b) => a.clashes + a.uncovered.length - b.clashes - b.uncovered.length)[0];

  const dishes = rows.map(({ dish, candidate }): MenuDish => {
    const inCourse = rows.filter((row) => row.dish.course === dish.course);
    const portions = portionsFor({
      people: event.people,
      dishesInCourse: inCourse.length,
      onlyDishFor: onlyDishFor(event.needs, dish.id, inCourse.map((row) => row.dish.id), (id, need) => {
        const other = byId.get(id);
        return !!other && feeds(other, need);
      }),
    });
    const amount = candidate ? amountFor(candidate, portions) : { times: 1, batches: 1 };
    return {
      id: dish.id,
      course: dish.course,
      title: candidate?.title ?? dish.title,
      candidate,
      addedByHost: dish.addedByHost,
      listedAt: dish.listedAt,
      listedTimes: dish.listedTimes,
      portions,
      amount,
      diets: candidate ? suitedDiets(candidate, event.needs) : [],
      problems: candidate
        ? everyone.flatMap((need) => {
            const fit = fitsNeed(candidate, need);
            return fit === 'yes' ? [] : [{ need, fit }];
          })
        : [],
      missingAppliances: candidate ? missingFor(candidate, event.missingAppliances) : [],
      tooMuch: amount.batches >= TOO_MANY_BATCHES,
    };
  });

  const warnings: MenuWarning[] = [];
  const notes: MenuNote[] = [];
  for (const course of EVENT_COURSES) {
    const missing = (event.courses[course] ?? 0) - dishes.filter((dish) => dish.course === course).length;
    if (missing > 0) warnings.push({ key: 'short', course, missing });
  }
  for (const gap of uncovered) warnings.push({ key: 'uncovered', ...gap });
  if (clashes > 0) warnings.push({ key: 'meatAndDairy' });
  const atDinner = known.filter((row) => row.course !== 'dessert' && usesOven(row.candidate)).length;
  if (atDinner > 2) warnings.push({ key: 'oven', dishes: atDinner });

  // A dish whose recipe is gone can't be vouched for.
  if (dishes.length > 0 && dishes.every((dish) => dish.candidate)) {
    for (const need of everyone) {
      if (dishes.some((dish) => dish.problems.some((problem) => needId(problem.need) === needId(need)))) continue;
      if (isKosher(need)) {
        if (clashes === 0) notes.push({ key: 'kosher' });
      } else notes.push({ key: 'everyone', need });
    }
    for (const need of someNeeds(event.needs)) {
      if (!uncovered.some((gap) => needId(gap.need) === needId(need))) notes.push({ key: 'covered', need });
    }
    if (atDinner > 0 && known.some((row) => row.course === 'dessert' && usesOven(row.candidate))) notes.push({ key: 'bakeAhead' });
  }

  return {
    courses: EVENT_COURSES.flatMap((course) => {
      const inCourse = dishes.filter((dish) => dish.course === course);
      return inCourse.length > 0 ? [{ course, dishes: inCourse }] : [];
    }),
    dishes,
    notes,
    warnings,
  };
}

/**
 * The menu after the host changed the event: which of its dishes stay, and which courses need one more. A dish Pinch
 * picked goes when it no longer fits; the host's own stay. `missing` is what "Find more dishes" looks for.
 */
export function menuChanges(
  event: Pick<CookEvent, 'needs' | 'courses' | 'missingAppliances' | 'dishes'>,
  find: (key: string) => EventCandidate | null | undefined,
): { drop: string[]; wanted: RecipeCourse[] } {
  const everyone = everyoneNeeds(event.needs);
  const onSide = (side: KosherSide) => {
    const drop: string[] = [];
    const wanted: RecipeCourse[] = [];
    for (const course of EVENT_COURSES) {
      const dishes = event.dishes.filter((dish) => dish.course === course).sort((a, b) => a.position - b.position);
      const keep = dishes.filter((dish) => {
        if (dish.addedByHost) return true;
        const key = dishKey(dish);
        const candidate = key ? find(key) : null;
        return !!candidate && everyone.every((need) => suits(candidate, need, side) === 'yes') && missingFor(candidate, event.missingAppliances).length === 0;
      });
      const target = event.courses[course] ?? 0;
      // Too many now: the last ones Pinch picked go first.
      for (let index = keep.length - 1; index >= 0 && keep.length > target; index -= 1) if (!keep[index].addedByHost) keep.splice(index, 1);
      drop.push(...dishes.filter((dish) => !keep.includes(dish)).map((dish) => dish.id));
      for (let count = keep.length; count < target; count += 1) wanted.push(course);
    }
    return { drop, wanted };
  };
  return kosherSides(event.needs).map(onSide).sort((a, b) => a.drop.length - b.drop.length)[0];
}
