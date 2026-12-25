# ADR 048: Sharing a collection with a link

**Status:** Proposed
**Date:** 2026-12-24
**Deciders:** Yarden (the link updates only when shared again; up to 50 recipes; a collection is needed first)

## Context

People send each other sets of recipes ("my Shabbat recipes"), but Pinch could only share one recipe at a time (PIN-220). An event's menu (ADR 038) puts several recipes behind one link, but it is read live and there is nothing to save.

## Decision

- **The link shows a copy**, made when the owner taps Share. Sharing again keeps the link and updates the copy, as for a single recipe. Later edits stay private until then.
- **The copies are the single share's snapshots** (`snapshotFromRecipe`), one row per recipe in `collection_share_recipes`. Notes, cooked photos, and who the owner is never leave the server. A recipe the cook changed is marked as a cook's own version, without listing what changed (ADR 042).
- **Deleting turns things off.** Deleting the collection or the account deletes the link. Deleting a recipe takes it out of the link, since a deleted recipe should not stay public.
- **Up to 50 recipes, the ones added last.** The owner is told when the collection has more.
- **Saving never makes a second copy.** Each copy gets a fixed id made from the shared recipe and the person, so a repeated or doubled request can't save twice. A recipe from the same page as one they already have counts as that one.
- **"Save all" makes a collection.** If the name is taken, it becomes "Name (2)": their own collection is never mixed with someone else's. Saving all again adds to the one made before.
- **Saving is free and calls no AI.** Translations are only copied when they exist already.
- **One function, `collection-share`,** is the only way to the tables. They have no client policies.
- **The address is `/c/<token>`.** `workers/share-page/src/sharedCollection.ts` draws the preview page; a recipe on it opens in the web app, which needs no account to read.
- **Measured like single shares:** `collection_shared`, `collection_link_opened`, `collection_save_tapped`, and `collection_share_saves` for what was saved.

## Alternatives

- **A live link.** Rejected: an owner would publish every later change without noticing.
- **Refusing more than 50.** Rejected: the owner would have to split the collection to share anything.
- **Reusing `recipe_shares`, a link per recipe.** Rejected: one Share would create up to 50 public links, each to be turned off.

## Consequences

- The installed apps don't claim `/c/*` yet, because claiming it is a native change that needs a store release. Until then a tapped link opens the page, and its button opens the app. For the release, add `/c/` to `app.json` (Android) and to `workers/share-page/src/appLinks.ts` once that version is out.
- An app version without the screen can't open the link, so publish the phone update soon after the deploy.
- There is no "stop sharing" button. Deleting the collection does it.
