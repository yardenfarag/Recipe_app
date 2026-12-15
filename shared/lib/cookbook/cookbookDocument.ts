import type { TFunction } from 'i18next';

import { isRtlAppLanguage, type AppLanguageCode } from '../appLanguages';
import type { MeasurementSystem } from '../convertMeasurement';
import type { UnitSystem } from '../unitSystem';
import { getCalorieDisplay } from '../recipeCalories';
import { getNutritionDisplay, recipeNutritionOf } from '../recipeNutrition';
import type { Platform, Recipe } from '../../types/recipe';
import {
  buildCookbookHtml,
  toCookbookHtmlRecipe,
  type CookbookBook,
  type CookbookByline,
  type CookbookHtmlCopy,
  type CookbookPageSize,
} from './buildCookbookHtml';

/** How each source is named under a recipe's title when it has no link. */
export function cookbookPlatformLabels(t: TFunction): Partial<Record<Platform, string>> {
  return {
    youtube: t('cookbook.platformYoutube'),
    instagram: t('cookbook.platformInstagram'),
    tiktok: t('cookbook.platformTiktok'),
    facebook: t('cookbook.platformFacebook'),
    pinterest: t('cookbook.platformPinterest'),
    web: t('cookbook.platformWeb'),
    photo: t('cookbook.platformPhoto'),
  };
}

/**
 * One serving's calories and macros, as the recipe page shows them (PIN-80): calories alone when there are no
 * macros, nothing without calories.
 */
export function cookbookNutritionLabel(recipe: Recipe, t: TFunction): string {
  const calories = getCalorieDisplay(recipe.calories, recipe.servings, recipe.servings);
  if (!calories) return '';
  const nutrition = getNutritionDisplay(recipeNutritionOf(recipe), recipe.servings, recipe.servings);
  if (!nutrition) return t('cookbook.perServingCalories', { calories: calories.perServing.toLocaleString() });
  return t('cookbook.perServingNutrition', {
    calories: calories.perServing.toLocaleString(),
    protein: nutrition.perServing.protein_g,
    carbs: nutrition.perServing.carbs_g,
    fat: nutrition.perServing.fat_g,
  });
}

/** The words printed in the book, in the app's language. */
export function cookbookCopy(t: TFunction, recipeCount: number): CookbookHtmlCopy {
  return {
    brand: t('cookbook.madeWith'),
    recipeCount: t('cookbook.recipeCount', { count: recipeCount }),
    ingredientsHeading: t('cookbook.ingredients'),
    stepsHeading: t('cookbook.steps'),
  };
}

export const COOKBOOK_NAME_MAX = 60;

/** "From the kitchen of Dana", around the name, or null without one. A phrase, so no language has to inflect a name. */
export function cookbookByline(t: TFunction, cookName: string | null | undefined): CookbookByline | null {
  const name = cookName?.trim().replace(/\s+/g, ' ');
  if (!name) return null;
  // A stand-in for the name shows where it goes in this language.
  const [before = '', after = ''] = t('cookbook.byline', { name: '\u0001' }).split('\u0001');
  return { before, name, after };
}

/**
 * The name to suggest for the cover: what the cook is called in their household, which they chose, else the name on
 * their account. Never an email address, or a name made out of one.
 */
export function suggestCookName(input: { householdName?: string | null; accountName?: unknown }): string {
  for (const value of [input.householdName, input.accountName]) {
    const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    if (name && !name.includes('@')) return Array.from(name).slice(0, COOKBOOK_NAME_MAX).join('').trim();
  }
  return '';
}

/** Whether any of these recipes has a note to print, which is when the apps offer to leave notes out. */
export function hasCookNotes(recipes: Pick<Recipe, 'cook_note'>[]): boolean {
  return recipes.some((recipe) => Boolean(recipe.cook_note?.trim()));
}

export type CookbookDocumentOptions = {
  title: string;
  /** The cook's name for the cover (PIN-240). Empty or absent: the cover has no such line. */
  cookName?: string | null;
  recipes: Recipe[];
  images?: (string | null | undefined)[];
  language: AppLanguageCode;
  measurementSystem: MeasurementSystem;
  /** Metric or US (PIN-53). Default: the language's. */
  units?: UnitSystem;
  pageSize: CookbookPageSize;
  /** False leaves the photos out of the book. */
  includePhotos?: boolean;
  /** False leaves the cook's notes out, for a book that is a gift. The mark on changed recipes stays. */
  includeNotes?: boolean;
  t: TFunction;
};

/**
 * The book's content, in the app's language and the reader's measurements: the cover, then one recipe per page, in
 * the order given. Plain data, so the web app can send it to its server to be made into a PDF there.
 *
 * `images` lines up with `recipes`: a `data:` URI, a URL the page can load, or nothing for the placeholder.
 */
export function buildCookbookBook(options: CookbookDocumentOptions): CookbookBook {
  const { t, language } = options;
  const platformLabels = cookbookPlatformLabels(t);
  const byline = cookbookByline(t, options.cookName);
  const recipes = options.recipes.map((recipe, index) =>
    toCookbookHtmlRecipe(recipe, {
      language,
      measurementSystem: options.measurementSystem,
      units: options.units,
      imageDataUri: options.images?.[index] ?? null,
      servingsLabel: recipe.servings > 0 ? t('cookbook.servings', { count: recipe.servings }) : '',
      nutritionLabel: cookbookNutritionLabel(recipe, t),
      ownVersionLabel: t('cookbook.ownVersion'),
      includeNote: options.includeNotes !== false,
      durationMin: t('recipe.durationMin'),
      durationHr: t('recipe.durationHr'),
      platformLabels,
    }),
  );
  return {
    title: options.title.trim(),
    ...(byline ? { byline } : {}),
    recipes,
    language,
    rtl: isRtlAppLanguage(language),
    pageSize: options.pageSize,
    copy: cookbookCopy(t, recipes.length),
    hideImages: options.includePhotos === false,
  };
}

/**
 * The whole book as one HTML page. Both apps make the same book from the same recipes; only turning it into a PDF
 * differs (the phone's print service, the web app's server).
 */
export function buildCookbookDocument(options: CookbookDocumentOptions): string {
  return buildCookbookHtml(buildCookbookBook(options));
}
