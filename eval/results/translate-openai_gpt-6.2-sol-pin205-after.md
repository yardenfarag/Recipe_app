# Translation quality eval (PIN-53)

Run 2026-12-12T11:17Z · translate model: `openai/gpt-6.2-sol` · served: openai/gpt-6.2-sol · 2 run(s) × 27 cases · translate cost $0.2905 · judge (google/gemini-3.1-pro-preview, run 1 only) $0.2318 · median 4429 ms per recipe

Checks run on what the recipe screen shows for the recipe as written (`shared/lib/culinaryUnits.ts` + `formatQuantity`, no Spoons/Grams conversion). Hand labels are in `eval/cases/translate.json`. MQM penalty: 1 per minor error, 5 per major, per recipe (lower is better).

| Set | Answers | Call errors | Checks passed | Answers with no failed check | Judge native score (1–5) | MQM penalty | Recipes with no major error |
|---|---|---|---|---|---|---|---|
| All | 54 | 0 | 100% | 96% | 4.67 | 1.33 | 93% |
| he | 22 | 0 | 100% | 91% | 4.64 | 1.36 | 91% |
| ar | 8 | 0 | 100% | 100% | 4.25 | 2.25 | 100% |
| ru | 10 | 0 | 100% | 100% | 4.60 | 1.80 | 80% |
| es | 6 | 0 | 100% | 100% | 5.00 | 0.67 | 100% |
| en | 8 | 0 | 100% | 100% | 5.00 | 0.25 | 100% |

## Failed checks by kind (all runs)

| Check | Failed / total |
|---|---|
| `expect:amount` | 0 / 106 |
| `expect:ing` | 2 / 98 |
| `expect:line` | 0 / 10 |
| `expect:steps` | 0 / 16 |
| `expect:title` | 0 / 2 |
| `forbid:all` | 0 / 6 |
| `forbid:amount` | 0 / 12 |
| `forbid:ing` | 0 / 6 |
| `forbid:steps` | 0 / 8 |
| `forbid:title` | 0 / 2 |
| `ru_capitalized` | 0 / 56 |
| `unit_in_name` | 0 / 281 |
| `untranslated` | 0 / 616 |
| `voice_mixed` | 0 / 22 |

## Judge errors by category (run 1)

| Category | Major | Minor | Languages |
|---|---|---|---|
| unit | 1 | 6 | he, ar, ru, en |
| grammar | 0 | 7 | he, ar, ru, es |
| meaning | 1 | 2 | he, ru |
| style_consistency | 0 | 5 | he, ar, ru |
| ingredient_term | 0 | 4 | he, ar |
| cooking_verb | 0 | 2 | ar, he |

## Stability across runs

Same title in 25/27 recipes · same ingredient name in 160/179 lines (89%) · same Hebrew step voice in 11/11 Hebrew recipes.

| Case | Title | Ingredient names identical | Hebrew voice per run |
|---|---|---|---|
| he-from-fr | same | 6/7 | present / present |
| he-from-tr | ביצים עם תפוח אדמה במחבת ⟷ ביצים במחבת עם תפוח אדמה מגורר | 5/6 | present / present |
| he-from-de | same | 5/6 | present / present |
| ar-glossary | دجاج مقلي متبّل باللبن الرائب ⟷ دجاج مقلي باللبن الرائب | 7/7 | – |
| ar-from-he | same | 6/8 | – |
| ar-brands | same | 5/6 | – |
| ru-imperial-temp | same | 5/6 | – |
| es-fractions-temp | same | 1/8 | – |
| es-dialect | same | 8/9 | – |
| en-from-he-terms | same | 4/6 | – |
| en-from-fr | same | 6/8 | – |

## Per case (run 1)

| Case | Failed checks | Judge | Major errors |
|---|---|---|---|
| he-fractions-temp | – | 5/5, 0 errors | – |
| he-unit-is-noun | – | 5/5, 0 errors | – |
| he-from-fr | – | 5/5, 1 errors | – |
| he-from-tr | expect:ing@ing:6 (גבינת קאשאר מגוררת ≠ קשקבל / צהובה) | 4/5, 2 errors | – |
| he-from-de | – | 5/5, 0 errors | – |
| he-glossary-baking | – | 5/5, 1 errors | – |
| he-cooking-verbs | – | 5/5, 0 errors | – |
| he-mixed-source | – | 4/5, 1 errors | – |
| he-taste-phrases | – | 4/5, 4 errors | – |
| he-from-es | – | 5/5, 0 errors | – |
| ar-fractions-temp | – | 4/5, 2 errors | – |
| ar-glossary | – | 4/5, 3 errors | – |
| ar-from-he | – | 4/5, 2 errors | – |
| ar-brands | – | 5/5, 2 errors | – |
| ru-genitive | – | 5/5, 0 errors | – |
| ru-imperial-temp | – | 4/5, 1 errors | – |
| ru-appliances | – | 5/5, 0 errors | – |
| ru-from-he | – | 5/5, 2 errors | – |
| es-fractions-temp | – | 5/5, 2 errors | – |
| es-dialect | – | 5/5, 0 errors | – |
| es-from-he | – | 5/5, 0 errors | – |
| en-from-he-units | – | 5/5, 0 errors | – |
| en-from-he-terms | – | 5/5, 0 errors | – |
| en-from-fr | – | 5/5, 1 errors | – |
| en-from-tr | – | 5/5, 0 errors | – |
| he-ranges-sizes | – | 4/5, 2 errors | unit: 1 קופסת שימורים של 15 אונקיות של עגבניות מרוסקות |
| ru-no-amount | – | 4/5, 2 errors | meaning: оливковое масло |
