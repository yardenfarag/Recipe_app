/**
 * The events someone cooks for, as they change on screen, the same in both apps (PIN-223). Changes show at once and
 * are undone if saving fails (optimisticStore.ts, ADR 037). Finding recipes asks the Hub first, so a new menu comes
 * when the recipes are in; a swap afterwards picks from what is already there.
 */
import type { CookEvent, EventDetails, EventDish } from '../../types/event';
import type { Recipe, RecipeCourse } from '../../types/recipe';
import { newId } from '../newId';
import { createOptimisticStore } from '../optimisticStore';
import { isPetTreat } from '../petTreats';
import { mayHaveSaved } from '../saveLimit';
import {
  deleteEvent,
  fetchEventCards,
  fetchEventCardsById,
  fetchEvents,
  fetchRecipeAllergens,
  inLanguage,
  insertEvent,
  markDishesListed,
  saveEventDishes,
  shareEvent,
  updateEvent,
} from '../supabase/events';
import { allCandidates, cardKey, candidateFromHub, candidateFromLibrary, dishKey, menuChanges, pickMenu, recipeKey, type EventCandidate, type EventCard } from './menu';

/** What the host has: their recipes, and the language they read in. `complete: false`: some recipes couldn't be read. */
export type HostKitchen = { recipes: Recipe[]; language: string; complete?: boolean };

/** What was read about recipes, shared by every event. Null allergens: not read yet. */
export type EventRecipes = { cards: Record<string, EventCard>; allergens: Record<string, string[]> | null };

export type EventStore = ReturnType<typeof createEventStore>;

/** Finds the recipe behind each dish: the host's own from their Library, the others from the Hub cards read so far. */
export function candidateFinder({ recipes, language }: HostKitchen, known: EventRecipes): (key: string) => EventCandidate | null {
  const mine = new Map(recipes.map((recipe) => [recipeKey(recipe.id), recipe]));
  const made = new Map<string, EventCandidate | null>();
  return (key) => {
    const before = made.get(key);
    if (before !== undefined) return before;
    const recipe = mine.get(key);
    const card = known.cards[key.slice(2)];
    const candidate = recipe ? candidateFromLibrary(recipe, language, known.allergens?.[recipe.id] ?? null) : key.startsWith('c:') && card ? candidateFromHub(card) : null;
    made.set(key, candidate);
    return candidate;
  };
}

const withDishes = (events: CookEvent[], id: string, change: (dishes: EventDish[]) => EventDish[]) =>
  events.map((event) => (event.id === id ? { ...event, dishes: change(event.dishes) } : event));

export function createEventStore(userId: string) {
  const store = createOptimisticStore<CookEvent[] | null>(null);
  let recipes: EventRecipes = { cards: {}, allergens: null };
  const listeners = new Set<() => void>();
  /** Hub recipes found for an event, until its rules change. */
  const pools = new Map<string, { rules: string; cards: EventCard[] }>();
  /** What was already suggested in a dish's place, so Swap goes on to something new. */
  const shownFor = new Map<string, Set<string>>();
  /** The app language each known Hub recipe was read in. */
  const readIn = new Map<string, string>();
  const isKnown = (cardId: string, language: string) => !!recipes.cards[cardId] && readIn.get(cardId) === language;

  /**
   * Picks for one event wait for each other, so each sees what the one before put on the menu. Only until the change
   * shows: `pick` gives back its save, which is waited for outside.
   */
  const picking = new Map<string, Promise<unknown>>();
  async function inTurn<T>(id: string, pick: () => Promise<{ saving?: Promise<unknown>; result: T }>): Promise<T> {
    const turn = (picking.get(id) ?? Promise.resolve()).then(pick);
    const done = turn.then(
      () => undefined,
      () => undefined,
    );
    picking.set(id, done);
    void done.then(() => {
      if (picking.get(id) === done) picking.delete(id);
    });
    const { saving, result } = await turn;
    await saving;
    return result;
  }

  const know = (next: Partial<EventRecipes>) => {
    recipes = { cards: { ...recipes.cards, ...next.cards }, allergens: next.allergens ?? recipes.allergens };
    for (const listener of [...listeners]) listener();
  };
  const cardsById = (cards: EventCard[], language: string) => {
    for (const card of cards) readIn.set(card.id, language);
    return Object.fromEntries(cards.map((card) => [card.id, card]));
  };

  const refresh = () => store.read(fetchEvents);
  const find = (id: string) => store.get()?.find((event) => event.id === id) ?? null;

  async function change<Saved>(apply: (events: CookEvent[]) => CookEvent[], save: () => Promise<Saved>, lane: string, settle?: (events: CookEvent[], saved: Saved) => CookEvent[]): Promise<Saved> {
    try {
      return await store.change<Saved>({
        apply: (events) => events && apply(events),
        save,
        lane,
        settle: settle && ((events, saved) => events && settle(events, saved)),
      });
    } catch (err) {
      // It may have half happened. Without a connection there is nothing to ask.
      if (mayHaveSaved(err)) void refresh().catch(() => undefined);
      throw err;
    }
  }

  /**
   * Everything the menu can be made from. What the host's own recipes contain is read every time: they may have
   * changed one since, and an old answer could put nuts on the table.
   */
  async function pool(event: CookEvent, kitchen: HostKitchen): Promise<EventCandidate[]> {
    const courses = [...new Set([...(Object.keys(event.courses) as RecipeCourse[]).filter((course) => event.courses[course] > 0), ...event.dishes.map((dish) => dish.course)])];
    const rules = JSON.stringify([event.needs, courses.sort(), kitchen.language]);
    const typed = event.needs.some((need) => need.kind === 'other');
    const ready = pools.get(event.id);
    const [cards] = await Promise.all([
      ready?.rules === rules
        ? ready.cards
        : // A typed allergy is looked for in the words, so those have to be the host's.
          fetchEventCards(courses, event.needs).then((found) => (typed ? inLanguage(found, kitchen.language) : found)),
      fetchRecipeAllergens().then((allergens) => know({ allergens })),
    ]);
    pools.set(event.id, { rules, cards });
    return allCandidates(
      // Never a treat for a pet. Hub treats have no course, so fetchEventCards doesn't find them.
      kitchen.recipes.filter((recipe) => !isPetTreat(recipe)).map((recipe) => candidateFromLibrary(recipe, kitchen.language, recipes.allergens?.[recipe.id] ?? null)),
      cards.map((card) => candidateFromHub(isKnown(card.id, kitchen.language) ? recipes.cards[card.id] : card)),
    );
  }

  /** The picked Hub recipes in the app language, and known to the screens before the dishes show. */
  async function takeCards(event: CookEvent, keys: string[], language: string): Promise<void> {
    const wanted = new Set(keys);
    const cards = (pools.get(event.id)?.cards ?? []).filter((card) => wanted.has(cardKey(card.id)) && !isKnown(card.id, language));
    if (cards.length > 0) know({ cards: cardsById(await inLanguage(cards, language), language) });
  }

  /** Reads the recipes behind an event's dishes that aren't known in this language yet, and what the host's own contain. */
  async function readRecipes(dishes: EventDish[], language: string): Promise<void> {
    const ids = [...new Set(dishes.flatMap((dish) => (dish.cardId && !isKnown(dish.cardId, language) ? [dish.cardId] : [])))];
    const [cards, allergens] = await Promise.all([fetchEventCardsById(ids, language), fetchRecipeAllergens()]);
    know({ cards: cardsById(cards, language), allergens });
  }

  const newDish = (candidate: EventCandidate, course: RecipeCourse, position: number, patch: Partial<EventDish> = {}): EventDish => ({
    id: newId(),
    course,
    position,
    title: (candidate.source === 'hub' && recipes.cards[candidate.id]?.display_title) || candidate.title,
    recipeId: candidate.source === 'library' ? candidate.id : null,
    cardId: candidate.source === 'hub' ? candidate.id : null,
    addedByHost: false,
    listedAt: null,
    listedTimes: null,
    ...patch,
  });
  const endOf = (dishes: EventDish[], course: RecipeCourse) => Math.max(-1, ...dishes.filter((dish) => dish.course === course).map((dish) => dish.position)) + 1;

  return {
    get: store.get,
    subscribe: store.subscribe,
    refresh,
    find,

    recipes: {
      get: () => recipes,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
    },

    readRecipes,

    /** Saves a new event. Its menu comes from `fill`. */
    async create(details: EventDetails): Promise<string> {
      const id = newId();
      const event: CookEvent = { ...details, id, dishes: [], share: null };
      if (!store.get()) await refresh();
      await change((events) => [...events.filter((other) => other.id !== id), event], () => insertEvent(userId, id, details), id);
      return id;
    },

    update(id: string, details: EventDetails): Promise<void> {
      return change((events) => events.map((event) => (event.id === id ? { ...event, ...details } : event)), () => updateEvent(id, details), id);
    },

    remove(id: string): Promise<void> {
      return change((events) => events.filter((event) => event.id !== id), () => deleteEvent(id), id);
    },

    /**
     * Finds recipes for the courses that are short, after taking out dishes that no longer fit the event.
     * `again` starts over: every dish Pinch picked makes way for another.
     */
    fill: (id: string, kitchen: HostKitchen, { again = false }: { again?: boolean } = {}) => inTurn<{ added: number; missing: RecipeCourse[] }>(id, async () => {
      const event = find(id);
      if (!event) return { result: { added: 0, missing: [] } };
      const candidates = await pool(event, kitchen);
      await readRecipes(event.dishes, kitchen.language);
      const known = new Map(candidates.map((candidate) => [candidate.key, candidate]));
      const finder = candidateFinder(kitchen, recipes);
      const lookup = (key: string) => known.get(key) ?? finder(key);

      // A dish whose recipe couldn't be read looks the same as one whose recipe is gone, and would be thrown out.
      if (!again && kitchen.complete === false && event.dishes.some((dish) => !dish.addedByHost && dish.recipeId && !lookup(recipeKey(dish.recipeId)))) {
        throw new Error("The Library couldn't be read");
      }

      const replaced = again ? event.dishes.filter((dish) => !dish.addedByHost) : [];
      const { drop, wanted } = menuChanges({ ...event, dishes: event.dishes.filter((dish) => !replaced.includes(dish)) }, lookup);
      const gone = new Set([...drop, ...replaced.map((dish) => dish.id)]);
      const kept = event.dishes.filter((dish) => !gone.has(dish.id));
      const result = pickMenu({
        event,
        candidates,
        kept: kept.map((dish) => ({ course: dish.course, candidate: lookup(dishKey(dish) ?? '') })),
        wanted,
        exclude: replaced.flatMap((dish) => dishKey(dish) ?? []),
        seed: `${Date.now()}`,
      });
      // Starting over with nothing new to offer would empty the menu: what was there can come back.
      const retry = again && result.missing.length > 0;
      const { picked, missing } = retry
        ? pickMenu({ event, candidates, kept: kept.map((dish) => ({ course: dish.course, candidate: lookup(dishKey(dish) ?? '') })), wanted, seed: `${Date.now()}` })
        : result;
      await takeCards(event, picked.map((dish) => dish.candidate.key), kitchen.language);

      const added: EventDish[] = [];
      for (const { course, candidate } of picked) added.push(newDish(candidate, course, endOf([...kept, ...added], course)));
      const outcome = { added: added.length, missing };
      // Deleted while this was looking.
      if (!find(id)) return { result: { added: 0, missing: [] } };
      if (added.length === 0 && gone.size === 0) return { result: outcome };
      const ids = new Set(added.map((dish) => dish.id));
      return {
        result: outcome,
        saving: change(
          (events) => withDishes(events, id, (dishes) => [...dishes.filter((dish) => !gone.has(dish.id) && !ids.has(dish.id)), ...added]),
          () => saveEventDishes(id, added, [...gone]),
          id,
        ),
      };
    }),

    /** Puts another recipe in a dish's place. False when nothing else fits. */
    swap: (id: string, dishId: string, kitchen: HostKitchen) => inTurn<boolean>(id, async () => {
      const event = find(id);
      const dish = event?.dishes.find((one) => one.id === dishId);
      if (!event || !dish) return { result: false };
      const candidates = await pool(event, kitchen);
      const finder = candidateFinder(kitchen, recipes);
      const shown = shownFor.get(dishId) ?? new Set<string>();
      const current = dishKey(dish);
      if (current) shown.add(current);
      const others = event.dishes.filter((one) => one.id !== dishId).map((one) => ({ course: one.course, candidate: finder(dishKey(one) ?? '') }));
      const look = (exclude: Iterable<string>) => pickMenu({ event, candidates, kept: others, wanted: [dish.course], exclude, seed: `${Date.now()}` }).picked[0]?.candidate;
      let next = look(shown);
      if (!next && shown.size > 1) {
        // Seen them all: around again, but not the one that's there.
        shown.clear();
        if (current) shown.add(current);
        next = look(shown);
      }
      if (!next) return { result: false };
      shown.add(next.key);
      shownFor.set(dishId, shown);
      await takeCards(event, [next.key], kitchen.language);
      // Taken out while this was looking: saving it would bring it back.
      if (!find(id)?.dishes.some((one) => one.id === dishId)) return { result: true };
      const swapped = newDish(next, dish.course, dish.position, { id: dishId });
      const saving = change((events) => withDishes(events, id, (dishes) => dishes.map((one) => (one.id === dishId ? swapped : one))), () => saveEventDishes(id, [swapped], []), id);
      return { result: true, saving };
    }),

    /** Adds one of the host's own recipes to a course. */
    async add(id: string, course: RecipeCourse, recipe: Recipe, language: string): Promise<void> {
      const event = find(id);
      if (!event) return;
      const dish = newDish(candidateFromLibrary(recipe, language, null), course, endOf(event.dishes, course), { addedByHost: true });
      await change((events) => withDishes(events, id, (dishes) => [...dishes.filter((one) => one.id !== dish.id), dish]), () => saveEventDishes(id, [dish], []), id);
    },

    /**
     * Takes a dish out. The event then asks for one fewer in that course, so the menu doesn't call itself short.
     */
    async removeDish(id: string, dishId: string): Promise<void> {
      const event = find(id);
      const dish = event?.dishes.find((one) => one.id === dishId);
      if (!event || !dish) return;
      const left = event.dishes.filter((one) => one.course === dish.course && one.id !== dishId).length;
      const courses = { ...event.courses, [dish.course]: Math.min(event.courses[dish.course] ?? 0, left) };
      const details: EventDetails = { name: event.name, date: event.date, people: event.people, needs: event.needs, courses, missingAppliances: event.missingAppliances };
      await change(
        (events) => withDishes(events, id, (dishes) => dishes.filter((one) => one.id !== dishId)).map((one) => (one.id === id ? { ...one, courses } : one)),
        async () => {
          await saveEventDishes(id, [], [dishId]);
          await updateEvent(id, details);
        },
        id,
      );
    },

    /** Remembers that these dishes' ingredients are on the shopping list, each for so many times its recipe. */
    markListed(id: string, times: Record<string, number>): Promise<void> {
      const at = new Date().toISOString();
      return change((events) => withDishes(events, id, (dishes) => dishes.map((dish) => (times[dish.id] ? { ...dish, listedAt: at, listedTimes: times[dish.id] } : dish))), () => markDishesListed(times, at), id);
    },

    /** Turns the link on, or changes what it shows. Gives back its token. */
    async share(id: string, includeRecipes: boolean): Promise<string> {
      const saved = await change(
        (events) => events.map((event) => (event.id === id && event.share ? { ...event, share: { ...event.share, includeRecipes } } : event)),
        () => shareEvent(id, includeRecipes),
        `${id}:share`,
        (events, share) => events.map((event) => (event.id === id ? { ...event, share } : event)),
      );
      return saved.token;
    },
  };
}
