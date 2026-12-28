# ADR 054: Failed imports are kept, and an admin makes them good

**Status:** Proposed (PIN-251, part 1)
**Date:** 2026-12-28
**Deciders:** Yarden (to accept)

## Context

When a link can't be read, the cook leaves without the recipe. In the last week of December 2026 we made three of these good by hand: found the link in the function logs, got the recipe, copied it into the cook's Library with SQL and wrote them a message. The link wasn't saved anywhere we could look it up, and every step could be done wrong or twice.

Part 1 (this ADR) is a page that does it. Part 2 will be an agent that prepares the recipe and the words. What it may do is decided here, before it exists.

## Decision

**extract-recipe keeps the link of a failed import** in `failed_imports`: one row (a case) per cook and link, with the reason, the number of tries and the app's language.

- **What counts:** a link we couldn't load, or an import that broke on our side. Not "no recipe found", "not food" or a wrong link, and not photos, PDFs or typed texts.
- **The same post is one case** whatever its link carries after the "?". Where the post's id is known, only the plain address is kept, without the id of whoever shared it.
- **If a later try works, the case closes itself.**
- **Kept 30 days after the last try**, then deleted by a cron job. It also goes with the account. The privacy policy says so.
- A cook has at most 50 cases, so a script can't fill the table.
- Writing a case never changes how the import ends.

**One database function sends, and it is the only way.** `admin_send_failed_import` takes the case, a recipe and the exact words. It copies the recipe into the cook's Library and shows them the message, together or not at all. It checks that:

- the caller is signed in as an admin. An agent with the service key has no signed-in admin, so it can't send;
- the case is still open. The row is locked, so two clicks send once;
- the recipe is the admin's own, complete, and not remixed or changed for their kitchen.

**The admin gets the recipe the normal way**, by importing the link or screenshots with their own account, and picks it on the page. The copy is free for the cook, keeps the cook's link (so importing it again finds it) and brings translations and diets along. The admin's notes, hearts and cooked photos stay behind. The send itself publishes nothing to the Hub.

**The message is an in-app message** for that one account, shown once, in the cook's language and in English. Its seen and clicked times show on the page.

## Options we didn't take

- **Adding the link to `ai_usage_events`.** Those rows are kept for cost analysis, some after the account is gone. A link a person shared shouldn't be.
- **An Edge Function for sending.** It needs no secret, so ADR 024 puts it in a database function. That also makes "recipe and message, or neither" one transaction.
- **Writing the recipe on the page.** The app already has import and an editor.

## Consequences

- Failures from before this ships have no case.
- A short link (`vt.tiktok.com/…`) and the full link to the same post are two cases, because the short one doesn't say which post it is until it is read.
- Left for part 2: an email when the message isn't seen within a day, a note to the admin about a new case, and the agent.
