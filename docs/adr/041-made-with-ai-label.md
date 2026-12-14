# ADR 041: "Made with AI" on recipes from labelled posts

**Status:** Accepted
**Date:** 2026-12-14
**Deciders:** Yarden (product)

## Context

People cook recipes from social media, and some from AI-made posts don't turn out the way they look (PIN-227). Nobody may ever have cooked the dish in the video. They want to know before they buy the ingredients.

We checked 317 posts from TikTok, Instagram and YouTube, and had two video models watch 44 TikTok videos:

| Sign | Result |
|---|---|
| The platform's own label | All three platforms give it to us at no extra cost. One of the labelled videos we looked at was a real cook testing an AI recipe |
| Words in the caption | Posts that mention AI but have no label were nearly all real people testing or criticising AI recipes. A strict rule (`#aigenerated`, "video made with AI") found nothing the label had missed |
| A model watching the video | It never called a real cook's video AI (23 videos), but missed some AI videos |

## Decision

- **Only the platform's label counts.** `ai_label` on `recipes` and `recipe_cards` holds the platform that labelled the post (`youtube`, `instagram`, `tiktok`), or null. It is read with the post, in `_shared/extraction/sources/`.
- **The tag says "Made with AI", and tapping it says who labelled the post.** "TikTok labels this post as made with AI" stays true when the label is unfair to the cook. It also says the recipe may still be good.
- **No label shows nothing.** Many AI posts have none, so there is never a "Not AI" or "Verified" mark.
- **Labelled recipes stay in the Hub, with the tag.** A card without a label takes one that a later import finds. It is never removed by an import that finds none, which may only mean the label couldn't be read.
- **A label that can't be read never fails an import or holds it up.** YouTube's is the only extra request. It runs next to the others and is given up after 4 seconds.

## How each label is read

- **TikTok:** `aigc_info.aigc_label_type` above 0. ScrapeCreators' `trim` drops it, so the post is asked for untrimmed, at the same price.
- **Instagram:** `ai_label_info` is an object.
- **YouTube:** the Data API's `containsSyntheticMedia` came back for none of 93 videos, labelled ones included. The watch page's data (`youtubei/v1/next`) has a "How this was made" section. "Auto-dubbed" uses the same section, so we look at which help page it links to.
- **Facebook, Pinterest and websites:** no label is read.

## Alternatives

- **Looking for AI words in the caption.** Rejected: it would tag the people who warn about AI recipes.
- **Asking the video model.** Left for later. It could catch posts without a label, but needs a larger test first, and wording that says it is Pinch's guess.
- **Keeping labelled recipes out of the Hub.** Rejected: it hides recipes that may be good, and cooks whose post was labelled by mistake.

## Consequences

- Recipes imported before this have no label.
- YouTube's section isn't a public API. If it changes, or refuses our servers, the label quietly stops: `[youtube] AI label not read` in the function logs when the request fails, and no `ai_label: youtube` in the `extract` usage rows either way.
- The public recipe pages (`/recipes/…`) don't show the tag; the Hub in the apps does.
