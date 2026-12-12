# Pinch on Instagram: Reels plan

Account: @pinch_recipe_library. Funny, faceless Reels drawn in the same style as the profile grid.
Pinch itself appears in about one Reel in three; the rest are just funny.

## Rules

- The app is part of the joke, never an ad tacked onto the end.
- Characters are openly fictional. Nothing is presented as a real user or a real review.
- AI-made video gets Instagram's AI label.
- Keep text inside the Reel safe area: Instagram covers the top ~220 px, the bottom ~400 px and the right ~150 px.
- Hook in the first second: something on screen from frame one, no title card.
- 15–25 seconds. The last beat should make people watch again or send it to someone.

## Formats

### 1. The fridge group chat (building first)

A group chat between the food in the fridge. Same cast every episode, so people come back for them.

| Character | Who they are |
|---|---|
| Spinach | Bought with good intentions, always dies first |
| Lemon | Dramatic, lights candles for the fallen |
| Yogurt | Expired, nobody noticed |
| Ketchup | Has been here since 2019, has seen everything |
| Fridge light | Lookout. Only speaks when the door opens |
| Egg | The last one from a box of twelve (from episode 2) |
| Broccoli | New, hopeful, "here for meal prep" (guest, episodes 3 and 11) |
| Takeout | Last night's leftovers, sure it'll be lunch (guest, episode 4) |
| Parsley | Bought for one tablespoon (guest, episode 9) |

Episodes (all in `src/reels/episodes/`, rendered to `reels/fridge-NN.mp4`):

| # | Title | The joke | Pinch? |
|---|---|---|---|
| 1 | She's just looking | Opening the fridge, taking nothing | |
| 2 | The last egg | New carton gets used first; the old egg stays | |
| 3 | Grocery day | New Broccoli is "here for meal prep" | |
| 4 | Leftovers | Takeout thinks it's tomorrow's lunch | |
| 5 | The "someday" folder | A recipe Reel gets saved, never cooked | |
| 6 | She remembered me | She shares a Reel to Pinch and uses the spinach | yes |
| 7 | The door | Half a lemon goes to the door, where things are forgotten | |
| 8 | 2am | Standing in front of the open fridge at 2am | |
| 9 | Parsley | Bought a bunch for one tablespoon | |
| 10 | The sniff test | Expired yogurt passes the sniff test | |
| 11 | January 1st | New year, new her: how many days? | |
| 12 | She's cooking | She actually cooks a saved Reel, with Pinch | yes |

Posting order: in threes, so the profile grid moves down a whole row each time. 11 is for New Year's Day;
6 and 12 are the Pinch episodes, so keep them apart.

**Writing an episode.** One line per message, in a text file in `src/reels/episodes/`:

```
title: Meanwhile, in the | *fridge group chat*     ← | breaks the line, *…* is pink italic
members: Egg, Lemon, Spinach, Yogurt, Ketchup, Fridge light   ← optional; default: the regular five + guests who speak
pace: 0.85                                          ← optional; plays the chat faster (keep Reels under ~28 s)
---
Spinach (sad): guys she bought me again            ← Character (mood): message
Fridge light (shock): SHE'S OPENING THE DOOR [light on]
Everyone: 👀                                        ← the whole cast reacts at once
(pause 1.2)                                         ← a silent beat, in seconds
Fridge light (sad): she closed it [light off]
```

Moods: neutral, sad, happy, shock, smug, meh. Characters live in `src/reels/cast.js`.
Render: `node src/reels/render.mjs episodes/<name>.txt` from `assets/social/instagram/`. The result lands
in `reels/`: an MP4 with a message sound when ffmpeg is installed, otherwise a silent `-preview.webm`.
`--sound=chime|drop|tap` picks the message sound (made in `src/reels/sound.mjs`, nothing licensed);
`--sound-only` swaps the sound of an existing MP4 in seconds, without rendering the video again.
`--stills` writes only the three check stills, to look at a new episode before the 10-minute render.

Ideas for later episodes:
- Meal prep Sunday: five identical containers, Friday they're still there.
- The avocado: not ripe, not ripe, not ripe, gone.
- Guests are coming: the fridge gets cleaned, everyone panics.

### 2. Lock-screen story

A story told only in phone notifications. The last notification is the punchline.

> Instagram: You saved "Easy 5-ingredient pasta"
> Instagram: You saved "Meal prep for the whole week"
> Instagram: You saved "Healthy lunches that actually fill you up"
> Wolt: Your pizza is on the way 🍕

Can reuse the chat generator with a lock-screen layout.

### 3. Pinch reads the video (product slot)

Pinch writes out a recipe from a chaotic cooking video, faithfully:

> chicken: "some"
> garlic: "until it feels right"
> butter: "don't be shy"
> salt: "you know"

End on the real Pinch screen with real amounts, so the joke shows what the app does.

### 4. Grandma reacts: "A pinch"

An animated (not realistic) grandma who has cooked for 60 years without measuring.

> She watches a Reel: "…and a pinch of saffron."
> Grandma: "A pinch. Whose pinch? Mine are bigger than his."
> She shares the video to Pinch. The recipe shows saffron: ¼ tsp.
> Grandma: "Hm." (pause) "Too little."
> She dumps in a handful anyway.

Needs an AI video tool that keeps a character consistent from reference images, plus a real screen recording
of Pinch for the app moment. Still to do: character sheet, image prompts, tool choice.

## Test plan

Two weeks: 3 fridge episodes, 1 lock-screen story, 1 "Pinch reads the video". Keep the format with the most
shares and non-follower views, and make more of it.

## Status

- [x] Profile grid (6 tiles) and profile picture
- [x] Fridge group chat generator and episodes 1–12 (`reels/fridge-NN.mp4`, with sound)
- [ ] Lock-screen story
- [ ] Pinch reads the video
- [ ] Grandma: character sheet and "A pinch"
