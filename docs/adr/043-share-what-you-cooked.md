# ADR 043: Sharing what you cooked, and measuring shared links

**Status:** Accepted
**Date:** 2026-12-15
**Deciders:** Yarden (tall picture only)

## Context

A cook can keep a photo of their dish on a recipe (PIN-193), where only they see it. People send such photos to friends anyway, without the recipe or Pinch. And few people save a recipe from a shared link, but nothing told us where they stop: at the share sheet, at the link, or at Save (PIN-219).

## Decision

### The picture

- **The cook's photo, the dish's name, and Pinch with "pinch-app.io".** Nothing else: no name of theirs, no notes, no swaps. The dialog says so before anything is sent.
- **One shape, 9:16** (1080 × 1920), for Stories and Status. The photo keeps its own shape up to a limit, and the name gets the room below it.
- **Made on the device**, by the code that draws an event's menu (ADR 038): `shared/lib/picture/drawPicture.ts`, called directly on the web and in a hidden WebView on the phone. Run `npm run picture:script` after changing it. It isn't uploaded, and the photo stays private until the cook sends the picture.
- **The picture and the recipe link are sent separately.** A picture can't hold a link, `expo-sharing` sends a file without text, and some apps turn a picture down when a text comes with it. The address is on the picture for friends who only get that.
- **Offered where the cook just was:** on the toast after a photo is saved, in the dialog after cooking (web), and beside "Your photo".
- **A link sent from here marks the cook's own version, without listing the swaps.** They are only listed after the cook has seen the list (ADR 042).

### Measuring

- **Four product events:** `recipe_share_started`, `recipe_shared`, `share_link_opened`, `share_save_tapped`. They say which kind (link, picture, source page), how it left, and where the link was opened. Never the recipe, its title or the link's token.
- **The public page counts with `landing/track.js`**, like the rest of the site. It counts a page someone can see, and skips browsers that draw link previews.
- **Once per person and link.** Whoever goes on from the page to the app or the web app arrives with `?save=1` and isn't counted again.
- **Saves and new accounts come from `recipe_share_claims`**, which is exact and goes back further. `admin_share_steps` puts it all together for the dashboard.

## Alternatives

- **Drawing on the server.** Rejected: the private photo would be sent around for nothing, and each picture would cost us.
- **A square picture too.** Left out: one more choice for the cook, for a shape fewer places use.
- **One button for picture and link together.** Rejected for now, see above.

## Consequences

- Android doesn't say whether the share sheet led anywhere, so "sent" is too high there. Compare with opens instead.
- On an iPhone, someone who opens the app from Safari's banner on the page is counted as a second open.
- On the phone the picture needs a connection: the photo and the fonts are loaded from the web.
