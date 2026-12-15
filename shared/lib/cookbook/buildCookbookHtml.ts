import { displayIngredientAmount } from '../displayIngredientAmount';
import { displayStepText } from '../displayStepText';
import { defaultUnitSystem, type UnitSystem } from '../unitSystem';
import { withSourceAmounts } from '../ingredientAmounts';
import { ingredientHeadings } from '../ingredientParts';
import { isOwnVersion } from '../ownVersion';
import { formatRecipeDuration } from '../formatRecipeDuration';
import { resolveCulinaryLanguage } from '../culinaryUnits';
import { resolveRecipeSourceLanguage } from '../recipeSourceLanguage';
import type { MeasurementSystem } from '../convertMeasurement';
import type { Platform, Recipe } from '../../types/recipe';

export type CookbookPageSize = 'a4' | 'letter';

export const COOKBOOK_PAGE_PX = {
  a4: { width: 595, height: 842 },
  letter: { width: 612, height: 792 },
} as const;

export type CookbookHtmlRecipe = {
  title: string;
  /** The photo as a `data:` URI (mobile embeds it) or a plain URL (the browser loads it itself). */
  imageDataUri?: string | null;
  /**
   * The language the recipe's text is in, when it differs from the book's. A Hebrew recipe in an English book keeps
   * its own right-to-left page.
   */
  lang?: string;
  dir?: 'ltr' | 'rtl';
  source: string;
  servingsLabel: string;
  timeLabel: string;
  /** "Per serving: ~450 cal · 30 g protein · …" (PIN-80). Absent or empty = no line. */
  nutritionLabel?: string;
  /** "The cook's own version", on a recipe the cook changed (PIN-240). It never says what changed or why. */
  ownVersionLabel?: string;
  /** The note the cook left after cooking (`cook_note`), in their own words. */
  note?: string;
  /** `heading` is above the first ingredient of each part of the recipe ("For the sauce"). */
  ingredients: { amount: string; name: string; heading?: string }[];
  instructions: { step: number; text: string }[];
};

/** The line with the cook's name on the cover, in three parts so the name can keep its own direction. */
export type CookbookByline = { before: string; name: string; after: string };

export type CookbookHtmlCopy = {
  brand: string;
  recipeCount: string;
  ingredientsHeading: string;
  stepsHeading: string;
};

const COOKIE_SVG = `<svg class="cookie" viewBox="0 0 24 24" aria-hidden="true"><path d="M12,3A9,9 0 0,0 3,12A9,9 0 0,0 12,21A9,9 0 0,0 21,12C21,11.5 20.96,11 20.87,10.5C20.6,10 20,10 20,10H18V9C18,8 17,8 17,8H15V7C15,6 14,6 14,6H13V4C13,3 12,3 12,3Z" fill="#7B6B9A"/><circle cx="9.5" cy="7.5" r="1.5" fill="#FFFFFF" fill-opacity="0.55"/><circle cx="6.5" cy="11.5" r="1.5" fill="#FFFFFF" fill-opacity="0.45"/><circle cx="11.5" cy="12.5" r="1.5" fill="#FFFFFF" fill-opacity="0.5"/><circle cx="16.5" cy="14.5" r="1.5" fill="#FFFFFF" fill-opacity="0.4"/><circle cx="11" cy="17.5" r="1.5" fill="#FFFFFF" fill-opacity="0.45"/></svg>`;

const PLACEHOLDER_SVG = `<svg class="placeholder-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#7B6B9A" d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z"/></svg>`;

const FONT_STACK =
  '"Roboto", "Noto Sans Hebrew", "Noto Sans Arabic", "Noto Sans", sans-serif';

const FONT_STYLESHEET =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700&family=Noto+Sans+Hebrew:wght@400;600;700&family=Roboto:wght@400;500;700&display=swap';

export function cookbookFileName(title: string): string {
  const slug = title
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'cookbook'}.pdf`;
}

/** US Letter only for en-US; everyone else gets A4. */
export function cookbookPageSizeForLocale(localeTag: string | null | undefined): CookbookPageSize {
  const tag = localeTag?.trim().toLowerCase().replace('_', '-') ?? '';
  return tag === 'en-us' || tag.endsWith('-us') ? 'letter' : 'a4';
}

const RTL_LANGUAGES = new Set(['he', 'ar', 'fa', 'ur', 'yi']);

/** Hebrew, Arabic and the other right-to-left scripts. */
export function isRtlLanguage(language: string | null | undefined): boolean {
  return RTL_LANGUAGES.has(language?.trim().toLowerCase().split(/[-_]/)[0] ?? '');
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cookbookSourceLabel(
  originalUrl: string | undefined,
  platform: Platform | undefined,
  platformLabels: Partial<Record<Platform, string>>,
): string {
  const url = originalUrl?.trim();
  if (url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      return url;
    }
  }
  if (platform && platform !== 'unknown') {
    return platformLabels[platform] ?? '';
  }
  return '';
}

export function toCookbookHtmlRecipe(
  recipe: Recipe,
  options: {
    language: string;
    measurementSystem: MeasurementSystem;
    /** Metric or US temperatures, weights and sizes (PIN-53). Default: the language's. */
    units?: UnitSystem;
    imageDataUri?: string | null;
    servingsLabel: string;
    nutritionLabel?: string;
    /** Printed on the recipes the cook changed. */
    ownVersionLabel?: string;
    /** Print the cook's note. */
    includeNote?: boolean;
    durationMin: string;
    durationHr: string;
    platformLabels: Partial<Record<Platform, string>>;
  },
): CookbookHtmlRecipe {
  const translation = recipe.translations?.[options.language];
  const title =
    recipe.display_title?.trim() || translation?.title?.trim() || recipe.title;
  const ingredients = translation?.ingredients?.length
    ? withSourceAmounts(translation.ingredients, recipe.ingredients)
    : recipe.ingredients;
  const instructions =
    translation?.instructions?.length ? translation.instructions : recipe.instructions;
  const headings = ingredientHeadings(ingredients);
  const culinary = resolveCulinaryLanguage(options.language);
  const units = options.units ?? defaultUnitSystem(options.language);
  // Untranslated text stays in the language it was saved in, and that decides which way the page reads.
  const translated = Boolean(translation?.ingredients?.length || translation?.instructions?.length);
  const note = options.includeNote ? recipe.cook_note?.trim() : '';
  const contentLanguage = translated ? options.language : resolveRecipeSourceLanguage(recipe);

  return {
    title,
    imageDataUri: options.imageDataUri,
    lang: contentLanguage,
    dir: isRtlLanguage(contentLanguage) ? 'rtl' : 'ltr',
    source: cookbookSourceLabel(recipe.original_url, recipe.platform, options.platformLabels),
    servingsLabel: options.servingsLabel,
    ...(options.nutritionLabel ? { nutritionLabel: options.nutritionLabel } : {}),
    ...(options.ownVersionLabel && isOwnVersion(recipe) ? { ownVersionLabel: options.ownVersionLabel } : {}),
    ...(note ? { note } : {}),
    timeLabel: formatRecipeDuration(recipe.estimated_time_minutes ?? 0, {
      minutes: options.durationMin,
      hours: options.durationHr,
    }),
    ingredients: ingredients.map((ingredient, index) => ({
      ...(headings[index] ? { heading: headings[index] } : {}),
      amount: displayIngredientAmount(ingredient, {
        system: options.measurementSystem,
        language: culinary,
        units,
      }),
      name: ingredient.name,
    })),
    instructions: instructions.map((step, index) => ({
      step: step.step || index + 1,
      text: displayStepText(step.text, ingredients, options.measurementSystem, culinary, units),
    })),
  };
}

/** Everything a book is made of, already in the reader's words: what `buildCookbookHtml` lays out. */
export type CookbookBook = {
  title: string;
  /** The cook's name on the cover. Absent = the cover has none. */
  byline?: CookbookByline;
  recipes: CookbookHtmlRecipe[];
  language: string;
  rtl: boolean;
  pageSize: CookbookPageSize;
  copy: CookbookHtmlCopy;
  /** Leave the photos out (saves ink): no photo and no placeholder, the title starts the page. */
  hideImages?: boolean;
};

/** Extra styles for what the cook added. Left out of a book without any, so it prints as it always did. */
const BYLINE_CSS = `
  .cover-byline {
    margin: 0 0 14px;
    font-size: 18px;
    line-height: 1.4;
    font-weight: 500;
    color: #4E4760;
  }
  .cover-title, .cover-byline { overflow-wrap: anywhere; }`;

const NOTE_LINE = 18;
const NOTE_GAP = 18;
const NOTE_CSS = `
  .note {
    display: block;
    page-break-inside: avoid;
    break-inside: avoid;
    margin: 0 0 ${NOTE_GAP}px;
    border-inline-start: 2px solid #C9BEDD;
    padding-inline-start: 10px;
    font-size: 13px;
    line-height: ${NOTE_LINE}px;
    color: #4E4760;
    text-align: start;
    overflow-wrap: anywhere;
  }
  .meta:has(+ .note) { margin-bottom: 10px; }
  /* No photo to give way to the note: the rows sit a little closer, so the note doesn't start another page. */
  .no-photo .row { padding: 3px 0; line-height: 1.4; }`;

/** About how many lines a note takes. Counts on the high side: full-width characters and emoji take two. */
function noteLines(note: string): number {
  const width = Array.from(note).reduce((sum, char) => sum + ((char.codePointAt(0) ?? 0) > 0x2e7f ? 2 : 1), 2);
  return Math.ceil(width / 66);
}

export function buildCookbookHtml(options: CookbookBook): string {
  const dir = options.rtl ? 'rtl' : 'ltr';
  const pageCss = options.pageSize === 'letter' ? 'letter' : 'A4';
  const recipePages = options.recipes
    .map((recipe, index) =>
      renderRecipePage(recipe, index, options.copy, {
        hideImages: options.hideImages === true,
        bookLanguage: options.language,
        bookDir: dir,
      }),
    )
    .join('');
  const byline = options.byline?.name.trim() ? options.byline : null;
  const ownCss = (byline ? BYLINE_CSS : '') + (options.recipes.some((recipe) => recipe.note?.trim()) ? NOTE_CSS : '');

  return `<!DOCTYPE html>
<html lang="${escapeHtml(options.language)}" dir="${dir}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(options.title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="${FONT_STYLESHEET}" />
<style>
  @page { size: ${pageCss}; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #F4F1F8;
    color: #2A2634;
    font-family: ${FONT_STACK};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .cover {
    position: relative;
    overflow: hidden;
    min-height: 100vh;
    padding: 48px 40px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    background: linear-gradient(165deg, #F4F1F8 0%, #EBF0F5 48%, #F7F5FA 100%);
    page-break-after: always;
    break-after: page;
  }
  .orb {
    position: absolute;
    border-radius: 50%;
    filter: blur(8px);
    opacity: 0.85;
  }
  .orb-a { width: 280px; height: 280px; background: #DDD4EC; top: -60px; inset-inline-start: -80px; }
  .orb-b { width: 220px; height: 220px; background: #D2DEEA; bottom: 8%; inset-inline-end: -70px; }
  .orb-c { width: 160px; height: 160px; background: #E8E0F0; bottom: 22%; inset-inline-start: 12%; }
  .cover-inner { position: relative; z-index: 1; max-width: 78%; }
  .cookie { width: 56px; height: 56px; display: block; margin: 0 auto 16px; }
  .brand {
    letter-spacing: 0.18em;
    text-transform: uppercase;
    font-size: 11px;
    font-weight: 500;
    color: #6E6878;
    margin: 0 0 20px;
  }
  .cover-title {
    margin: 0 0 16px;
    font-size: 44px;
    line-height: 1.15;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: #2A2634;
  }
  .cover-count { margin: 0; font-size: 16px; font-weight: 400; color: #6E6878; }
  .recipe {
    page-break-before: always;
    break-before: page;
    padding: 32px 36px 40px;
    min-height: 100vh;
    background: #FBF9FC;
  }
  .hero {
    display: block;
    width: 100%;
    height: 220px;
    object-fit: cover;
    border-radius: 18px;
    margin: 0 0 18px;
    background: #E8E2F0;
  }
  .hero-fallback {
    width: 100%;
    height: 160px;
    border-radius: 18px;
    margin: 0 0 18px;
    background: #E8E2F0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .placeholder-icon { width: 40px; height: 40px; }
  .recipe-title {
    margin: 0 0 8px;
    font-size: 26px;
    line-height: 1.25;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: #2A2634;
  }
  .source, .meta {
    font-size: 12px;
    font-weight: 400;
    color: #6E6878;
    margin: 0 0 6px;
  }
  .meta { margin-bottom: 18px; }
  .meta:has(+ .nutrition) { margin-bottom: 4px; }
  .columns { display: flex; gap: 28px; align-items: flex-start; }
  .col-ingredients { width: 38%; }
  .col-steps { width: 62%; }
  h2 {
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #7B6B9A;
    margin: 0 0 10px;
  }
  ul, ol { margin: 0; padding: 0; list-style: none; }
  /* A heading stays with the ingredient under it. */
  .part {
    page-break-after: avoid;
    break-after: avoid;
    padding: 10px 0 2px;
    font-size: 14px;
    font-weight: 700;
    line-height: 1.4;
  }
  .part:first-child { padding-top: 0; }
  .row {
    page-break-inside: avoid;
    break-inside: avoid;
    padding: 5px 0;
    font-size: 14px;
    line-height: 1.5;
  }
  .amount {
    color: #7B6B9A;
    font-weight: 500;
    margin-inline-end: 6px;
  }
  .step-num {
    color: #7B6B9A;
    font-weight: 700;
    margin-inline-end: 8px;
  }${ownCss}
  @media print {
    .cover, .recipe { min-height: 100vh; }
  }
</style>
</head>
<body>
  <section class="cover" data-cookbook-page="cover">
    <div class="orb orb-a"></div>
    <div class="orb orb-b"></div>
    <div class="orb orb-c"></div>
    <div class="cover-inner">
      ${COOKIE_SVG}
      <p class="brand">${escapeHtml(options.copy.brand)}</p>
      <h1 class="cover-title">${escapeHtml(options.title)}</h1>${byline ? renderByline(byline) : ''}
      <p class="cover-count">${escapeHtml(options.copy.recipeCount)}</p>
    </div>
  </section>
  ${recipePages}
</body>
</html>`;
}

/** `bdi`: a Hebrew name in an English book, or the other way round, reads right without moving the words around it. */
function renderByline({ before, name, after }: CookbookByline): string {
  return `
      <p class="cover-byline">${escapeHtml(before)}<bdi dir="auto">${escapeHtml(name.trim())}</bdi>${escapeHtml(after)}</p>`;
}

/** The photo's height. It gives up as much as the note takes, so a note never pushes a recipe onto another page. */
const PHOTO_PX = { photo: 220, placeholder: 160 } as const;

function renderRecipePage(
  recipe: CookbookHtmlRecipe,
  index: number,
  copy: CookbookHtmlCopy,
  book: { hideImages: boolean; bookLanguage: string; bookDir: 'ltr' | 'rtl' },
): string {
  const noteText = recipe.note?.trim() ?? '';
  const noteHeight = noteText ? noteLines(noteText) * NOTE_LINE + NOTE_GAP : 0;
  const height = (full: number) => (noteHeight ? ` style="height: ${Math.max(full - noteHeight, 80)}px"` : '');
  const image = book.hideImages
    ? ''
    : recipe.imageDataUri
      ? `<img class="hero" src="${escapeHtml(recipe.imageDataUri)}" alt=""${height(PHOTO_PX.photo)} />`
      : `<div class="hero-fallback" data-cookbook-fallback="image"${height(PHOTO_PX.placeholder)}>${PLACEHOLDER_SVG}</div>`;
  // Only said when it differs from the book, so a book in one language reads exactly as before.
  const lang =
    recipe.lang && recipe.lang !== book.bookLanguage ? ` lang="${escapeHtml(recipe.lang)}"` : '';
  const dir = recipe.dir && recipe.dir !== book.bookDir ? ` dir="${recipe.dir}"` : '';
  const source = recipe.source
    ? `<p class="source">${escapeHtml(recipe.source)}</p>`
    : '';
  const metaBits = [recipe.servingsLabel, recipe.timeLabel, recipe.ownVersionLabel].filter(Boolean);
  const nutrition = recipe.nutritionLabel?.trim()
    ? `<p class="meta nutrition">${escapeHtml(recipe.nutritionLabel.trim())}</p>`
    : '';
  const meta =
    (metaBits.length ? `<p class="meta">${escapeHtml(metaBits.join(' · '))}</p>` : '') + nutrition;
  // In its own direction, whatever the recipe's is.
  const note = noteText ? `\n    <bdi class="note" dir="auto">“${escapeHtml(noteText)}”</bdi>` : '';
  const ingredients = recipe.ingredients
    .map((item) => {
      const amount = item.amount.trim()
        ? `<span class="amount">${escapeHtml(item.amount)}</span>`
        : '';
      const heading = item.heading?.trim() ? `<li class="part">${escapeHtml(item.heading.trim())}</li>` : '';
      return `${heading}<li class="row">${amount}${escapeHtml(item.name)}</li>`;
    })
    .join('');
  const steps = recipe.instructions
    .map(
      (step) =>
        `<li class="row"><span class="step-num">${step.step}.</span>${escapeHtml(step.text)}</li>`,
    )
    .join('');

  return `<section class="recipe${noteText && book.hideImages ? ' no-photo' : ''}" data-cookbook-page="recipe" data-recipe-index="${index}"${lang}${dir}>
    ${image}
    <h1 class="recipe-title">${escapeHtml(recipe.title)}</h1>
    ${source}
    ${meta}${note}
    <div class="columns">
      <div class="col-ingredients">
        <h2>${escapeHtml(copy.ingredientsHeading)}</h2>
        <ul>${ingredients}</ul>
      </div>
      <div class="col-steps">
        <h2>${escapeHtml(copy.stepsHeading)}</h2>
        <ol>${steps}</ol>
      </div>
    </div>
  </section>`;
}
