import * as Localization from 'expo-localization';

import { getInstallId } from '@/lib/installId';
import { supabase } from '@/lib/supabase/client';

import type {
  AppShareOutcome,
  EventShareKind,
  HeardAboutSource,
  ProductEventName,
  PaywallTrigger,
  RecipeCookedFrom,
  RecipeEntryMode,
  RecipeEntrySource,
  RecipeSaveMode,
  RecipeShareKind,
  RecipeShareOutcome,
  SharedRecipePlace,
} from '@shared/lib/productEvents';

export {
  HEARD_ABOUT_SOURCES,
  type AppShareOutcome,
  type HeardAboutSource,
  type PaywallTrigger,
  type RecipeCookedFrom,
  type RecipeEntryMode,
  type RecipeEntrySource,
} from '@shared/lib/productEvents';

// web_intro_viewed / web_intro_clicked come from the static landing page (landing/index.html).

function capture(name: ProductEventName, properties: Record<string, string>): void {
  void insertProductEvent(name, properties);
}

/** Device region, used only when the request has no network country. */
function deviceCountry(): string | null {
  try {
    const code = Localization.getLocales()[0]?.regionCode?.trim().toUpperCase() ?? '';
    return /^[A-Z]{2}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

async function insertProductEvent(
  name: ProductEventName,
  properties: Record<string, string>,
): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id ?? null;
    // Sent when signed in too: it ties the account to this install's events from
    // before sign-up ("heard about" answer, website visit) for the admin dashboard.
    const installId = await getInstallId();
    const { error } = await supabase.from('product_events').insert({
      user_id: userId,
      guest_install_id: installId,
      name,
      properties,
      country: deviceCountry(),
    });
    if (error) console.warn('[analytics] insert failed', error.message);
  } catch (error) {
    console.warn('[analytics] insert failed', error);
  }
}

export function captureRecipeExtracted(properties: {
  source: RecipeEntrySource;
  mode: RecipeEntryMode;
  /** From recipePlatformProperty(): pinterest, instagram, web… */
  recipe_platform: string;
}): void {
  capture('recipe_extracted', properties);
}

export function captureRecipeSaved(properties: { from: RecipeEntryMode; save?: RecipeSaveMode }): void {
  capture('recipe_saved', properties);
}

/** The habit that keeps people coming back: every time a recipe is marked cooked. */
export function captureRecipeCooked(properties: { from: RecipeCookedFrom; again: boolean }): void {
  capture('recipe_cooked', { from: properties.from, again: String(properties.again) });
}

/** A new account saved its first recipes from the Hub picker after onboarding. */
export function captureFirstRecipesPicked(properties: { count: number; diets: number }): void {
  capture('first_recipes_picked', { count: String(properties.count), diets: String(properties.diets) });
}

/**
 * An import refused in the app because there are no credits (importCredits.ts). It never reaches the server, so this is
 * what keeps it in the admin Logs. `recipe_platform`: from recipePlatformProperty().
 */
export function captureImportOutOfCredits(properties: { mode: RecipeEntryMode; recipe_platform: string }): void {
  capture('import_out_of_credits', properties);
}

export function capturePaywallViewed(trigger: PaywallTrigger): void {
  capture('paywall_viewed', { trigger });
}

export function captureOnboardingCompleted(properties: {
  locale: string;
  platform: string;
}): void {
  capture('onboarding_completed', properties);
}

/** Sent before sign-up too, so guests are counted by install id. */
export function captureHeardAbout(properties: { source: HeardAboutSource; platform: string }): void {
  capture('heard_about', properties);
}

export function captureAppShared(properties: {
  outcome: AppShareOutcome;
  platform: string;
}): void {
  capture('app_shared', properties);
}

/** Cooking for guests (PIN-223): someone set up an event. */
export function captureEventCreated(properties: { people: number; dishes: number; needs: number }): void {
  capture('event_created', { people: String(properties.people), dishes: String(properties.dishes), needs: String(properties.needs) });
}

/** Pinch suggested dishes for it. `missing`: how many it had no recipe for. */
export function captureEventMenuMade(properties: { dishes: number; missing: number; again: boolean }): void {
  capture('event_menu_made', { dishes: String(properties.dishes), missing: String(properties.missing), again: String(properties.again) });
}

/** Its ingredients went on the shopping list. */
export function captureEventListMade(properties: { items: number }): void {
  capture('event_list_made', { items: String(properties.items) });
}

export function captureEventShared(properties: { kind: EventShareKind }): void {
  capture('event_shared', properties);
}

/** Someone tapped Share on a recipe, or opened the picture of what they cooked (PIN-219). */
export function captureRecipeShareStarted(kind: RecipeShareKind): void {
  capture('recipe_share_started', { kind });
}

export function captureRecipeShared(properties: { kind: RecipeShareKind; outcome: RecipeShareOutcome }): void {
  capture('recipe_shared', properties);
}

/** A recipe someone shared was opened here, straight from its link. */
export function captureShareLinkOpened(): void {
  capture('share_link_opened', { at: 'app' satisfies SharedRecipePlace });
}

export function captureShareSaveTapped(): void {
  capture('share_save_tapped', { at: 'app' satisfies SharedRecipePlace });
}

/** The link to a collection left Pinch, as far as the app can tell (PIN-220). */
export function captureCollectionShared(outcome: 'shared' | 'copied'): void {
  capture('collection_shared', { outcome });
}

/** A collection someone shared was opened here, straight from its link. */
export function captureCollectionLinkOpened(): void {
  capture('collection_link_opened', { at: 'app' satisfies SharedRecipePlace });
}

export function captureCollectionSaveTapped(what: 'all' | 'one'): void {
  capture('collection_save_tapped', { at: 'app' satisfies SharedRecipePlace, what });
}
