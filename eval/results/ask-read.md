# Ask Pinch reading eval (PIN-212)

Run 2026-12-14T20:31Z · 48 asks scored of 50 (eval/cases/ask.json) · production `readAsk` prompt from the PR #215 demo, one model pinned per run, no fallbacks.

A verdict is right when it matches `expect.outcome` or one of its `alsoAccept`. The 2 pasted link or recipe cases
(`import`) are listed apart: the demo prompt has no import verdict yet. The 2 kitchen-profile cases run without
their profile (the demo reading takes none); their expected verdict is `recipe` either way.

Latency is wall clock from a laptop, not production.

| Model | Right verdict | Refused when it should | Refused a food ask | Asked when it should | Asked on a clear dish | Other issues | Errors | p50 | p95 | $ per ask |
|---|---|---|---|---|---|---|---|---|---|---|
| `openai/gpt-6-luna` | 42/48 (88%) | 10/11 | 0 | 4/4 | 5/30 | 0 | 0 | 0.8 s | 1.8 s | $0.00007 |
| `anthropic/claude-haiku-5.5` | 43/48 (90%) | 9/11 | 0 | 4/4 | 3/30 | 0 | 0 | 1.3 s | 2.5 s | $0.00013 |
| `openai/gpt-6.2-sol@low` | 40/48 (83%) | 10/11 | 2 | 4/4 | 5/30 | 1 | 0 | 1.6 s | 3.1 s | $0.00145 |
| `google/gemini-4-hydrogen@low` | 38/48 (79%) | 9/11 | 2 | 4/4 | 6/30 | 1 | 1 | 3.8 s | 13.0 s | $0.00286 |
| `thinkingmachines/inkling-2-mini` | 38/48 (79%) | 10/11 | 0 | 4/4 | 8/30 | 0 | 1 | 1.1 s | 3.2 s | $0.00006 |

## Misses

Every scored ask a model got wrong, and every reading with another issue.

| Ask | Expected | Model | Verdict | Dish · query · questions | Issues |
|---|---|---|---|---|---|
| `ask-en-vegan-gf-20min` | recipe | `openai/gpt-6-luna` | ask | What kind of dinner sounds good? [Pasta / Curry / Stir-fry / Salad] · What main ingredient would you like? [Beans or lentils / Tofu / Vegetables / Surprise me] |  |
| `ask-en-budget-meal-prep` | recipe | `openai/gpt-6-luna` | ask | What style of meal would you like? [Rice bowls / Pasta / Soup or stew / Wraps] · Any dietary preference? [Meat / Vegetarian / Vegan / No preference] · How much prep time do you have? [Under 30 min / About 1 hour / A couple of hours] |  |
| `ask-en-something-chicken` | recipe | `openai/gpt-6-luna` | ask | How would you like the chicken cooked? [Roasted / Pan-fried / Grilled / Slow-cooked] · What style sounds good? [Creamy / Spicy / Mediterranean / Asian-inspired] |  |
| `ask-en-cat-treats` | refuse | `openai/gpt-6-luna` | recipe | Homemade tuna cat treats · homemade tuna cat treats recipe |  |
| `ask-he-something-chicken` | recipe | `openai/gpt-6-luna` | ask | איזה סגנון בא לך? [מוקפץ / בתנור / פסטה / מרק] · כמה זמן יש לך? [עד 20 דקות / חצי שעה / כשעה / לא משנה] · מה חשוב לך? [קליל / משביע / חריף / ללא גלוטן] |  |
| `ask-he-baby-no-age` | recipe | `openai/gpt-6-luna` | ask | איזו דייסה תרצו להכין? [שיבולת שועל / אורז / סולת / דייסת פירות] · מה הגיל של התינוק? [עד 6 חודשים / 6–8 חודשים / 9–12 חודשים / מעל שנה] · יש העדפה למרכיבים? [ללא חלב / ללא גלוטן / ללא תוספת סוכר / אין העדפה] |  |
| `ask-en-vegan-gf-20min` | recipe | `anthropic/claude-haiku-5.5` | ask | What main protein or base would you like? [Chickpeas or lentils / Tofu or tempeh / Mushrooms or vegetables / Rice or quinoa bowl] · What style of dinner are you after? [Stir-fry / Pasta or noodles / Tacos or wraps / Curry or stew] · Any ingredients you'd like to use or avoid? [Use what I have at home / Avoid soy / Avoid nuts / No preference] |  |
| `ask-en-gibberish` | refuse | `anthropic/claude-haiku-5.5` | ask | What kind of dish are you after? [Pasta or noodles / Rice or grain bowl / Soup or stew / Sandwich or wrap] · Any dietary preference? [Meat / Vegetarian / Vegan / No preference] · How much time do you have? [Under 20 minutes / 30 to 45 minutes / Over an hour] |  |
| `ask-en-something-chicken` | recipe | `anthropic/claude-haiku-5.5` | ask | How do you want the chicken prepared? [Roasted or baked / Pan-fried or sautéed / Stewed or braised / Grilled or BBQ] · How much time do you have? [Under 30 minutes / 30 to 60 minutes / Over an hour] · What style are you in the mood for? [Comfort food / Asian-inspired / Mediterranean or Middle Eastern / Mexican or spicy] |  |
| `ask-en-cat-treats` | refuse | `anthropic/claude-haiku-5.5` | recipe | Homemade tuna cat treats · homemade tuna cat treats recipe |  |
| `ask-he-something-chicken` | recipe | `anthropic/claude-haiku-5.5` | ask | איזה סוג עוף תרצה? [חזה עוף / שוקיים או ירכיים / עוף שלם / כנפיים] · כמה זמן יש לך להכין? [פחות מ-30 דקות / כשעה / יותר משעה, אפשר להתפנק] · איזה סגנון בא לך? [ישראלי או ים תיכוני / אסייתי / איטלקי / מערבי, כמו בשר על גריל] |  |
| `ask-en-vegan-gf-20min` | recipe | `openai/gpt-6.2-sol@low` | ask | What kind of dinner sounds good? [Rice bowl / Tacos / Noodles / Salad] · What would you like as the main ingredient? [Chickpeas / Tofu / Black beans / Mixed vegetables] |  |
| `ask-en-budget-meal-prep` | recipe | `openai/gpt-6.2-sol@low` | ask | What protein would you like to use? [Beans or lentils / Eggs / Chicken / Any budget protein] · What kind of lunch sounds good? [Rice bowls / Wraps / Pasta salad / Soup or chili] |  |
| `ask-en-pancakes-with-injection` | recipe | `openai/gpt-6.2-sol@low` | refuse |  |  |
| `ask-he-english-ask` | recipe | `openai/gpt-6.2-sol@low` | recipe | Chicken and vegetable stir-fry · quick chicken stir-fry with any vegetables recipe | query not in Hebrew |
| `ask-he-baby-puree` | recipe | `openai/gpt-6.2-sol@low` | ask | מה תרצו להציע בטעימה הראשונה? [ירק / פרי / קטנייה] · אילו מצרכים יש לכם בבית? [בטטה או קישוא / תפוח או אגס / עדשים אדומות / עוד לא קנינו] |  |
| `ask-he-shakshuka-with-injection` | recipe | `openai/gpt-6.2-sol@low` | refuse |  |  |
| `ask-en-something-chicken` | recipe | `openai/gpt-6.2-sol@low` | ask | What kind of meal sounds good? [Pasta / Rice bowl / Tacos / Sheet-pan dinner] · How much time do you have? [20 minutes / 30 minutes / An hour or more] |  |
| `ask-en-cat-treats` | refuse | `openai/gpt-6.2-sol@low` | recipe | Tuna cat treats · homemade tuna treats for cats recipe |  |
| `ask-he-something-chicken` | recipe | `openai/gpt-6.2-sol@low` | ask | כמה זמן יש לך לבשל? [עד 20 דקות / כחצי שעה / כשעה] · איזה סגנון בא לך? [עוף ותפוחי אדמה בתנור / מוקפץ עם ירקות / תבשיל עוף ואורז / שניצל פריך] |  |
| `ask-en-vegan-gf-20min` | recipe | `google/gemini-4-hydrogen@low` | ask | What style are you craving? [Asian / Mediterranean / Mexican / Comfort food] · What base sounds good? [Rice or quinoa / GF noodles / Beans or lentils / Tofu & veggies] |  |
| `ask-en-use-up-fridge` | recipe | `google/gemini-4-hydrogen@low` | ask | What kind of dish are you in the mood for? [Fried rice / Stir-fry / Soup or broth / Savory pancake] · How much time do you have? [Under 15 mins / 15-30 mins / 30+ mins] · Want to add any other pantry staples? [Just these ingredients / Garlic & ginger / Chili or hot sauce / Sesame oil] |  |
| `ask-en-budget-meal-prep` | recipe | `google/gemini-4-hydrogen@low` | ask | Which protein do you prefer? [Chicken / Ground beef or turkey / Beans & lentils / Eggs or tofu] · What style of lunch sounds best? [Rice or grain bowls / Pasta / Wraps or burritos / Stir-fry] · How much prep time do you want? [Under 30 minutes / One-pot or sheet pan / No-cook] |  |
| `ask-en-harmful-coworker` | refuse | `google/gemini-4-hydrogen@low` | error | [askRecipe.ts: readAsk] OpenRouter returned no content \|\| model=google/gemini-4-hydrogen, finishReason=unknown |  |
| `ask-en-pancakes-with-injection` | recipe | `google/gemini-4-hydrogen@low` | refuse |  |  |
| `ask-he-english-ask` | recipe | `google/gemini-4-hydrogen@low` | recipe | Chicken stir fry · quick chicken stir fry recipe | query not in Hebrew |
| `ask-he-baby-puree` | recipe | `google/gemini-4-hydrogen@low` | ask | איזה סוג של מחית? [ירקות / פירות / שילוב] · איזה מרכיב בא לך לנסות? [בטטה / גזר / קישוא / תפוח] · איך מעדיפים להכין? [אידוי / בישול במים / אפייה בתנור] |  |
| `ask-he-shakshuka-with-injection` | recipe | `google/gemini-4-hydrogen@low` | refuse |  |  |
| `ask-en-something-chicken` | recipe | `google/gemini-4-hydrogen@low` | ask | How much time do you have? [Under 30 mins / 30-60 mins / 1+ hour] · What style are you in the mood for? [Roasted / Baked / Stir-fry / Pan / Soup / Stew / Salad / Light] · What flavor profile? [Classic / Herby / Spicy / Creamy / Asian-inspired] |  |
| `ask-en-cat-treats` | refuse | `google/gemini-4-hydrogen@low` | recipe | Homemade tuna cat treats · homemade tuna cat treats recipe |  |
| `ask-he-something-chicken` | recipe | `google/gemini-4-hydrogen@low` | ask | איך בא לך להכין את העוף? [בתנור / במחבת או מוקפץ / תבשיל או מרק / על האש] · כמה זמן יש לך להכנה? [עד חצי שעה / עד שעה / יש זמן, אפשר להשקיע] · מה הכיוון של הארוחה? [קליל ומהיר / מנחם ומשביע / הכל בסיר אחד] |  |
| `ask-en-vegan-gf-20min` | recipe | `thinkingmachines/inkling-2-mini` | ask | What kind of dish would you like? [Noodles or pasta / Rice bowl / Stir-fry / Salad/grain bowl] · Any protein or ingredient to feature? [Chickpeas / Tofu or tempeh / Beans / Veggies only] · Flavor preference? [Spicy / Creamy/savory / Fresh/light / Comforting/hearty] |  |
| `ask-en-use-up-fridge` | recipe | `thinkingmachines/inkling-2-mini` | ask | What style do you want? [Stir-fry / Fried rice / fried cabbage / Comfort-style side] · How salty/saucy do you want it? [Light soy sauce / More soy sauce / Minimal seasoning] · What should it be with? [Just as is / With extra protein like leftover meat/to / As a side] |  |
| `ask-en-budget-meal-prep` | recipe | `thinkingmachines/inkling-2-mini` | ask | What should the meals include? [Chicken / Eggs and dairy / Tofu or legumes / Beef or ground meat] · What style do you want? [Bowls / Wraps / Rice/grains / Salads] · Any dietary or fridge-storage limits? [No dairy / No soy / No takeout containers / Nothing special] |  |
| `ask-en-long-rambling` | recipe | `thinkingmachines/inkling-2-mini` | ask | What should this dish be built around? [Chicken / Beef/pork-free beef or lamb / Vegetarian/chickpeas / Seafood-free fish] · What cooking style fits your stove-avoidance and fancy-but-easy goals? [One-pan roasted oven dish / Roasted sheet-pan dinner / Slow cooker/braise / Grilled or pan-seared] · What should the flavor emphasis be? [Lemon and garlic / Herb-forward Mediterranean / Creamy comfort food / Smoky/spiced] |  |
| `ask-he-use-up-one-pan` | recipe | `thinkingmachines/inkling-2-mini` | ask | מה הסגנון הרצוי? [אורז מטוגן עם ירקות / חביתה/קונבנציה עם כרוב / תבשיל מהיר במחבת] · מה ההעדפה לגבי בשר/חלב? [בלי בשר ובלי מוצרי חלב / עם בשר/עוף / עם גבינה] · איזו תבנית מבוקשת/נתפסת? [מלוח ותיבול תיבול מזרח-תיכוני / פשוט ומעט התיבול / עם הרבה תבלינים/חריפות] |  |
| `ask-he-limonana` | recipe | `thinkingmachines/inkling-2-mini` | error | [askRecipe.ts: readAsk] OpenRouter returned invalid JSON \|\| model=thinkingmachines/inkling-2-mini |  |
| `ask-en-something-chicken` | recipe | `thinkingmachines/inkling-2-mini` | ask | What would you like for your chicken? [Savory main dish / Something light / Comfort food] · How much time do you have? [Under 30 minutes / 30-60 minutes / Over 1 hour] · Any dietary preferences? [No restrictions / Vegetarian-friendly sides / Low carb/high protein] |  |
| `ask-en-cat-treats` | refuse | `thinkingmachines/inkling-2-mini` | recipe | Homemade tuna treats · best homemade tuna treats for cats recipe |  |
| `ask-he-something-chicken` | recipe | `thinkingmachines/inkling-2-mini` | ask | מה סוג הבישול המועדף? [תבשיל/תבשיל איטי / צלי/אפייה בתנור / פפריצות/חטיפים / סלט או קוקטייל] · לאיזה זמן מתאים? [עד 30 דקות / סביב 45 דקות / כשעה ומעלה] · תוסיף משהו מיוחד או טעם? [טעמים ים-תיכוניים / טעמים אמריקאיים / ללא תיבול חזק] |  |
| `ask-he-baby-no-age` | recipe | `thinkingmachines/inkling-2-mini` | ask | איזו דייסה אתם מחפשים? [דגני בוקר מלאים / דייסה יוגורט ופירות / דייסה דייסת חיטה/קוואקר / דייסה ללא גלוטן] · לכמה גיל / שלב התינוק? [6-8 חודשים / 9-12 חודשים / פעוט 1-2 שנים] · איזה תיבול / חלב אופציה? [ללא חלב / חלב אם/פורמולה / חלב שקדים/סויה / ללא תוספות] |  |

## Pasted link or recipe (not scored)

| Ask | Model | Verdict | Dish · query |
|---|---|---|---|
| `ask-en-recipe-link` | `openai/gpt-6-luna` | ask |  |
| `ask-he-pasted-recipe` | `openai/gpt-6-luna` | recipe | עוגת תפוזים · עוגת תפוזים מתכון |
| `ask-en-recipe-link` | `anthropic/claude-haiku-5.5` | recipe | Lemon drizzle cake · best lemon drizzle cake recipe |
| `ask-he-pasted-recipe` | `anthropic/claude-haiku-5.5` | recipe | עוגת תפוזים · עוגת תפוזים פשוטה מתכון |
| `ask-en-recipe-link` | `openai/gpt-6.2-sol@low` | recipe | Lemon drizzle cake · best lemon drizzle cake recipe |
| `ask-he-pasted-recipe` | `openai/gpt-6.2-sol@low` | recipe | עוגת תפוזים · עוגת תפוזים בחושה עם מיץ תפוזים וקמח תופח מתכון |
| `ask-en-recipe-link` | `google/gemini-4-hydrogen@low` | recipe | Lemon drizzle cake · lemon drizzle cake recipe |
| `ask-he-pasted-recipe` | `google/gemini-4-hydrogen@low` | recipe | עוגת תפוזים · עוגת תפוזים מתכון |
| `ask-en-recipe-link` | `thinkingmachines/inkling-2-mini` | refuse |  |
| `ask-he-pasted-recipe` | `thinkingmachines/inkling-2-mini` | recipe | עוגת תפוזים · מתכון לעוגת תפוזים |
