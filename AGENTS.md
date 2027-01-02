# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

# Backend changes (migrations, Edge Functions)

Production is the only Supabase project; there is no staging (a cost decision, so don't propose one). Merging to `master` deploys migrations and every function through `.github/workflows/deploy-backend.yml`.

- Deploy only by merging. Hand the user a PR instead of running `supabase db push`, `supabase functions deploy`, MCP `apply_migration` or migration SQL against production.
- Before merging, test with one of the paths in `supabase/README.md` → "Testing backend changes": local Supabase (the default), a `-preview` function for changes that need real data, or provider sandboxes for webhooks. Tell the user which one you used.
- Write migrations expand-then-contract, with a timestamp newer than every existing one. After any migration change, run `npm run db:types` (local Supabase started) and commit the regenerated `database.types.ts`; CI fails otherwise.
- Before writing or changing an Edge Function or a `_shared` module, read `docs/adr/024-backend-conventions.md`. It covers where files go, the handler wrapper, error shapes and data access.

# Web app (`web/`)

The web app at `pinch-app.io/app` is the Next.js app in `web/`. The Expo app in `src/` is iOS and Android only: no `Platform.OS === 'web'`, no `.web.tsx` files, no `react-native-web`. Check its UI changes on a phone or simulator. Decisions are in `docs/adr/026-web-app-foundations.md` and `docs/adr/027-web-app-hosting.md`.

- It is a separate npm project. Run its commands from `web/`: `npm ci`, `npm run dev`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run preview`.
- Browser tests (`npm run test:e2e`, Playwright) run only against local Supabase (`npx supabase start` at the repo root). `web/e2e/env.mjs` refuses any other address. Never point them at production.
- Signed-in pages go in `web/app/(signed-in)/`; its layout sends signed-out visitors to sign-in and back, and wraps them in the app shell (navigation, account menu). The session lives in the browser, so read it with `useAuth()`, not on the server.
- A screen starts with `<PageHeader>` (heading and browser tab title) and uses the kit in `web/components/ui/`: Button, IconButton, Chip, Checkbox (and CheckMark), SegmentedControl, Stepper, Tile (and PhotoTile, StatTile, FactTile, TileLabel, TileBadge), TextField, Dialog, ConfirmDialog, Sheet, Tooltip, toasts (`showToast` from `@shared/lib/toast`), Skeleton, ErrorState, EmptyState, LoadingState. Don't add another component library.
- A page or list that loads shows its outline (`web/components/PageSkeletons.tsx`, on the phone `src/components/PageSkeletons.tsx`); spinners are for buttons and actions under way. An empty place always has an `EmptyState` with the button that fills it, and a failed one an `ErrorState` with Try again (PIN-197, PIN-198). Both apps have all of these.
- The phone keeps a copy of the Library to open on, offline too: `docs/adr/036-saved-copy-on-the-phone.md`. Code in `src/` that changes a recipe must update that copy too.
- Changes show on screen at once and are put back with an error toast if saving fails, in both apps: `docs/adr/037-changes-show-at-once.md`. The shopping list, pantry, collections, plan and recipe changes go through the shared stores in `shared/lib/`. Don't wait for the server, or undo by hand, in a screen.
- The look is "Night Market" (PIN-160): flat pages built from tiles (`rounded-tile`, a hairline `border-border`, no shadow), headings and big numbers in Space Grotesk (`font-display`; every `h1`–`h3` gets it), body text in Inter. The whole kit is on one page at `/app/admin/kit`.
- Colours come from the theme packs: use the Tailwind tokens (`bg-surface`, `text-muted`, `bg-primary text-on-primary`, `border-border`, `text-danger`…), never hex values or Tailwind's own palette, or the seven themes and dark mode break. For brand-coloured words use `text-primary-text` and `text-accent-text` (they pass contrast on every surface; `text-primary` does not on all of them). Over a photo use `text-on-scrim`, `text-on-scrim-muted` and `bg-scrim`, which stay the same in light and dark. A new colour role goes in every pack in `shared/constants/themes.ts` and in the pairs in `themes.test.ts`.
- Layout uses logical properties only (`ms-`, `pe-`, `start-`, `end-`, `border-e`, `text-start`), so Hebrew and Arabic flip without special cases. Icons that point a direction get `rtl:rotate-180`.
- New strings go in all five files in `shared/i18n/locales/`; the locale test fails otherwise.
- For UI changes, look at the result: `SCREENSHOTS=<folder> npm run test:e2e -- screenshots` (local Supabase running) shows phone, tablet and desktop in English and Hebrew, light and dark.
- Next.js here is newer than your training data. Read `web/AGENTS.md` and the guides in `web/node_modules/next/dist/docs/` before writing code.
- Cache Components stay off: OpenNext does not fully support them on Cloudflare yet.
- Don't copy code from `src/` into `web/`. Code both apps need goes in `shared/` (next section).
- The lockfile in `web/` is `npm-shrinkwrap.json`. Never add a `package-lock.json` there: the Cloudflare build breaks (`shared/README.md` says why).
- A change that touches `metro.config.js` or the root configs must still pass `npx expo export -p android` and `-p ios`.

# Shared code (`shared/`)

`shared/` holds what the mobile app and the web app both use: recipe logic, the Supabase calls, types, the language files, the theme packs. Read `shared/README.md` before adding or moving a file there.

- Import it as `@shared/…` from `src/` and `web/`. Inside `shared/`, use relative imports.
- No `react-native`, `expo-*`, `next`, `react`, `@/…`, `process.env` or `__DEV__` in `shared/`. Root `npm run lint` fails on them. Take platform things as parameters.
- Only the packages in `shared/packages.json` may be imported there. Both apps must install each one at the same version.
- A change in `shared/` affects both apps. Run the root checks and the `web/` checks, and the Android and iOS exports.

# Onboarding

**Cookie tour**: `docs/onboarding/index.html` is the developer guide (architecture, AI model per task, local setup, workflow). When asked for the "cookie tour", open it in the user's browser (`open` on macOS, `start` on Windows, `xdg-open` on Linux) and offer to walk through it.
