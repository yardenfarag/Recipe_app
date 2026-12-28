# Timeline eval results (PIN-228, 28 December 2026)

What follows from them: `docs/research/16-timeline-labels.md`.

| Model | Wrongly "can be made the day before" | Found, of those that can | Same answer every run | Serve hot or cold | Uses the oven | Oven temperature | Work time in range | Waiting time in range | Failed calls | $ per 1,000 recipes | Time (p50) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| anthropic/claude-haiku-5.5@none | 0 of 42 | 73% | 97% | 100% | 99% | 100% | 100% | 98% | 0 | $0.23 | 1.2 s |
| anthropic/claude-sonnet-5.6@low | 0 of 42 | 100% | 97% | 100% | 100% | 100% | 98% | 95% | 0 | $6.04 | 2.6 s |
| openai/gpt-6-luna@low | 0 of 42 | 87% | 87% | 100% | 100% | 100% | 100% | 100% | 0 | $0.23 | 3.4 s |
| openai/gpt-6-luna@none | 0 of 42 | 70% | 93% | 100% | 100% | 93% | 97% | 100% | 0 | $0.12 | 1.0 s |
| openai/gpt-6.1-terra@low | 0 of 42 | 83% | 93% | 100% | 97% | 97% | 100% | 96% | 0 | $1.43 | 2.5 s |
| openai/gpt-6.2-sol@low | 0 of 42 | 63% | 93% | 100% | 97% | 98% | 100% | 94% | 0 | $2.59 | 1.8 s |

### anthropic/claude-haiku-5.5@none

- Bakery-Style Chocolate Chip Cookies: wait 30, not 40–80
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The fried meatballs and glaze lose their texture and turn dry or soggy when reheated the next day.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The meatballs are pan-fried and best eaten fresh; reheating them makes the sauce thicken and dries them out.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The meatballs are fried and the thickened sauce would go gluey and dry out when reheated, so it is best served fresh.
- פשטידה ירוקה: not the day before. A baked egg-and-greens pie gets watery and loses its set texture once refrigerated and reheated, so it is best served fresh.
- פשטידה ירוקה: not the day before. The pie is baked and then dries and loses its texture overnight in the fridge, and reheating it would not restore the set, golden top.
- קציצות בטטה וגבינות בתנור: not the day before. The patties dry out and lose their golden crispness after a day, and the mozzarella hardens when refrigerated.
- קציצות בטטה וגבינות בתנור: not the day before. The patties dry out and lose their crisp golden surface after a day in the fridge, though they reheat reasonably well.
- קציצות בטטה וגבינות בתנור: not the day before. The fried onion and fresh herbs lose their freshness and the patties dry out and go soft when reheated the next day.
- Carrilleras de cerdo ibérico al vino tinto: oven 0 minutes

### anthropic/claude-sonnet-5.6@low

- Paleo Ground Lamb Meatballs (Gluten Free): wait 0, not 12–20
- פתיתים עם פרגיות בסיר אחד: work 27, not 10–20
- עוגת שוקולד צ׳יפס בחושה: wait 60, not 28–45

### openai/gpt-6-luna@low

- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The pan-cooked meatballs are best freshly cooked, so the finished dish may lose quality when reheated.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The pan-cooked meatballs are best served fresh and lose quality when reheated.
- קציצות בטטה וגבינות בתנור: not the day before. The patties may lose their freshly baked texture when chilled and reheated.
- קציצות בטטה וגבינות בתנור: not the day before. The patties soften in storage and are best freshly baked.

### openai/gpt-6-luna@none

- Dried Cherry Tomato & Ricotta Pasta: 120 °C, not none
- Creamy Banana Pudding: not the day before. The bananas can brown and the wafers soften further, so the finished pudding may be less appealing tomorrow.
- Creamy Banana Pudding: not the day before. The pudding can be assembled and refrigerated overnight; the wafers soften and the flavors meld.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The meatballs are best freshly cooked and lose quality when reheated.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The cooked meatballs can be refrigerated and reheated, but they may dry out and lose quality.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The meatballs are best freshly cooked; reheating can dry them out.
- תבשיל אצבעות אנטרקוט עם תפוחי אדמה ופטריות: not the day before. The beef and potatoes should keep safely, but reheating may dry the meat and soften the potatoes, so it may not be as good as freshly cooked.
- קציצות בטטה וגבינות בתנור: not the day before. They are best fresh from the oven; reheating can make the cheese patties less pleasant.
- קציצות בטטה וגבינות בתנור: not the day before. The baked patties can be refrigerated and reheated, but their texture is best fresh and may soften the next day.
- קציצות בטטה וגבינות בתנור: not the day before. They can be refrigerated and reheated, but the baked patties may soften and lose their freshly baked texture.
- Carrilleras de cerdo ibérico al vino tinto: work 35, not 45–100
- أسياخ الدجاج المتبلة باللبن: 200 °C, not none
- لقيمات لذيذة لشخصين: work 10, not 18–40

### openai/gpt-6.1-terra@low

- Creamy Banana Pudding: not the day before. Fresh banana garnish may brown and wafer garnish may soften overnight.
- Deer Tenderloin Poppers: oven 0 minutes
- Deer Tenderloin Poppers: null °C, not 149
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The pan-fried meatballs lose their freshly cooked texture when refrigerated and reheated.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The pan-fried meatballs may lose their fresh texture when refrigerated and reheated.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The fried meatballs are best freshly cooked.
- עוגת תפוזים וצנוברים טבעונית: wait 105, not 45–75
- עוגת שוקולד צ׳יפס בחושה: wait 60, not 28–45
- קציצות בטטה וגבינות בתנור: not the day before. The patties may lose their freshly baked texture after refrigeration and reheating.

### openai/gpt-6.2-sol@low

- Creamy Banana Pudding: not the day before. The layers benefit from an overnight chill, but exposed banana garnish can brown and wafer garnish can soften.
- Creamy Banana Pudding: not the day before. The covered pudding improves overnight, but exposed banana slices can brown and wafer garnish will soften.
- Creamy Banana Pudding: not the day before. The covered pudding improves overnight as the wafers soften, but exposed banana garnish can brown and wafer garnish can lose its crunch.
- Jeera Dal (Indian Cumin-Spiced Lentil Soup): not the day before. The dal reheats well, but the cilantro and lime taste fresher when added just before serving.
- Deer Tenderloin Poppers: oven 0 minutes
- Deer Tenderloin Poppers: null °C, not 149
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The pan-fried meatballs are best served fresh, as reheating can dry them out.
- Paleo Ground Lamb Meatballs (Gluten Free): not the day before. The pan-fried meatballs lose their freshly browned texture when refrigerated and reheated.
- עוגת תפוזים וצנוברים טבעונית: wait 105, not 45–75
- עוגת תפוזים וצנוברים טבעונית: not the day before. The cake stays moist overnight in an airtight container, though the powdered sugar may dissolve.
- עוגת שוקולד צ׳יפס בחושה: wait 60, not 28–45
- קציצות בטטה וגבינות בתנור: not the day before. The patties soften overnight and are best served warm after a short rest.
- קציצות בטטה וגבינות בתנור: not the day before. The patties soften overnight and are best served warm from the oven.
- קציצות בטטה וגבינות בתנור: not the day before. The patties lose some of their freshly baked texture after chilling and reheating.

