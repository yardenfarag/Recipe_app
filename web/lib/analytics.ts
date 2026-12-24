"use client";

import type {
  AppShareOutcome,
  EventShareKind,
  HeardAboutSource,
  PaywallTrigger,
  ProductEventName,
  RecipeCookedFrom,
  RecipeEntryMode,
  RecipeEntrySource,
  RecipeSaveMode,
  RecipeShareKind,
  RecipeShareOutcome,
  SharedRecipePlace,
} from "@shared/lib/productEvents";
import { insertProductEvent } from "@shared/lib/supabase/productEvents";

import { ACTIVITY_PLATFORM, APP_VERSION } from "@/lib/activity/appInfo";
import { getVisitorId } from "@/lib/activity/visitorId";
import { getSupabase } from "@/lib/supabase";

/**
 * Product events from the web app (`product_events`, ADR 020): the same names and properties as the mobile app's
 * (src/lib/analytics.ts). Every row carries the visitor id, signed in or not, so the admin dashboard can tie an account
 * to what this visitor did before sign-up (a landing-page visit, the "heard about" answer). Events that carry
 * `platform` on mobile carry `web` here; every event also carries `app_version` ("1.0.10-next"), so its
 * rows can be told apart from the old Expo web app's.
 *
 * Fire and forget: never awaited, never throws, nothing in unit tests. Contract for callers: keep these signatures.
 * Never pass anything a person typed, a recipe title or an email.
 */
function capture(name: ProductEventName, properties: Record<string, string>): void {
  if (typeof window === "undefined" || process.env.NODE_ENV === "test") return;
  void send(name, { ...properties, app_version: APP_VERSION });
}

/** The browser's region ("he-IL" → "IL"), used only when the server can't tell the country from the request. */
function browserCountry(): string | null {
  const match = /-([A-Za-z]{2})$/.exec(navigator.language || "");
  return match ? match[1].toUpperCase() : null;
}

async function send(name: ProductEventName, properties: Record<string, string>): Promise<void> {
  try {
    const { data } = await getSupabase().auth.getSession();
    await insertProductEvent({
      userId: data.session?.user.id ?? null,
      installId: getVisitorId(),
      name,
      properties,
      country: browserCountry(),
    });
  } catch (error) {
    console.warn("[analytics] insert failed", error);
  }
}

export function captureRecipeExtracted(properties: {
  source: RecipeEntrySource;
  mode: RecipeEntryMode;
  /** From recipePlatformProperty(): pinterest, instagram, web… */
  recipe_platform: string;
}): void {
  capture("recipe_extracted", properties);
}

export function captureRecipeSaved(properties: { from: RecipeEntryMode; save?: RecipeSaveMode }): void {
  capture("recipe_saved", properties);
}

/** The habit that keeps people coming back: every time a recipe is marked cooked. */
export function captureRecipeCooked(properties: { from: RecipeCookedFrom; again: boolean }): void {
  capture("recipe_cooked", { from: properties.from, again: String(properties.again) });
}

/** A new account saved its first recipes from the Hub picker after onboarding. */
export function captureFirstRecipesPicked(properties: { count: number; diets: number }): void {
  capture("first_recipes_picked", { count: String(properties.count), diets: String(properties.diets) });
}

/**
 * An import refused in the app because there are no credits (importCredits.ts). It never reaches the server, so this is
 * what keeps it in the admin Logs. `recipe_platform`: from recipePlatformProperty().
 */
export function captureImportOutOfCredits(properties: { mode: RecipeEntryMode; recipe_platform: string }): void {
  capture("import_out_of_credits", properties);
}

export function capturePaywallViewed(trigger: PaywallTrigger): void {
  capture("paywall_viewed", { trigger });
}

export function captureOnboardingCompleted(properties: { locale: string }): void {
  capture("onboarding_completed", { ...properties, platform: ACTIVITY_PLATFORM });
}

/** Sent before sign-up too, so guests are counted by their visitor id. */
export function captureHeardAbout(properties: { source: HeardAboutSource }): void {
  capture("heard_about", { ...properties, platform: ACTIVITY_PLATFORM });
}

export function captureAppShared(properties: { outcome: AppShareOutcome }): void {
  capture("app_shared", { ...properties, platform: ACTIVITY_PLATFORM });
}

/** Cooking for guests (PIN-223): someone set up an event. */
export function captureEventCreated(properties: { people: number; dishes: number; needs: number }): void {
  capture("event_created", { people: String(properties.people), dishes: String(properties.dishes), needs: String(properties.needs) });
}

/** Pinch suggested dishes for it. `missing`: how many it had no recipe for. */
export function captureEventMenuMade(properties: { dishes: number; missing: number; again: boolean }): void {
  capture("event_menu_made", { dishes: String(properties.dishes), missing: String(properties.missing), again: String(properties.again) });
}

/** Its ingredients went on the shopping list. */
export function captureEventListMade(properties: { items: number }): void {
  capture("event_list_made", { items: String(properties.items) });
}

export function captureEventShared(properties: { kind: EventShareKind }): void {
  capture("event_shared", properties);
}

/** Someone tapped Share on a recipe, or opened the picture of what they cooked (PIN-219). */
export function captureRecipeShareStarted(kind: RecipeShareKind): void {
  capture("recipe_share_started", { kind });
}

export function captureRecipeShared(properties: { kind: RecipeShareKind; outcome: RecipeShareOutcome }): void {
  capture("recipe_shared", properties);
}

/** A recipe someone shared was opened here, straight from its link. */
export function captureShareLinkOpened(): void {
  capture("share_link_opened", { at: "web" satisfies SharedRecipePlace });
}

export function captureShareSaveTapped(): void {
  capture("share_save_tapped", { at: "web" satisfies SharedRecipePlace });
}

/** The link to a collection left Pinch, as far as the app can tell (PIN-220). */
export function captureCollectionShared(outcome: "shared" | "copied"): void {
  capture("collection_shared", { outcome });
}

/** A collection someone shared was opened here, straight from its link. */
export function captureCollectionLinkOpened(): void {
  capture("collection_link_opened", { at: "web" satisfies SharedRecipePlace });
}

export function captureCollectionSaveTapped(what: "all" | "one"): void {
  capture("collection_save_tapped", { at: "web" satisfies SharedRecipePlace, what });
}
