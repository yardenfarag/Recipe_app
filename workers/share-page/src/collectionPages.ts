// The recipe collections at pinch-app.io/recipes/: the page that lists them all, and one page per collection.
// Pure functions, like render.ts. English only, as the collections are (see collections.ts).

import { ALL_RECIPES, type Collection, COLLECTION_GROUPS, COLLECTIONS, FEATURED, GROUP_NAMES, labelOf } from './collections';
import { escapeHtml, FALLBACK_IMAGE, httpsUrl, type ListedRecipe, page, promo, recipeCards, SITE_URL } from './render';
import { stringsFor } from './strings';

const s = stringsFor('en');

const HEADING = 'What do you feel like cooking?';
const TITLE = 'Recipes from cooking videos and food blogs';
const INTRO =
  'Recipes from TikTok, Instagram, YouTube and food blogs, written out with amounts, steps, time and calories. Each one links to its creator.';
const PROMO =
  'Pinch turns TikTok, Instagram and YouTube videos into recipes you can scale, shop for and cook from. Get the app to keep the ones you like.';
const DIET_NOTE =
  'Pinch works out the diet labels from each recipe’s ingredients. If you have an allergy, check the ingredients and the packaging yourself.';

export function collectionPath(collection: Collection, pageNumber = 1): string {
  return `/recipes/${collection.slug}/${pageNumber > 1 ? `?page=${pageNumber}` : ''}`;
}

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
 * engines a way from each collection to all the others.
 */
function sidebar(current?: Collection): string {
  const link = (collection: Collection) =>
    `<li><a href="${collectionPath(collection)}"${collection === current ? ' aria-current="page"' : ''}>${escapeHtml(labelOf(collection))}</a></li>`;
  const openGroup = current && current !== ALL_RECIPES ? current.group : 'meals';
  const groups = COLLECTION_GROUPS.map(
    (group) => `          <details${group === openGroup ? ' open' : ''}>
            <summary>${escapeHtml(GROUP_NAMES[group])}</summary>
            <ul>${COLLECTIONS.filter((collection) => collection.group === group).map(link).join('')}</ul>
          </details>`,
  );
  return `      <details class="tile filters">
        <summary>Browse by category</summary>
        <nav aria-label="Categories">
          <ul>${link(ALL_RECIPES)}</ul>
${groups.join('\n')}
        </nav>
      </details>
      <script>${SIDEBAR_SCRIPT}</script>`;
}

/** The popular topics, each a photo with its name on it. */
function featuredTiles(photos: ReadonlyMap<string, string>): string {
  return `<ul class="topics">${FEATURED.map((collection) => {
    const photo = httpsUrl(photos.get(collection.slug));
    const image = photo ? `<img src="${escapeHtml(photo)}" alt="" decoding="async" onerror="this.remove()" />` : '';
    return `<li><a href="${collectionPath(collection)}">${image}<span>${escapeHtml(labelOf(collection))}</span></a></li>`;
  }).join('')}</ul>`;
}

/** /recipes/: a few popular topics as photos and the newest recipes, with every collection in the sidebar. */
export function renderRecipesPage(newest: ListedRecipe[], photos: ReadonlyMap<string, string> = new Map()): string {
  return page({
    lang: 'en',
    title: `${TITLE} · Pinch`,
    description: INTRO,
    canonical: `${SITE_URL}/recipes/`,
    image: FALLBACK_IMAGE,
    ogType: 'website',
    indexable: true,
    body: `    <main class="wrap browse">
${sidebar()}
      <div>
        <h1>${escapeHtml(HEADING)}</h1>
        <p class="lead">${escapeHtml(INTRO)}</p>
        ${featuredTiles(photos)}
        <section class="group">
          <h2>Newest recipes</h2>
          ${newest.length ? recipeCards(newest, s) : ''}
          <p class="all"><a class="btn btn-outline btn-sm" href="${collectionPath(ALL_RECIPES)}">See all recipes</a></p>
        </section>
      </div>
    </main>
    <div class="wrap">
${promo(s, PROMO)}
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
}

/** Links to every page, so a crawler reaches any recipe in a few steps. */
function pageLinks(collection: Collection, pageNumber: number, pageCount: number): string {
  if (pageCount < 2) return '';
  const links = Array.from({ length: pageCount }, (_, index) => index + 1).map((n) =>
    n === pageNumber
      ? `<b aria-current="page">${n}</b>`
      : `<a href="${collectionPath(collection, n)}" aria-label="Page ${n}">${n}</a>`,
  );
  return `<nav class="pages" aria-label="Pages">${links.join('')}</nav>`;
}

/** /recipes/<slug>/ */
export function renderCollectionPage(collection: Collection, options: CollectionPage): string {
  const { recipes, total, pageNumber, pageCount, indexable } = options;
  const onPage = pageNumber > 1 ? `, page ${pageNumber}` : '';
  const trail = [
    { name: 'Recipes', item: `${SITE_URL}/recipes/` },
    { name: collection.name, item: `${SITE_URL}${collectionPath(collection)}` },
  ];
  return page({
    lang: 'en',
    title: `${collection.name}${onPage} · Pinch`,
    description: `${collection.intro} ${total} ${total === 1 ? 'recipe' : 'recipes'} with ingredients, steps and calories${onPage}.`,
    canonical: `${SITE_URL}${collectionPath(collection, pageNumber)}`,
    image: recipes.map((recipe) => httpsUrl(recipe.image_url)).find(Boolean) ?? FALLBACK_IMAGE,
    ogType: 'website',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: collection.name,
        numberOfItems: recipes.length,
        itemListElement: recipes.map((recipe, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: `${SITE_URL}/r/${encodeURIComponent(recipe.public_slug)}`,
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
${sidebar(collection)}
      <div>
        <nav class="crumbs" aria-label="Breadcrumb"><a href="/recipes/">Recipes</a></nav>
        <h1>${escapeHtml(collection.name)}</h1>
        <p class="lead">${escapeHtml(collection.intro)}</p>
        ${recipeCards(recipes, s, 'h2')}
        ${pageLinks(collection, pageNumber, pageCount)}
        ${collection.diet ? `<p class="note">${escapeHtml(DIET_NOTE)}</p>` : ''}
      </div>
    </main>
    <div class="wrap">
${promo(s, PROMO)}
    </div>`,
  });
}
