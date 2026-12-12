# Pinch

Pinch turns recipe videos and links into a calm, cookable kitchen on your phone — and now on the web too. Paste a URL from YouTube, Instagram, TikTok, Facebook, Pinterest, or the web; Pinch extracts ingredients and steps, saves them to your library, and helps you shop and cook along.

## New developer? Start here

Open **[`docs/onboarding/index.html`](docs/onboarding/index.html)** in a browser: double-click it, or run `open docs/onboarding/index.html` (macOS) or `start docs\onboarding\index.html` (Windows). It covers the architecture, the AI model per task, running the app on your PC and phone, the access you need, and how we work.

Or ask the AI agent in this repo (Claude Code, Cursor) for the **cookie tour** and it opens the guide for you.

## Why Pinch

- **Snap from a link** — extract a structured recipe instead of scrubbing a video
- **Your library** — search, tags, collections, favorites, and theme packs
- **Shopping list** — add ingredients and check them off at the store
- **Cook along** — play the source video beside the recipe
- **Sync** — sign in to save and keep recipes across devices (guests can try a few extractions)
- **i18n & units** — multiple languages and metric/imperial toggle

## Screenshots

Taken on the earlier web app. The phone app has bottom tabs instead of the left sidebar.

| Library | Recipe |
| --- | --- |
| ![Library — recipe grid with sidebar](docs/screenshots/library.png) | ![Recipe — ingredients and cook-along on the side](docs/screenshots/recipe.png) |

| Snap | List |
| --- | --- |
| ![Snap — paste a recipe link](docs/screenshots/snap.png) | ![List — shopping list](docs/screenshots/list.png) |

## Quick start

1. Install dependencies

   ```bash
   npm install
   ```

2. Copy env and fill Supabase values

   ```bash
   cp .env.example .env
   ```

3. Start the app

   ```bash
   npm start          # Expo dev server
   npm run web        # Web app (Next.js in web/; run npm ci in web/ first)
   npm run ios        # iOS (dev client / simulator)
   npm run android    # Android
   ```

4. Run tests

   ```bash
   npm test
   ```

## Web app (Next.js, `web/`)

The signed-in web app is a Next.js app in [`web/`](web/) ([ADR 026](docs/adr/026-web-app-foundations.md)), live at **https://pinch-app.io/app** on Cloudflare Workers ([ADR 027](docs/adr/027-web-app-hosting.md)). The Expo app in `src/` builds for phones only; its web version was replaced in PIN-147 and removed in PIN-148. `web/` has its own `package.json` and lockfile; the mobile app's Metro, type-check, lint and Vitest ignore it.

```bash
cd web
npm ci
cp .env.example .env.local   # then fill in the Supabase URL and key
npm run dev          # http://localhost:3000/app
npm test             # Vitest
npm run test:e2e     # Playwright, against local Supabase (start it first: npx supabase start)
npm run typecheck
npm run lint
npm run preview      # build the Worker with OpenNext and serve it locally in workerd
```

- CI runs test, type-check, lint and the Worker build in the `web` job of [`quality.yml`](.github/workflows/quality.yml), and the browser tests in `web-e2e`, against a local Supabase started in that job. The browser tests run on PRs only, split across four machines; deploys and releases skip them, so merge a PR rather than pushing to `master` directly.
- Sign-in returns to `<origin>/app/auth-callback` (Google) and `<origin>/app/reset-password` (reset emails). Every address the app runs on must be in Supabase → Authentication → URL Configuration → Redirect URLs, e.g. `https://pinch-app.io/app/**`.
- Every merge to `master` that touches `web/` deploys through [`deploy-web-app.yml`](.github/workflows/deploy-web-app.yml). It reuses the `EXPO_PUBLIC_SUPABASE_*` secrets as `NEXT_PUBLIC_*` and the `CLOUDFLARE_*` secrets of the share Worker, then checks every kind of address on pinch-app.io (`scripts/check-web-routing.mjs`).
- The app is built with `basePath: '/app'`. Links through `next/link` get the prefix automatically. Plain `/...` paths to files in `public/` need it written out.
- Its lockfile is `npm-shrinkwrap.json`, not `package-lock.json`. npm treats them the same; the Cloudflare build needs this name ([`shared/README.md`](shared/README.md) says why).
- OpenNext warns that Windows is not fully supported. `npm run dev` is fine; if `npm run preview` misbehaves, trust the CI build (Linux).

## Shared code (`shared/`)

Code that the mobile app and the web app both use lives once, in [`shared/`](shared/): recipe logic, the Supabase calls, types, the five language files and the theme packs. Both apps import it as `@shared/…`.

Nothing platform-specific may go in there: no React Native, Expo or Next.js imports, no `process.env`. `npm run lint` fails if it does. [`shared/README.md`](shared/README.md) has the rules, how to add a package, and how to move a module in.

## Website deploy (GitHub Pages + pinch-app.io)

The site root is a hand-written static landing page (`landing/index.html`), so crawlers get real HTML. The web app at `/app` is not part of this site: Cloudflare sends those addresses to the Worker above. GitHub builds the site. Visitors use `https://pinch-app.io`.

Workflow: [`.github/workflows/deploy-web.yml`](.github/workflows/deploy-web.yml) runs `npm run build:site` ([`scripts/build-web-site.mjs`](scripts/build-web-site.mjs)), which:

- Builds the landing page and a page per guide, once per language (`/`, `/es/`, `/he/`, `/ru/`, `/ar/`), from `landing/index.html`, `landing/guide.html`, `landing/strings/<lang>.json` and `content/guides/` (see [ADR 022](docs/adr/022-website-languages.md)), filling in the Supabase URL and key for the `web_intro_*` analytics
- Merges legal HTML (`privacy.html`, `terms.html`, `delete-account.html`, `delete-data.html`, `share.html`) into `dist/`
- Adds `.nojekyll`, `404.html` ("Page not found"; it first forwards the app's old root links, like `/auth-callback` and `/reset-password`, to `/app/…`), and a `CNAME` for `pinch-app.io`

Run `npm run build:site` locally to produce the same `dist/`.

Live URL: https://pinch-app.io

### Custom domain (GoDaddy)

In the GoDaddy DNS panel for `pinch-app.io`, point the apex at GitHub Pages:

| Host | Type | Value |
| --- | --- | --- |
| `@` | A | `185.199.108.153` |
| `@` | A | `185.199.109.153` |
| `@` | A | `185.199.110.153` |
| `@` | A | `185.199.111.153` |
| `www` | CNAME | `yardenfarag.github.io` |

Remove any GoDaddy parking records on `@` that conflict with those A records. After DNS propagates, GitHub Pages provisions HTTPS. Set those records before the next deploy so `pinch-app.io` is already answering when Pages starts serving it.

### Secrets & variables to configure

In the GitHub repo: **Settings → Secrets and variables → Actions**

| Name | Kind | Required | Notes |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Secret | Yes | Same as local `.env` |
| `EXPO_PUBLIC_SUPABASE_KEY` | Secret | Yes | Publishable/anon key (public in the bundle; still don’t commit it) |
| `EXPO_PUBLIC_CREDIT_PURCHASES_ENABLED` | Variable | No | `true` shows Buy in the web app (`deploy-web-app.yml`) |

Also ensure **Settings → Pages → Source** is **GitHub Actions**.

Do **not** put Edge Function secrets (`OPENROUTER_*`, YouTube, ScrapeCreators, Apple revoke keys) in this workflow — those stay in Supabase. See [`supabase/README.md`](supabase/README.md).

`EXPO_TOKEN` remains for EAS iOS/Android builds only.

### Supabase Auth redirects (web)

In Supabase → Authentication → URL Configuration, keep mobile `pinch://` entries and also allow:

- `https://pinch-app.io`
- `https://pinch-app.io/auth-callback`
- `https://pinch-app.io/reset-password`
- `https://pinch-app.io/app/**`
- Local web app: `http://localhost:3000/**`

Details are mirrored in [`.env.example`](.env.example).

## Legal

- [Privacy](https://pinch-app.io/privacy.html)
- [Terms](https://pinch-app.io/terms.html)
- [Delete account](https://pinch-app.io/delete-account.html)
- [Delete data](https://pinch-app.io/delete-data.html)

## Stack

Expo SDK 54 · Expo Router · NativeWind · Supabase · i18next

## Learn more

- [Expo docs](https://docs.expo.dev/)
- Backend / Edge Functions: [`supabase/README.md`](supabase/README.md)
