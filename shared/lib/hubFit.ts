/**
 * "Make every recipe mine" on recipes saved from the Hub (PIN-233). The save itself doesn't wait: the recipe is in the
 * Library as posted, and one that doesn't fit this cook (`needsFitting`) is adapted afterwards, here, the way a Snap is.
 * The recipe page shows it at work and then the swaps.
 *
 * It only ever works on a recipe this save made, once, and writes only over one the cook hasn't touched. When it fails,
 * or the app closes meanwhile, the recipe stays as posted and offers "Make it mine". Kept in memory only.
 */
import { cachedTranslationContent } from './cachedTranslation';
import type { KitchenProfile } from './kitchenProfile';
import { needsFitting } from './madeYours';
import { perUser } from './perUser';
import { resolveRecipeSourceLanguage } from './recipeSourceLanguage';
import { withSaveLimit } from './saveLimit';
import { claimHubCard, fetchSavedHubCards } from './supabase/cookingHub';
import { fetchCloudKitchenProfile } from './supabase/kitchen';
import { adaptToKitchen } from './supabase/kitchenAutoApply';
import { fetchRecipeById, saveAdaptedRecipe } from './supabase/recipes';
import { fetchRecipeTranslation } from './supabase/recipeTranslations';
import type { Recipe } from '../types/recipe';

/** How many recipes are adapted at the same time. */
export const HUB_FITS_AT_ONCE = 2;
/**
 * How many a day, so saving from the Hub never uses up the day's remixes: the server counts both together
 * (REMIX_DAILY_LIMIT, 40). Counted while the app is open; the server's own limit holds in any case.
 */
export const HUB_FITS_A_DAY = 20;
/** How long a save waits to learn whether it will have to be adapted. Without an answer it is saved as posted. */
const ASK_LIMIT_MS = 3_000;

/**
 * - `checking`: saved a moment ago, and whether it fits isn't known yet.
 * - `working`: being adapted, or waiting for its turn.
 * - `saving`: adapted, and being saved.
 * - `done`: saved. The page takes it with `take`, once, to show what changed.
 */
export type HubFitStatus = 'checking' | 'working' | 'saving' | 'done';

/** What each app brings. */
export type HubFitApp = {
  /** The language the app is in. */
  language: () => string;
  /** The kitchen profile as the app last read or saved it, or null to have it read. */
  kitchen: (userId: string) => KitchenProfile | null;
  /** An adapted recipe was saved: the app's own copy of the Library takes it. */
  saved: (userId: string, recipe: Recipe) => void;
};

let app: HubFitApp = { language: () => 'en', kitchen: () => null, saved: () => undefined };

export function setHubFitApp(next: HubFitApp): void {
  app = next;
}

/** `shown`: the recipe as the cook reads it, in their language when it has been translated. */
type SavedRecipe = { row: Recipe; shown: Recipe };

type Fit = { status: HubFitStatus; stopped: boolean; landing: Promise<boolean> | null };

function within<T>(ms: number, answer: Promise<T>, otherwise: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(otherwise), ms);
  });
  return Promise.race([answer.catch(() => otherwise), tooLate]).finally(() => clearTimeout(timer));
}

/**
 * The words on screen are the ones to adapt, as "Make it mine" does: in the cook's language when the recipe has a
 * translation into it. They become the recipe's own, so nothing has to be translated again.
 */
async function readSaved(id: string, language: string): Promise<SavedRecipe | null> {
  const row = await fetchRecipeById(id);
  if (!row) return null;
  if (resolveRecipeSourceLanguage(row) === language) return { row, shown: row };
  const translation = cachedTranslationContent(row, language, await fetchRecipeTranslation(id, language).catch(() => null));
  if (!translation) return { row, shown: row };
  const { title, ingredients, instructions } = translation;
  return { row, shown: { ...row, title, ingredients, instructions, source_language: language } };
}

function createHubFits(userId: string, signedIn: () => boolean) {
  const fits = new Map<string, Fit>();
  /** Every recipe started here, so none is adapted twice. */
  const started = new Set<string>();
  const holds = new Map<string, number>();
  const listeners = new Set<() => void>();
  let released: (() => void)[] = [];
  let queue: (() => void)[] = [];
  let running = 0;
  let today = { date: '', count: 0 };

  const changed = () => {
    for (const listener of [...listeners]) listener();
  };
  const show = (fit: Fit, status: HubFitStatus) => {
    fit.status = status;
    changed();
  };
  const end = (id: string) => {
    if (fits.delete(id)) changed();
  };
  const wanted = (fit: Fit) => !fit.stopped && signedIn();

  async function inTurn<T>(task: () => Promise<T>): Promise<T> {
    if (running >= HUB_FITS_AT_ONCE) await new Promise<void>((resolve) => queue.push(resolve));
    else running += 1;
    try {
      return await task();
    } finally {
      // The place goes straight to the next one waiting.
      const next = queue.shift();
      if (next) next();
      else running -= 1;
    }
  }

  const leftToday = () => {
    const date = new Date().toISOString().slice(0, 10);
    if (today.date !== date) today = { date, count: 0 };
    return today.count < HUB_FITS_A_DAY;
  };

  async function letGo(id: string): Promise<void> {
    while (holds.has(id)) await new Promise<void>((resolve) => released.push(resolve));
  }

  async function adapt(fit: Fit, { row, shown }: SavedRecipe, kitchen: KitchenProfile): Promise<void> {
    try {
      const adapted = await inTurn(async () => {
        if (!wanted(fit) || !leftToday()) return null;
        today.count += 1;
        const result = await adaptToKitchen(kitchen, shown);
        if (result.code === 'daily_limit') today.count = HUB_FITS_A_DAY;
        return result.recipe === shown ? null : result.recipe;
      });
      if (!adapted) return;
      await letGo(row.id);
      if (!wanted(fit)) return;
      show(fit, 'saving');
      const saving = withSaveLimit(() => saveAdaptedRecipe(row, adapted));
      // With no answer it may be saved.
      fit.landing = saving.then(Boolean, () => true);
      let saved = await saving;
      if (!saved) return;
      if (holds.has(row.id)) {
        // Something opened over the page while it was saved: wait, and take what that left behind.
        await letGo(row.id);
        saved = await fetchRecipeById(row.id).catch(() => saved);
      }
      if (!saved || !wanted(fit)) return;
      app.saved(userId, saved);
      show(fit, 'done');
    } catch (error) {
      // As posted, then. The save itself went well, so there is nothing to say.
      console.warn('[hub] recipe left as posted', error);
    } finally {
      if (fit.status !== 'done') end(row.id);
    }
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    status: (recipeId: string): HubFitStatus | null => fits.get(recipeId)?.status ?? null,

    /** The page has shown an adapted recipe as news. */
    take(recipeId: string): void {
      if (fits.get(recipeId)?.status === 'done') end(recipeId);
    },

    /**
     * Keeps the recipe as it is while something is open that works on its text (a swap, the editor, cook mode). Call
     * what it returns when that has closed.
     */
    hold(recipeId: string): () => void {
      holds.set(recipeId, (holds.get(recipeId) ?? 0) + 1);
      let holding = true;
      return () => {
        if (!holding) return;
        holding = false;
        const left = (holds.get(recipeId) ?? 1) - 1;
        if (left > 0) {
          holds.set(recipeId, left);
          return;
        }
        holds.delete(recipeId);
        const waiting = released;
        released = [];
        for (const go of waiting) go();
      };
    },

    /** Resolves once an adapted recipe that is being saved right now is saved, so the editor opens on that one. */
    async settled(recipeId: string): Promise<void> {
      await fits.get(recipeId)?.landing;
    },

    /**
     * The cook is changing the recipe's text: theirs is the one to keep. True when the adapted one was saved already,
     * before any page showed it. Their change then goes on top of `asPosted`.
     */
    stop(recipeId: string): Promise<boolean> {
      const fit = fits.get(recipeId);
      if (!fit || fit.status === 'done') return Promise.resolve(false);
      fit.stopped = true;
      end(recipeId);
      return fit.landing ?? Promise.resolve(false);
    },

    /** Starts on recipes just saved, in this order. Resolves, once they are checked, with the ones to be adapted. */
    async start(recipeIds: string[], kitchen: KitchenProfile): Promise<string[]> {
      const fresh = [...new Set(recipeIds)].filter((id) => !started.has(id));
      const starting = fresh.map((id) => {
        started.add(id);
        const fit: Fit = { status: 'checking', stopped: false, landing: null };
        fits.set(id, fit);
        return { id, fit };
      });
      changed();
      const language = app.language();
      const found = await Promise.all(
        starting.map(async ({ id, fit }) => ({ id, fit, saved: await readSaved(id, language).catch(() => null) })),
      );
      const fitting: string[] = [];
      for (const { id, fit, saved } of found) {
        const names = saved && saved.shown !== saved.row ? saved.shown.ingredients.map((ingredient) => ingredient.name) : [];
        if (!saved || !wanted(fit) || saved.row.own_version || !needsFitting(kitchen, saved.row, names)) {
          end(id);
          continue;
        }
        fitting.push(id);
        show(fit, 'working');
        void adapt(fit, saved, kitchen);
      }
      return fitting;
    },
  };
}

export const hubFitsFor = perUser(createHubFits);

/**
 * What a change to the recipe on screen must also write when an adapted one was saved under it (`stop`): nothing of the
 * adapted recipe may stay next to the cook's own words.
 */
export function asPosted(shown: Recipe) {
  return {
    kitchen_adapted_summary: null,
    kitchen_original: null,
    source_language: resolveRecipeSourceLanguage(shown),
    ...(shown.appliances !== undefined ? { appliances: shown.appliances } : {}),
  };
}

/** The kitchen to adapt to and which cards are new to the Library, or null when nothing will be adapted. */
async function askFirst(userId: string, cardIds: string[]): Promise<{ kitchen: KitchenProfile; isNew: (cardId: string) => boolean } | null> {
  const known = app.kitchen(userId);
  if (known && !known.autoApplyOnExtract) return null;
  // Before the save: afterwards, a recipe that was there already can't be told from a new one.
  const [kitchen, there] = await within<[KitchenProfile | null, Record<string, string> | null]>(
    ASK_LIMIT_MS,
    Promise.all([known ?? fetchCloudKitchenProfile(userId), fetchSavedHubCards(cardIds)]),
    [null, null],
  );
  if (!kitchen?.autoApplyOnExtract || !there) return null;
  return { kitchen, isNew: (cardId) => !there[cardId] };
}

export type HubSaveResults = {
  /** In the order of the cards: the recipe's id, or why it couldn't be saved. */
  results: PromiseSettledResult<string>[];
  /** Once they are checked: the recipes being adapted, the first one to be ready first. */
  fitting: Promise<string[]>;
};

/** Saves Hub cards to the Library, and then fits the new ones to the cook if they asked for that. */
export async function saveAllFromHub(userId: string, cardIds: readonly string[]): Promise<HubSaveResults> {
  const ids = [...cardIds];
  const ask = userId ? await askFirst(userId, ids) : null;
  const results = await Promise.allSettled(ids.map((id) => claimHubCard(id)));
  if (!ask) return { results, fitting: Promise.resolve([]) };
  const made = ids.flatMap((cardId, index) => {
    const result = results[index];
    return result.status === 'fulfilled' && ask.isNew(cardId) ? [result.value] : [];
  });
  return { results, fitting: hubFitsFor(userId).start(made, ask.kitchen) };
}

/** Saves one card and gives the recipe's id. */
export async function saveFromHub(userId: string, cardId: string): Promise<string> {
  const { results } = await saveAllFromHub(userId, [cardId]);
  const [result] = results;
  if (result.status === 'rejected') throw result.reason;
  return result.value;
}
