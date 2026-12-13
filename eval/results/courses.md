# Courses eval (PIN-224)

Run 2026-12-13T12:44Z · model: production default (TASK_MODELS.courses) · 2 run(s) × 175 recipes · cost $0.0351

The prompt was written against the tune set. The holdout set was labelled at the same time and never used to change it.

## tune (105 recipes)

| Course | Labelled | Agrees | Target | Suggested but wrong | Missed |
|---|---|---|---|---|---|
| starter | 64 | 98.6% ✅ | 90.0% | 0 | 3 |
| main | 82 | 99.5% ✅ | 95.0% | 0 | 1 |
| side | 38 | 99.0% ✅ | 90.0% | 2 | 0 |
| dessert | 30 | 99.5% ✅ | 95.0% | 0 | 1 |

## holdout (70 recipes)

| Course | Labelled | Agrees | Target | Suggested but wrong | Missed |
|---|---|---|---|---|---|
| starter | 42 | 97.1% ✅ | 90.0% | 0 | 4 |
| main | 54 | 95.0% ✅ | 95.0% | 7 | 0 |
| side | 26 | 98.6% ✅ | 90.0% | 0 | 2 |
| dessert | 20 | 96.4% ✅ | 95.0% | 0 | 5 |

Changed between runs: أحلى لحم حنيذ, French Green Lentil Salad, Fresas con Crema, Nutella Bomboloni, Roasted Cabbage Salad

## Answers that differ from the label

| Recipe | Set | Label | Answer |
|---|---|---|---|
| أحلى لحم حنيذ | tune | main | main / none |
| Broccoli & Cheddar Soup | tune | starter + main | main |
| ספרינג רולז מטוגנים במילוי ירקות | holdout | starter | starter + main |
| French Green Lentil Salad | holdout | starter + side | starter + side / starter + main + side |
| Fresas con Crema | tune | dessert | none / dessert |
| Lemon Almond Snack Cake | holdout | dessert | none |
| Nutella Bomboloni | holdout | dessert | none / dessert |
| Prosciutto Wrapped Asparagus | tune | starter | starter + side |
| Roasted Cabbage Salad | tune | starter + side | starter + side / side |
| Salmón curado | holdout | starter | none |
| Simple Egg Drop Soup | holdout | starter | starter + main |
| Sweetened Condensed Milk Rice Krispie Treats | holdout | dessert | none |
| The Best Vegan Caesar Salad Recipe with Crispy Chickpeas | holdout | starter + side | main |
