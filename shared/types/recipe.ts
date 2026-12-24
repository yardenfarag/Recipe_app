import type { RecipeAppliance } from '../lib/appliances';
import type { PetKey } from '../lib/petFoods';

export type EffortLevel = 'Easy' | 'Medium' | 'Hard';
/** When you would serve a recipe to guests (PIN-224). Matches the recipes_courses_known CHECK. */
export type RecipeCourse = 'starter' | 'main' | 'side' | 'dessert';
export type CostEstimate = '$' | '$$' | '$$$';
export type Platform =
  | 'youtube'
  | 'instagram'
  | 'tiktok'
  | 'facebook'
  | 'pinterest'
  | 'web'
  | 'photo'
  | 'unknown';
/** A platform that labels posts made with AI, and lets Pinch read the label (PIN-227). */
export type AiLabel = 'youtube' | 'instagram' | 'tiktok';
export type ExtractionStatus = 'full' | 'partial';
/** Which content-ladder rung yielded the recipe (ADR 004). 'manual' = a written recipe (ADR 018). */
export type ExtractionSource =
  | 'description'
  | 'comments'
  | 'captions'
  | 'video'
  | 'web'
  | 'photo'
  | 'invented'
  | 'manual';

/**
 * AI-derived fields a user can set by hand (ADR 018). A locked field is never recalculated
 * until the user resets it. Matches the recipes_locked_fields_known CHECK.
 */
export const LOCKABLE_FIELDS = [
  'calories',
  'estimated_time_minutes',
  'effort_level',
  'cost_estimate',
  'tags',
  'appliances',
] as const;
export type LockedField = (typeof LOCKABLE_FIELDS)[number];

/**
 * What a save can fill in the background (ADR 018): every lockable field, the metric/spoons
 * amounts of changed ingredient rows, and `image`, a drawn picture for a recipe saved without a
 * photo. Matches the recipes_recalc_pending_known CHECK (the server's PENDING_FIELDS).
 */
export const RECALC_FIELDS = [...LOCKABLE_FIELDS, 'ingredient_amounts', 'image'] as const;
export type RecalcField = (typeof RECALC_FIELDS)[number];

/**
 * Protein, carbs and fat in grams for ALL servings, like `calories` (PIN-80). Pinch's estimate,
 * stored only next to Pinch's calorie estimate. Read it through recipeNutritionOf().
 */
/** A web page an Ask Pinch recipe was written from: its site name and link. */
export type AskSource = { site: string; url: string };

export interface RecipeNutrition {
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** One measured amount, used for grams/spoons toggle values. */
export interface IngredientAmount {
  quantity: number;
  unit: string;
}

export interface Ingredient {
  /** The heading it is listed under ("For the sauce"). Missing in a recipe with one plain list. */
  part?: string;
  name: string;
  quantity: number;
  unit: string;
  /** Weight (g/kg) for solids or volume (ml/liter) for liquids — set at extraction. */
  metric?: IngredientAmount;
  /** Cups / tablespoons / teaspoons (or a count) — set at extraction. */
  spoons?: IngredientAmount;
  /**
   * Pinch's guess when the source gave no amount (ADR 047). `quantity` stays 0, so what the source said is never
   * mixed up with a guess. Units are canonical English, as in metric and spoons. Shown with "≈".
   */
  guess?: AmountGuess;
}

export interface AmountGuess {
  metric: IngredientAmount;
  spoons: IngredientAmount;
}

/** Something in the recipe that looks wrong (PIN-231), as the server's check stores it. Read it with `recipeNotesIn`. */
export interface RecipeCheckNote {
  /** What it is about: missing_heat, missing_steps, amount… (CHECK_KINDS on the server). */
  kind: string;
  /** In the recipe's language. */
  message: string;
  /** By app language. */
  translations?: Record<string, string>;
}

export interface Instruction {
  step: number;
  text: string;
  /** Seconds into the source video where this step begins (video extraction). */
  timestamp_seconds?: number;
}

/** A count of pieces, with their name in each app language. `min` equals `max` unless the source gives a range. */
export interface RecipePieces {
  min: number;
  max: number;
  names: Record<string, string>;
}

/** Cached translation of recipe text fields (not servings/calories). */
export interface RecipeTranslationContent {
  title: string;
  ingredients: Ingredient[];
  instructions: Instruction[];
  /** The translator that made it (PIN-53); missing on translations saved before then. */
  translation_version?: number | null;
}

/** Mirrors the `recipes` table (supabase/migrations/0001_init.sql + later). */
export interface Recipe {
  id: string;
  user_id?: string; // absent for guest (local-only) recipes — ADR 002
  title: string;
  original_url?: string;
  platform?: Platform;
  image_url?: string;
  /** image_url is a picture Pinch drew, not a photo of the dish: the apps mark it "AI image". */
  image_generated?: boolean;
  /**
   * Optional playable video for cook-along when `platform` is `web`
   * (e.g. a YouTube embed found on the recipe page).
   */
  source_video_url?: string;
  /**
   * The platform that labels the original post as made with AI (PIN-227). null or absent = no label found, which
   * doesn't mean the post is real: never show that as "not AI".
   */
  ai_label?: AiLabel | null;
  ingredients: Ingredient[];
  instructions: Instruction[];
  servings: number;
  /** How many pieces it makes ("20–25 nuggets"). {} = it doesn't say; null or absent = not looked. Read it with `piecesLine`. */
  pieces?: RecipePieces | Record<string, never> | null;
  calories?: number;
  /** PIN-80. null or absent = not estimated, or calories set by hand. */
  nutrition?: RecipeNutrition | null;
  estimated_time_minutes?: number;
  cost_estimate?: CostEstimate;
  effort_level?: EffortLevel;
  extraction_status: ExtractionStatus;
  extraction_source?: ExtractionSource;
  /** Gemini reasoning for the calorie estimate — stored for QA, not shown in MVP UI. */
  calories_reasoning?: string;
  /** Gemini reasoning for the time estimate — stored for QA, not shown in MVP UI. */
  time_reasoning?: string;
  /** Kitchen-profile diets it fits as written (PIN-77). null or absent = not checked yet. */
  diets?: string[] | null;
  /** When to serve it to guests (PIN-224). null or absent = not checked yet, [] = checked and no course fits. */
  courses?: RecipeCourse[] | null;
  /** A homemade treat for these pets (PIN-243), never food for people. null or absent = food for people. */
  treat_for?: PetKey[] | null;
  /**
   * The web pages an Ask Pinch recipe was written from (PIN-65), at most 3. [] = an Ask recipe written without web
   * sources; null or absent = not an Ask recipe. Read it with `askSources` (shared/lib/askPinch.ts).
   */
  inspired_by?: AskSource[] | null;
  /** What looks wrong in it (PIN-231). null or absent = not checked, or changed since; [] = nothing to say, or dismissed. */
  check_notes?: RecipeCheckNote[] | null;
  /** Short lowercase labels (cuisine, meal, dish type, etc.) for browsing / trends. */
  tags?: string[];
  missing_fields?: string[];
  migrated_from_guest?: boolean;
  /** Quick-access pin in the library Favorites section. */
  is_favorite?: boolean;
  /** Last time the user marked this recipe as cooked. */
  last_cooked_at?: string;
  /** How many times it was marked cooked (PIN-193). Kept by the database; read it with `cookCountOf`. */
  cook_count?: number;
  /** The cook's latest photo of the dish (PIN-193), only ever shown to them. */
  cook_photo_url?: string | null;
  /** The cook's photo is shown in place of `image_url`. Read both with `recipeCover`. */
  cook_photo_is_cover?: boolean;
  /** Optional one-line note from the last cook. */
  cook_note?: string;
  created_at?: string;
  /** Language of canonical title/ingredients/instructions (ADR 012). */
  source_language?: string;
  /**
   * Guest / client cache of translations keyed by language code.
   * Cloud recipes use `recipe_translations`; this field is hydrated for list titles.
   */
  translations?: Record<string, RecipeTranslationContent>;
  /** Client-only: preferred-language title for library rows. */
  display_title?: string;
  /** Adapted, remixed or edited since it was saved. Kept by the database; read it with `isOwnVersion`. */
  own_version?: boolean;
  /** Kitchen auto-apply summary. Survives save so the whisper stays on the recipe. */
  kitchen_adapted_summary?: string;
  /** Content before kitchen auto-apply, used to revert. */
  kitchen_original?: {
    title: string;
    servings: number;
    ingredients: Ingredient[];
    instructions: Instruction[];
    calories?: number;
    /** Absent in snapshots saved before PIN-80. */
    nutrition?: RecipeNutrition | null;
    /** Absent in snapshots saved before PIN-26. */
    appliances?: RecipeAppliance[] | null;
    /**
     * The language this text is in, saved back to `source_language` on revert. Absent in snapshots saved before
     * PIN-188: read it with keptOriginalLanguage().
     */
    language?: string;
    /** The cook's note this version was made from (PIN-237). While it is still the recipe's note, the recipe already does it. */
    from_note?: string;
  };
  /**
   * Kitchen appliances (ADR 017). null or absent = not analysed (show nothing); [] = none needed.
   * Read it through recipeAppliancesOf() so it is always cleaned against the steps.
   */
  appliances?: RecipeAppliance[] | null;
  /** AI-derived fields the user set by hand (ADR 018). Absent on guest and older rows = none. */
  locked_fields?: LockedField[];
  /**
   * Fields a save is recalculating in the background (ADR 018). Each is removed as its new
   * value is written; one left here after a failure is retried the next time the recipe opens.
   */
  recalc_pending?: RecalcField[];
  /** When the current recalculation started. With recalc_pending, tells "Updating…" from stale. */
  recalc_started_at?: string | null;
}

/** Recipe as returned by the Edge Function (no id/user_id yet — not saved). */
export type ExtractedRecipe = Omit<Recipe, 'id' | 'user_id' | 'created_at'>;
