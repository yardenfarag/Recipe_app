# ADR 049: The public site is served by Cloudflare

**Status:** Accepted
**Date:** 2026-12-27
**Deciders:** Yarden (product)
**Replaces:** the GitHub Pages parts of ADR 027 and ADR 031

## Context

GitHub Pages served the landing page, guides and legal pages, with Cloudflare's proxy in front. GitHub renews its certificate only while the domain points straight at it, so behind the proxy the renewal failed. The certificate expired on 2026-12-26 and the home page, privacy and terms answered with error 526 while `/app`, served by a Worker, kept working.

## Decision

- A Worker with static assets, `pinch-site` (`workers/site/`), serves what `npm run build:site` puts in `dist/`. `.github/workflows/deploy-web.yml` deploys it.
- It takes the routes `pinch-app.io/*` and `www.pinch-app.io/*`. The more specific routes of `pinch-web` and `pinch-share-page` still win.
- Addresses keep meaning what they meant on GitHub Pages (`workers/site/src/index.ts`).
- Routes rather than a Workers Custom Domain, so the DNS records stay as they are and the change needs no dashboard step.

## Consequences

- No certificate of ours sits between Cloudflare and a second host, so there is nothing to renew by hand.
- The DNS records for `pinch-app.io` and `www` must stay proxied. The addresses they point at are no longer used.
- The share Worker can't pass unknown paths on to the site with `fetch(request)`, so it answers 404 itself.
- Going back means removing the two routes from `pinch-site` in Cloudflare and reverting the change. GitHub Pages then needs a working certificate again.
