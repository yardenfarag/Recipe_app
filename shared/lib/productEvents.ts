/**
 * The product events both apps record in `product_events` (ADR 020): their names, and the values their properties
 * take. Each app sends them its own way (src/lib/analytics.ts, web/lib/analytics.ts).
 */
export type ProductEventName =
  | 'recipe_extracted'
  | 'recipe_saved'
  | 'paywall_viewed'
  | 'onboarding_completed'
  | 'app_shared'
  | 'heard_about'
  | 'recipe_cooked'
  | 'first_recipes_picked'
  | 'event_created'
  | 'event_menu_made'
  | 'event_list_made'
  | 'event_shared'
  | 'recipe_share_started'
  | 'recipe_shared'
  | 'share_link_opened'
  | 'share_save_tapped'
  | 'import_out_of_credits'
  | 'collection_shared'
  | 'collection_link_opened'
  | 'collection_save_tapped';

/** Where "cooked" was marked: the button at the end of cook mode, or the one on the recipe. */
export type RecipeCookedFrom = 'cook_mode' | 'recipe';
/** How a Snap's recipe reached the library: saved for the cook as soon as it came in, or with the preview's Save. */
export type RecipeSaveMode = 'auto' | 'manual';

/** How the person started this Snap. `pdf`: Snap from a PDF (PIN-72); a PDF shared into Pinch counts as `share`. `ask`: Ask Pinch (PIN-65). */
export type RecipeEntrySource = 'share' | 'url' | 'camera' | 'library' | 'pdf' | 'ask';
export type RecipeEntryMode = 'extract' | 'invent';

/**
 * `recipe_platform` on `recipe_extracted`: where the recipe came from (`pinterest`, `instagram`, `web`, `photo`…).
 * Not `platform`, which on these events means the person's device (ios, android, web) and the admin dashboard reads it.
 */
export function recipePlatformProperty(platform: string | null | undefined): string {
  return platform?.trim() || 'unknown';
}
/** How an event's menu left the app (PIN-223). `link_full`: the link shows the whole recipes. */
export type EventShareKind = 'picture' | 'link' | 'link_full';
/**
 * How a recipe was shared (PIN-219). `link`: a Pinch link. `photo`: a picture of what they cooked. `source`: the
 * original page, when a Pinch link couldn't be made.
 */
export type RecipeShareKind = 'link' | 'photo' | 'source';
/** What became of it. Phones don't say whether something was sent on Android, so `shared` there can be a closed sheet. */
export type RecipeShareOutcome = 'shared' | 'copied' | 'downloaded';
/**
 * Where a shared recipe was opened or saved. The web page (`page`) counts its own visits and "Make it yours" taps
 * (landing/track.js) and passes `?save=1` on, so the apps don't count the same person again.
 */
export type SharedRecipePlace = 'app' | 'web';
/** Why the credit purchase sheet opened. */
export type PaywallTrigger = 'out_of_credits' | 'settings';
/** What happened after "Share Pinch". */
export type AppShareOutcome = 'shared' | 'copied' | 'dismissed';
/** Answers to "How did you hear about Pinch?" in onboarding, in the order shown. */
export const HEARD_ABOUT_SOURCES = [
  'tiktok_instagram',
  'friend',
  'app_store',
  'google',
  'ai_assistant',
  'other',
] as const;
export type HeardAboutSource = (typeof HEARD_ABOUT_SOURCES)[number];
