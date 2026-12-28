# ADR 055: An agent prepares recipes for failed imports, and an admin sends them

**Status:** Proposed (PIN-251, part 2)
**Date:** 2026-12-28
**Deciders:** Yarden (to accept)

## Context

ADR 054 keeps the links cooks couldn't import and gives an admin a page to send the recipe. Getting the recipe was still by hand. In the 45 days before this, about 60 imports failed: mostly recipe sites that refuse us, sites that didn't answer, faults on our side, and Instagram posts limited by age.

## Decision

**`recover-imports` runs every hour** and looks at each open case once or twice.

1. **It tries the link again, in code.** No model decides anything here. This gets the recipe when the site or a provider had a bad moment, or when we have fixed a bug. A failure that may pass gets one more look an hour later.
2. **If a web page still can't be opened, a model looks for the same recipe elsewhere.** In each of at most 6 steps it picks one: search the web, read a search result, propose a result it has read, or stop. Our code carries the step out and shows it what happened.
3. **It leaves the case** as "Recipe ready", "Needs you" (with what is needed) or "Looks like a bug".
4. **The team gets one email per case**, without the cook's name or address.

**What it can't do is decided by code, not by its instructions:**

- **It can't send.** There is no step for it, and `admin_send_failed_import` needs a signed-in admin, which the service key is not. A test holds this.
- **It can't open an address of its own choice.** It names a search result by number, so text planted in a page can't send it anywhere.
- **It can only propose a recipe that our own import read** from that page. It never writes recipe text, and it doesn't write to the cook: the message comes from fixed texts that the admin can edit.
- **It never opens an age-limited Instagram post** (decided 2026-12-23). It asks for screenshots.
- **It isn't told who the cook is.** Only the site and the words in the page's address go to the model and the search.
- **20 cases and $1 a day at most**, checked in the database when a case is taken.

**The admin approves in two steps.** "Use this recipe" saves it to their own Library, where they can correct it. Sending it is the same button as before, with the exact words. A recipe from another page is shown with that page and the agent's reason, because the agent can be wrong about "the same recipe".

**If the cook hasn't seen the message after a day, the same words go to them by email**, when the admin left that ticked. It counts as optional email: it has an unsubscribe link and respects the cook's setting. The team gets a hidden copy, like other customer emails.

**Several cooks with the same problem in 7 days** (same platform and reason, and the same site for web pages) are pointed out on the page and in the email as a possible bug.

## Options we didn't take

- **An agent framework (LangChain and the like).** The loop is about 60 lines, and the limits above are easier to check in our own code.
- **Letting the model call the import itself on any link.** See the second limit.
- **Reading blocked pages from web archives.** A site that refuses us on purpose stays refused (PIN-230).
- **The agent writing the cook's message.** Fixed texts are checked in all five languages.

## Consequences

- An email that Resend refuses is tried again every hour until the case is closed or deleted.
- "Look again" on the page starts a case over, for instance after a bug is fixed. It sends no second email to the team.
- The model hasn't been compared with others in an eval. There are too few cases to need it yet.
- Left for later: an agent that fixes bugs in our code. It will get only a report from this one, never the text of a post, and every fix will wait for approval.
