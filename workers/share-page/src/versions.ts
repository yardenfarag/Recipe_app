// Which languages a public recipe can be read in, and the address of each version. The recipe as it was written is at
// /r/<slug>; a translation is at /<language>/r/<slug>, the way the rest of the site is laid out (/he/guides/…). The
// recipe lists are at /recipes/ in English and /<language>/recipes/ in the others.

import { asPageLanguage, PAGE_LANGUAGES, type PageLanguage } from './strings';

/** One version of a page. `code` is the language as search engines read it ("he", and "fr" for a French original). */
export interface PageVersion {
  code: string;
  path: string;
}

interface WithLanguages {
  public_slug: string;
  source_language?: string | null;
  /** The languages the recipe was translated into (`recipe_card_translations`). */
  translations?: { language_code: string }[] | null;
}

export function homePath(lang: PageLanguage): string {
  return lang === 'en' ? '/' : `/${lang}/`;
}

export function recipesPath(lang: PageLanguage): string {
  return `${homePath(lang)}recipes/`;
}

export function originalPath({ public_slug: slug }: { public_slug: string }): string {
  return `/r/${encodeURIComponent(slug)}`;
}

export function translatedPath(recipe: { public_slug: string }, lang: PageLanguage): string {
  return `/${lang}${originalPath(recipe)}`;
}

/**
 * The language the recipe was written in. A few cards say English over a Hebrew or Turkish recipe; those also have a
 * translation into English, which a recipe in English never gets. Then the one app language without a translation is
 * the real one, and with no such language it stays unknown.
 */
export function originalLanguage({ source_language: source, translations }: WithLanguages): string | undefined {
  const said = asPageLanguage(source) ?? source?.trim().toLowerCase();
  const translated = new Set(translations?.map(({ language_code: code }) => code));
  if (!said || !translated.has(said)) return said || undefined;
  const missing = PAGE_LANGUAGES.filter((lang) => !translated.has(lang));
  return missing.length === 1 ? missing[0] : undefined;
}

/** Every version of a recipe page, the original first. */
export function recipeVersions(recipe: WithLanguages): PageVersion[] {
  const original = originalLanguage(recipe);
  const translated = PAGE_LANGUAGES.filter(
    (lang) => lang !== original && recipe.translations?.some(({ language_code: code }) => code === lang),
  );
  return [
    ...(original && /^[a-z]{2,3}$/.test(original) ? [{ code: original, path: originalPath(recipe) }] : []),
    ...translated.map((lang) => ({ code: lang as string, path: translatedPath(recipe, lang) })),
  ];
}
