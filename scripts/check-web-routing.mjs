// Checks who answers each kind of address on pinch-app.io (ADR 027, PIN-147):
//   /app and /app/*          the web app (pinch-web Worker)
//   /, guides, legal, sitemaps   the site (pinch-site Worker, ADR 049)
//   /s/*, /r/*, app-link files   the share Worker
//   old root links (/auth-callback…) the site's 404.html, which forwards them to /app/…
//
//   node scripts/check-web-routing.mjs
//
// Read-only: plain GETs, no sign-in. Exits 1 if any check fails. The deploy workflow runs it after each deploy.
const origin = 'https://pinch-app.io';
// Only the web app's pages load files from here.
const APP_MARKER = '/app/_next/static';

// One of each kind of address the app has or had. They are pages (200) or its "not found" (404).
const APP_PATHS = [
  '/app',
  '/app/',
  '/app/recipe/00000000-0000-0000-0000-000000000000',
  '/app/recipe/edit',
  '/app/recipe/preview',
  '/app/hub',
  '/app/hub/00000000-0000-0000-0000-000000000000',
  '/app/s/not-a-real-token',
  '/app/add',
  '/app/list',
  '/app/cookbook',
  '/app/settings',
  '/app/settings/credits?checkout_id=test',
  '/app/settings/recipe',
  '/app/auth',
  '/app/auth-callback',
  '/app/reset-password',
  '/app/welcome',
  '/app/onboarding',
  '/app/first-recipes',
  '/app/admin/dashboard',
];

// Addresses that moved (PIN-146).
const APP_REDIRECTS = [
  ['/app/favorites', '/app/?favorites=1'],
  ['/app/legal/privacy', 'https://pinch-app.io/privacy.html'],
];

const failures = [];
let passed = 0;

// App pages follow redirects (Next takes the trailing slash off /app/); the rest don't.
async function get(path, follow = false) {
  const response = await fetch(new URL(path, origin), {
    redirect: follow ? 'follow' : 'manual',
    headers: { 'User-Agent': 'pinch-routing-check' },
  });
  const body = response.status >= 300 && response.status < 400 ? '' : await response.text();
  return { status: response.status, type: response.headers.get('content-type') ?? '', body, location: response.headers.get('location'), site: response.headers.get('x-pinch-site') };
}

async function check(path, test, follow = false) {
  try {
    const result = await get(path, follow);
    const problem = test(result);
    if (problem) failures.push(`${path}: ${problem} (HTTP ${result.status})`);
    else passed += 1;
  } catch (error) {
    failures.push(`${path}: ${error.message}`);
  }
}

const appPage = ({ status, body }) => {
  if (status >= 500) return 'server error';
  if (status !== 200 && status !== 404) return 'expected a page or "not found"';
  if (!body.includes(APP_MARKER)) return 'not the app';
  return null;
};

const checks = APP_PATHS.map((path) => check(path, appPage, true));

for (const [path, target] of APP_REDIRECTS) {
  checks.push(
    check(path, ({ status, location }) => {
      if (status !== 307 && status !== 308) return 'expected a redirect';
      const resolved = new URL(location, origin + path).href;
      return resolved === new URL(target, origin).href ? null : `redirects to ${resolved}`;
    }),
  );
}

const ok = (status, contentType, marker) => (r) => {
  if (r.status !== status) return `expected HTTP ${status}`;
  if (!r.type.startsWith(contentType)) return `expected ${contentType}, got ${r.type}`;
  if (marker && !r.body.includes(marker)) return `missing ${JSON.stringify(marker)}`;
  if (r.body.includes(APP_MARKER)) return 'served by the web app';
  return null;
};
checks.push(
  // The site
  check('/', ok(200, 'text/html', '<h1')),
  check('/he/', ok(200, 'text/html', '<h1')),
  check('/guides/save-tiktok-recipes/', ok(200, 'text/html', '<h1')),
  check('/privacy.html', ok(200, 'text/html')),
  check('/terms.html', ok(200, 'text/html')),
  check('/sitemap.xml', ok(200, 'application/xml')),
  check('/llms.txt', ok(200, 'text/plain')),
  check('/robots.txt', ok(200, 'text/plain')),
  // Old root links: 404.html forwards them to /app/… in the browser.
  check('/auth-callback', ok(404, 'text/html', "'/app' + path")),
  check('/reset-password', ok(404, 'text/html', "'/app' + path")),
  // The share Worker. Unknown tokens and slugs get its own "not available" page.
  check('/s/not-a-real-token', ok(404, 'text/html', 'Pinch')),
  check('/c/not-a-real-token', ok(404, 'text/html', 'Pinch')),
  check('/r/not-a-real-slug', ok(404, 'text/html', 'Pinch')),
  check('/he/r/not-a-real-slug', ok(404, 'text/html', 'lang="he"')),
  check('/recipes/', ok(200, 'text/html', '<h1')),
  check('/he/recipes/', ok(200, 'text/html', 'lang="he"')),
  check('/sitemap-recipes.xml', ok(200, 'application/xml')),
  check('/sitemap-recipes-he.xml', ok(200, 'application/xml')),
  check('/apple-app-site-association', ok(200, 'application/json', 'applinks')),
  check('/.well-known/apple-app-site-association', ok(200, 'application/json', 'applinks')),
  check('/.well-known/assetlinks.json', ok(200, 'application/json', 'com.pinch.myapp')),
);

// Only the website's own deploy asks for these: the web app's deploy may run this before the site Worker is up.
if (process.env.EXPECT_SITE_WORKER === 'true') {
  const fromSiteWorker = (status, location) => (r) => {
    if (r.status !== status) return `expected HTTP ${status}`;
    if (r.site !== 'worker') return 'not answered by the site Worker';
    return location && r.location !== location ? `redirects to ${r.location}` : null;
  };
  checks.push(
    check('/', fromSiteWorker(200)),
    check('/privacy.html', fromSiteWorker(200)),
    check('/privacy', fromSiteWorker(200)),
    check('/guides/save-tiktok-recipes', fromSiteWorker(301, `${origin}/guides/save-tiktok-recipes/`)),
    check('https://www.pinch-app.io/privacy.html', fromSiteWorker(301, `${origin}/privacy.html`)),
  );
}

await Promise.all(checks);

if (failures.length) {
  console.error(`${failures.length} failed, ${passed} passed (${origin}):`);
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  process.exit(1);
}
console.log(`All ${passed} checks passed (${origin}).`);
