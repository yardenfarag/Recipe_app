// Cloudflare Worker on pinch-app.io/s/*, /c/*, /m/*, /r/* and /recipes*, the last two also under each language
// (/he/r/*, /he/recipes*), /sitemap-recipes* and /.well-known/* (PIN-9, PIN-110, PIN-124). These are made on
// request: private share pages (/s/, /c/ for a collection and /m/ for an event's menu, noindex), public Hub recipe pages (/r/, indexed),
// the collections that list them (/recipes/) and the recipe sitemaps. It also serves the app-link verification files (appLinks.ts)
// and, once a day, sends changed Hub pages to IndexNow. Any other path under these routes is a 404: the rest of
// the site is the pinch-site Worker (ADR 049), which a fetch from here wouldn't reach.

import { handleAppLinkRequest } from './appLinks';
import { renderCollectionPage, renderRecipesPage } from './collectionPages';
import { isPetTreat } from '../../../shared/lib/petTreats';
import { ALL_RECIPES, collectionBySlug, collectionPath, MIN_COLLECTION } from './collections';
import {
  COLLECTION_PAGE_SIZE,
  fetchCollection,
  fetchFeaturedPhotos,
  fetchHubRecipe,
  fetchRelated,
  hasEnoughTreats,
  isCompleteTranslation,
  isIndexable,
  recipeSitemap,
  submitChangedRecipes,
  type SupabaseEnv,
} from './hub';
import { menuLanguage, renderMenuNotice, renderMenuPage, type SharedMenu } from './menu';
import {
  hubPageUrl,
  renderHubPage,
  renderNotFoundPage,
  renderSharePage,
  renderUnavailablePage,
  type SharedRecipe,
  type SharedVersion,
} from './render';
import { renderSharedCollectionNotice, renderSharedCollectionPage, type SharedCollection, sharedCollectionLanguage } from './sharedCollection';
import { type PageLanguage, pickLanguage } from './strings';
import { originalLanguage, originalPath, recipesPath, translatedPath } from './versions';

export type Env = SupabaseEnv;

// recipe-share tokens are 18 random bytes, base64url (24 chars).
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

type ShareLookup = { status: 'ok'; recipe: SharedRecipe; version?: SharedVersion } | { status: 'not_found' } | { status: 'error' };
type SharedCollectionLookup = { status: 'ok'; collection: SharedCollection } | { status: 'not_found' } | { status: 'error' };
type MenuLookup = { status: 'ok'; menu: SharedMenu } | { status: 'not_found' } | { status: 'error' };

/** Asks one of our functions. Null for "not there", undefined when it didn't answer properly. */
async function ask(env: Env, name: string, body: object): Promise<Record<string, unknown> | null | undefined> {
  const base = (env.SUPABASE_URL ?? '').replace(/\/$/, '');
  if (!base || !env.SUPABASE_KEY) return undefined;

  try {
    const response = await fetch(`${base}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: env.SUPABASE_KEY,
        Authorization: `Bearer ${env.SUPABASE_KEY}`,
      },
      body: JSON.stringify(body),
    });
    if (response.status === 404) return null;
    if (!response.ok) return undefined;
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export async function fetchShare(env: Env, token: string): Promise<ShareLookup> {
  const data = await ask(env, 'recipe-share', { action: 'get', token });
  if (data === null) return { status: 'not_found' };
  const recipe = data?.recipe as SharedRecipe | undefined;
  if (typeof recipe?.title !== 'string') return { status: 'error' };
  const version = data?.version;
  // Only the sender's own version has one. Links from before it don't.
  return typeof version === 'object' && version !== null ? { status: 'ok', recipe, version } : { status: 'ok', recipe };
}

export async function fetchMenu(env: Env, token: string): Promise<MenuLookup> {
  const data = await ask(env, 'event-share', { token });
  if (data === null) return { status: 'not_found' };
  const menu = data?.event as SharedMenu | undefined;
  return typeof menu?.name === 'string' && Array.isArray(menu.dishes) ? { status: 'ok', menu } : { status: 'error' };
}

export async function fetchSharedCollection(env: Env, token: string): Promise<SharedCollectionLookup> {
  const data = await ask(env, 'collection-share', { action: 'get', token });
  if (data === null) return { status: 'not_found' };
  const collection = data?.collection as SharedCollection | undefined;
  return typeof collection?.name === 'string' && Array.isArray(collection.recipes) ? { status: 'ok', collection } : { status: 'error' };
}

function html(body: string, status: number, cacheControl: string): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      // Share links are private by intent: never in search results (PIN-110).
      'X-Robots-Tag': 'noindex',
      // Links out (store, source video) don't carry the share token.
      'Referrer-Policy': 'no-referrer',
      // The page text follows the browser language.
      Vary: 'Accept-Language',
    },
  });
}

/**
 * Headers for a Hub page. One language per URL, whatever the browser asks for, so search engines
 * see the same page every crawl. Creators see the visit came from pinch-app.io.
 */
function hubHtml(body: string, status: number, cacheControl: string, indexable: boolean): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  };
  if (!indexable) headers['X-Robots-Tag'] = 'noindex';
  return new Response(body, { status, headers });
}

function methodNotAllowed(): Response {
  return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
}

function redirect(location: string, status: 301 | 302, maxAge: number): Response {
  return new Response(null, { status, headers: { Location: location, 'Cache-Control': `public, max-age=${maxAge}` } });
}

/** How long a Hub page may stay in a cache. A minute when it was made without `treat_for` (askAboutTreats in hub.ts). */
const hubCache = (early: boolean) => `public, max-age=${early ? 60 : 3600}`;

function hubUnavailable(lang: PageLanguage): Response {
  const response = hubHtml(renderNotFoundPage(lang, 'hub'), 503, 'no-store', false);
  response.headers.set('Retry-After', '60');
  return response;
}

/** /r/<slug> is the recipe as it was written; /he/r/<slug> is its translation into Hebrew. */
export async function handleHubRequest(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^(?:\/(en|es|he|ru|ar))?\/r\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();

  const asked = match[1] as PageLanguage | undefined;
  const notFound = () => hubHtml(renderNotFoundPage(asked, 'hub'), 404, 'public, max-age=300', false);
  let slug: string;
  try {
    slug = decodeURIComponent(match[2]).toLowerCase();
  } catch {
    return notFound();
  }

  const lookup = await fetchHubRecipe(env, slug, asked);
  if (lookup.status === 'not_found') return notFound();
  if (lookup.status === 'error') return hubUnavailable(asked ?? 'en');

  const { recipe, early } = lookup;
  const translation = recipe.translation?.[0];
  if (asked && !translation) {
    // Written in that language, so the original is the page. Or not translated yet: it may be tomorrow.
    const isOriginal = originalLanguage(recipe) === asked;
    return redirect(hubPageUrl(recipe), isOriginal ? 301 : 302, isOriginal ? 86400 : 300);
  }
  // One URL per page: an old title, a trailing slash or upper case goes to the canonical slug.
  if (url.pathname !== (asked ? translatedPath(recipe, asked) : originalPath(recipe))) {
    return redirect(hubPageUrl(recipe, asked), 301, 86400);
  }
  const indexable = isIndexable(recipe) && (!translation || isCompleteTranslation(recipe, translation));
  const lang = asked ?? pickLanguage(null, originalLanguage(recipe));
  const [related, linkTreats] = await Promise.all([
    fetchRelated(env, recipe, lang),
    isPetTreat(recipe) && hasEnoughTreats(env, lang),
  ]);
  return hubHtml(renderHubPage(recipe, lang, indexable, related, linkTreats), 200, hubCache(early), indexable);
}

/**
 * /recipes/ lists the collections; /recipes/<slug>/ is one of them, 48 recipes a page (?page=2). The other languages
 * have the same pages at /he/recipes/ and so on.
 */
export async function handleCollectionRequest(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^(?:\/(es|he|ru|ar))?\/recipes(?:\/([^/]*)\/?)?$/.exec(url.pathname);
  if (!match) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();

  const lang = (match[1] as PageLanguage | undefined) ?? 'en';
  const slug = (match[2] ?? '').toLowerCase();
  const notFound = () => hubHtml(renderNotFoundPage(lang, 'hub'), 404, 'public, max-age=300', false);
  const collection = slug ? collectionBySlug(slug) : undefined;
  if (slug && !collection) return notFound();
  // One address per page: lower case, with a slash at the end.
  const path = collection ? collectionPath(collection, lang) : recipesPath(lang);
  if (url.pathname !== path) return redirect(`${url.origin}${path}${url.search}`, 301, 86400);

  if (!collection) {
    // The links to the collections are the point of this page, so it shows without the newest recipes too.
    const [newest, photos, linkTreats] = await Promise.all([
      fetchCollection(env, ALL_RECIPES, 1, 8, lang),
      fetchFeaturedPhotos(env, lang),
      hasEnoughTreats(env, lang),
    ]);
    const body = renderRecipesPage(newest?.recipes ?? [], photos, lang, linkTreats);
    return hubHtml(body, 200, newest ? hubCache(newest.early) : 'no-store', true);
  }

  const asked = url.searchParams.get('page') ?? '1';
  if (!/^[1-9]\d{0,3}$/.test(asked)) return notFound();
  const pageNumber = Number(asked);
  const [found, enough] = await Promise.all([
    fetchCollection(env, collection, pageNumber, COLLECTION_PAGE_SIZE, lang),
    !collection.treats && hasEnoughTreats(env, lang),
  ]);
  if (!found) return hubUnavailable(lang);
  if (!found.recipes.length) return notFound();
  const indexable = found.total >= MIN_COLLECTION;
  const pageCount = Math.ceil(found.total / COLLECTION_PAGE_SIZE);
  const linkTreats = collection.treats ? indexable : enough;
  const body = renderCollectionPage(collection, { ...found, pageNumber, pageCount, indexable, linkTreats }, lang);
  return hubHtml(body, 200, hubCache(found.early), indexable);
}

export async function handleSitemapRequest(request: Request, env: Env): Promise<Response | null> {
  const match = /^\/sitemap-recipes(?:-(en|es|he|ru|ar))?\.xml$/.exec(new URL(request.url).pathname);
  if (!match) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();
  const sitemap = await recipeSitemap(env, match[1] as PageLanguage | undefined);
  if (!sitemap) return new Response('Sitemap unavailable', { status: 503, headers: { 'Retry-After': '300' } });
  return new Response(request.method === 'HEAD' ? null : sitemap, {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}

export async function handleShareRequest(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const match = /^\/s\/([^/]+)\/?$/.exec(url.pathname);
  if (!match) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();

  const acceptLanguage = request.headers.get('Accept-Language');
  const notFound = () => html(renderNotFoundPage(pickLanguage(acceptLanguage)), 404, 'public, max-age=300');

  let token: string;
  try {
    token = decodeURIComponent(match[1]);
  } catch {
    return notFound();
  }
  if (!TOKEN_PATTERN.test(token)) return notFound();

  const share = await fetchShare(env, token);
  if (share.status === 'not_found') return notFound();
  if (share.status === 'error') {
    const response = html(renderUnavailablePage(token, pickLanguage(acceptLanguage)), 503, 'no-store');
    response.headers.set('Retry-After', '60');
    return response;
  }
  // Revoking a link must take effect quickly, so caches keep a page for a minute at most.
  const lang = pickLanguage(acceptLanguage, share.recipe.source_language);
  return html(renderSharePage(share.recipe, token, lang, share.version), 200, 'public, max-age=60');
}

/** /m/<token> is the menu of an event, for its guests (PIN-223). */
export async function handleMenuRequest(request: Request, env: Env): Promise<Response | null> {
  const match = /^\/m\/([^/]+)\/?$/.exec(new URL(request.url).pathname);
  if (!match) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();

  const acceptLanguage = request.headers.get('Accept-Language');
  const lang = pickLanguage(acceptLanguage);
  // Nothing in a token needs escaping, so one that is escaped isn't a token.
  const lookup: MenuLookup = TOKEN_PATTERN.test(match[1]) ? await fetchMenu(env, match[1]) : { status: 'not_found' };
  if (lookup.status === 'not_found') return html(renderMenuNotice('gone', lang), 404, 'public, max-age=60');
  if (lookup.status === 'error') {
    const response = html(renderMenuNotice('failed', lang), 503, 'no-store');
    response.headers.set('Retry-After', '60');
    return response;
  }
  // The host can still change the menu, and the page shows it as it is now: a minute in a cache at most.
  const { menu } = lookup;
  return html(renderMenuPage(menu, match[1], pickLanguage(acceptLanguage, menuLanguage(menu))), 200, 'public, max-age=60');
}

/** /c/<token> is a collection someone shared (PIN-220). Not the public lists at /recipes/. */
export async function handleSharedCollectionRequest(request: Request, env: Env): Promise<Response | null> {
  const match = /^\/c\/([^/]+)\/?$/.exec(new URL(request.url).pathname);
  if (!match) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return methodNotAllowed();

  const acceptLanguage = request.headers.get('Accept-Language');
  const lang = pickLanguage(acceptLanguage);
  const token = match[1];
  const lookup: SharedCollectionLookup = TOKEN_PATTERN.test(token) ? await fetchSharedCollection(env, token) : { status: 'not_found' };
  if (lookup.status === 'not_found') return html(renderSharedCollectionNotice('gone', lang), 404, 'public, max-age=60');
  if (lookup.status === 'error') {
    const response = html(renderSharedCollectionNotice('failed', lang), 503, 'no-store');
    response.headers.set('Retry-After', '60');
    return response;
  }
  // Deleting the collection turns the link off: a minute in a cache at most.
  const { collection } = lookup;
  const shown = pickLanguage(acceptLanguage, sharedCollectionLanguage(collection));
  return html(renderSharedCollectionPage(collection, token, shown), 200, 'public, max-age=60');
}

/** How far back the daily IndexNow run looks: a day plus slack for a late or failed run. */
const INDEXNOW_WINDOW_MS = 26 * 60 * 60 * 1000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (
      handleAppLinkRequest(request) ??
      (await handleShareRequest(request, env)) ??
      (await handleSharedCollectionRequest(request, env)) ??
      (await handleMenuRequest(request, env)) ??
      (await handleHubRequest(request, env)) ??
      (await handleCollectionRequest(request, env)) ??
      (await handleSitemapRequest(request, env)) ??
      new Response('Not found', { status: 404 })
    );
  },

  // Cron trigger (wrangler.toml): new and changed Hub recipes reach Bing within hours.
  async scheduled(controller: { scheduledTime: number }, env: Env): Promise<void> {
    console.log(await submitChangedRecipes(env, new Date(controller.scheduledTime - INDEXNOW_WINDOW_MS)));
  },
};
