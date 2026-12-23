import type { RecipeAppliance } from '../lib/appliances';
import type { PetKey } from '../lib/petFoods';
import type {
  AiLabel,
  CostEstimate,
  EffortLevel,
  ExtractionSource,
  ExtractionStatus,
  Ingredient,
  Instruction,
  RecipeCheckNote,
  RecipeCourse,
  RecipeNutrition,
  RecipePieces,
} from './recipe';

export type HubPlatform = 'youtube' | 'instagram' | 'tiktok' | 'facebook' | 'web';

export interface RecipeCard {
  id: string;
  canonical_key: string;
  canonical_url: string;
  original_url: string;
  platform: HubPlatform;
  title: string;
  image_url?: string | null;
  /** image_url is a picture Pinch drew, not a photo of the dish. */
  image_generated?: boolean | null;
  source_video_url?: string | null;
  /** The platform that labels the original post as made with AI (PIN-227). null = no label found. */
  ai_label?: AiLabel | null;
  ingredients: Ingredient[];
  instructions: Instruction[];
  servings: number;
  /** How many pieces it makes ("20–25 nuggets"). Read it with `piecesLine`. */
  pieces?: RecipePieces | Record<string, never> | null;
  calories?: number | null;
  /** PIN-80. null or absent = not estimated. */
  nutrition?: RecipeNutrition | null;
  estimated_time_minutes?: number | null;
  cost_estimate?: CostEstimate | null;
  effort_level?: EffortLevel | null;
  extraction_status: ExtractionStatus;
  extraction_source?: ExtractionSource | null;
  tags: string[];
  source_language?: string | null;
  /** ADR 017. null or absent = not analysed. */
  appliances?: RecipeAppliance[] | null;
  save_count: number;
  extract_hit_count: number;
  /** Kitchen-profile diets the card fits as written (PIN-83). null = not checked yet. */
  diets?: string[] | null;
  /** Allergen and one-tap dislike keys the card has as written (PIN-180). null = not checked yet. */
  contains?: string[] | null;
  /** When to serve it to guests (PIN-224). null = not checked yet, [] = checked and no course fits. */
  courses?: RecipeCourse[] | null;
  /** A homemade treat for these pets (PIN-243), never food for people. null or absent = food for people. */
  treat_for?: PetKey[] | null;
  /** What looks wrong in it (PIN-231). null = not checked, [] = nothing to say. */
  check_notes?: RecipeCheckNote[] | null;
  created_at: string;
  updated_at?: string;
  /** Client-only: the title in the app language, from the card's translation into it (PIN-77). */
  display_title?: string;
}
