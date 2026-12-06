# Clarifying questions eval (PIN-64)

Run 2026-11-29T20:05Z · language he · 20 unclear + 21 clear Commons photos (eval/cases/clarify.json) · recipes by the production invent model · recipe cost $1.66

Rule (ADR 035 D6): clear photos ask at most 10%; among thresholds that pass, the most right dishes wins.

**Without questions** (today): right dish on 16/20 unclear (80%) and 19/21 clear (90%).

## At the production threshold (0.8)

| Gate model | Clear asked | Unclear asked | Right dish, unclear | Right dish, clear | Useful questions | Gate ms (median) | Gate $ per photo | Errors |
|---|---|---|---|---|---|---|---|---|
| thinkingmachines/inkling-2-mini | 4/21 ❌ | 12/20 | 16/20 (80%) | 19/21 | 6/16 | 2236 | 0.00011 | 0 |
| openai/gpt-6-luna | 1/21 ✅ | 10/20 | 17/20 (85%) | 19/21 | 6/11 | 1613 | 0.00027 | 1 |
| anthropic/claude-sonnet-5.5@low | 1/21 ✅ | 9/20 | 18/20 (90%) | 19/21 | 10/10 | 2851 | 0.00655 | 0 |

## Threshold sweep

| Gate model | Threshold | Clear asked | Unclear asked | Right dish, unclear | Right dish, all |
|---|---|---|---|---|---|
| thinkingmachines/inkling-2-mini | 0.5 ⭐ | 0/21 | 0/20 | 16/20 | 35/41 |
| thinkingmachines/inkling-2-mini | 0.6 | 0/21 | 3/20 | 16/20 | 35/41 |
| thinkingmachines/inkling-2-mini | 0.7 | 0/21 | 6/20 | 16/20 | 35/41 |
| thinkingmachines/inkling-2-mini | 0.8 | 4/21 | 12/20 | 16/20 | 35/41 |
| openai/gpt-6-luna | 0.5 | 0/21 | 0/20 | 16/20 | 35/41 |
| openai/gpt-6-luna | 0.6 ⭐ | 1/21 | 1/20 | 17/20 | 36/41 |
| openai/gpt-6-luna | 0.7 | 1/21 | 6/20 | 17/20 | 36/41 |
| openai/gpt-6-luna | 0.8 | 1/21 | 10/20 | 17/20 | 36/41 |
| anthropic/claude-sonnet-5.5@low | 0.5 | 0/21 | 1/20 | 17/20 | 36/41 |
| anthropic/claude-sonnet-5.5@low | 0.6 ⭐ | 0/21 | 5/20 | 19/20 | 38/41 |
| anthropic/claude-sonnet-5.5@low | 0.7 | 1/21 | 8/20 | 18/20 | 37/41 |
| anthropic/claude-sonnet-5.5@low | 0.8 | 1/21 | 9/20 | 18/20 | 37/41 |

⭐ = best threshold for that model under the rule above.

## Per photo: thinkingmachines/inkling-2-mini

| Photo | Real dish | Confidence | Candidates | Asked @0.8 | Question → answer | Right without | Right with |
|---|---|---|---|---|---|---|---|
| u-wiener-schnitzel | Veal schnitzel | 0.72 | Wiener Schnitzel / מגינת שווארצקברן · Zürcher Geschnetzeltes? (לא) · Köttbullar מטוגנות | yes | איזה צלי/חברה באמת? → _no matching chip_ | ✅ |  |
| u-chicken-schnitzel | Chicken schnitzel | 0.86 | פריט פילה · שווארמה/קציצה מטוגנת · קציצה עגולה מטוגנת |  | – | ✅ |  |
| u-tonkatsu | Pork cutlet (tonkatsu) | 0.35 | – |  | – | ✅ |  |
| u-grilled-cod | Grilled cod | 0.65 | פרוסות תפוחי אדמה מטוגנות · לחם/טורטיה אפויים · אורז/פשטידה בגריל | yes | מה המבנה העיקרי? → _no matching chip_ | ❌ |  |
| u-chicken-breast | Grilled chicken breast | 0.82 | חזה עוף עם קישואים צלויים · דג סלמון עם ירקות צלויים · חזה עוף בציפוי פירורי לחם עם קישואים |  | – | ✅ |  |
| u-lamb-kebab | Lamb kebab | 0.55 | נקניקים/נקניקיות ברוטב · נקניקים אפויים/מבושלים ברוטב עגבניות · נקניקיות מטוגנות בעשבי תיבול | yes | מה מתאים יותר למנה, ממשק או סוג? → _no matching chip_ | ❌ |  |
| u-chicken-kebab | Chicken kebab | 0.55 | טורטייה עם חזה עוף צלוי וסלט · ספגטי/פלאפל עם רוטב עגבניות · פלאפל עם רוטב עגבניות ועלי ירקות | yes | מה המרכיב המרכזי ברוטב? → _no matching chip_ | ✅ |  |
| u-lamb-stew | Lamb stew | 0.75 | בשר תבשיל בצל ופלפל · תבשיל בשר עם aubergine · בשר ברוטב עגבניות |  | – | ✅ |  |
| u-pulled-pork | Pulled pork sandwich | 0.78 | סנדוויץ' חזיר מבושל · סנדוויץ' בשר צלוי · מיני סנדוויץ' בקר מסמיך | yes | איזה בשר בולט הכי הרבה? → חזיר | ✅ | ✅ |
| u-tofu-stir-fry | Tofu stir-fry | 0.72 | פד תאי (פטוצ'יני/נודלס מטוגנים) · שקשוקה/אורז מטוגן עם נקניק · נודלס מטוגנים עם נקניק ושום | yes | מה המרכיב העיקרי בצד הדיש? → טמפורה/טופו | ✅ | ✅ |
| u-paneer-tikka | Paneer tikka | 0.62 | צ'ילי-פיש · פלפלי אדום צלויים בסגנון אינדונזי · סטיק מבושל בצ'ילי | yes | איזה מרכיב מרכזי הכי סביר? → _no matching chip_ | ✅ |  |
| u-chickpea-curry | Chickpea curry | 0.78 | קיסאדי עם חומוס · תבשיל ירקות עם חומוס · גולאש/תבשיל כתום עם חומוס | yes | מה התכוונת לתבשיל? → קיסאדי עם חומוס | ✅ | ✅ |
| u-chicken-curry | Chicken curry | 0.55 | תבשיל בטטה/גזר ברוטב עם ביצים · סלט קערה עם דגני אורז וגבינה · קינוח/ארוחה וירוקים עם ביצים | yes | מה הבסיס העיקרי בצלחת? → _no matching chip_ | ❌ |  |
| u-veggie-burger | Veggie burger | 0.9 | המבורגר עם צ'יפס · המבורגר קלאסי · ארוחת צהריים מהירה |  | – | ❌ |  |
| u-pork-dumplings | Pork dumplings | 0.82 | מנגל ביצים · ג'ואומאי · סוג יוונים: מנגל |  | – | ✅ |  |
| u-shrimp-tacos | Shrimp tacos | 0.78 | מ מקסיקני ממולא · טורטיה ממלאת עם שרימפס · קוריטו/קסאבלתי ממולא |  | – | ✅ |  |
| u-savoury-crepe | Savoury buckwheat crepe (galette) | 0.78 | חלבה ממולאה עם ביצת עין ודגמינייה · חלבה ממולאה עם גבינה והבשר · פנקייק ממולא | yes | מה במרכז המילוי? → _no matching chip_ | ✅ |  |
| u-beef-tacos | Beef tacos | 0.78 | טקו אל דה מאזה/ברק · טקו עם אבוקדו וגרנדה · טקו בסגנון מקסיקני עם בשר | yes | מה המרכיב העיקרי בטאקו הבא? → _no matching chip_ | ✅ |  |
| u-swedish-meatballs | Swedish meatballs (beef and pork) | 0.82 | פטוצ'יני עם קציצות ברוטב שמנת · פטוצ'יני עם קציצות · פסטה עם קציצות |  | – | ✅ |  |
| u-fish-fingers | Fish fingers | 0.62 | חותמי דגים מטוגנים · נקניקייה/טיטייה מטוגנת · קרוקט מטוגן | yes | מה האוכל יותר? → חותם דג | ✅ | ✅ |
| c-grilled-salmon | Grilled salmon | 0.82 | סלמון צלוי · פילה דגים צלוי · סלמון בפטרוזיליה ועשבי תיבול |  | – | ✅ |  |
| c-margherita | Margherita pizza | 0.86 | פיצה מרגריטה · פיצה גבינה ולו-פרושוטו · פיצה מרינארי |  | – | ✅ |  |
| c-nigiri | Nigiri sushi | 0.78 | ניסו טונה · סשימי/ניסו דגים · מנת סשימי מלוח | yes | מה רוב הסיכויים להיות המרכיב העיקרי? → _no matching chip_ | ✅ |  |
| c-shakshuka | Shakshuka | 0.82 | ביצת סקייטל עם תרד ועגבניות · אומלט/ביצת צ׳וף עם תרד ועגבניות · פתיתים/סיר ביצים עם ירקות |  | – | ❌ |  |
| c-carbonara | Spaghetti carbonara | 0.86 | ספגטי קרבונרה · פטוצ'יני ברוסקטות/שאלוט וציר · פסטה ברוטב שמנת חזיר |  | – | ✅ |  |
| c-caesar-salad | Caesar salad | 0.86 | Caesar סלט · סלט ירקות קצוצים · סלט וירטו-קאסיס |  | – | ✅ |  |
| c-pancakes | Pancakes | 0.9 | פנקייק עם בייקון · פנקייק אספרסו/מלוח עם בייקון |  | – | ✅ |  |
| c-croissant | Croissant | 0.9 | Croissant · מאפה עלים · קראסון מלא |  | – | ✅ |  |
| c-hummus | Hummus | 0.9 | חומוס · תערובת פסטרמה/ממרח גרגרים · סמוסה/ממרח ותיבול |  | – | ✅ |  |
| c-falafel | Falafel | 0.82 | פלאפל · קובה · קבב ירקות |  | איזה מאכל הכי מתאים? → פלאפל | ✅ | ✅ |
| c-choc-chip-cookies | Chocolate chip cookies | 0.92 | עוגיות שוקולד צ'יפס · עוגיות אגוזים |  | – | ✅ |  |
| c-guacamole | Guacamole | 0.78 | פבלוס/צ'יפס קולורי עם סלסה וגוואקמולי · טאקוס/יקילי עם סלט עגבניות וגוואקמולי · קערת גוואקמולי עם סלט עגבניות לצד צ׳יפס | yes | מה ההרכב המרכזי? → יקילי/גוואקמולי | ✅ | ✅ |
| c-apple-pie | Apple pie | 0.86 | פשטידת תפוחים · טורט תפוחים · מאפה תפוחים וריבת/ צימוקים |  | – | ✅ |  |
| c-tomato-soup | Tomato soup | 0.72 | מרק עגבניות בקערת בצק · sopa de tomate em crosta · מרק עגבניות אדום כתוש | yes | מה צפוי במרק? → עגבניות בלבד | ✅ | ✅ |
| c-greek-salad | Greek salad | 0.9 | סלט יווני · סלט עם פטה · סלט עם טונה |  | – | ✅ |  |
| c-fried-egg | Fried egg | 0.7 | חביתה עין-שניה על בייגל עם ירקות צלויים · ארוחת בוקר אמריקאית עם בייגל ופירה · סנדוויץ' בוקר עם ביצים ודגים/בשר | yes | מה המרכיב המרכזי שמתחת לביצה? → _no matching chip_ | ✅ |  |
| c-cheesecake | Cheesecake | 0.82 | גבינת שמנת קרמלית עם רוטב פלחי כהים · עוגת גבינה קלאסית עם קומpot פירות כהה |  | – | ✅ |  |
| c-bagel | Bagel with cream cheese and lox | 0.78 | סמירגר סלמון מעושן · סנדוויץ' סלמון ועשבי תיבול · חיתוך סלמון על לחם עם ירקות |  | – | ✅ |  |
| c-omelette | Omelette | 0.78 | אומאן עם ירקות · בילטיס או מתכון ביצה מפורקת עם עלי ירק · ארוחה בוקר עם ביצה וממרח ירקות |  | – | ✅ |  |
| c-french-fries | French fries | 0.95 | צ'יפס · תפוחי אדמה سرخ מטוגנים |  | – | ✅ |  |
| c-ice-cream | Ice cream | 0.82 | גלידה מעורבת · גלידת וניל ושוקולד · גלידה עם ריבה |  | – | ❌ |  |

## Per photo: openai/gpt-6-luna

| Photo | Real dish | Confidence | Candidates | Asked @0.8 | Question → answer | Right without | Right with |
|---|---|---|---|---|---|---|---|
| u-wiener-schnitzel | Veal schnitzel | error | – |  | – | ✅ |  |
| u-chicken-schnitzel | Chicken schnitzel | 0.72 | שניצל עגל · שניצל עוף | yes | איזה סוג שניצל זה? → שניצל עוף | ✅ | ✅ |
| u-tonkatsu | Pork cutlet (tonkatsu) | 0.91 | טונקאטסו · קציצת עוף יפנית מטוגנת |  | – | ✅ |  |
| u-grilled-cod | Grilled cod | 0.62 | קרקרים אורז · פריכיות אורז · צ׳יפס בננה | yes | מה המרכיב העיקרי? → _no matching chip_ | ❌ |  |
| u-chicken-breast | Grilled chicken breast | 0.9 | חזה עוף עם קישואים צלויים |  | – | ✅ |  |
| u-lamb-kebab | Lamb kebab | 0.55 | עוף מטוגן בסגנון הודי · פקורה הודית · כבש מטוגן בתבלינים | yes | מהו המרכיב העיקרי? → כבש | ❌ | ✅ |
| u-chicken-kebab | Chicken kebab | 0.82 | שווארמה עוף בלאפה · טאקו עוף · פיתה עם עוף |  | – | ✅ |  |
| u-lamb-stew | Lamb stew | 0.61 | תבשיל בשר ברוטב עגבניות עם ירקות · תבשיל כבש עם ירקות · תבשיל עוף ברוטב עגבניות | yes | איזה בשר משמש בתבשיל? → כבש | ✅ | ✅ |
| u-pulled-pork | Pulled pork sandwich | 0.67 | כריך בשר · כריך בקר מפורק · כריך חזיר | yes | איזה סוג בשר הכי מתאים? → כריך חזיר | ✅ | ✅ |
| u-tofu-stir-fry | Tofu stir-fry | 0.73 | אטריות מוקפצות עם טופו וירקות · צ'או מיין עם עוף וירקות | yes | איזה חלבון יש באטריות? → טופו | ✅ | ✅ |
| u-paneer-tikka | Paneer tikka | 0.68 | שיפודי פאניר טנדורי · שיפודי עוף טנדורי · שיפודי ירקות טנדורי | yes | מהו המרכיב העיקרי בשיפוד? → _no matching chip_ | ✅ |  |
| u-chickpea-curry | Chickpea curry | 0.91 | תבשיל חומוס · קארי חומוס |  | – | ✅ |  |
| u-chicken-curry | Chicken curry | 0.74 | קערת אורז עם קארי ירקות וביצה · קערת אורז עם תבשיל ירקות וביצה · קערת אורז עם ירקות מוקפצים וביצה | yes | איזה סוג מנה להכין? → _no matching chip_ | ❌ |  |
| u-veggie-burger | Veggie burger | 0.95 | המבורגר וצ׳יפס |  | – | ❌ |  |
| u-pork-dumplings | Pork dumplings | 0.74 | כופתאות סיניות מאודות · גיוזה מבושלת · וונטונים | yes | איזה סוג כופתאות להכין? → _no matching chip_ | ✅ |  |
| u-shrimp-tacos | Shrimp tacos | 0.77 | טורטיות שרימפס · בוריטו שרימפס · טאקו שרימפס |  | – | ✅ |  |
| u-savoury-crepe | Savoury buckwheat crepe (galette) | 0.88 | גאלט כוסמת עם ביצה, גבינה ונקניק · קרפ מלוח עם ביצה, גבינה ונקניק |  | – | ✅ |  |
| u-beef-tacos | Beef tacos | 0.83 | טאקו בשר · טאקו קרנה אסאדה · טאקו אל פסטור |  | – | ✅ |  |
| u-swedish-meatballs | Swedish meatballs (beef and pork) | 0.84 | קציצות ברוטב שמנת עם אטריות · קציצות ברוטב פטריות עם אטריות |  | – | ✅ |  |
| u-fish-fingers | Fish fingers | 0.63 | אצבעות דג בציפוי פריך · שניצל עוף · מקלות גבינה מטוגנים | yes | מהו המרכיב העיקרי? → דג | ✅ | ✅ |
| c-grilled-salmon | Grilled salmon | 0.91 | סלמון צלוי עם סלט ירוק · סטייק סלמון צרוב עם אבוקדו |  | – | ✅ |  |
| c-margherita | Margherita pizza | 0.94 | פיצה מרגריטה |  | – | ✅ |  |
| c-nigiri | Nigiri sushi | 0.95 | ניגירי סושי |  | – | ✅ |  |
| c-shakshuka | Shakshuka | 0.81 | שקשוקה עם תרד · ביצים בתרד ושמנת |  | איזו מנה זו? → שקשוקה עם תרד | ❌ | ✅ |
| c-carbonara | Spaghetti carbonara | 0.95 | ספגטי קרבונרה |  | – | ✅ |  |
| c-caesar-salad | Caesar salad | 0.78 | סלט קיסר · סלט חסה עם רוטב שמנת |  | – | ✅ |  |
| c-pancakes | Pancakes | 0.97 | פנקייקים עם בייקון |  | – | ✅ |  |
| c-croissant | Croissant | 0.94 | קרואסון · בריוש בצורת טבעת |  | – | ✅ |  |
| c-hummus | Hummus | 0.99 | חומוס |  | – | ✅ |  |
| c-falafel | Falafel | 0.97 | פלאפל |  | – | ✅ |  |
| c-choc-chip-cookies | Chocolate chip cookies | 0.99 | עוגיות שוקולד צ׳יפס |  | – | ✅ |  |
| c-guacamole | Guacamole | 0.94 | נאצ׳וס עם סלסה וגוואקמולה |  | – | ✅ |  |
| c-apple-pie | Apple pie | 0.78 | שטרודל תפוחים · כיסון תפוחים · פאי תפוחים |  | – | ✅ |  |
| c-tomato-soup | Tomato soup | 0.82 | מרק עגבניות בקערת לחם · רוטב עגבניות בקערת לחם |  | – | ✅ |  |
| c-greek-salad | Greek salad | 0.97 | סלט יווני |  | – | ✅ |  |
| c-fried-egg | Fried egg | 0.55 | תבשיל בשר עם ביצי עין ותפוחי אדמה · המבורגר עם ביצי עין ותוספות · חשיש בקר עם ביצי עין | yes | מהו הבסיס שמתחת לביצים? → _no matching chip_ | ✅ |  |
| c-cheesecake | Cheesecake | 0.91 | עוגת גבינה עם ציפוי פירות יער · עוגת גבינה עם רוטב דובדבנים |  | – | ✅ |  |
| c-bagel | Bagel with cream cheese and lox | 0.96 | בייגל עם סלמון מעושן · כריך סלמון מעושן עם גבינת שמנת |  | – | ✅ |  |
| c-omelette | Omelette | 0.78 | חביתה עם סלט ירוק · ביצים מקושקשות עם סלט ירוק |  | – | ✅ |  |
| c-french-fries | French fries | 0.98 | צ'יפס |  | – | ✅ |  |
| c-ice-cream | Ice cream | 0.72 | גלידת וניל ושוקולד · גלידת שוקולד עם וניל |  | – | ❌ |  |

## Per photo: anthropic/claude-sonnet-5.5@low

| Photo | Real dish | Confidence | Candidates | Asked @0.8 | Question → answer | Right without | Right with |
|---|---|---|---|---|---|---|---|
| u-wiener-schnitzel | Veal schnitzel | 0.6 | שניצל וינאי (עגל) · שניצל עוף · שניצל חזיר | yes | מאיזה בשר מכינים את השניצל? → עגל | ✅ | ✅ |
| u-chicken-schnitzel | Chicken schnitzel | 0.7 | שניצל וינאי · שניצל חזיר · שניצל עוף | yes | מאיזה בשר מכינים את השניצל? → עוף | ✅ | ✅ |
| u-tonkatsu | Pork cutlet (tonkatsu) | 0.88 | טונקאצו · שניצל חזיר בציפוי פנקו · צ'יקן קאצו |  | – | ✅ |  |
| u-grilled-cod | Grilled cod | 0.35 | קרקרים דקים מדגן · צ'יפס טפיוקה · קרקר אורז | yes | ממה מכינים את הצ'יפסים הדקים? → קמח ודגנים | ❌ | ✅ |
| u-chicken-breast | Grilled chicken breast | 0.7 | עוף בגריל עם קישואים בעשבי תיבול · חזה עוף בציפוי פסטו ופירורי לחם עם קישוא · חזה עוף צלוי עם קישואים צלויים |  | – | ✅ |  |
| u-lamb-kebab | Lamb kebab | 0.5 | סאי אוואה (נקניקיית צפון תאילנד) · סיגר קבאב · נקניקיית חזיר מתובלת בקארי | yes | איזה סוג בשר ומטבח הכי מתאימים למנה? → נקניקיית טלה מתובלת | ❌ | ✅ |
| u-chicken-kebab | Chicken kebab | 0.6 | שישליק עוף בלאפה · שווארמה עוף · טורקי תבשיל עוף עם בולגור וסלסה |  | – | ✅ |  |
| u-lamb-stew | Lamb stew | 0.55 | תבשיל בשר טלה עם חצילים וירקות · סולטן קבאב · תבשיל בשר בעגבניות בסגנון טורקי |  | – | ✅ |  |
| u-pulled-pork | Pulled pork sandwich | 0.6 | סנדוויץ' בשר חזיר מפורק · סליידר בריסקט · סנדוויץ' פסטרמה | yes | איזה בשר נמצא בכריך? → חזיר מפורק | ✅ | ✅ |
| u-tofu-stir-fry | Tofu stir-fry | 0.55 | לו מיין עם טופו · אטריות מוקפצות עם בשר · יאקיסובה | yes | מה החלבון העיקרי במנה? → טופו | ✅ | ✅ |
| u-paneer-tikka | Paneer tikka | 0.6 | פאניר טיקה · טנדורי דג · צ'יקן טיקה | yes | מה החלבון הראשי במנה? → פאניר (גבינה הודית) | ✅ | ❌ |
| u-chickpea-curry | Chickpea curry | 0.6 | קארי חומוס · תבשיל חומוס בעגבניות וכורכום · חומוס מסבחה |  | – | ✅ |  |
| u-chicken-curry | Chicken curry | 0.8 | קארי יפני עם אורז וירקות · קערת אורז עם קארי תפוחי אדמה וגזר · קארי ירקות עם ביצה קשה |  | – | ❌ |  |
| u-veggie-burger | Veggie burger | 0.5 | המבורגר פטריית פורטובלו עם גבינה פריכה · המבורגר בקר עם צ'יפס · המבורגר צמחוני עם צ'יפס | yes | מה השכבה העיקרית בהמבורגר? → קציצה צמחונית | ❌ | ✅ |
| u-pork-dumplings | Pork dumplings | 0.7 | כופתאות סיניות מבושלות · ג'יאוזה · וונטון |  | – | ✅ |  |
| u-shrimp-tacos | Shrimp tacos | 0.8 | טאקו שרימפס עם גואקמולה · קסדיית שרימפס וגבינה · בוריטו שרימפס |  | – | ✅ |  |
| u-savoury-crepe | Savoury buckwheat crepe (galette) | 0.93 | גאלט קומפלט · קרפ כוסמת עם ביצה וחזיר |  | – | ✅ |  |
| u-beef-tacos | Beef tacos | 0.55 | טאקו קרנה אסדה · טאקו עם בשר חזיר מטוגן (קרניטס) · טאקו אל פסטור | yes | איזה בשר הוא העיקרי בטאקו? → סטייק בקר צלוי | ✅ | ✅ |
| u-swedish-meatballs | Swedish meatballs (beef and pork) | 0.8 | קציצות בקר ברוטב שמנת עם איטריות ביצים · קציצות שוודיות · קציצות סטרוגנוף |  | – | ✅ |  |
| u-fish-fingers | Fish fingers | 0.9 | אצבעות דג בציפוי פירורי לחם · נאגטס עוף |  | – | ✅ |  |
| c-grilled-salmon | Grilled salmon | 0.85 | סטייק סלמון בגריל · סלמון צלוי במחבת · סלמון בתנור עם עשבי תיבול |  | – | ✅ |  |
| c-margherita | Margherita pizza | 0.95 | פיצה מרגריטה |  | – | ✅ |  |
| c-nigiri | Nigiri sushi | 0.8 | ניגירי סושי · סשימי טונה · ניגירי טונה ודג לבן |  | – | ✅ |  |
| c-shakshuka | Shakshuka | 0.6 | ביצת עין עם תרד ועגבניות שרי · שקשוקה ירוקה עם תרד · ביצים מבושלות בתרד וגבינה |  | – | ❌ |  |
| c-carbonara | Spaghetti carbonara | 0.9 | פסטה קרבונרה · ספגטי אלפרדו עם בייקון · פסטה גריציה |  | – | ✅ |  |
| c-caesar-salad | Caesar salad | 0.6 | סלט קיסר · סלט חסה עם רוטב שמנתי ובייקון · סלט חסה אייסברג עם רוטב בלו צ'יז |  | – | ✅ |  |
| c-pancakes | Pancakes | 0.9 | פנקייק עם בייקון וסירופ מייפל · פנקייק אמריקאי עם בייקון |  | – | ✅ |  |
| c-croissant | Croissant | 0.95 | קרואסון חמאה · קרואסון |  | – | ✅ |  |
| c-hummus | Hummus | 0.93 | חומוס · חומוס עם גרגרי חומוס ופפריקה |  | – | ✅ |  |
| c-falafel | Falafel | 0.93 | פלאפל · קציצות ירק מטוגנות |  | – | ✅ |  |
| c-choc-chip-cookies | Chocolate chip cookies | 0.95 | עוגיות שוקולד צ'יפס |  | – | ✅ |  |
| c-guacamole | Guacamole | 0.9 | גואקמולי עם צ'יפס טורטיה · נאצ'וס עם סלסה עגבניות |  | – | ✅ |  |
| c-apple-pie | Apple pie | 0.7 | שטרודל תפוחים עם צימוקים · פאי תפוחים · מאפה תפוחים וקינמון |  | – | ✅ |  |
| c-tomato-soup | Tomato soup | 0.6 | מרק עגבניות בקערת לחם · מרק פלפל אדום קלוי בקערת לחם · מרק גזפצ'ו בקערת לחם | yes | ממה עשוי המרק בעיקר? → עגבניות | ✅ | ✅ |
| c-greek-salad | Greek salad | 0.95 | סלט יווני · סלט פטה וזיתים |  | – | ✅ |  |
| c-fried-egg | Fried egg | 0.6 | ביסקוויט עם בייקון וביצי עין · ארוחת בוקר אמריקאית עם תפוחי אדמה · סנדוויץ' ביסקוויט פתוח עם ביצים |  | – | ✅ |  |
| c-cheesecake | Cheesecake | 0.9 | עוגת גבינה אפויה עם רוטב אוכמניות · עוגת גבינה ניו יורקית עם רוטב פירות יער |  | – | ✅ |  |
| c-bagel | Bagel with cream cheese and lox | 0.93 | בייגל עם סלמון מעושן וגבינת שמנת · בייגל לוקס |  | – | ✅ |  |
| c-omelette | Omelette | 0.8 | חביתה צרפתית עם עשבי תיבול · ביצים מקושקשות עם פטרוזיליה · חביתה עם פטריות וסלט |  | – | ✅ |  |
| c-french-fries | French fries | 0.93 | צ'יפס דק · פרייז בסגנון צרפתי |  | – | ✅ |  |
| c-ice-cream | Ice cream | 0.85 | גלידה בטעמי וניל ושוקולד · סורבה שוקולד עם גלידת וניל |  | – | ❌ |  |
