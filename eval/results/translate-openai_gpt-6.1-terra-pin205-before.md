# Translation quality eval (PIN-53)

Run 2026-12-12T10:50Z · translate model: `openai/gpt-6.1-terra` · served: openai/gpt-6.1-terra · 2 run(s) × 25 cases · translate cost $0.1279 · judge (google/gemini-3.1-pro-preview, run 1 only) $0.2420 · median 4606 ms per recipe

Checks run on what the recipe screen shows for the recipe as written (`shared/lib/culinaryUnits.ts` + `formatQuantity`, no Spoons/Grams conversion). Hand labels are in `eval/cases/translate.json`. MQM penalty: 1 per minor error, 5 per major, per recipe (lower is better).

| Set | Answers | Call errors | Checks passed | Answers with no failed check | Judge native score (1–5) | MQM penalty | Recipes with no major error |
|---|---|---|---|---|---|---|---|
| All | 50 | 0 | 100% | 100% | 4.52 | 2.28 | 88% |
| he | 20 | 0 | 100% | 100% | 4.60 | 1.20 | 100% |
| ar | 8 | 0 | 100% | 100% | 4.25 | 3.00 | 100% |
| ru | 8 | 0 | 100% | 100% | 4.25 | 3.25 | 50% |
| es | 6 | 0 | 100% | 100% | 4.67 | 4.00 | 100% |
| en | 8 | 0 | 100% | 100% | 4.75 | 2.00 | 75% |

## Failed checks by kind (all runs)

| Check | Failed / total |
|---|---|
| `expect:amount` | 0 / 106 |
| `expect:ing` | 0 / 86 |
| `expect:line` | 0 / 2 |
| `expect:steps` | 0 / 16 |
| `expect:title` | 0 / 2 |
| `forbid:all` | 0 / 6 |
| `forbid:amount` | 0 / 12 |
| `forbid:ing` | 0 / 6 |
| `forbid:steps` | 0 / 8 |
| `forbid:title` | 0 / 2 |
| `ru_capitalized` | 0 / 46 |
| `unit_in_name` | 0 / 266 |
| `untranslated` | 0 / 584 |
| `voice_mixed` | 0 / 20 |

## Judge errors by category (run 1)

| Category | Major | Minor | Languages |
|---|---|---|---|
| grammar | 1 | 24 | he, ar, ru, es, en |
| ingredient_term | 1 | 4 | he, ru |
| cooking_verb | 0 | 6 | he, ar, ru |
| unit | 0 | 5 | he, ar, ru, en |
| meaning | 1 | 0 | ru |
| style_consistency | 0 | 2 | ar, en |
| other | 0 | 1 | ar |

## Stability across runs

Same title in 19/25 recipes · same ingredient name in 159/169 lines (94%) · same Hebrew step voice in 10/10 Hebrew recipes.

| Case | Title | Ingredient names identical | Hebrew voice per run |
|---|---|---|---|
| he-fractions-temp | עוגת לימון בחושה עם זיגוג ⟷ עוגת לימון בחושה עם זיגוג לימון | 7/7 | present / present |
| he-unit-is-noun | same | 6/7 | present / present |
| he-from-tr | ביצים עם תפוח אדמה במחבת ⟷ תפוח אדמה וביצים במחבת | 6/6 | present / present |
| he-from-de | same | 5/6 | present / present |
| he-glossary-baking | עוגיית מחבת עם שוקולד צ׳יפס ⟷ עוגיית שוקולד צ׳יפס במחבת | 7/8 | present / present |
| he-cooking-verbs | סלמון צרוב ברוטב שמנת ולימון ⟷ סלמון צרוב במחבת ברוטב שמנת ולימון | 7/7 | present / present |
| he-mixed-source | same | 5/6 | present / present |
| he-taste-phrases | כדורי סופגניות בציפוי סוכר ⟷ כדורי סופגנייה מצופים בסוכר | 7/7 | present / present |
| ar-fractions-temp | same | 5/7 | – |
| ar-glossary | same | 6/7 | – |
| ar-brands | same | 4/6 | – |
| ru-genitive | Блины на большую компанию ⟷ Тонкие блинчики на большую компанию | 6/6 | – |
| ru-imperial-temp | same | 5/6 | – |

## Per case (run 1)

| Case | Failed checks | Judge | Major errors |
|---|---|---|---|
| he-fractions-temp | – | 5/5, 0 errors | – |
| he-unit-is-noun | – | 5/5, 0 errors | – |
| he-from-fr | – | 4/5, 4 errors | – |
| he-from-tr | – | 5/5, 1 errors | – |
| he-from-de | – | 5/5, 0 errors | – |
| he-glossary-baking | – | 4/5, 4 errors | – |
| he-cooking-verbs | – | 5/5, 0 errors | – |
| he-mixed-source | – | 4/5, 1 errors | – |
| he-taste-phrases | – | 4/5, 2 errors | – |
| he-from-es | – | 5/5, 0 errors | – |
| ar-fractions-temp | – | 5/5, 2 errors | – |
| ar-glossary | – | 4/5, 2 errors | – |
| ar-from-he | – | 4/5, 4 errors | – |
| ar-brands | – | 4/5, 4 errors | – |
| ru-genitive | – | 5/5, 0 errors | – |
| ru-imperial-temp | – | 4/5, 2 errors | – |
| ru-appliances | – | 4/5, 1 errors | ingredient_term: фонданты |
| ru-from-he | – | 4/5, 2 errors | meaning: масла |
| es-fractions-temp | – | 4/5, 7 errors | – |
| es-dialect | – | 5/5, 0 errors | – |
| es-from-he | – | 5/5, 5 errors | – |
| en-from-he-units | – | 5/5, 1 errors | – |
| en-from-he-terms | – | 5/5, 0 errors | – |
| en-from-fr | – | 4/5, 2 errors | grammar: ½ lime juice |
| en-from-tr | – | 5/5, 1 errors | – |
