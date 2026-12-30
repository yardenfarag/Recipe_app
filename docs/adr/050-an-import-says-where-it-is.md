# ADR 050: An import says where it is

**Status:** Accepted (PIN-200)
**Date:** 2026-12-27
**Deciders:** Yarden (PIN-200, step 1)

## Context

A Snap takes about 9 to 19 seconds. The wait screen showed a ring that followed an *estimate* of how long that kind of source takes, because `extract-recipe` answered once, at the end. When an import was slower than usual the ring ran ahead of it, and nothing said what was happening.

The model's answer is not the end of the wait either: the appliance check, missing estimates, guessed amounts and the cover come after it. By then the title and ingredients are known.

## Decision

- **An app asks for stages with `Accept: text/event-stream`.** Without it, `extract-recipe` answers with the same JSON as before, so store builds are not affected.
- **Four stages, in order:** `reading` (the post, page or file), `checking` (is it food, is there a recipe), `writing` (the model), `finishing` (the last checks). A stage can be skipped, and an app ignores one that goes back.
- **A `draft` event** carries the title and ingredient names once a whole recipe was read. A partial recipe sends none: it goes to the editor.
- **The last event, `result`, is exactly the old answer:** its HTTP status and its body. The apps read it with the code that reads the JSON answer, so messages, credits and offers work as before.
- **The import never depends on who is listening.** Credits are reserved and settled by the same code. If the app goes away, the import and its charge run to the end, and a retry with the same request id is not charged again.
- **The cook sees three steps, not four stages,** ticked off as they are done: reading the post (or page, photo, PDF), writing the recipe, adding the finishing touches. `checking` counts as reading. Telling cooks that we check whether it is a recipe sounds like doubt; if it isn't one, the answer says so (Yarden, 2026-12-28).
- **The ring follows the stages** (`shared/lib/snapProgress.ts`). Each stage owns a part of the ring, eases towards the end of it and waits there. It never goes back. The countdown text is still an estimate.
- **The log line waits for the end.** A stream's HTTP status is 200 from its first byte, so `finishesLater` (`core/observe.ts`) logs, and reports to Sentry, how it really ended.
- **A recipe that is translated on the same wait gets a fifth stage and a fourth step** (PIN-252, ADR 012 "When we translate", 7). With the draft comes a `translation` event, `{ from, to }`, and the cook sees a fourth step, "Translating the recipe", with the two languages. The translation runs alongside the finishing touches; `translating` is sent only when it is all that is left. The finishing touches then stop at 90% of the ring and the translation has the rest, with its own countdown. Only an app that sent `wait_for_translation` gets either; an older one ignores both.

## Alternatives

- **Realtime.** Rejected: it needs a table, access rules and a subscription, and its one gain is surviving a dropped connection.
- **Sending the call again without a stream when it breaks.** Rejected: whether the first one was charged is unknown. It ends as `no_response`, which keeps the request id, as today.
- **Showing the recipe while the model writes it** (step 2). Rejected for now (Yarden, 2026-12-28). With step 1 live, a link's title and ingredients come about 1 second before its recipe (0.7 to 1.3 s in five imports), so only photos would gain, about 10 s in the one tried. It needs a streaming model client and an answer to what happens to half a recipe when the model is retried.

## Consequences

- Guess the recipe, Ask Pinch and the WhatsApp import still answer once. Their waits follow the estimate.
- The 138-second limit stays. It is there because Supabase cuts off a request that sends nothing for 150 seconds, which a stream avoids, but older builds still need it.
- The phone reads the stream with `expo/fetch`, already in the app, so this can go out as an update.
