# Translation quality eval (PIN-53)

Run 2026-12-12T11:17Z · translate model: `openai/gpt-6.1-terra` · served: openai/gpt-6.1-terra · 2 run(s) × 27 cases · translate cost $0.1221 · judge (google/gemini-3.1-pro-preview, run 1 only) $0.2603 · median 3890 ms per recipe

Checks run on what the recipe screen shows for the recipe as written (`shared/lib/culinaryUnits.ts` + `formatQuantity`, no Spoons/Grams conversion). Hand labels are in `eval/cases/translate.json`. MQM penalty: 1 per minor error, 5 per major, per recipe (lower is better).

| Set | Answers | Call errors | Checks passed | Answers with no failed check | Judge native score (1–5) | MQM penalty | Recipes with no major error |
|---|---|---|---|---|---|---|---|
| All | 54 | 0 | 100% | 98% | 4.41 | 1.93 | 96% |
| he | 22 | 0 | 100% | 95% | 4.36 | 2.00 | 91% |
| ar | 8 | 0 | 100% | 100% | 4.25 | 2.25 | 100% |
| ru | 10 | 0 | 100% | 100% | 4.40 | 1.40 | 100% |
| es | 6 | 0 | 100% | 100% | 4.33 | 4.00 | 100% |
| en | 8 | 0 | 100% | 100% | 4.75 | 0.50 | 100% |

## Failed checks by kind (all runs)

| Check | Failed / total |
|---|---|
| `expect:amount` | 0 / 106 |
| `expect:ing` | 1 / 98 |
| `expect:line` | 0 / 10 |
| `expect:steps` | 0 / 16 |
| `expect:title` | 0 / 2 |
| `forbid:all` | 0 / 6 |
| `forbid:amount` | 0 / 12 |
| `forbid:ing` | 0 / 6 |
| `forbid:steps` | 0 / 8 |
| `forbid:title` | 0 / 2 |
| `ru_capitalized` | 0 / 56 |
| `unit_in_name` | 0 / 282 |
| `untranslated` | 0 / 616 |
| `voice_mixed` | 0 / 22 |

## Judge errors by category (run 1)

| Category | Major | Minor | Languages |
|---|---|---|---|
| grammar | 0 | 26 | he, ar, ru, es, en |
| meaning | 1 | 5 | ar, ru, he |
| unit | 1 | 3 | he, ar, ru |
| ingredient_term | 0 | 5 | he, ar, ru |
| other | 0 | 1 | he |
| style_consistency | 0 | 1 | he |
| cooking_verb | 0 | 1 | ar |

## Stability across runs

Same title in 19/27 recipes · same ingredient name in 170/179 lines (95%) · same Hebrew step voice in 11/11 Hebrew recipes.

| Case | Title | Ingredient names identical | Hebrew voice per run |
|---|---|---|---|
| he-fractions-temp | עוגת לימון בחושה עם זיגוג לימון ⟷ עוגת לימון בחושה עם זיגוג | 7/7 | present / present |
| he-unit-is-noun | כרוב צלוי בטחינה ⟷ כרוב צלוי עם טחינה | 7/7 | present / present |
| he-from-tr | same | 5/6 | present / present |
| he-from-de | כיסוני בצק עלים במילוי שוקולד ⟷ כיסוני בצק עלים עם שוקולד | 6/6 | present / present |
| he-cooking-verbs | סלמון צרוב ברוטב שמנת ולימון ⟷ סלמון צרוב במחבת ברוטב שמנת ולימון | 6/7 | present / present |
| he-mixed-source | פנקייק עם שוקולד Milka ⟷ פנקייקים עם שוקולד Milka | 6/6 | present / present |
| he-taste-phrases | כדורי סופגניות מצופים בסוכר ⟷ כדורי סופגנייה בציפוי סוכר | 7/7 | present / present |
| ar-fractions-temp | same | 5/7 | – |
| ar-glossary | same | 6/7 | – |
| ru-genitive | same | 5/6 | – |
| es-from-he | same | 5/6 | – |
| en-from-fr | same | 6/8 | – |
| he-ranges-sizes | מחבת אטריות אורז ברוטב עגבניות ושום ⟷ מחבת עוף ואטריות | 5/5 | present / present |
| ru-no-amount | Запечённый болгарский перец ⟷ Запечённый перец | 5/5 | – |

## Per case (run 1)

| Case | Failed checks | Judge | Major errors |
|---|---|---|---|
| he-fractions-temp | – | 5/5, 0 errors | – |
| he-unit-is-noun | – | 5/5, 0 errors | – |
| he-from-fr | – | 4/5, 2 errors | – |
| he-from-tr | – | 5/5, 1 errors | – |
| he-from-de | – | 4/5, 1 errors | – |
| he-glossary-baking | – | 5/5, 1 errors | – |
| he-cooking-verbs | – | 5/5, 0 errors | – |
| he-mixed-source | – | 4/5, 1 errors | – |
| he-taste-phrases | – | 3/5, 5 errors | – |
| he-from-es | – | 5/5, 0 errors | – |
| ar-fractions-temp | – | 5/5, 0 errors | – |
| ar-glossary | – | 4/5, 2 errors | – |
| ar-from-he | – | 4/5, 4 errors | – |
| ar-brands | – | 4/5, 3 errors | – |
| ru-genitive | – | 5/5, 0 errors | – |
| ru-imperial-temp | – | 5/5, 1 errors | – |
| ru-appliances | – | 4/5, 3 errors | – |
| ru-from-he | – | 4/5, 2 errors | – |
| es-fractions-temp | – | 4/5, 7 errors | – |
| es-dialect | – | 5/5, 0 errors | – |
| es-from-he | – | 4/5, 5 errors | – |
| en-from-he-units | – | 5/5, 0 errors | – |
| en-from-he-terms | – | 5/5, 0 errors | – |
| en-from-fr | – | 4/5, 2 errors | – |
| en-from-tr | – | 5/5, 0 errors | – |
| he-ranges-sizes | – | 3/5, 3 errors | meaning: מחבת אטריות אורז ברוטב עגבניות ושום; unit: 15 אונקיות |
| ru-no-amount | – | 4/5, 1 errors | – |
