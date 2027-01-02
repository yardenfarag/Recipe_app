# ADR 058: We keep small copies of recipe photos

**Status:** Proposed (PIN-258)
**Date:** 2027-01-02
**Deciders:** Yarden (to accept)

## Context

Both apps loaded the full photo everywhere: a 1215 × 2160 cover in a 30-pixel circle, in a 72-pixel row and in a card 170 to 260 pixels wide. PIN-176 made covers large on purpose, for the recipe page, so the lists pay for it. The first Library screen on a computer downloaded about 8 MB.

ADR 027 left resizing off because it is a paid service. The limit still holds: no new monthly cost.

## Decision

**Our own server makes three copies of each photo and keeps them next to it** in the same bucket: `web/abc.jpg` has `web/abc.jpg.card.jpg` (short side 520), `.row.jpg` (200) and `.dot.jpg` (80).

- **A queue does it, not the import.** A trigger on `recipes` and `recipe_cards` queues a new photo; `make-cover-copies` runs every minute while one waits. Reading a photo in plain JavaScript takes about half a second of the 2 seconds of computing a function gets, and `extract-recipe` has its memory full of video. A photo that kills the run is tried four times, then left alone.
- **No column and no new field.** The apps work the address out (`shared/lib/coverSizes.ts`), ask for the copy, and go on to the full photo when it isn't there. So the Hub's queries, shares, the phone's saved copy (ADR 036) and old app versions need no change.
- **The recipe page shows the full photo.** The card's copy is there first, so the photo still grows from the card (PIN-196). Without a connection the phone shows the copy when it never loaded the full one.
- **The same two libraries as before** (`jpeg-js`, `fast-png`). They read JPEG and PNG up to 5 megapixels. WebP, AVIF, larger photos, photos stored on their side and print colours keep only the full size.
- **Photos from before this are not queued.** `backfill-cover-copies` (admin only) does them, when we decide: `supabase/README.md`.

## Options we didn't take

Prices read on 2027-01-02.

| Option | Cost | Why not |
|---|---|---|
| Supabase image transformations | Pro plan or above: 100 photos a month included, then $5 for each 1,000, counted again every month | We have over 1,000 photos |
| Cloudflare Images by address (`/cdn-cgi/image/`), or Next.js images through it | 5,000 sizes a month free, after which new ones fail; on the paid plan $0.50 for each 1,000 over that | Needs a switch in the Cloudflare account, and breaks at a limit. The best next step if WebP photos turn out to matter |
| Making the copies in the app that uploads the photo | Free | Most covers come from links and never pass through the app |
| Making them during the import | Free | See above: the import has neither the memory nor the time |

## Consequences

- A new photo is loaded in full for a minute or two.
- Until the backfill has run, each old photo costs one failed request (a few hundred bytes) for each visit, before the full one.
- About 100 KB of storage for each photo.
- Deleting a photo must delete its copies: `coverCopyPaths`. Deleting an account already does, by folder.
- A new size means a new copy for every photo: change `COVER_COPIES`, `coverSizes.ts` and the rule in `cover_copy_path`, and run the backfill.
