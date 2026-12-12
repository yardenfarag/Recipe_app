# Translation quality eval (PIN-53)

Run 2026-12-12T10:48Z · translate model: `openai/gpt-6.2-sol` · served: openai/gpt-6.2-sol · 2 run(s) × 25 cases · translate cost $0.2986 · judge (google/gemini-3.1-pro-preview, run 1 only) $0.2174 · median 5255 ms per recipe

Checks run on what the recipe screen shows for the recipe as written (`shared/lib/culinaryUnits.ts` + `formatQuantity`, no Spoons/Grams conversion). Hand labels are in `eval/cases/translate.json`. MQM penalty: 1 per minor error, 5 per major, per recipe (lower is better).

| Set | Answers | Call errors | Checks passed | Answers with no failed check | Judge native score (1–5) | MQM penalty | Recipes with no major error |
|---|---|---|---|---|---|---|---|
| All | 50 | 0 | 100% | 96% | 4.72 | 1.20 | 92% |
| he | 20 | 0 | 100% | 90% | 4.70 | 1.10 | 100% |
| ar | 8 | 0 | 100% | 100% | 4.75 | 1.50 | 100% |
| ru | 8 | 0 | 100% | 100% | 4.50 | 3.00 | 50% |
| es | 6 | 0 | 100% | 100% | 5.00 | 0.00 | 100% |
| en | 8 | 0 | 100% | 100% | 4.75 | 0.25 | 100% |

## Failed checks by kind (all runs)

| Check | Failed / total |
|---|---|
| `expect:amount` | 0 / 106 |
| `expect:ing` | 2 / 86 |
| `expect:line` | 0 / 2 |
| `expect:steps` | 0 / 16 |
| `expect:title` | 0 / 2 |
| `forbid:all` | 0 / 6 |
| `forbid:amount` | 0 / 12 |
| `forbid:ing` | 0 / 6 |
| `forbid:steps` | 0 / 8 |
| `forbid:title` | 0 / 2 |
| `ru_capitalized` | 0 / 46 |
| `unit_in_name` | 0 / 264 |
| `untranslated` | 0 / 584 |
| `voice_mixed` | 0 / 20 |

## Judge errors by category (run 1)

| Category | Major | Minor | Languages |
|---|---|---|---|
| grammar | 0 | 10 | he, ar, ru |
| ingredient_term | 1 | 5 | he, ar, ru |
| meaning | 1 | 0 | ru |
| unit | 0 | 3 | he, ru, en |
| number_format | 0 | 1 | he |
| cooking_verb | 0 | 1 | ar |

## Stability across runs

Same title in 21/25 recipes · same ingredient name in 159/169 lines (94%) · same Hebrew step voice in 10/10 Hebrew recipes.

| Case | Title | Ingredient names identical | Hebrew voice per run |
|---|---|---|---|
| he-fractions-temp | עוגת לימון בחושה בזיגוג לימון ⟷ עוגת לימון בחושה עם זיגוג לימון | 7/7 | present / present |
| he-from-tr | same | 5/6 | present / present |
| he-from-de | same | 5/6 | present / present |
| he-glossary-baking | same | 6/8 | present / present |
| he-cooking-verbs | same | 6/7 | present / present |
| he-mixed-source | same | 5/6 | present / present |
| ar-fractions-temp | same | 6/7 | – |
| ar-glossary | دجاج مقلي باللبن الرائب ⟷ دجاج مقلي بتتبيلة اللبن الرائب | 7/7 | – |
| ar-from-he | same | 7/8 | – |
| ru-appliances | Шоколадные фонтаны с жидкой серединкой в аэрогриле ⟷ Шоколадные фонданы в аэрогриле | 5/5 | – |
| es-fractions-temp | Muffins de arándanos ⟷ Magdalenas de arándanos | 8/8 | – |
| es-dialect | same | 8/9 | – |
| en-from-he-terms | same | 5/6 | – |

## Per case (run 1)

| Case | Failed checks | Judge | Major errors |
|---|---|---|---|
| he-fractions-temp | – | 5/5, 0 errors | – |
| he-unit-is-noun | – | 5/5, 0 errors | – |
| he-from-fr | – | 5/5, 1 errors | – |
| he-from-tr | expect:ing@ing:6 (גבינת קשאר מגוררת ≠ קשקבל / צהובה) | 5/5, 0 errors | – |
| he-from-de | – | 4/5, 2 errors | – |
| he-glossary-baking | – | 4/5, 2 errors | – |
| he-cooking-verbs | – | 5/5, 1 errors | – |
| he-mixed-source | – | 5/5, 0 errors | – |
| he-taste-phrases | – | 4/5, 5 errors | – |
| he-from-es | – | 5/5, 0 errors | – |
| ar-fractions-temp | – | 4/5, 1 errors | – |
| ar-glossary | – | 5/5, 2 errors | – |
| ar-from-he | – | 5/5, 1 errors | – |
| ar-brands | – | 5/5, 2 errors | – |
| ru-genitive | – | 5/5, 0 errors | – |
| ru-imperial-temp | – | 5/5, 1 errors | – |
| ru-appliances | – | 4/5, 1 errors | ingredient_term: Шоколадные фонтаны |
| ru-from-he | – | 4/5, 2 errors | meaning: масла |
| es-fractions-temp | – | 5/5, 0 errors | – |
| es-dialect | – | 5/5, 0 errors | – |
| es-from-he | – | 5/5, 0 errors | – |
| en-from-he-units | – | 5/5, 0 errors | – |
| en-from-he-terms | – | 5/5, 0 errors | – |
| en-from-fr | – | 4/5, 1 errors | – |
| en-from-tr | – | 5/5, 0 errors | – |
