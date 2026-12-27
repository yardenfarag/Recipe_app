// The public site on pinch-app.io (ADR 049). Addresses mean what they meant on GitHub Pages, where the site
// used to be: store listings, emails and search engines hold them.

export type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };

const HOST = 'pinch-app.io';

function redirect(location: URL): Response {
  return new Response(null, { status: 301, headers: { Location: location.toString() } });
}

function fromSite(response: Response): Response {
  const copy = new Response(response.body, response);
  // The phone app's pictures load the fonts from another origin.
  copy.headers.set('Access-Control-Allow-Origin', '*');
  // How the routing check tells that this Worker answered (scripts/check-web-routing.mjs).
  copy.headers.set('X-Pinch-Site', 'worker');
  return copy;
}

export async function handleSiteRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  if (url.hostname === `www.${HOST}` || (url.hostname === HOST && url.protocol === 'http:')) {
    const target = new URL(url);
    target.protocol = 'https:';
    target.hostname = HOST;
    return fromSite(redirect(target));
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const asset = (pathname: string) => {
    const at = new URL(url);
    at.pathname = pathname;
    return env.ASSETS.fetch(new Request(at, request));
  };

  if (url.pathname.endsWith('/')) return fromSite(await asset(`${url.pathname}index.html`));

  const found = await asset(url.pathname);
  if (found.status !== 404) return fromSite(found);
  // /privacy is privacy.html.
  const page = await asset(`${url.pathname}.html`);
  if (page.status !== 404) return fromSite(page);
  // /guides/save-tiktok-recipes is the folder, with a slash.
  if ((await asset(`${url.pathname}/index.html`)).status !== 404) {
    const folder = new URL(url);
    folder.pathname = `${url.pathname}/`;
    return fromSite(redirect(folder));
  }
  // The "Page not found" page, with its 404.
  return fromSite(found);
}

export default { fetch: handleSiteRequest };
