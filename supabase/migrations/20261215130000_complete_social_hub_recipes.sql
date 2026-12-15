-- PIN-231: sixteen Hub recipes from social posts get the steps Pinch missed. The recipe check noted all sixteen, and on
-- 15 December 2026 each was compared with its post: the caption, the creator's comments, the speech and the video. The
-- missing part was in the post every time, mostly in the video, which the import skipped when a caption gave one step
-- (fixed for new imports in PR #239). The steps below say only what the posts say or show.
--
-- Also changed:
--   * the haneeth lamb gets the meat, cardamom and water its list lacked, and 1.5 spoons of salt instead of 1;
--   * the Hebrew meatball pot gets the sauce's cup of liquid, three optional spices and their chili label. Its
--     language was saved as English;
--   * three cooking times that were shorter than the steps: goulash, focaccia and the meatball pot.
-- Three posts leave something out, and the steps don't fill it in: the cookies' baking, which the check will note again,
-- and how long the haneeth and the onigiri rice cook.
--
-- A card is changed only while its words are the ones that were compared (the md5). Changing them clears its notes and
-- translations (the recipe_cards triggers), for backfill-checks and backfill-translations to make again. Recipes people
-- saved from these cards are not touched.

with fixes as (
  select
    r ->> 'slug' as slug,
    r ->> 'old_words' as old_words,
    r ->> 'language' as language,
    (r ->> 'time')::integer as minutes,
    r -> 'ingredients' as ingredients,
    r -> 'appliances' as appliances,
    r -> 'contains' as contains,
    (
      select jsonb_agg(
        jsonb_strip_nulls(jsonb_build_object(
          'step', s.position,
          'text', s.value,
          'timestamp_seconds', r -> 'at' -> (s.position - 1)::integer
        )) order by s.position)
      from jsonb_array_elements_text(r -> 'steps') with ordinality as s(value, position)
    ) as instructions
  from jsonb_array_elements($cards$[
  {
    "slug": "hungarian-goulash-00279df68698",
    "old_words": "a09bf91e1662fa1f494a45ffb67d406e",
    "time": 120,
    "appliances": [{"key": "stovetop", "required": true, "steps": [2, 5, 6], "origin": "source"}],
    "steps": [
      "Season the meat with salt and pepper, then cut it into bite-sized cubes.",
      "Heat the oil or lard in a soup pot and sauté the garlic and onion until softened.",
      "Add the meat. Season with paprika and caraway seeds, then mix until combined.",
      "Add the chopped bell peppers and tomatoes, then mix.",
      "Add beef stock until the pot is filled. Simmer for 1–1.5 hours, or until the meat is tender.",
      "Add the chopped potato and carrot. Season with salt and pepper, cover, and cook until the vegetables are tender.",
      "Serve with chopped parsley and enjoy."
    ]
  },
  {
    "slug": "00f22264184d",
    "old_words": "ce57f151c462026c9243f22dd4d74d5d",
    "appliances": [{"key": "stovetop", "required": true, "steps": [5], "origin": "source"}, {"key": "pressure_cooker", "required": true, "steps": [4, 5], "origin": "source"}],
    "ingredients": [
      {"name": "لحم بالعظم", "quantity": 0, "unit": ""},
      {"name": "كمون", "quantity": 2, "unit": "ملعقة", "metric": {"quantity": 12, "unit": "g"}, "spoons": {"quantity": 2, "unit": "tbsp"}},
      {"name": "هيل مطحون", "quantity": 0.5, "unit": "ملعقة", "metric": {"quantity": 3, "unit": "g"}, "spoons": {"quantity": 0.5, "unit": "tbsp"}},
      {"name": "كركم", "quantity": 0, "unit": ""},
      {"name": "ملح", "quantity": 1.5, "unit": "ملعقة", "metric": {"quantity": 27, "unit": "g"}, "spoons": {"quantity": 1.5, "unit": "tbsp"}},
      {"name": "ماء لقدر الضغط", "quantity": 0, "unit": ""}
    ],
    "steps": [
      "في وعاء، اخلط ملعقتين كمون ونصف ملعقة هيل والكركم وملعقة ونصف ملح حتى تتجانس الخلطة.",
      "ضع قطع اللحم على ورق القصدير، ووزّع عليها خلطة البهارات وافركها بها من جميع الجهات.",
      "لفّ كل قطعة لحم بإحكام في القصدير.",
      "صبّ الماء في قدر الضغط، وضع فيه صحناً معدنياً مقلوباً، ثم ضع لفائف اللحم فوقه.",
      "غطِّ اللفائف بالقصدير وأغلق قدر الضغط. شغّل النار على درجة عالية حتى يبدأ القدر بالتصفير، ثم اخفضها إلى أقل درجة واترك اللحم حتى ينضج ويصبح طرياً.",
      "افتح لفائف القصدير وقدّم اللحم."
    ]
  },
  {
    "slug": "same-day-focaccia-31837b3b9c55",
    "old_words": "48135b730ba4b5e9b860ee37af26beff",
    "time": 200,
    "appliances": [{"key": "oven", "required": true, "steps": [5, 7], "origin": "source"}],
    "steps": [
      "Mix 1.75 cups warm water (105–115°F), 1 Tbs extra virgin olive oil, 1 tsp honey, and 1.5 tsp instant yeast together.",
      "Add 500g white bread flour and 2 tsp fine sea salt, then fold everything into a soft ball. If the dough feels dry, slowly add water 1 tablespoon at a time. It should feel loose, slack, and sticky. Cover the bowl and let it sit at room temperature for 15 minutes.",
      "Do a round of 6–8 stretch-and-folds. Cover and let the dough rest for 15 minutes.",
      "Do one last round of stretch-and-folds. Cover and let the dough sit at room temperature for 60–90 minutes.",
      "Line a 9x13 metal baking tray with parchment paper and coat it generously with extra virgin olive oil. Place the dough on the tray, letter-fold it, turn it over, and cover. Let it rise at room temperature for 60–90 minutes. Meanwhile, preheat the oven to 430°F.",
      "Gently stretch the dough to fill the pan. Drizzle the top with a generous amount of olive oil, scatter the fresh rosemary, and poke dimples into the dough. Sprinkle with coarse sea salt.",
      "Bake on the lowest rack for 18–22 minutes.",
      "Let the focaccia rest briefly on a cooling rack before slicing. Keep leftovers at room temperature in an airtight container or zip-lock bag for up to 3 days."
    ]
  },
  {
    "slug": "peach-iced-tea-31d9c237a500",
    "old_words": "63407664d3b09e611185fa3cf7e6f84b",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 2], "origin": "source"}],
    "steps": [
      "Add 4 Peaches, roughly chopped, to a saucepan. Add enough water to cover the peaches and 1/2 cup of sugar.",
      "Bring the mixture to a boil, then simmer on low heat for 15 minutes.",
      "Either strain the syrup or leave it as is.",
      "Fill a glass with ice and add the sliced fresh peaches.",
      "Pour the peach syrup over the ice, add the lemon juice, then fill the glass with the freshly brewed peach tea.",
      "Garnish with a mint sprig and peach wedges, if using, and stir."
    ]
  },
  {
    "slug": "creamy-chicken-and-rice-casserole-4a4d7338706e",
    "old_words": "5f331562955610928cd036a58c3f64d1",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 2, 3, 4, 5], "origin": "source"}, {"key": "oven", "required": true, "steps": [6], "origin": "source"}],
    "steps": [
      "Cut about 3 pounds of boneless skinless chicken breast or thighs into pieces. Toss with salt and pepper, then sauté in olive oil until the outside is no longer raw. Don’t cook it all the way through. Take the chicken out of the pan.",
      "Add a little more olive oil to the same pan. Dice 1 medium yellow onion and sauté it until nearly done.",
      "Add 1 tablespoon minced garlic and stir for about 30 seconds.",
      "Deglaze the pan with 1/4 cup dry white wine or extra chicken broth.",
      "Stir in 1 1/3 cups chicken broth, 1 cup uncooked white rice, 1/2 cup sour cream, 1/4 cup heavy cream, 1 teaspoon Italian seasoning, 1 teaspoon poultry seasoning, and 1/2 teaspoon paprika. Return the chicken to the pan, taste, and adjust the salt.",
      "Transfer to a casserole dish and cover with foil. Bake at 375°F for 45 minutes.",
      "Take off the foil and let the casserole sit for about 5 minutes to absorb the last of the moisture. If there is still a lot of liquid, return it to the oven for a couple more minutes."
    ]
  },
  {
    "slug": "mini-scoopable-cookie-pie-50839d936543",
    "old_words": "c04e20b46a2b1cb92adc4f08e2813b89",
    "appliances": [{"key": "oven", "required": true, "steps": [7], "origin": "source"}],
    "steps": [
      "Melt the 40 gm butter. Stir in the 25 gm brown sugar and 20 gm granulated sugar.",
      "Add the 30 gm cream and the vanilla, and stir again.",
      "Add the 80 gm flour, 1/4 tsp baking soda, a pinch of salt, and as many chocolate chips as you like. Fold until a dough forms.",
      "Press some of the dough into the base of two ramekins.",
      "Spoon 1 tbsp of Nutella into each ramekin, then cover it with the rest of the dough.",
      "Chill the ramekins in the fridge for 30 minutes.",
      "Bake at 170–180°C for 12–15 minutes, checking after 12 minutes. Serve warm, with a spoon."
    ]
  },
  {
    "slug": "78de5d017f4c",
    "old_words": "63215e876a1add2729d589d3a5ff98b1",
    "appliances": [{"key": "stovetop", "required": true, "steps": [2, 4], "origin": "source"}],
    "steps": [
      "당면 45g을 조리 전에 물에 약 1시간 담가 불려 둡니다.",
      "냄비에 우삼겹 150g과 썬 대파 1대, 마늘 1.5스푼, 고춧가루 2스푼을 넣고 고추기름이 충분히 나올 때까지 중불 또는 중약불에서 볶습니다. 고춧가루가 타지 않도록 합니다.",
      "불린 당면과 물 550ml를 넣고, 참치 액젓 1스푼과 굴소스 1스푼으로 간한 뒤 잘 저어 줍니다.",
      "국물이 끓으면 당면이 익을 때까지 더 끓입니다.",
      "그릇에 담아 냅니다."
    ]
  },
  {
    "slug": "salted-caramel-cheesecake-85b1fc73364f",
    "old_words": "ff97bee4efd0a7aed5c5cbd810458f00",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 2], "origin": "source"}, {"key": "hand_mixer", "required": false, "steps": [8], "origin": "source", "alternative": "by_hand", "benefit": "less_effort"}],
    "steps": [
      "Melt the 120 g sugar over medium heat in a saucepan until it turns amber.",
      "Add the 50 g unsalted butter, then the 80 g hot heavy cream.",
      "Mix until smooth and homogeneous, then let cool completely.",
      "Finely crush the 250 g speculoos or petit-beurre biscuits.",
      "Add the 100 g melted butter and mix until you get a wet-sand texture.",
      "Place four ring molds on a board lined with parchment. Press the mixture firmly onto the bottom and all the sides, keeping some back for the tops, then refrigerate for 30 minutes.",
      "Whisk the 450 g cream cheese with 1 tsp vanilla extract and 20 g powdered sugar.",
      "Whip the 200 g very cold heavy cream until stiff.",
      "Gently fold the whipped cream into the cream cheese mixture.",
      "Spoon some of the cream into each biscuit shell and smooth it.",
      "Pipe the cooled caramel over the cream, then pipe the rest of the cream on top to cover the caramel and fill the shells.",
      "Press the rest of the biscuit mixture into flat discs and place one on each cheesecake. Remove the rings and serve."
    ]
  },
  {
    "slug": "8fb5a016e572",
    "old_words": "9efcb78d3070639781e39a4616b77c12",
    "appliances": [{"key": "food_processor", "required": true, "steps": [1, 2, 3], "origin": "source"}, {"key": "oven", "required": true, "steps": [5], "origin": "source"}],
    "steps": [
      "הכניסו לקוצץ את 200 גרם החמאה הרכה, 1 כוס הסוכר, 1 כוס הפקאנים, 1 כפית הקינמון, 1 כפית נס הקפה, 2 וחצי כוסות הקמח ושקית אחת (10 גרם) אבקת האפייה.",
      "טחנו בפולסים עד לקבלת פירורים, והוציאו כוס אחת מהתערובת לציפוי.",
      "הוסיפו לשאר הפירורים בקוצץ 4 ביצים וגביע אחד (200 מ״ל) שמנת חמוצה או 200 מ״ל מיץ תפוזים. עבדו בפולסים עד לקבלת בלילה חלקה.",
      "שמנו תבנית עגולה בקוטר 24 ס״מ, שפכו אליה את הבלילה ופזרו מעל את כוס הפירורים ששמרתם.",
      "אפו ב-180 מעלות במשך 40–45 דקות.",
      "זלפו על העוגה החמה חצי כוס סירופ מייפל והגישו."
    ]
  },
  {
    "slug": "one-dish-chocolate-baked-oats-egg-bake-wraps-and-974b5b715683",
    "old_words": "83dff9cfca625cf5118b45573778f9b4",
    "appliances": [{"key": "oven", "required": true, "steps": [1, 3, 5, 6], "origin": "source"}, {"key": "kitchen_thermometer", "required": false, "steps": [3], "origin": "source", "alternative": "cut_to_check", "benefit": "juicier_meat"}],
    "steps": [
      "Heat the oven to 180°C. Put 60 g dry basmati rice in each of four glass dishes and wash the rice. Make 600 ml chicken stock with boiling water and 2 stock cubes, and pour it evenly into the dishes.",
      "Add shallots and carrots to the dishes. Season diced chicken breast with salt, pepper, and mixed herbs. Add passata, mix well, and divide the chicken mixture evenly among the dishes. Add 50 g Greek yoghurt per serving in blobs between the chicken and finish with mixed herbs.",
      "Bake the chicken and rice dishes for about 40–45 minutes, until cooked through. Check that the chicken reaches 75°C in the centre.",
      "Make the baked oats: mash the bananas, then add the oats, chocolate chips, vanilla protein powder, cocoa powder, coffee, baking powder, honey, and almond milk. Stir everything together.",
      "Bake the oats at 180°C for about 40–45 minutes, until cooked through.",
      "Make the egg bake: crack 6 eggs into a dish and add 200 g egg whites. Whisk. Add 6 Heck chicken chipolatas, vegetables, and seasoning, then mix once more. Bake at 180°C for about 40 minutes, until cooked through.",
      "Make the Bang Bang sauce by mixing 30 g Greek yoghurt, 10 g light mayo, 10 g sweet chilli sauce, paprika, and salt.",
      "Slice the egg mixture into 4 portions. Put a dollop of sauce and one egg portion onto each wholemeal wrap. Wrap it, then wrap it in foil. Repeat for all four wraps.",
      "Cut the baked oats into 4 slices. Pack each serving with 100 g Greek yoghurt and 100 g berries."
    ]
  },
  {
    "slug": "thanksgiving-turkey-recipe-a6b96c7c522c",
    "old_words": "c5c6a8fd3297cc8c7d702396ce85f4a8",
    "appliances": [{"key": "oven", "required": true, "steps": [7, 10, 12], "origin": "source"}, {"key": "stovetop", "required": true, "steps": [11], "origin": "source"}, {"key": "kitchen_thermometer", "required": false, "steps": [10, 12], "origin": "source", "alternative": "cut_to_check", "benefit": "juicier_meat"}],
    "steps": [
      "If needed, spatchcock the turkey. Pat the 1 (13- to 14-pound) turkey dry with paper towels and remove the bag of giblets. Place it breast-side down on a large cutting board with the backbone facing up. Starting near the neck, cut along one side of the backbone with poultry shears, then along the other side. Remove the backbone; discard it or save it for stock. Spread the turkey open, flip it breast-side up, and spread its legs out. Press firmly on the center of the breastbone until you hear a few cracks and the turkey sits flat.",
      "Line a large rimmed sheet pan with foil and set a wire rack on top.",
      "Make the dry brine. Mix ¼ cup kosher salt (use 2 tablespoons if using Morton), 1½ tablespoons freshly ground black pepper, 3 tablespoons packed dark brown sugar, and 2 teaspoons ground coriander in a small bowl. Rub the mixture all over the turkey, including under the skin.",
      "Set the turkey on the rack and refrigerate uncovered for at least 24 hours and up to 48 hours.",
      "Take the turkey out of the refrigerator 1 to 2 hours before roasting so it can come to room temperature.",
      "Lift the rack and turkey and set them aside. Remove the foil from the sheet pan, then set the turkey and rack back on the unlined pan.",
      "Set a rack in the middle of the oven and preheat it to 325°F.",
      "Make the compound butter. In a medium bowl, mix 1 cup (2 sticks) room-temperature unsalted butter, 7 grated garlic cloves, the zest of 1 lemon, 1 tablespoon each chopped fresh rosemary, thyme, sage, and oregano, 1 tablespoon onion powder, and 1 tablespoon smoked paprika.",
      "Gently lift the skin from the turkey breast and thighs and rub the butter all over the meat. Drizzle about 2 tablespoons avocado oil or another neutral oil over the skin and brush it all over the top.",
      "Place the turkey in the oven with the breast facing the door. Insert a probe thermometer into the thickest part of the breast and roast undisturbed until it reaches 130°F, 90 to 120 minutes.",
      "Make the glaze. In a medium saucepan over medium heat, combine 6 tablespoons unsalted butter, ¼ cup maple syrup, ¼ cup soy sauce, 2 tablespoons rice vinegar, 1 tablespoon Worcestershire sauce, 3 thyme sprigs, 3 rosemary sprigs, and the zest of ½ orange. Stir often until the butter melts and the mixture comes to a boil. Reduce the heat to medium-low and stir continuously until it coats the back of a spoon, 10 to 15 minutes. Remove from the heat.",
      "When the turkey reaches 130°F, brush a thin layer of glaze over the top. Roast for 15 minutes, then glaze again. Repeat until the breast reaches 165°F and the legs and thighs are at least 185°F, another 30 to 45 minutes.",
      "Let the turkey rest at room temperature for at least 30 minutes before carving."
    ]
  },
  {
    "slug": "aeeb58e0e532",
    "old_words": "a022f5b5990d2a32f3671789d925b11a",
    "language": "he",
    "time": 90,
    "contains": ["eggs", "gluten", "onion", "garlic", "tomato", "chili"],
    "appliances": [{"key": "air_fryer", "required": true, "steps": [3], "origin": "source"}, {"key": "stovetop", "required": true, "steps": [6], "origin": "source"}, {"key": "oven", "required": false, "steps": [3], "origin": "source", "alternative": "air_fryer", "benefit": "even_cooking"}],
    "ingredients": [
      {"name": "בשר טחון", "unit": "קילו", "quantity": 1.5},
      {"name": "תפוחי אדמה מגורדים", "unit": "יחידות", "quantity": 2},
      {"name": "גזרים מגורדים", "unit": "יחידות", "quantity": 2},
      {"name": "קישוא מגורד", "unit": "יחידה", "quantity": 1},
      {"name": "ביצה", "unit": "יחידה", "quantity": 1},
      {"name": "פירורי פנקו/לחם", "unit": "כוס", "quantity": 0.5},
      {"name": "מלח", "unit": "כפית", "quantity": 1},
      {"name": "פלפל שחור", "unit": "כפית", "quantity": 1},
      {"name": "ראס אל חנות", "unit": "כפית", "quantity": 1},
      {"name": "שום גבישי", "unit": "כפית", "quantity": 0.5},
      {"name": "אבקת סודה לשתייה", "unit": "כפית", "quantity": 1},
      {"name": "צ׳ילי גרוס (לא חובה)", "quantity": 0.5, "unit": "כפית"},
      {"name": "פפריקה מתוקה (לא חובה)", "quantity": 1, "unit": "כפית"},
      {"name": "כוסברה טחונה (לא חובה)", "quantity": 1, "unit": "כפית"},
      {"name": "פטרוזיליה קצוצה", "unit": "צרור", "quantity": 1},
      {"name": "בצל מגורד וסחוט", "unit": "יחידה", "quantity": 1},
      {"name": "קוביות בטטה ותפוחי אדמה סנפרוסט", "unit": "שקית", "quantity": 1},
      {"name": "נוזלים שנסחטו מהירקות, או מים", "quantity": 1, "unit": "כוס"},
      {"name": "רסק עגבניות (לא חובה)", "unit": "כף", "quantity": 1}
    ],
    "steps": [
      "מגרדים את כל הירקות בפומפייה וסוחטים מהם את כל הנוזלים בעזרת שקית בד. שומרים את הנוזלים לרוטב.",
      "מערבבים את כל חומרי הקציצות ויוצרים קציצות עגולות קטנות.",
      "מניחים את הקציצות על תבנית משומנת או על נייר אפייה, מתיזים מעט שמן מלמעלה ואופים באייר פראייר ב-190 מעלות 9 דקות, או בתנור 15 דקות. אפשר גם לטגן אותן בשמן זית בסיר סוטאז׳ גדול משני הצדדים, עד שהן משחימות.",
      "מעבירים את הקציצות לסיר, מוסיפים את קוביות תפוחי האדמה והבטטה, מפזרים מעט מלח ופלפל ומערבבים היטב.",
      "מערבבים את מרכיבי הרוטב: כוס מהנוזלים ששמרתם (או מים), עוד כמות של אותם תבלינים ששמתם בקציצות, וכף רסק עגבניות. שופכים לסיר.",
      "מכסים ומבשלים 45 דקות, ומערבבים בעדינות מדי פעם, עד שהקציצות והירקות רכים."
    ]
  },
  {
    "slug": "classic-chocolate-chip-cookie-b997c944483c",
    "old_words": "844f491ce67e859880362f42f0845b86",
    "at": [10, 11, 12, 13, 14, 15, 16, 17],
    "appliances": [],
    "steps": [
      "Place cubed butter in a metal bowl and whisk it until creamy.",
      "Add sugar and whisk with the butter until the mixture becomes pale and crumbly.",
      "Crack an egg into the bowl and mix it into the butter and sugar mixture.",
      "Add vanilla extract and mix it in.",
      "Add chopped chocolate and mix it into the dough.",
      "Add baking soda and salt and mix them in.",
      "Add flour and mix until a thick cookie dough forms.",
      "Shape the dough into balls, place them on a baking sheet lined with parchment, and press the chocolate chips and discs on top."
    ]
  },
  {
    "slug": "pickle-tuna-mayo-onigiri-bcc980190855",
    "old_words": "37ba65918f996f0eb7d63033e3109167",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1], "origin": "source"}],
    "steps": [
      "Wash the rice no more than 2 to 3 times, keeping some starch so it stays sticky. Cook it, covered, then fluff it with a wooden spoon and mix in the salt, sesame seeds, and nigella seeds.",
      "Drain 1 can of tuna. Chop 1 small red onion, some parsley, and 3 small pickles. Add them to the tuna with a spoonful of mayo, and mix everything until it binds together.",
      "Use a small bowl to help form the onigiri. Press in a layer of rice, add the filling, then top with more rice.",
      "Wet your hands so the rice does not stick to them, turn the rice out of the bowl, and shape it into a triangle.",
      "Wrap the onigiri in nori, if using."
    ]
  },
  {
    "slug": "labneh-casero-cea2871c2abf",
    "old_words": "5d3244649cc9b3648d9e7c6d9adce6f3",
    "appliances": [],
    "steps": [
      "Mezcla 1 kg de yogur griego con 1 cdta de sal.",
      "Vierte el yogur sobre un paño limpio colocado en un colador, ciérralo y escúrrelo. Déjalo en la nevera 48 horas, hasta que suelte todo el suero y quede un queso cremoso.",
      "Forma bolitas con el queso y rebózalas en las mezclas que prefieras: pistachos picados con ralladura de limón, sésamo negro tostado con pimentón De la Vera o zaatar.",
      "Mete las bolitas en un tarro, cúbrelas con AOVE y guárdalas en un espacio oscuro y frío.",
      "Sírvelas para dipear en tostadas o para aderezar ensaladas."
    ]
  },
  {
    "slug": "greek-avgolemono-soup-e0f15a08dc11",
    "old_words": "c1fae78c1f9afefbc65a5eba3ef65d6c",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 2, 3], "origin": "source"}],
    "steps": [
      "Heat extra virgin olive oil in a large pot. Add the carrots, celery, green onions, and garlic. Cook, stirring, until softened.",
      "Pour in 8 cups low-sodium chicken broth, add 2 bay leaves, and bring to a boil.",
      "Add 1 cup rice, season with salt and pepper, and simmer until the rice is tender.",
      "Stir in the shredded cooked chicken.",
      "Make the avgolemono sauce: whisk 2 large eggs with 1/2 cup freshly squeezed lemon juice, then whisk in a bit of the hot broth.",
      "Stir the sauce into the soup. Remove the bay leaves and serve, garnished with fresh parsley if using."
    ]
  }
  ]$cards$::jsonb) as r
)
update public.recipe_cards c
set instructions = f.instructions,
    ingredients = coalesce(f.ingredients, c.ingredients),
    appliances = f.appliances,
    contains = case when f.contains is null then c.contains
      else array(select jsonb_array_elements_text(f.contains)) end,
    source_language = coalesce(f.language, c.source_language),
    estimated_time_minutes = coalesce(f.minutes, c.estimated_time_minutes),
    updated_at = now()
from fixes f
where c.public_slug = f.slug
  and md5(public.recipe_words(c.ingredients, c.instructions)::text) = f.old_words;
