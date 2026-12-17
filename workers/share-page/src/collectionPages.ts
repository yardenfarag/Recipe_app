// The recipe collections at pinch-app.io/recipes/: the page that lists them all, and one page per collection.
// Pure functions, like render.ts. One set of pages per app language: /recipes/… and /he/recipes/….

import { BROWSE_STRINGS } from './browseStrings';
import {
  ALL_RECIPES,
  type Collection,
  COLLECTION_GROUPS,
  collectionPath,
  COLLECTIONS,
  featuredIn,
  PET_TREATS,
  textOf,
} from './collections';
import {
  escapeHtml,
  FALLBACK_IMAGE,
  httpsUrl,
  listedPath,
  type ListedRecipe,
  page,
  promo,
  recipeCards,
  SITE_URL,
} from './render';
import { fill, PAGE_LANGUAGES, type PageLanguage, stringsFor } from './strings';
import { recipesPath } from './versions';

/** Opens the sidebar on wide screens; on a phone it stays one closed button. Runs before the page paints. */
const SIDEBAR_SCRIPT = `(function () {
  var box = document.querySelector('.filters'), wide = matchMedia('(min-width: 1024px)');
  function fit() { box.open = wide.matches; }
  wide.addEventListener('change', fit);
  fit();
})()`;

/**
 * Every collection by topic: a sidebar on a computer, a "Browse by category" button on a phone. Only the topic the
 * visitor is in is open, so it never reads as one long list. The links are in the HTML either way, which gives search
 * engines a way from each collection to all the others. The treats for pets come last, by themselves, once there are
 * enough of them (`linkTreats`).
 */
function sidebar(lang: PageLanguage, linkTreats: boolean, current?: Collection): string {
  const t = BROWSE_STRINGS[lang];
  const link = (collection: Collection) =>
    `<li><a href="${collectionPath(collection, lang)}"${collection === current ? ' aria-current="page"' : ''}>${escapeHtml(textOf(collection, lang).label)}</a></li>`;
  const openGroup = current ? current.group : 'meals';
  const groups = COLLECTION_GROUPS.map(
    (group) => `          <details${group === openGroup ? ' open' : ''}>
            <summary>${escapeHtml(t.groups[group])}</summary>
            <ul>${COLLECTIONS.filter((collection) => collection.group === group).map(link).join('')}</ul>
          </details>`,
  );
  return `      <details class="tile filters">
        <summary>${escapeHtml(t.browse)}</summary>
        <nav aria-label="${escapeHtml(t.categories)}">
          <ul>${link(ALL_RECIPES)}</ul>
${groups.join('\n')}${linkTreats ? `
          <ul>${link(PET_TREATS)}</ul>` : ''}
        </nav>
      </details>
      <script>${SIDEBAR_SCRIPT}</script>`;
}

/** The popular topics, each a photo with its name on it. */
function featuredTiles(photos: ReadonlyMap<string, string>, lang: PageLanguage): string {
  return `<ul class="topics">${featuredIn(lang).map((collection) => {
    const photo = httpsUrl(photos.get(collection.slug));
    const image = photo ? `<img src="${escapeHtml(photo)}" alt="" decoding="async" onerror="this.remove()" />` : '';
    return `<li><a href="${collectionPath(collection, lang)}">${image}<span>${escapeHtml(textOf(collection, lang).label)}</span></a></li>`;
  }).join('')}</ul>`;
}

/** /recipes/: a few popular topics as photos and the newest recipes, with every collection in the sidebar. */
export function renderRecipesPage(
  newest: ListedRecipe[],
  photos: ReadonlyMap<string, string> = new Map(),
  lang: PageLanguage = 'en',
  linkTreats = false,
): string {
  const t = BROWSE_STRINGS[lang];
  return page({
    lang,
    title: `${t.title} · Pinch`,
    description: t.intro,
    canonical: `${SITE_URL}${recipesPath(lang)}`,
    versions: PAGE_LANGUAGES.map((code) => ({ code, path: recipesPath(code) })),
    image: FALLBACK_IMAGE,
    ogType: 'website',
    indexable: true,
    body: `    <main class="wrap browse">
${sidebar(lang, linkTreats)}
      <div>
        <h1>${escapeHtml(t.heading)}</h1>
        <p class="lead">${escapeHtml(t.intro)}</p>
        ${featuredTiles(photos, lang)}
        <section class="group">
          <h2>${escapeHtml(t.newest)}</h2>
          ${newest.length ? recipeCards(newest, lang) : ''}
          <p class="all"><a class="btn btn-outline btn-sm" href="${collectionPath(ALL_RECIPES, lang)}">${escapeHtml(t.seeAll)}</a></p>
        </section>
      </div>
    </main>
    <div class="wrap">
${promo(stringsFor(lang), BROWSE_STRINGS[lang].promo)}
    </div>`,
  });
}

export interface CollectionPage {
  recipes: ListedRecipe[];
  /** Recipes in the whole collection, not only on this page. */
  total: number;
  pageNumber: number;
  pageCount: number;
  indexable: boolean;
  /** There are enough treats for pets to link to them (hasEnoughTreats in hub.ts). */
  linkTreats?: boolean;
}

/** Links to every page, so a crawler reaches any recipe in a few steps. */
function pageLinks(collection: Collection, pageNumber: number, pageCount: number, lang: PageLanguage): string {
  if (pageCount < 2) return '';
  const t = BROWSE_STRINGS[lang];
  const links = Array.from({ length: pageCount }, (_, index) => index + 1).map((n) =>
    n === pageNumber
      ? `<b aria-current="page">${n}</b>`
      : `<a href="${collectionPath(collection, lang, n)}" aria-label="${escapeHtml(fill(t.page, { n }))}">${n}</a>`,
  );
  return `<nav class="pages" aria-label="${escapeHtml(t.pages)}">${links.join('')}</nav>`;
}

/** The kosher and halal labels say nothing about certification, so those pages have their own note. So do treats. */
function noteUnder({ diet, treats }: Collection, lang: PageLanguage): string | undefined {
  const t = BROWSE_STRINGS[lang];
  if (treats) return stringsFor(lang).treatNote;
  if (!diet) return undefined;
  return diet === 'kosher' ? t.kosherNote : diet === 'halal' ? t.halalNote : t.dietNote;
}

/** /recipes/<slug>/ */
export function renderCollectionPage(collection: Collection, options: CollectionPage, lang: PageLanguage = 'en'): string {
  const { recipes, total, pageNumber, pageCount, indexable, linkTreats = false } = options;
  const s = stringsFor(lang);
  const t = BROWSE_STRINGS[lang];
  const { name, intro } = textOf(collection, lang);
  const note = noteUnder(collection, lang);
  const onPage = pageNumber > 1 ? fill(t.onPage, { n: pageNumber }) : '';
  const trail = [
    { name: s.recipes, item: `${SITE_URL}${recipesPath(lang)}` },
    { name, item: `${SITE_URL}${collectionPath(collection, lang)}` },
  ];
  return page({
    lang,
    title: `${name}${onPage} · Pinch`,
    // The count says "with calories", which treats don't have.
    description: collection.treats ? intro : `${intro} ${fill(t.count, { n: total })}${onPage}.`,
    canonical: `${SITE_URL}${collectionPath(collection, lang, pageNumber)}`,
    // Page 2 in another language holds other recipes, so the language menu always goes to page 1, and search engines
    // are told about the other languages on page 1 only.
    versions: PAGE_LANGUAGES.map((code) => ({ code, path: collectionPath(collection, code) })),
    alternates: pageNumber === 1,
    image: recipes.map((recipe) => httpsUrl(recipe.image_url)).find(Boolean) ?? FALLBACK_IMAGE,
    ogType: 'website',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name,
        numberOfItems: recipes.length,
        itemListElement: recipes.map((recipe, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: `${SITE_URL}${listedPath(recipe, lang)}`,
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: trail.map((step, index) => ({ '@type': 'ListItem', position: index + 1, ...step })),
      },
    ],
    indexable,
    body: `    <main class="wrap browse">
${sidebar(lang, linkTreats, collection)}
      <div>
        <nav class="crumbs" aria-label="${escapeHtml(t.breadcrumb)}"><a href="${recipesPath(lang)}">${escapeHtml(s.recipes)}</a></nav>
        <h1>${escapeHtml(name)}</h1>
        <p class="lead">${escapeHtml(intro)}</p>
        ${recipeCards(recipes, lang, 'h2')}
        ${pageLinks(collection, pageNumber, pageCount, lang)}
        ${note ? `<p class="note">${escapeHtml(note)}</p>` : ''}
      </div>
    </main>
    <div class="wrap">
${promo(stringsFor(lang), BROWSE_STRINGS[lang].promo)}
    </div>`,
  });
}
