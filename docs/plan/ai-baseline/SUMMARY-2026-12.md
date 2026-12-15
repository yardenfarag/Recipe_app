# Baseline summary, December 2026

Run on 2026-12-15. ChatGPT: all 20 questions. Gemini: all 20. Claude and Perplexity: not run, because neither was working. November's summary is [SUMMARY-2026-11.md](SUMMARY-2026-11.md).

**In short:** both assistants now describe the right Pinch, but they still almost never recommend it: 1 of 36 neutral answers, the same as November.

## Scoreboard

| | Neutral questions (Q01–Q18) | Q19 "What is Pinch" | Q20 price |
|---|---|---|---|
| ChatGPT, November | 1 of 18 (Q03 YouTube, #1) | Wrong app (pinch.kitchen) | Correct |
| ChatGPT, December | 1 of 18 (Q11 gluten-free or dairy-free, #4) | Right app, one wrong fact | Correct |
| Gemini, November | 0 of 18 | Correct | Correct |
| Gemini, December | 0 of 18 | Correct | Correct |

Each question was asked once per month, and answers vary between runs. One question gained or lost, like Q03 and Q11, may be chance.

## What changed

1. **ChatGPT finds the right Pinch.** In November it described pinch.kitchen. Now it describes pinch-app.io, with the right features and languages. This fits the move to the name "Pinch: Recipe Library", though we can't prove that's the cause.
2. **One wrong fact:** ChatGPT says 3 free imports a month. It's 10. The likely source is the 1.0.8 release note on the App Store ("up from 3"). The site and the store description are right.
3. **Pinch lost Q03 (YouTube) and gained Q11 (diets) on ChatGPT.** Q11 links to our site. The four apps now in Q03 are all new, and three of the four links go to store listings.
4. **Gemini knows the new features** (WhatsApp import, households, meal plan, macros) and still doesn't recommend us.

## Who gets recommended

Number of the 18 neutral answers that name each app:

| App | ChatGPT Nov | ChatGPT Dec | Gemini Nov | Gemini Dec |
|---|---|---|---|---|
| ReciMe | 5 | 5 | 10 | 12 |
| Paprika | 8 | 9 | 7 | 9 |
| Samsung Food | 7 | 7 | 9 | 10 |
| Recipe Keeper | 7 | 6 | 6 | 7 |
| Deglaze | 0 | 4 | 5 | 1 |
| **Pinch** | **1** | **1** | **0** | **0** |

Deglaze won ChatGPT's Q18 with a test it published about itself (10 of 10 videos read in full). ChatGPT said the test wasn't independent and ranked by it anyway.

## Questions where Pinch fits and isn't named

- **Hebrew (Q15):** Gemini picks TastySave for Hebrew support.
- **Shopping list that knows the pantry (Q12):** Gemini picks FoodiePrep.
- **Fridge matched to your saved recipes (Q13):** Gemini picks Honeydew.
- **Making a recipe vegan (Q10):** small converters win on both assistants, with almost entirely different names from November, so no app owns this question yet.

## What we did in between

AlternativeTo listing, a Reddit post and a Product Hunt launch (PIN-94), `/llms.txt` and IndexNow (PIN-92), new copy (PIN-88), and public recipe pages. PIN-94 was only completed on 2026-12-07, so this run may be too early to show it.

## Google search (Search Console, 2026-09-25 to 2026-12-13)

| Period | Clicks | Impressions | Average position |
|---|---|---|---|
| Up to 2026-11-15 (November's baseline) | 4 | 105 | 14 |
| 2026-11-16 to 2026-11-24 | 3 | 211 | 23 |
| 2026-11-25 to 2026-12-04 | 24 | 6,261 | 22 |
| 2026-12-05 to 2026-12-13 | 20 | 1,938 | 24 |

1. **Real growth, but the impressions look bigger than they are.** About 2,000 of the 8,515 impressions are searches like "mediterranean recipes for youtubers" or "for developers": always position 1, never a click. They look automated, though the export can't prove it. Clicks are the number to watch: 16 in the week to 2026-12-06 and 17 in the week to 2026-12-13.
2. **The public recipe pages bring most of the visits:** 29 of 51 clicks. The home pages bring 17 and the guides 5.
3. **The English guides barely rank:** position 42 on average. Searches like "how to save recipes on tiktok" and "shopping list from recipes" find us around position 85.
4. **The guides in other languages do better:** position 15 on average. Four of the Russian ones and the Spanish WhatsApp and cookbook-photo ones are between 5 and 7. The WhatsApp guide is also the best English one (position 5.5, 2 clicks).
5. **Hebrew searches for making, designing or printing a recipe book** found us 46 times, at positions 25 to 82. Pinch makes PDF cookbooks, but has no guide about it.

The recipe categories, new titles and translated recipe pages went live on 2026-12-13, the last day of this export, so their effect isn't in it.

## Bing

Bing showed Pinch 5 times between 2026-11-17 and 2026-12-13, with no clicks, and not once after 2026-11-23. ChatGPT search relies partly on Bing, so this may be one reason it rarely names Pinch. That link isn't proven.

URL Inspection on 2026-12-15:

| Page | Bing's answer |
|---|---|
| Home page | Indexed |
| `/guides/save-tiktok-recipes/` | Blocked: "known to Bing but has some issues which are preventing us from serving it" |
| `/r/sticky-honey-garlic-chicken-mac-22156b455754` | Discovered but not crawled |

Nothing found on our side: all three pages return 200 to Bing's crawler name, `robots.txt` allows them, none has a `noindex`, they are in the sitemaps, and IndexNow is set up for both the site and the recipe pages. Bing doesn't say what the "issues" are.

A support request asking for the reason was sent to Bing on 2026-12-15.

**Checked against Bing's Webmaster Guidelines (2026-12-15).** The technical rules look fine on a sample of 40 pages: canonical addresses, one `h1`, titles, descriptions, structured data, redirects, real 404s, and the same text for Bing as for people. Some descriptions run past 160 characters, which is minor.

The likely weak spot is the content rules on republished content and on automatically generated content at scale. The sitemaps list about 5,600 recipe addresses, about 4,500 of them translations, and the recipes come from other creators and are written out by AI. In a sample of 150 recipe pages, 15 gave amounts for fewer than half of the ingredients, and 5 of those gave none. This is a guess at the reason, not something Bing has said.

If Bing doesn't explain by mid-January: hide the translated pages and the recipes without amounts from Bing only (a `bingbot` noindex), and leave Google alone, since recipe pages bring most of its clicks.

## Ideas for next steps

Not decided yet. All of them are about Pinch only, with no comparison pages.

1. **Publish our own accuracy results:** how many videos Pinch reads in full, and how we tested. The Deglaze answer shows that ChatGPT uses published numbers.
2. **Strengthen the diet guide** (`make-any-recipe-vegan-gluten-free`). Diets are the one neutral topic where Pinch appeared this month.
3. **Say more about Hebrew** on the English pages, not only the Hebrew ones.
4. **State "10 free recipe credits every month" in the next release note,** without mentioning the old number.
5. **Write a guide on turning your recipes into a printed or PDF recipe book,** Hebrew first.

## Next run

Mid-January 2027. Ask Q03, Q10 and Q11 three times each, in separate chats, to tell real changes from chance. Try Claude and Perplexity again.
