// Server-rendered HTML for https://pinch-app.io/s/<token> (PIN-9, redesigned in PIN-110) and the
// public Hub recipe pages at https://pinch-app.io/r/<public_slug> (PIN-124).
// Pure functions only — no Cloudflare APIs — so vitest can cover them.
// Looks like the web app's recipe page (Night Market, PIN-160): the default theme pack's colours in light and dark,
// tiles with a hairline border, Space Grotesk headings and Inter text. The pages stay here, not in the Next.js app
// (ADR 031).

import { DEFAULT_THEME_PACK, ThemePacks, type ThemePackColors } from '../../../shared/constants/themes';

import { formatRecipeDuration } from '../../../shared/lib/formatRecipeDuration';
import { localizeCulinaryUnit, resolveCulinaryLanguage } from '../../../shared/lib/culinaryUnits';
import { guessedAmount, withSourceAmounts } from '../../../shared/lib/ingredientAmounts';
import { inPhrase } from '../../../shared/lib/ingredientSwaps';
import { cleanPets } from '../../../shared/lib/pets';
import type { PetKey } from '../../../shared/lib/petFoods';
import { isPetTreat, needsXylitolCheck } from '../../../shared/lib/petTreats';
import type { Ingredient } from '../../../shared/types/recipe';
import { cleanShareName } from '../../../shared/lib/shareName';
import { alsoUsedIn, alsoUsedInLabel, ingredientHeadings, repeatAmount, repeatsInPlainList } from '../../../shared/lib/ingredientParts';
import { collectionPath, collectionsFor, PET_TREATS, textOf } from './collections';
import { asPageLanguage, fill, isRtl, LANGUAGE_NAMES, type PageLanguage, type PageStrings, stringsFor } from './strings';
import { homePath, originalLanguage, originalPath, type PageVersion, recipesPath, recipeVersions, translatedPath } from './versions';

export const SITE_URL = 'https://pinch-app.io';
export const APP_STORE_ID = '6796310453';
export const APP_STORE_URL = `https://apps.apple.com/us/app/pinch-recipe-library/id${APP_STORE_ID}`;
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.pinch.myapp';
const ANDROID_PACKAGE = 'com.pinch.myapp';
export const FALLBACK_IMAGE = `${SITE_URL}/og-image.jpg`;

/** Fields of the `recipe-share` "get" response that the page uses. */
export interface SharedRecipe {
  title: string;
  original_url?: string;
  platform?: string;
  image_url?: string;
  ingredients?: unknown;
  instructions?: unknown;
  servings?: number;
  estimated_time_minutes?: number;
  /** Total kcal for all servings. */
  calories?: number | null;
  /** PIN-80: grams for all servings. */
  nutrition?: { protein_g?: unknown; carbs_g?: unknown; fat_g?: unknown } | null;
  tags?: string[];
  source_language?: string;
  /** A treat for these pets (PIN-243). Nothing on food for people. */
  treat_for?: PetKey[] | null;
}

interface IngredientLike {
  name?: unknown;
  quantity?: unknown;
  unit?: unknown;
}

interface InstructionLike {
  step?: unknown;
  text?: unknown;
}

/** `version` in the `recipe-share` "get" response: the sender's own version of the recipe (PIN-238, ADR 042). */
export interface SharedVersion {
  swaps?: unknown;
  name?: unknown;
}

const PLATFORM_NAMES: Record<string, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  facebook: 'Facebook',
  pinterest: 'Pinterest',
  youtube: 'YouTube',
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** JSON for a <script> block: escaping `<` means recipe text can't close the tag. */
function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const FRACTIONS: [number, string][] = [
  [0.125, '⅛'],
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.5, '½'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
];

/** 1.5 → "1½", 0.333 → "⅓", 2.4 → "2.4". */
export function formatQuantity(quantity: number): string {
  const whole = Math.floor(quantity);
  const part = quantity - whole;
  if (part < 0.02) return String(whole);
  const fraction = FRACTIONS.find(([value]) => Math.abs(part - value) < 0.02);
  if (fraction) return whole ? `${whole}${fraction[1]}` : fraction[1];
  return String(Math.round(quantity * 100) / 100);
}

interface IngredientParts {
  /** "1½ cups", or empty when the recipe gives no amount. */
  amount: string;
  /** "flour", or "salt (to taste)". */
  name: string;
  /** The source gave no amount, so this one is Pinch's guess (ADR 047). */
  guessed?: boolean;
}

/**
 * A row of the list: the ingredient, the heading over it and the later parts that use it too. Without headings, an
 * ingredient listed twice shows once: its first row has the other amounts in `more`, and those rows are `listedAbove`.
 */
export interface IngredientRow extends IngredientParts {
  heading: string | null;
  alsoIn: string[];
  more: string[];
  listedAbove: boolean;
}

function ingredientParts(raw: unknown): IngredientParts | null {
  if (!raw || typeof raw !== 'object') return null;
  const { name, quantity, unit } = raw as IngredientLike;
  if (typeof name !== 'string' || !name.trim()) return null;
  const unitText = typeof unit === 'string' ? unit.trim() : '';
  if (!(typeof quantity === 'number' && quantity > 0)) {
    // "to taste", "a pinch": no amount, so the note reads after the name.
    return { amount: '', name: unitText ? `${name.trim()} (${unitText})` : name.trim() };
  }
  return { amount: [formatQuantity(quantity), unitText].filter(Boolean).join(' '), name: name.trim() };
}

export function formatIngredient(raw: unknown): string | null {
  const parts = ingredientParts(raw);
  return parts ? [parts.amount, parts.name].filter(Boolean).join(' ') : null;
}

/** An ingredient without an amount, with Pinch's guess in it: "≈ 180 ml", "milk". Null when there is none to show. */
function guessedParts(raw: unknown, recipe: SharedRecipe): IngredientParts | null {
  const row = raw as Ingredient;
  const guess = guessedAmount({ ...row, unit: typeof row.unit === 'string' ? row.unit : '' });
  if (!guess) return null;
  const { quantity, unit } = guess.metric;
  const language = resolveCulinaryLanguage(recipe.source_language);
  const unitText = localizeCulinaryUnit(unit, language, quantity);
  return { amount: [`≈ ${formatQuantity(quantity)}`, unitText].filter(Boolean).join(' '), name: row.name.trim(), guessed: true };
}

/** `guesses` shows Pinch's guesses; the page's data for search engines keeps to what the source said. */
export function ingredientList(recipe: SharedRecipe, guesses = true): IngredientRow[] {
  if (!Array.isArray(recipe.ingredients)) return [];
  const rows = recipe.ingredients.flatMap((raw) => {
    const stated = ingredientParts(raw);
    if (!stated) return [];
    const parts = (guesses ? guessedParts(raw, recipe) : null) ?? stated;
    const { name, unit, part } = raw as { name: string; unit?: unknown; part?: unknown };
    // Under another row the name isn't repeated, so "to taste" stands alone.
    const amount = parts.amount || (typeof unit === 'string' ? unit.trim() : '');
    return [{ parts, amount, name, part: typeof part === 'string' ? part : undefined }];
  });
  const headings = ingredientHeadings(rows);
  const alsoIn = alsoUsedIn(rows);
  const repeats = repeatsInPlainList(rows);
  return rows.map(({ parts }, index) => ({
    ...parts,
    heading: headings[index],
    alsoIn: alsoIn[index],
    more: rows.flatMap((row, at) => {
      const { repeatOf, note } = repeats[at];
      const text = [repeatAmount(row.amount, note), note].filter(Boolean).join(' ');
      return repeatOf === index && text ? [text] : [];
    }),
    listedAbove: repeats[index].repeatOf !== null,
  }));
}

function ingredientLines(recipe: SharedRecipe): string[] {
  return ingredientList(recipe, false).map((parts) => [parts.amount, parts.name].filter(Boolean).join(' '));
}

/**
 * One ingredient row, as on the web app: tick box, amount with its unit, name. The amount is isolated: one with words
 * ("1½ כפות") reads in their direction, and a bare "1½" stays "1½" inside a Hebrew or Arabic line. The first row of
 * each part has its heading above it.
 */
export function ingredientHtml(parts: IngredientRow, s: PageStrings): string {
  if (parts.listedAbove) return '';
  const heading = parts.heading ? `<li class="part" dir="auto">${escapeHtml(parts.heading)}</li>` : '';
  const label = alsoUsedInLabel((key, { part }) => fill(key === 'recipe.alsoForPart' ? s.alsoForPart : s.alsoInPart, { part }), parts.alsoIn);
  const name = `<span class="name" dir="auto">${escapeHtml(parts.name)}</span>`;
  const amount = parts.amount ? `<bdi dir="${/\p{L}/u.test(parts.amount) ? 'auto' : 'ltr'}">${escapeHtml(parts.amount)}</bdi>` : '';
  const under = [
    ...(label ? [`<span class="also">${escapeHtml(label)}</span>`] : []),
    ...parts.more.map((more) => `<span class="more" dir="auto">${escapeHtml(more)}</span>`),
  ].join('');
  return `${heading}<li><label><input type="checkbox" /><span class="amount">${amount}</span>${
    under ? `<span class="cell">${name}${under}</span>` : name
  }</label></li>`;
}

/** Under a list with guessed amounts: what "≈" means. */
export function guessNote(rows: IngredientRow[], s: PageStrings): string {
  return rows.some((row) => row.guessed) ? `<p class="guessed">${escapeHtml(s.amountsGuessed)}</p>` : '';
}

export function instructionSteps(recipe: SharedRecipe): string[] {
  if (!Array.isArray(recipe.instructions)) return [];
  return (recipe.instructions as InstructionLike[])
    .filter((step) => step && typeof step.text === 'string' && step.text.trim())
    .sort((a, b) => (Number(a.step) || 0) - (Number(b.step) || 0))
    .map((step) => (step.text as string).trim());
}

export function httpsUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function minutes(recipe: Pick<SharedRecipe, 'estimated_time_minutes'>): number | undefined {
  const value = recipe.estimated_time_minutes;
  return typeof value === 'number' && value > 0 ? Math.round(value) : undefined;
}

function servings(recipe: SharedRecipe): number | undefined {
  const value = recipe.servings;
  return typeof value === 'number' && value >= 1 ? Math.round(value) : undefined;
}

function platformName(recipe: SharedRecipe): string | undefined {
  return recipe.platform ? PLATFORM_NAMES[recipe.platform] : undefined;
}

/**
 * Calories in one serving, or nothing without calories. The same per-serving fix as the app's recipeCalories (a
 * "total" that is really one cookie of 48). None on a treat for a pet: a person's serving says nothing about a dog's.
 */
function caloriesPerServing(recipe: SharedRecipe): number | undefined {
  if (isPetTreat(recipe)) return undefined;
  const total = recipe.calories;
  if (typeof total !== 'number' || !Number.isFinite(total) || total <= 0) return undefined;
  const serves = servings(recipe) ?? 1;
  const looksPerServing = total / serves < 20 && total >= 40 && total <= 900 && serves >= 4;
  return Math.max(1, Math.round(looksPerServing ? total : total / serves));
}

/** Facts in the page language: "40 min", "Serves 4", "7 ingredients". */
function facts(recipe: SharedRecipe, s: PageStrings): string[] {
  const list: string[] = [];
  const time = minutes(recipe);
  if (time) list.push(formatRecipeDuration(time, s));
  const serves = servings(recipe);
  if (serves) list.push(fill(s.serves, { n: serves }));
  const count = ingredientLines(recipe).length;
  if (count) list.push(fill(s.ingredientCount, { n: count }));
  return list;
}

/** The facts as small tiles, value over label, like the web app's recipe header: "40 min / Total time". */
export function factTiles(recipe: SharedRecipe, s: PageStrings): string {
  const tiles: [string, string][] = [];
  const time = minutes(recipe);
  if (time) tiles.push([formatRecipeDuration(time, s), s.factTime]);
  const serves = servings(recipe);
  if (serves) tiles.push([String(serves), s.factServings]);
  const count = ingredientList(recipe).filter((row) => !row.listedAbove).length;
  if (count) tiles.push([String(count), s.ingredients]);
  const calories = caloriesPerServing(recipe);
  if (calories) tiles.push([`~${calories}`, s.factCalories]);
  if (!tiles.length) return '';
  return `<ul class="facts">${tiles.map(([value, label]) => `<li><b>${value.startsWith('~') ? `<bdi dir="ltr">${escapeHtml(value)}</bdi>` : escapeHtml(value)}</b><span>${escapeHtml(label)}</span></li>`).join('')}</ul>`;
}

export function shareDescription(recipe: SharedRecipe, lang: PageLanguage = 'en'): string {
  const s = stringsFor(lang);
  const platform = platformName(recipe);
  const lead = platform ? fill(s.leadSaved, { platform }) : s.leadShared;
  const list = facts(recipe, s);
  return list.length ? `${lead} · ${list.join(' · ')}.` : `${lead}.`;
}

const gramsOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 2500 ? value : null;

/**
 * schema.org NutritionInformation for one serving (PIN-80), the numbers the app shows: calories alone when there are
 * no macros, nothing without calories.
 */
export function nutritionJsonLd(recipe: SharedRecipe): Record<string, string> | undefined {
  const perServing = caloriesPerServing(recipe);
  if (!perServing) return undefined;
  const serves = servings(recipe) ?? 1;
  const data: Record<string, string> = {
    '@type': 'NutritionInformation',
    servingSize: '1 serving',
    calories: `${perServing} calories`,
  };
  const protein = gramsOf(recipe.nutrition?.protein_g);
  const carbs = gramsOf(recipe.nutrition?.carbs_g);
  const fat = gramsOf(recipe.nutrition?.fat_g);
  if (protein !== null && carbs !== null && fat !== null) {
    data.proteinContent = `${Math.round(protein / serves)} g`;
    data.carbohydrateContent = `${Math.round(carbs / serves)} g`;
    data.fatContent = `${Math.round(fat / serves)} g`;
  }
  return data;
}

export function recipeJsonLd(
  recipe: SharedRecipe,
  pageUrl: string,
  options: { description?: string; datePublished?: string } = {},
): Record<string, unknown> {
  const time = minutes(recipe);
  const serves = servings(recipe);
  const source = httpsUrl(recipe.original_url);
  const steps = instructionSteps(recipe);
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: recipe.title,
    url: pageUrl,
    image: [httpsUrl(recipe.image_url) ?? FALLBACK_IMAGE],
    description: options.description ?? shareDescription(recipe),
    recipeIngredient: ingredientLines(recipe),
    recipeInstructions: steps.map((text) => ({ '@type': 'HowToStep', text })),
  };
  if (time) data.totalTime = `PT${time}M`;
  if (serves) data.recipeYield = `${serves} servings`;
  const nutrition = nutritionJsonLd(recipe);
  if (nutrition) data.nutrition = nutrition;
  if (recipe.tags?.length) data.keywords = recipe.tags.join(', ');
  if (source) data.isBasedOn = source;
  if (options.datePublished) data.datePublished = options.datePublished;
  return data;
}

const LOGO_PATH =
  'M12,3A9,9 0 0,0 3,12A9,9 0 0,0 12,21A9,9 0 0,0 21,12C21,11.5 20.96,11 20.87,10.5C20.6,10 20,10 20,10H18V9C18,8 17,8 17,8H15V7C15,6 14,6 14,6H13V4C13,3 12,3 12,3M9.5,6A1.5,1.5 0 0,1 11,7.5A1.5,1.5 0 0,1 9.5,9A1.5,1.5 0 0,1 8,7.5A1.5,1.5 0 0,1 9.5,6M6.5,10A1.5,1.5 0 0,1 8,11.5A1.5,1.5 0 0,1 6.5,13A1.5,1.5 0 0,1 5,11.5A1.5,1.5 0 0,1 6.5,10M11.5,11A1.5,1.5 0 0,1 13,12.5A1.5,1.5 0 0,1 11.5,14A1.5,1.5 0 0,1 10,12.5A1.5,1.5 0 0,1 11.5,11M16.5,13A1.5,1.5 0 0,1 18,14.5A1.5,1.5 0 0,1 16.5,16H16.5A1.5,1.5 0 0,1 15,14.5H15A1.5,1.5 0 0,1 16.5,13M11,16A1.5,1.5 0 0,1 12.5,17.5A1.5,1.5 0 0,1 11,19A1.5,1.5 0 0,1 9.5,17.5A1.5,1.5 0 0,1 11,16Z';
const APPLE_PATH =
  'M16.37 12.6c-.02-2.3 1.88-3.4 1.97-3.46-1.07-1.57-2.74-1.78-3.33-1.8-1.42-.15-2.77.83-3.49.83-.72 0-1.83-.81-3.01-.79-1.55.02-2.98.9-3.78 2.29-1.61 2.8-.41 6.94 1.16 9.2.77 1.11 1.68 2.36 2.88 2.31 1.16-.05 1.59-.75 2.99-.75 1.4 0 1.79.75 3.01.72 1.24-.02 2.03-1.13 2.79-2.25.88-1.29 1.24-2.53 1.26-2.6-.03-.01-2.42-.93-2.45-3.7zM14.08 5.85c.64-.77 1.07-1.85.95-2.92-.92.04-2.03.61-2.69 1.38-.59.68-1.11 1.77-.97 2.82 1.03.08 2.07-.52 2.71-1.28z';
const PLAY_PATH =
  'M3 20.5v-17c0-.59.34-1.11.84-1.35L13.69 12l-9.85 9.85c-.5-.25-.84-.76-.84-1.35zm13.81-5.38L6.05 21.34l8.49-8.49 2.27 2.27zm3.35-4.31c.34.27.59.69.59 1.19s-.22.9-.57 1.18l-2.29 1.32-2.5-2.5 2.5-2.5 2.27 1.31zM6.05 2.66l10.76 6.22-2.27 2.27-8.49-8.49z';

/** The default theme pack, which the web app also opens in. These pages have no theme picker. */
const PACK = ThemePacks[DEFAULT_THEME_PACK];

/** Theme pack colour → the CSS variable these pages use (named like the web app's Tailwind tokens). */
const COLOR_VARIABLES: [keyof ThemePackColors, string][] = [
  ['background', '--bg'],
  ['surface', '--surface'],
  ['backgroundElement', '--element'],
  ['text', '--text'],
  ['textSecondary', '--muted'],
  ['border', '--border'],
  ['primary', '--primary'],
  ['primarySoft', '--primary-soft'],
  ['onPrimary', '--on-primary'],
  ['primaryText', '--primary-text'],
];

function colorVariables(colors: ThemePackColors): string {
  return COLOR_VARIABLES.map(([key, variable]) => `${variable}:${colors[key] as string}`).join(';');
}

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const CYRILLIC = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const HEBREW = 'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F';

/**
 * The web app's faces, served by the site from /fonts (landing/fonts, SIL OFL): Inter for text and Space Grotesk for
 * headings, and in Hebrew Heebo and Rubik. The Hebrew two hold Hebrew letters only and come first in the stacks, or a
 * system font with Hebrew in it would win. Arabic uses the system's fonts, as in the web app; Space Grotesk has no
 * Cyrillic, so Russian headings fall to Inter. Each file loads only when the page has a letter in its range.
 */
const FONT_FACES = (
  [
    ['Inter', 'inter-latin', LATIN],
    ['Inter', 'inter-latin-ext', LATIN_EXT],
    ['Inter', 'inter-cyrillic', CYRILLIC],
    ['Space Grotesk', 'space-grotesk-latin', LATIN],
    ['Space Grotesk', 'space-grotesk-latin-ext', LATIN_EXT],
    ['Heebo', 'heebo-hebrew', HEBREW],
    ['Rubik', 'rubik-hebrew', HEBREW],
  ] as const
)
  .map(
    ([family, file, range]) =>
      `@font-face{font-family:"${family}";font-style:normal;font-weight:300 700;font-display:swap;src:url(/fonts/${file}-wght-normal.woff2) format("woff2");unicode-range:${range}}`,
  )
  .join('\n');

// Sizes, corners and spacing follow web/components/ui (Tile, Button) and web/components/recipe (RecipeHeader,
// IngredientsPanel, StepsPanel). Breakpoints are the web app's: 768 (md), 1024 (lg), 1280 (xl). Store and app buttons
// switch at 860, as before, so tablets keep "Open in Pinch".
const STYLES = `
${FONT_FACES}
:root{${colorVariables(PACK.light)};color-scheme:light;--sans:Heebo,Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","Noto Sans Hebrew","Noto Sans Arabic",Arial,sans-serif;--display:Rubik,"Space Grotesk",var(--sans)}
@media (prefers-color-scheme:dark){:root:not([data-scheme=light]){${colorVariables(PACK.dark)};color-scheme:dark}}
:root[data-scheme=dark]{${colorVariables(PACK.dark)};color-scheme:dark}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent}
body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:16px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
h1,h2{font-family:var(--display);font-weight:700;letter-spacing:-.015em}
[dir=rtl] h1,[dir=rtl] h2{letter-spacing:normal}
a{color:inherit}
::selection{background:var(--primary-soft);color:var(--text)}
:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.wrap{max-width:1200px;margin:0 auto;padding:0 16px}
header.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-block:16px}
.brand{display:inline-flex;align-items:center;gap:8px;font:700 22px/1 var(--display);letter-spacing:-.02em;text-decoration:none}
.brand svg{width:28px;height:28px;fill:var(--primary)}
.top-actions{display:flex;align-items:center;gap:8px}
.scheme,.langs summary{display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;border-radius:12px;background:none;color:var(--text);cursor:pointer}
.scheme[hidden]{display:none}
.scheme:hover,.langs summary:hover,.langs[open] summary{background:var(--element)}
.scheme svg,.langs svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.scheme .sun,.scheme[aria-pressed=true] .moon{display:none}
.scheme[aria-pressed=true] .sun{display:block}
.top-link{display:none;align-items:center;height:44px;padding:0 12px;border-radius:12px;font-size:15px;font-weight:600;text-decoration:none}
.top-link:hover{background:var(--element)}
.langs{position:relative}
.langs summary{list-style:none}
.langs summary::-webkit-details-marker{display:none}
.langs ul{position:absolute;inset-inline-end:0;top:50px;z-index:6;min-width:168px;margin:0;padding:6px;border:1px solid var(--border);border-radius:16px;background:var(--surface);list-style:none}
.langs li a{display:flex;align-items:center;min-height:44px;padding:0 12px;border-radius:10px;font-size:15px;text-decoration:none}
.langs li a:hover{background:var(--element)}
.langs li a[aria-current]{background:var(--primary-soft);color:var(--primary-text);font-weight:600}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;height:56px;padding:0 24px;border:1px solid transparent;border-radius:16px;font-size:17px;font-weight:600;line-height:1.2;text-align:center;text-decoration:none;transition:filter .15s,background-color .15s}
.btn-sm{height:40px;padding:0 16px;border-radius:12px;font-size:14px}
.btn-primary{background:var(--primary);color:var(--on-primary);font-family:var(--display);font-weight:700}
.btn-primary:hover{filter:brightness(1.05)}
.btn-outline{border-color:var(--border);background:var(--surface);color:var(--text)}
.btn-outline:hover{background:var(--element)}
.btn-store{min-width:210px;background:var(--text);color:var(--bg)}
.btn-store svg{width:22px;height:22px;fill:currentColor}
.tile{border:1px solid var(--border);border-radius:28px;background:var(--surface)}
.hero{display:flex;flex-direction:column;gap:16px}
.photo{position:relative;margin:0;min-height:260px;border-radius:28px;overflow:hidden;background:var(--element)}
.photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.details{display:flex;flex-direction:column;gap:14px;min-width:0;padding:20px}
.eyebrow{display:inline-flex;width:fit-content;max-width:100%;margin:0;padding:6px 10px;border-radius:8px;background:var(--primary-soft);color:var(--primary-text);font:700 11px/1.1 var(--display);letter-spacing:.08em;text-transform:uppercase}
[dir=rtl] .eyebrow{letter-spacing:normal}
h1{margin:0;font-size:28px;line-height:.95;letter-spacing:-.035em;text-wrap:balance;overflow-wrap:anywhere}
.t-s h1{font-size:40px}
.t-m h1{font-size:32px}
[dir=rtl] h1{line-height:1.15;letter-spacing:normal}
.facts{display:grid;grid-template-columns:repeat(4,minmax(min-content,1fr));gap:6px;list-style:none;margin:0;padding:0}
.facts li{display:flex;flex-direction:column;gap:2px;min-width:0;padding:10px 8px;border-radius:14px;background:var(--element)}
.facts b{font:700 17px/1.2 var(--display);text-wrap:balance;overflow-wrap:anywhere}
.facts span{color:var(--muted);font-size:11px;font-weight:600;line-height:1.35}
.actions{display:flex;flex-wrap:wrap;gap:10px}
.details .actions{display:none;margin-top:auto;padding-top:4px}
.details .actions .btn{flex:1 1 12rem}
.source{margin:0;font-size:14px}
.source a{color:var(--primary-text);font-weight:600;text-decoration:none;text-underline-offset:4px}
.source a:hover{text-decoration:underline}
.version,.treat{padding:14px 16px;border-radius:16px;background:var(--element);overflow-wrap:anywhere}
.version h2,.treat h2{margin:0;font-size:18px;line-height:1.25}
.version p,.treat p{margin:4px 0 0;color:var(--muted);font-size:14px}
.version ul{margin:6px 0 0;padding-inline-start:20px;font-size:15px}
.content{display:grid;align-items:start;gap:16px;margin-top:20px}
h2{margin:0;font-size:22px;line-height:1.2}
.ingredients{display:flex;flex-direction:column;gap:12px;min-width:0;padding:20px}
.ingredients ul{display:grid;grid-template-columns:auto fit-content(9rem) minmax(0,1fr);column-gap:12px;list-style:none;margin:0;padding:0}
.ingredients li{grid-column:1/-1;display:grid;grid-template-columns:subgrid;border-bottom:1px solid var(--border)}
.ingredients li:last-child{border-bottom:0}
.ingredients li.part{display:block;padding:20px 0 8px;font:700 16px/1.3 var(--display)}
.ingredients li.part:first-child{padding-top:0}
.ingredients .cell{min-width:0}
.ingredients .also{display:block;width:fit-content;margin-top:4px;padding:2px 8px;border-radius:999px;background:var(--element);color:var(--muted);font-size:12px;font-weight:600}
.ingredients .more{display:block;margin-top:4px;color:var(--muted);font-size:14px}
.ingredients label{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center;min-height:46px;padding:8px 0;cursor:pointer}
.ingredients input{width:20px;height:20px;margin:0;accent-color:var(--primary);cursor:pointer}
.ingredients .amount{color:var(--primary-text);font-size:15px;font-weight:700;font-variant-numeric:tabular-nums}
.ingredients .name{font-size:15px;overflow-wrap:anywhere}
.ingredients input:checked~.amount{opacity:.6}
.ingredients input:checked~.name,.ingredients input:checked~.cell .name{color:var(--muted);text-decoration:line-through}
.steps{min-width:0}
.steps ol{display:flex;flex-direction:column;gap:12px;list-style:none;margin:12px 0 0;padding:0;counter-reset:step}
.steps li{counter-increment:step;display:flex;align-items:flex-start;gap:14px;padding:16px;border:1px solid var(--border);border-radius:24px;background:var(--surface)}
.steps li::before{content:counter(step);flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--element);font:700 18px/1 var(--display);font-variant-numeric:tabular-nums}
.steps li span{flex:1;min-width:0;max-width:65ch;padding-top:7px;text-wrap:pretty}
.guessed{margin:12px 0 0;color:var(--muted);font-size:14px}
.steps .credit{margin:12px 0 0;color:var(--muted);font-size:14px}
.steps .credit a{color:var(--primary-text);font-weight:600;text-underline-offset:4px}
.more,.group{margin-top:40px}
main>h1{margin-top:12px}
.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;list-style:none;margin:16px 0 0;padding:0}
.card{display:flex;flex-direction:column;gap:6px;height:100%;padding:0 0 14px;overflow:hidden;border-radius:20px;text-decoration:none}
.card:hover{background:var(--element)}
.card .thumb{position:relative;display:grid;place-items:center;aspect-ratio:4/3;margin-bottom:6px;background:var(--element)}
.card .thumb svg{width:36px;height:36px;fill:var(--border)}
.card .thumb img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.card h2,.card h3{margin:0 14px;font:600 15px/1.3 var(--sans);letter-spacing:normal;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.card .time{margin-top:auto;padding:0 14px;color:var(--muted);font-size:13px}
.chips{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:16px 0 0;padding:0}
.chips a,.pages a,.pages b{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border:1px solid var(--border);border-radius:14px;background:var(--surface);font-size:15px;font-weight:600;text-decoration:none}
.chips a:hover,.pages a:hover{background:var(--element)}
.pages{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:28px}
.pages a,.pages b{min-width:44px;justify-content:center;padding:0 12px;font-variant-numeric:tabular-nums}
.pages b{border-color:transparent;background:var(--primary);color:var(--on-primary)}
.topics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;list-style:none;margin:0;padding:0}
.topics a{position:relative;display:flex;align-items:flex-end;aspect-ratio:4/3;padding:10px;overflow:hidden;border:1px solid var(--border);border-radius:24px;background:var(--primary-soft);text-decoration:none}
.topics img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transition:transform .3s}
.topics a:hover img{transform:scale(1.04)}
.topics span{position:relative;max-width:100%;padding:7px 12px;border-radius:12px;background:var(--surface);font:700 15px/1.2 var(--display)}
.browse{display:grid;grid-template-columns:minmax(0,1fr);gap:20px}
.browse h1{margin-top:4px}
.filters{align-self:start;padding:0 18px;border-radius:20px}
.filters summary{display:flex;align-items:center;justify-content:space-between;min-height:48px;font-weight:600;cursor:pointer;list-style:none}
.filters summary::-webkit-details-marker{display:none}
.filters summary::after{content:"";flex:none;width:8px;height:8px;margin-inline:12px 4px;border:solid var(--muted);border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg)}
.filters details[open]>summary::after,.filters[open]>summary::after{transform:translateY(2px) rotate(225deg)}
.filters nav{padding-bottom:12px}
.filters details{border-top:1px solid var(--border)}
.filters ul{list-style:none;margin:0 -10px;padding:0 0 8px}
.filters li a{display:flex;align-items:center;min-height:44px;padding:0 10px;border-radius:10px;color:var(--muted);font-size:15px;text-decoration:none}
.filters li a:hover{background:var(--element);color:var(--text)}
.filters li a[aria-current]{background:var(--primary-soft);color:var(--primary-text);font-weight:600}
.all{margin:20px 0 0}
@media (prefers-reduced-motion:reduce){.topics img{transition:none}.topics a:hover img{transform:none}}
.crumbs{margin:4px 0 12px;font-size:14px}
.crumbs a{display:inline-block;padding:10px 0;color:var(--primary-text);font-weight:600;text-decoration:none}
.lead{max-width:60ch;margin:14px 0 24px;color:var(--muted);font-size:17px;text-wrap:pretty}
.note{max-width:65ch;margin:24px 0 0;color:var(--muted);font-size:14px}
.promo{margin-top:40px;padding:32px 20px;border-radius:28px;background:var(--primary);color:var(--on-primary);text-align:center}
.promo svg.logo{width:44px;height:44px;fill:currentColor}
.promo h2{margin:12px 0 8px;font-size:28px;line-height:1.1}
.promo p{max-width:560px;margin:0 auto;opacity:.85}
.promo .actions{justify-content:center;margin-top:24px}
.promo .btn-store{background:var(--on-primary);color:var(--primary)}
.notice{max-width:560px;margin:32px auto 0;padding:32px 24px;text-align:center}
.notice h1{font-size:32px;line-height:1.1}
.notice p{color:var(--muted)}
.notice .actions{justify-content:center;margin-top:20px}
footer{display:flex;flex-wrap:wrap;justify-content:center;gap:16px;margin-top:48px;padding:24px 16px 120px;border-top:1px solid var(--border);color:var(--muted);font-size:14px}
footer a{text-decoration:none}
footer a:hover{color:var(--text)}
.sticky{position:fixed;inset-inline:0;bottom:0;z-index:5;display:flex;gap:10px;padding:20px 16px max(env(safe-area-inset-bottom),16px);background:linear-gradient(color-mix(in srgb,var(--bg) 0%,transparent),var(--bg) 35%)}
.sticky .btn{flex:1;min-width:0;height:54px;padding:0 12px}
.desktop-only{display:none}
@media (max-width:479px){header.top .top-actions{gap:2px}header.top .btn-sm{padding:0 12px;font-size:13px;white-space:nowrap}}
/* The longest "Get the app" doesn't fit next to the two buttons here; recipe pages have it at the bottom too. */
@media (max-width:379px){header.top .btn-sm{display:none}}
/* The smallest phones: a long amount takes two lines, so the name beside it isn't broken inside a word. */
@media (max-width:359px){.ingredients ul{grid-template-columns:auto fit-content(5.5rem) minmax(0,1fr)}}
@media (min-width:640px){.wrap{padding:0 24px}.top-link{display:inline-flex}}
@media (min-width:768px){
  .hero{flex-direction:row;flex-wrap:wrap}
  .photo{flex:7 1 520px;min-height:460px}
  .details{flex:5 1 380px;gap:18px;padding:32px}
  .eyebrow{font-size:12px}
  h1{font-size:36px}
  .t-s h1{font-size:60px}
  .t-m h1{font-size:48px}
  .facts{gap:10px}
  .facts li{padding:12px 14px;border-radius:16px}
  .facts b{font-size:22px}
  .facts span{font-size:12px}
  .content{margin-top:24px}
  h2{font-size:26px}
  .ingredients{padding:26px}
  .ingredients .amount,.ingredients .name{font-size:16px}
  .steps ol{margin-top:16px}
  .steps li{gap:18px;padding:22px 24px}
  .steps li::before{width:44px;height:44px;border-radius:14px;font-size:20px}
  .steps li span{font-size:17px}
  .cards{grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
  .card h2,.card h3{font-size:16px}
  .topics{grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}
  .topics span{font-size:17px}
  .promo{padding:48px 32px}
  .promo h2{font-size:32px}
}
@media (min-width:860px){
  /* Below this the bar at the bottom of the screen holds the two buttons. */
  .details .actions{display:flex}
  .sticky{display:none}
  footer{padding-bottom:32px}
  .mobile-only{display:none}
  .desktop-only{display:inline-flex}
}
@media (min-width:1024px){
  .content.both{grid-template-columns:minmax(0,4fr) minmax(0,7fr)}
  .ingredients{position:sticky;top:24px;max-height:calc(100dvh - 48px);overflow-y:auto;overscroll-behavior:contain}
}
@media (min-width:1024px){
  .browse{grid-template-columns:232px minmax(0,1fr);gap:32px;margin-top:8px}
  .filters{position:sticky;top:24px;max-height:calc(100dvh - 48px);overflow-y:auto;overscroll-behavior:contain}
  .filters[open]>summary{display:none}
  .filters[open]>nav{padding-top:8px}
  .filters li a{min-height:36px}
  .more .cards{grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
  .more .card h3{font-size:15px}
}
@media (min-width:1280px){
  .cards{grid-template-columns:repeat(4,minmax(0,1fr))}
  h1{font-size:44px}
  .t-s h1{font-size:72px}
  .t-m h1{font-size:56px}
}
@media print{
  :root,:root:not([data-scheme=light]),:root[data-scheme=dark]{${colorVariables(PACK.light)};color-scheme:light}
  .sticky,.actions,.more,.promo,header,footer{display:none}
  .ingredients{position:static;max-height:none}
}
`;

/** The faces the top of the page needs, so the first paint already has them. */
const PRELOADED_FONTS: Partial<Record<PageLanguage, string[]>> = {
  he: ['heebo-hebrew', 'rubik-hebrew'],
  ru: ['inter-cyrillic', 'space-grotesk-latin'],
  ar: ['space-grotesk-latin'],
};

function fontPreloads(lang: PageLanguage): string {
  return (PRELOADED_FONTS[lang] ?? ['inter-latin', 'space-grotesk-latin'])
    .map((file) => `<link rel="preload" href="/fonts/${file}-wght-normal.woff2" as="font" type="font/woff2" crossorigin />`)
    .join('\n    ');
}

/** Headlines shrink as titles grow, like the web app's (RecipeHeader): short, medium, long. */
function titleSizeClass(title: string): string {
  return title.length <= 16 ? 't-s' : title.length <= 34 ? 't-m' : '';
}

export function logo(className = ''): string {
  return `<svg${className ? ` class="${className}"` : ''} viewBox="0 0 24 24" aria-hidden="true"><path d="${LOGO_PATH}"/></svg>`;
}

function storeButtons(s: PageStrings): string {
  return `<a class="btn btn-store" data-store="ios" href="${APP_STORE_URL}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${APPLE_PATH}"/></svg>${escapeHtml(s.appStore)}</a>
          <a class="btn btn-store" data-store="android" href="${PLAY_STORE_URL}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${PLAY_PATH}"/></svg>${escapeHtml(s.googlePlay)}</a>`;
}

/** App route for a share token: `s/<token>`. Hub cards use `hub/<id>`. */
function shareRoute(token: string): string {
  return `s/${encodeURIComponent(token)}`;
}

/** The same, for "Make it yours": a signed-in cook gets the recipe saved without a second tap. */
function saveRoute(token: string): string {
  return `${shareRoute(token)}?save=1`;
}

/** Custom-scheme link: opens the app if installed. The script below adds store fallbacks. */
export function appLink(route: string): string {
  return `pinch://${route}`;
}

export function webAppLink(route: string): string {
  return `/app/${route}`;
}

/**
 * "Open in Pinch" without a dead end. Android gets an intent:// URL that falls back to Google
 * Play by itself. iOS tries the app and goes to the App Store only if nothing happened: the
 * page never lost focus or went hidden. Anything that takes the page away (the app opening,
 * iOS asking "Open in Pinch?") cancels it, or the App Store opened on top of the app.
 * Desktop has no app, so those buttons are hidden by CSS and the web app is offered instead.
 * Installed apps usually never see this page: universal links / App Links open them directly.
 */
export function openAppScript(route: string): string {
  const scheme = appLink(route);
  const intent = `intent://${route}#Intent;scheme=pinch;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;
  return `<script>
(function () {
  var ua = navigator.userAgent || '';
  var android = /Android/i.test(ua);
  var ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var links = document.querySelectorAll('[data-open-app]');
  for (var i = 0; i < links.length; i++) {
    if (android) links[i].setAttribute('href', ${JSON.stringify(intent)});
    else if (ios) links[i].addEventListener('click', function (event) {
      event.preventDefault();
      var left = false;
      var leave = function () { left = true; };
      window.addEventListener('blur', leave, { once: true });
      window.addEventListener('pagehide', leave, { once: true });
      document.addEventListener('visibilitychange', function () { if (document.hidden) left = true; });
      var started = Date.now();
      window.location.href = ${JSON.stringify(scheme)};
      setTimeout(function () {
        if (!left && !document.hidden && document.hasFocus() && Date.now() - started < 3500) window.location.href = ${JSON.stringify(APP_STORE_URL)};
      }, 2000);
    });
  }
  // Show only the store that fits the phone.
  var hide = android ? 'ios' : ios ? 'android' : '';
  if (hide) {
    var stores = document.querySelectorAll('[data-store="' + hide + '"]');
    for (var j = 0; j < stores.length; j++) stores[j].style.display = 'none';
  }
})();
</script>`;
}

/** Where the web app keeps light or dark (web/lib/theme.ts). Same site, so a choice in one shows in the other. */
const SCHEME_KEY = 'pinch.themePreference';

/** In <head>, before anything paints, so a saved choice doesn't flash. Without one, the page follows the device. */
const SCHEME_BOOT = `(function(){try{var p=localStorage.getItem('${SCHEME_KEY}');if(p==='light'||p==='dark')document.documentElement.setAttribute('data-scheme',p)}catch(e){}})()`;

/** The light/dark button. It needs JavaScript, so it stays hidden until this runs. */
const SCHEME_SCRIPT = `(function () {
  var root = document.documentElement, button = document.querySelector('.scheme'), system = matchMedia('(prefers-color-scheme: dark)');
  var bars = document.querySelectorAll('meta[name="theme-color"]'), own = [];
  for (var b = 0; b < bars.length; b++) own.push(bars[b].content);
  function show() {
    var chosen = root.getAttribute('data-scheme');
    var dark = chosen ? chosen === 'dark' : system.matches;
    button.setAttribute('aria-pressed', String(dark));
    // The browser's own bar: one colour for each device setting, unless the visitor chose.
    for (var i = 0; i < bars.length; i++) bars[i].content = !chosen ? own[i] : dark ? '${PACK.dark.background}' : '${PACK.light.background}';
  }
  button.hidden = false;
  button.addEventListener('click', function () {
    var next = button.getAttribute('aria-pressed') === 'true' ? 'light' : 'dark';
    // Back to what the device uses: follow the device again instead of staying on this choice.
    var same = next === (system.matches ? 'dark' : 'light');
    if (same) root.removeAttribute('data-scheme'); else root.setAttribute('data-scheme', next);
    try { localStorage.setItem('${SCHEME_KEY}', same ? 'system' : next); } catch (e) {}
    show();
  });
  system.addEventListener('change', show);
  show();
})()`;

function schemeButton(s: PageStrings): string {
  return `<button class="scheme" type="button" aria-label="${escapeHtml(s.darkMode)}" aria-pressed="false" hidden><svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg><svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>`;
}

/** Tells search engines which page to show to whom. Readers of any other language get English, or the original. */
function alternateLinks(versions: PageVersion[]): string {
  if (versions.length < 2) return '';
  const fallback = versions.find(({ code }) => code === 'en') ?? versions[0];
  return [...versions, { code: 'x-default', path: fallback.path }]
    .map(({ code, path }) => `<link rel="alternate" hreflang="${code}" href="${SITE_URL}${escapeHtml(path)}" />`)
    .join('\n    ');
}

/** A click anywhere else closes the menu. */
const LANGUAGE_SCRIPT = `document.addEventListener('click',function(e){var m=document.querySelector('.langs');if(m&&!m.contains(e.target))m.open=false})`;

/** The same page in the app's other languages. Plain links, so it works without JavaScript. */
function languageMenu(versions: PageVersion[], lang: PageLanguage, s: PageStrings): string {
  const items = versions.flatMap(({ code, path }) => {
    const own = asPageLanguage(code);
    if (!own) return [];
    return `<li><a href="${escapeHtml(path)}" lang="${own}"${own === lang ? ' aria-current="page"' : ''}>${LANGUAGE_NAMES[own]}</a></li>`;
  });
  if (items.length < 2) return '';
  return `<details class="langs"><summary aria-label="${escapeHtml(s.language)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3z"/></svg></summary><ul>${items.join('')}</ul></details><script>${LANGUAGE_SCRIPT}</script>`;
}

export function page(options: {
  lang: PageLanguage;
  title: string;
  description: string;
  canonical?: string;
  image: string;
  imageAlt?: string;
  appArgument?: string;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  /** "article" for a recipe, "website" for a list of them. */
  ogType?: 'article' | 'website';
  /** Share pages and error pages stay out of search. Only full Hub recipe pages are indexed. */
  indexable?: boolean;
  /** This page in every language it exists in, itself included. Gives the language menu and the links search engines read. */
  versions?: PageVersion[];
  /** Whether search engines are told about the other versions. False when only the menu should have them. */
  alternates?: boolean;
  /** A guest's page (an event's menu): nothing on it offers the app or other recipes. */
  quiet?: boolean;
  /** CSS only this page needs. */
  styles?: string;
  body: string;
}): string {
  const { lang, title, description, canonical, image, imageAlt, appArgument, jsonLd, ogType = 'article', indexable, body } = options;
  const { versions = [], alternates = true, quiet = false, styles = '' } = options;
  const s = stringsFor(lang);
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl(lang) ? 'rtl' : 'ltr'}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${escapeHtml(title)}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large' : 'noindex'}" />
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="${PACK.light.background}" />
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="${PACK.dark.background}" />
    ${fontPreloads(lang)}
    ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}" />` : ''}
    ${indexable && alternates ? alternateLinks(versions) : ''}
    <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="apple-touch-icon" href="/icon.png" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:site_name" content="Pinch" />
    <meta property="og:locale" content="${lang}" />
    ${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}" />` : ''}
    <meta property="og:title" content="${escapeHtml(title)}" />
    <meta property="og:description" content="${escapeHtml(description)}" />
    <meta property="og:image" content="${escapeHtml(image)}" />
    ${imageAlt ? `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />` : ''}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" />
    <meta name="twitter:description" content="${escapeHtml(description)}" />
    <meta name="twitter:image" content="${escapeHtml(image)}" />
    ${quiet ? '' : `<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}${appArgument ? `, app-argument=${escapeHtml(appArgument)}` : ''}" />`}
    ${jsonLd ? `<script type="application/ld+json">${jsonForScript(jsonLd)}</script>` : ''}
    <script>${SCHEME_BOOT}</script>
    <style>${STYLES}${styles}</style>
  </head>
  <body>
    <header class="top wrap">
      <a class="brand" href="${homePath(lang)}">${logo()}Pinch</a>
      <div class="top-actions">
        ${quiet ? '' : `<a class="top-link" href="${recipesPath(lang)}">${escapeHtml(s.recipes)}</a>`}
        ${languageMenu(versions, lang, s)}
        ${schemeButton(s)}
        ${quiet ? '' : `<a class="btn btn-outline btn-sm" href="#get">${escapeHtml(s.getApp)}</a>`}
      </div>
    </header>
    <script>${SCHEME_SCRIPT}</script>
${body}
    <footer>
      <a href="${homePath(lang)}">Pinch</a>
      ${quiet ? '' : `<a href="${recipesPath(lang)}">${escapeHtml(s.recipes)}</a>`}
      <a href="/privacy.html">${escapeHtml(s.privacy)}</a>
      <a href="/terms.html">${escapeHtml(s.terms)}</a>
      <span>© ${new Date().getFullYear()} Pinch</span>
    </footer>
  </body>
</html>
`;
}

export function promo(s: PageStrings, text = s.promoBody): string {
  return `      <section id="get" class="promo">
        ${logo('logo')}
        <h2>${escapeHtml(s.promoTitle)}</h2>
        <p>${escapeHtml(text)}</p>
        <div class="actions">
          ${storeButtons(s)}
        </div>
      </section>`;
}

function sourceName(recipe: SharedRecipe): string | undefined {
  const source = httpsUrl(recipe.original_url);
  return platformName(recipe) ?? (source ? new URL(source).hostname.replace(/^www\./, '') : undefined);
}

/** "Original recipe on TikTok ↗" */
export function sourceLine(recipe: SharedRecipe, s: PageStrings): string {
  const source = httpsUrl(recipe.original_url);
  if (!source) return '';
  const platform = platformName(recipe);
  const text = platform
    ? fill(s.originalOn, { platform })
    : fill(s.originalAt, { site: new URL(source).hostname.replace(/^www\./, '') });
  return `<p class="source"><a href="${escapeHtml(source)}" rel="nofollow noopener" target="_blank">${escapeHtml(text)} ↗</a></p>`;
}

/** "Dana’s version", or "A cook’s own version" when the sender didn't add a name. Plain text: escape it. */
function versionTitle(version: SharedVersion, s: PageStrings): string {
  const name = cleanShareName(version.name);
  return name ? fill(s.versionNamed, { name }) : s.versionOwn;
}

/** A template with the cook's words in it, each escaped and in its own text direction. */
function fillHtml(template: string, values: Record<string, string>): string {
  const safe = Object.entries(values).map(([key, value]) => [key, `<bdi>${escapeHtml(value)}</bdi>`]);
  return fill(escapeHtml(template), Object.fromEntries(safe));
}

/**
 * What the sender changed. It says what, never why: "no peanuts" has no reason beside it, because anyone with the link
 * can read this page.
 */
function versionBlock(version: SharedVersion, s: PageStrings): string {
  const name = cleanShareName(version.name);
  const swaps = (Array.isArray(version.swaps) ? version.swaps : []).flatMap((swap: { from?: unknown; to?: unknown } | null) => {
    if (typeof swap?.from !== 'string' || !swap.from.trim()) return [];
    const from = inPhrase(swap.from);
    return typeof swap.to === 'string' && swap.to.trim()
      ? [fillHtml(s.swap, { from, to: inPhrase(swap.to) })]
      : [fillHtml(s.without, { from })];
  });
  return `<section class="version">
              <h2>${name ? fillHtml(s.versionNamed, { name }) : escapeHtml(s.versionOwn)}</h2>
              <p>${escapeHtml(swaps.length ? s.versionChanged : s.versionUnlisted)}</p>
              ${swaps.length ? `<ul>${swaps.map((swap) => `<li>${swap}</li>`).join('')}</ul>` : ''}
            </section>`;
}

/** "For dogs", "For cats" or "For dogs and cats", in the apps' words. Nothing for food for people. */
function treatLabel(recipe: Pick<SharedRecipe, 'treat_for'>, s: PageStrings): string | undefined {
  const pets = cleanPets(recipe.treat_for);
  return pets.length > 1 ? s.forBoth : pets.length ? { dog: s.forDogs, cat: s.forCats }[pets[0]] : undefined;
}

/**
 * Who a treat is for, how much of it, and which peanut butter (PIN-243). `recipes` is the recipe as it is shown, then as
 * it was written: a translation can call peanut butter something we don't know.
 */
function treatBlock(s: PageStrings, ...recipes: SharedRecipe[]): string {
  const label = treatLabel(recipes[0], s);
  if (!label) return '';
  const ingredients = recipes.flatMap((recipe) => (Array.isArray(recipe.ingredients) ? (recipe.ingredients as IngredientLike[]) : []));
  const names = ingredients.flatMap((item) => (typeof item?.name === 'string' ? [{ name: item.name }] : []));
  const peanutButter = needsXylitolCheck({ treat_for: recipes[0].treat_for, ingredients: names });
  return `<section class="treat">
              <h2>${escapeHtml(label)}</h2>
              <p>${escapeHtml(s.treatNote)}</p>${peanutButter ? `
              <p>${escapeHtml(s.treatPeanutButter)}</p>` : ''}
            </section>`;
}

/** Title, photo, facts, buttons, ingredients and steps: shared by share pages and Hub pages. */
function recipeBody(
  recipe: SharedRecipe,
  s: PageStrings,
  options: {
    route: string;
    eyebrow: string;
    creditNote?: string;
    translatedFrom?: string;
    more?: string;
    /** What the main button says, when it isn't "Open in Pinch" (phones) and "Save it on the web" (computers). */
    action?: string;
    /** HTML under the facts. */
    note?: string;
  },
): string {
  const { route, eyebrow, creditNote, translatedFrom, more = '', action, note = '' } = options;
  const photo = httpsUrl(recipe.image_url);
  const ingredients = ingredientList(recipe);
  const steps = instructionSteps(recipe);
  const titleSize = titleSizeClass(recipe.title);

  // No photo, no photo tile: the details take the whole row, as on the web app. A photo that fails to load removes
  // its tile the same way.
  return `    <main class="wrap">
      <article>
        <div class="hero">
          ${
            photo
              ? `<figure class="photo"><img src="${escapeHtml(photo)}" alt="${escapeHtml(recipe.title)}" fetchpriority="high" onerror="this.parentNode.remove()" /></figure>`
              : ''
          }
          <div class="tile details${titleSize ? ` ${titleSize}` : ''}">
            <p class="eyebrow">${escapeHtml(eyebrow)}</p>
            <h1 dir="auto">${escapeHtml(recipe.title)}</h1>
            ${factTiles(recipe, s)}
            ${sourceLine(recipe, s)}
            ${note}
            <div class="actions">
              <a class="btn btn-primary mobile-only" data-open-app data-save-shared href="${appLink(route)}">${escapeHtml(action ?? s.openInApp)}</a>
              <a class="btn btn-primary desktop-only" data-save-shared href="${webAppLink(route)}">${escapeHtml(action ?? s.saveOnWeb)}</a>
              <a class="btn btn-outline" href="#get">${escapeHtml(s.getApp)}</a>
            </div>
          </div>
        </div>
        <div class="content${ingredients.length && steps.length ? ' both' : ''}">
          ${
            ingredients.length
              ? `<section class="tile ingredients">
            <h2>${escapeHtml(s.ingredients)}</h2>
            <ul>${ingredients.map((row) => ingredientHtml(row, s)).join('')}</ul>${guessNote(ingredients, s)}
          </section>`
              : ''
          }
          ${
            steps.length
              ? `<section class="steps">
            <h2>${escapeHtml(s.steps)}</h2>
            <ol>${steps.map((text) => `<li><span dir="auto">${escapeHtml(text)}</span></li>`).join('')}</ol>${
              creditNote ? `
            <p class="credit">${escapeHtml(creditNote)}</p>` : ''
            }${
              translatedFrom ? `
            <p class="credit">${escapeHtml(s.translatedNote)} <a href="${escapeHtml(translatedFrom)}">${escapeHtml(s.originalText)}</a></p>` : ''
            }
          </section>`
              : ''
          }
        </div>
      </article>
${more}${promo(s)}
    </main>
    <div class="sticky">
      <a class="btn btn-primary" data-open-app data-save-shared href="${appLink(route)}">${escapeHtml(action ?? s.openInApp)}</a>
      <a class="btn btn-outline" href="#get">${escapeHtml(s.getApp)}</a>
    </div>
    ${openAppScript(route)}`;
}

/**
 * With a `version`, the page says the recipe is the sender's own and lists what changed. A name the sender turned on is
 * in the title too, so the chat preview shows it. The swaps are only on the page, not in the preview or the schema.
 */
export function renderSharePage(recipe: SharedRecipe, token: string, lang: PageLanguage = 'en', version?: SharedVersion): string {
  const s = stringsFor(lang);
  const named = version && cleanShareName(version.name) ? versionTitle(version, s) : null;
  const pageUrl = `${SITE_URL}/s/${encodeURIComponent(token)}`;
  const photo = httpsUrl(recipe.image_url);
  return page({
    lang,
    title: [recipe.title, named, 'Pinch'].filter(Boolean).join(' · '),
    description: version ? `${versionTitle(version, s)} · ${shareDescription(recipe, lang)}` : shareDescription(recipe, lang),
    canonical: pageUrl,
    image: photo ?? FALLBACK_IMAGE,
    imageAlt: recipe.title,
    appArgument: pageUrl,
    jsonLd: recipeJsonLd(recipe, pageUrl),
    // track.js (landing/) counts the visit and the taps on "Make it yours", with the site's public key (PIN-219).
    body: `${recipeBody(recipe, s, {
      route: saveRoute(token),
      eyebrow: s.sharedWithYou,
      action: s.makeItYours,
      note: [treatBlock(s, recipe), version ? versionBlock(version, s) : ''].join(''),
    })}
    <script src="/track.js" defer></script>`,
  });
}

/** A Hub card as the public recipe page reads it from `recipe_cards` (PIN-124). */
export interface HubRecipe extends SharedRecipe {
  id: string;
  public_slug: string;
  extraction_status?: string;
  created_at?: string;
  updated_at?: string;
  diets?: string[] | null;
  /** Allergens found in the recipe: "milk", "gluten"… */
  contains?: string[] | null;
  /** The languages it was translated into. */
  translations?: { language_code: string }[] | null;
  /** Its text in the page's language, when the page is a translation. */
  translation?: RecipeTranslation[] | null;
}

export type RecipeTranslation = Pick<SharedRecipe, 'title' | 'ingredients' | 'instructions'>;

/** What a recipe card in a list needs. `translation` is the title in the list's language, when the recipe was translated. */
export type ListedRecipe = Pick<HubRecipe, 'public_slug' | 'title' | 'image_url' | 'estimated_time_minutes' | 'treat_for'> & {
  translation?: { title: string }[] | null;
};

/** A recipe drawn as a card: one in the Hub's lists, or in a collection someone shared. */
export type CardRecipe = Pick<SharedRecipe, 'title' | 'image_url' | 'estimated_time_minutes' | 'treat_for'> & Pick<ListedRecipe, 'translation'>;

/** Where a card goes: the version in the list's language. */
export function listedPath(recipe: ListedRecipe, lang: PageLanguage): string {
  return recipe.translation?.length ? translatedPath(recipe, lang) : originalPath(recipe);
}

/** A grid of recipe cards: photo, title, time, and on a treat which pet it is for. Used under a recipe and on the collection pages. */
export function recipeCards(recipes: ListedRecipe[], lang: PageLanguage, heading: 'h2' | 'h3' = 'h3'): string {
  return cardList(recipes, lang, heading, (recipe) => listedPath(recipe, lang));
}

/** The same grid, with each card leading to `pathOf`. */
export function cardList<T extends CardRecipe>(recipes: T[], lang: PageLanguage, heading: 'h2' | 'h3', pathOf: (recipe: T) => string): string {
  const s = stringsFor(lang);
  return `<ul class="cards">${recipes
    .map((recipe) => {
      const photo = httpsUrl(recipe.image_url);
      const time = minutes(recipe);
      const facts = [treatLabel(recipe, s), time && formatRecipeDuration(time, s)].filter(Boolean).join(' · ');
      return `<li><a class="tile card" href="${escapeHtml(pathOf(recipe))}"><span class="thumb">${logo()}${
        photo ? `<img src="${escapeHtml(photo)}" alt="" loading="lazy" decoding="async" onerror="this.remove()" />` : ''
      }</span><${heading} dir="auto">${escapeHtml(recipe.translation?.[0]?.title ?? recipe.title)}</${heading}>${
        facts ? `<span class="time">${escapeHtml(facts)}</span>` : ''
      }</a></li>`;
    })
    .join('')}</ul>`;
}

/** Many titles already say "recipe", so it isn't added twice. */
const SAYS_RECIPE = /recipe|receta|מתכון|рецепт|وصفة|طريقة/i;
/** Google cuts titles at about 60 characters, so a long one goes without the brand. */
const TITLE_LIMIT = 60;
const BRAND = ' · Pinch';

/** "Blueberry Dump Cake Recipe · Pinch": people search for "… recipe", and the dish name alone doesn't say it. */
export function hubTitle(recipe: Pick<SharedRecipe, 'title'>, lang: PageLanguage): string {
  const name = recipe.title.trim();
  const title = SAYS_RECIPE.test(name) ? name : fill(stringsFor(lang).recipeTitle, { title: name });
  return title.length + BRAND.length > TITLE_LIMIT ? title : `${title}${BRAND}`;
}

/** Things every kitchen has say nothing about the dish, so they stay out of "made with …". */
const STAPLES = [
  /(^|\s)(salt|water|sugar|flour|oil|baking (powder|soda)|vanilla( extract)?)$|^((freshly|ground|black|white|cracked) )*pepper$/i,
  /^(sal|pimienta|agua|azúcar|aceite|harina)(\s|$)/i,
  /^(מלח|פלפל שחור|פלפל|מים|סוכר|קמח|שמן)(\s|$)/,
  /^(соль|перец|ч[её]рный перец|молотый перец|вода|сахар|мука|масло|растительное масло)(\s|$)/i,
  /^(ملح|فلفل أسود|فلفل|ماء|سكر|زيت|طحين|دقيق)(\s|$)/,
];

/** Up to three ingredients that tell the dish apart, in the recipe's order: "blueberries, yellow cake mix". */
export function mainIngredients(recipe: SharedRecipe): string[] {
  if (!Array.isArray(recipe.ingredients)) return [];
  const names: string[] = [];
  for (const item of recipe.ingredients as IngredientLike[]) {
    if (!item || typeof item.name !== 'string') continue;
    // "garlic, minced" and "butter (melted)": only the thing itself.
    // and "boneless, skinless chicken thighs" is about the chicken.
    const name = item.name.split(/[,،(;:]/).find((part) => !/^\s*(boneless|skinless)?\s*$/i.test(part))?.trim();
    if (!name || name.length > 30 || names.some((other) => other.toLowerCase() === name.toLowerCase())) continue;
    if (STAPLES.some((staple) => staple.test(name))) continue;
    names.push(name);
    if (names.length === 3) break;
  }
  return names;
}

/**
 * "Blueberry Dump Cake, made with blueberries, yellow cake mix and butter. 40 min · Serves 12 · ~310 calories per
 * serving. Full ingredients and steps." Shown under the title in search results and link previews. A treat for a pet says
 * who it is for instead of how many it serves.
 */
export function hubDescription(recipe: SharedRecipe, lang: PageLanguage = 'en'): string {
  const s = stringsFor(lang);
  const title = recipe.title.trim();
  // Russian ingredient names are in the case their amount asks for ("200 г свежей черники"), so a list of them can't
  // be read on its own.
  const items = lang === 'ru' ? [] : mainIngredients(recipe);
  const sentences = [
    items.length
      ? fill(s.madeWith, { title, items: new Intl.ListFormat(lang, { type: 'conjunction' }).format(items) })
      : `${title}.`,
  ];
  const list: string[] = [];
  const treat = treatLabel(recipe, s);
  if (treat) list.push(treat);
  const time = minutes(recipe);
  if (time) list.push(formatRecipeDuration(time, s));
  const serves = servings(recipe);
  if (serves && !treat) list.push(fill(s.serves, { n: serves }));
  const calories = caloriesPerServing(recipe);
  if (calories) list.push(fill(s.caloriesEach, { n: calories }));
  if (list.length) sentences.push(`${list.join(' · ')}.`);
  sentences.push(s.fullRecipe);
  return sentences.join(' ');
}

/** The recipe as it was written, or its translation into `lang`. */
export function hubPageUrl(recipe: Pick<HubRecipe, 'public_slug'>, lang?: PageLanguage): string {
  return `${SITE_URL}${lang ? translatedPath(recipe, lang) : originalPath(recipe)}`;
}

/** "More like this" and the collections the recipe is in. A treat's collection is linked once it has enough recipes. */
function moreSection(recipe: HubRecipe, related: ListedRecipe[], lang: PageLanguage, linkTreats: boolean): string {
  const s = stringsFor(lang);
  const collections = collectionsFor(recipe).filter((collection) => linkTreats || collection !== PET_TREATS);
  if (!related.length && !collections.length) return '';
  const links = collections.map(
    (collection) => `<li><a href="${collectionPath(collection, lang)}">${escapeHtml(textOf(collection, lang).name)}</a></li>`,
  );
  return `      <section class="more">
        <h2>${escapeHtml(s.moreLikeThis)}</h2>
        ${related.length ? recipeCards(related, lang) : ''}
        ${links.length ? `<ul class="chips">${links.join('')}</ul>` : ''}
      </section>
`;
}

/**
 * Public page for a Hub recipe, as it was written or, with `card.translation`, translated into `lang`. `indexable` is
 * false for thin recipes (see isIndexable in hub.ts). `related` are the recipes under "More like this". `linkTreats`: there
 * are enough treats for pets to link to their collection.
 */
export function renderHubPage(
  card: HubRecipe,
  lang: PageLanguage,
  indexable: boolean,
  related: ListedRecipe[] = [],
  linkTreats = false,
): string {
  const s = stringsFor(lang);
  const translation = card.translation?.[0];
  const recipe: HubRecipe = translation
    ? {
        ...card,
        ...translation,
        source_language: lang,
        // Guesses are kept on the card only.
        ingredients: withSourceAmounts((translation.ingredients ?? []) as Ingredient[], (card.ingredients ?? []) as Ingredient[]),
      }
    : card;
  const originalUrl = hubPageUrl(card);
  const pageUrl = translation ? hubPageUrl(card, lang) : originalUrl;
  // A card's tags are in the language it was written in, so a translated page names its collections instead. So does a
  // treat for a pet: a tag like "vegan" or "gluten-free" is a claim about a person's diet. And so does a card with no
  // tags: Search Console reports a recipe without keywords.
  const keywords = translation || isPetTreat(card) || !card.tags?.length
    ? collectionsFor(card).map((collection) => textOf(collection, lang).name)
    : card.tags;
  const photo = httpsUrl(recipe.image_url);
  const source = sourceName(recipe);
  const description = hubDescription(recipe, lang);
  const datePublished = recipe.created_at?.slice(0, 10);
  return page({
    lang,
    title: hubTitle(recipe, lang),
    description,
    canonical: pageUrl,
    image: photo ?? FALLBACK_IMAGE,
    imageAlt: recipe.title,
    // The installed app opens /r/ links only.
    appArgument: originalUrl,
    jsonLd: {
      ...recipeJsonLd({ ...recipe, tags: keywords }, pageUrl, { description, datePublished }),
      inLanguage: translation ? lang : originalLanguage(card),
    },
    indexable,
    versions: recipeVersions(card),
    body: recipeBody(recipe, s, {
      route: `hub/${encodeURIComponent(recipe.id)}`,
      eyebrow: source ? fill(s.creditFrom, { source }) : s.leadShared,
      creditNote: source ? fill(s.creditNote, { source }) : undefined,
      translatedFrom: translation ? originalPath(card) : undefined,
      note: treatBlock(s, recipe, card),
      more: moreSection(card, related, lang, linkTreats),
    }),
  });
}

export function renderNotFoundPage(lang: PageLanguage = 'en', kind: 'share' | 'hub' = 'share'): string {
  const s = stringsFor(lang);
  const message = kind === 'hub' ? s.hubNotFoundBody : s.notFoundBody;
  return page({
    lang,
    title: `${s.notFoundTitle} · Pinch`,
    description: message,
    image: FALLBACK_IMAGE,
    body: `    <main class="wrap">
      <div class="tile notice">
        <h1>${escapeHtml(s.notFoundTitle)}</h1>
        <p>${escapeHtml(message)}</p>
        <div class="actions"><a class="btn btn-primary" href="${homePath(lang)}">${escapeHtml(s.goHome)}</a></div>
      </div>
${promo(s)}
    </main>`,
  });
}

export function renderUnavailablePage(token: string, lang: PageLanguage = 'en'): string {
  const s = stringsFor(lang);
  return page({
    lang,
    title: `${s.unavailableTitle} · Pinch`,
    description: s.unavailableBody,
    image: FALLBACK_IMAGE,
    appArgument: `${SITE_URL}/s/${encodeURIComponent(token)}`,
    body: `    <main class="wrap">
      <div class="tile notice">
        <h1>${escapeHtml(s.unavailableTitle)}</h1>
        <p>${escapeHtml(s.unavailableBody)}</p>
        <div class="actions">
          <a class="btn btn-primary mobile-only" data-open-app href="${appLink(shareRoute(token))}">${escapeHtml(s.openInApp)}</a>
          <a class="btn btn-outline" href="${webAppLink(shareRoute(token))}">${escapeHtml(s.saveOnWeb)}</a>
        </div>
      </div>
${promo(s)}
    </main>
    ${openAppScript(shareRoute(token))}`,
  });
}
