-- PIN-231: ten Hub recipes get back the steps an import lost. Until 14 December 2026 an import from a website read only the
-- first 8,000 characters of the page's recipe data (PR #226), so a long recipe stopped before its last steps. All 23 Hub
-- recipes whose page is longer than that were imported again on 14 December 2026 and read next to the old text and the
-- page. These ten were missing steps; the other 13 had everything a cook needs and stay as they are.
--
-- Their ingredients, calories and times stay too, except:
--   * the Greek baked beans had 5 of their 18 ingredients. The new list needs new diet and allergen labels, so the old
--     ones are cleared, for backfill-diets to fill;
--   * the biryani's masala is 1.5 teaspoons on the page, not tablespoons.
--
-- A card is changed only while its steps are the ones that were read. Changing them clears the card's translations (the
-- recipe_cards trigger), for backfill-translations to make again. Recipes people saved from these cards are not touched.

create temp table card_steps on commit drop as
select
  r ->> 'slug' as slug,
  (r ->> 'old_count')::integer as old_count,
  r ->> 'old_last' as old_last,
  r -> 'appliances' as appliances,
  r -> 'ingredients' as ingredients,
  (
    select jsonb_agg(jsonb_build_object('step', s.position, 'text', s.value) order by s.position)
    from jsonb_array_elements_text(r -> 'steps') with ordinality as s(value, position)
  ) as instructions
from jsonb_array_elements($cards$[
  {
    "slug": "creamy-vegan-pot-pie-soup-0153d7e9c379",
    "old_count": 9,
    "old_last": "The source text cuts off during this instruction; no further recipe actions are provided.",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 4, 5, 6, 7, 8, 10], "origin": "source"}, {"key": "blender", "required": true, "steps": [2, 7], "origin": "source", "alternative": "immersion_blender"}, {"key": "microwave", "required": false, "steps": [1, 10], "origin": "source", "benefit": "faster"}],
    "steps": [
      "Warm 2 cups vegetable stock in a saucepan or microwave. Add 2 ounces dried soy curls and let them sit for 5 to 10 minutes. While they soak, chop the vegetables and set them aside.",
      "Make the cream: blend 1/4 cup soaked cashews, 3 ounces tofu, 2 teaspoons miso, 1 tablespoon nutritional yeast, and 1 cup water or stock for about 1 minute. Let it sit for a few minutes so the cashews soften, then blend for another minute until smooth and creamy. Set aside.",
      "Drain the plumped soy curls through a strainer, reserving the stock. Press them slightly to remove excess moisture. Shred them by hand or with a knife into thin, long pieces like shredded chicken. Skip shredding if you are in a hurry. Set aside.",
      "Heat a large skillet over medium heat and add 1 tablespoon vegan butter or olive oil. When hot, add 2 minced garlic cloves. Reduce the heat to low and cook until some edges start to turn golden. Add 1 cup chopped onion and a good pinch of the 1/2 teaspoon salt. Increase the heat to medium-high and cook until the onion starts to color, about 3 minutes.",
      "Add the shredded soy curls and 1/2 teaspoon black pepper. Mix into the onion and cook until the onion is golden and the soy curls start to color, about 3 to 6 minutes, stirring every minute or so. Increase the heat to high if the soy curls are not coloring enough.",
      "Mix in 4 ounces mushrooms, 1/2 cup carrots, 1/2 cup celery, 1 teaspoon poultry seasoning, and 1/2 teaspoon dried thyme (or 1 teaspoon fresh thyme). Cook for 2 to 3 minutes.",
      "Add 1 1/2 cups cubed potatoes and the tofu-cashew cream. Use the reserved stock to rinse out the blender and add it to the pan. Add the remaining salt and mix. Reduce the heat to medium, cover, and cook for 11 to 12 minutes. Stir once after about 5 minutes, then check around 10 to 11 minutes to see if the potatoes are cooked and whether the soup is thickening too much. If needed, add more water or stock.",
      "When the potatoes are cooked to your preference, remove the lid and taste. Adjust with more salt or pepper if needed. Add 1/4 cup peas and pepper flakes if you want heat. For deeper flavor, you can add 2 teaspoons vegan Worcestershire sauce or 1 teaspoon tomato paste. Adjust consistency with more water or stock if needed, then bring the soup to a boil.",
      "Switch off the heat and fold in fresh parsley. Add a squeeze of lemon juice if desired. Serve with toasted bread, sourdough, garlic bread, toasted pita, or over pasta.",
      "Refrigerate for up to 3 days or freeze for months. Reheat in a saucepan or microwave."
    ]
  },
  {
    "slug": "dal-tadka-recipe-restaurant-style-cfb69c7a0712",
    "old_count": 13,
    "old_last": "Transfer the hot cooked lentils to a serving bowl. The provided text cuts off during the next instruction, so the remaining tadka directions are unavailable.",
    "appliances": [{"key": "pressure_cooker", "required": true, "steps": [1, 2], "origin": "source"}, {"key": "stovetop", "required": true, "steps": [4, 5, 6, 7, 8, 9, 11, 12, 13], "origin": "source"}],
    "steps": [
      "Add 1 cup toor dal to a pot or pressure cooker and rinse it very well with plenty of water, rubbing the lentils with your hand. Drain completely.",
      "Pour in 3 cups water and pressure cook over medium heat for 3 to 4 whistles. In an Instant Pot, pressure cook on high for 10 minutes. For pot cooking, see the source’s notes.",
      "When the pressure drops naturally, open the lid. The dal should be soft-cooked. Lightly mash it, keeping some dal intact. Add up to ¾ cup hot water only if needed to adjust the consistency.",
      "While the lentils cook, heat 1½ to 2 tablespoons oil in a medium pan. Add ½ teaspoon cumin seeds to the hot oil.",
      "When the cumin begins to splutter, add the chopped ginger and garlic and sauté over low heat until fragrant.",
      "Add the chopped onion and green chilli. Fry until the onion is slightly golden.",
      "Reduce the heat. Add ½ to ¾ teaspoon red chilli powder, ¼ teaspoon turmeric, and ½ teaspoon garam masala. Stir quickly.",
      "Stir in the chopped tomatoes with 1 teaspoon salt. Sauté until the tomatoes soften and the mixture smells good.",
      "Transfer the mixture to the cooked dal and simmer for about 6 to 7 minutes. Taste and add more salt if needed. Stir in 1 tablespoon kasuri methi, then add 1 to 2 tablespoons coriander leaves and turn off the heat.",
      "For optional smoking: Place a tall steel cup in the center of the pot. Hold a wood coal over a direct flame, like a candle or lighter, with tongs until part of it is red and hot, about 2 minutes. Place it gently in the cup, pour ½ teaspoon ghee over the coal, and quickly cover the pot. Let the dal smoke for 3 to 4 minutes.",
      "Transfer the hot cooked lentils to a serving bowl. Heat 2 tablespoons ghee in a small pan over medium heat.",
      "Add ½ to ¾ teaspoon cumin seeds and ¼ teaspoon mustard seeds (optional). Fry over low heat until aromatic and spluttering.",
      "Add 2 dried red chilies and stir. Add ½ to 1 tablespoon chopped garlic and 1 sprig curry leaves (optional). Fry until light and aromatic; do not brown.",
      "Stir in ⅛ teaspoon hing and ⅓ teaspoon red chilli powder. Quickly remove the pan from the heat and pour the tadka over the dal.",
      "Garnish with coriander leaves. Squeeze lemon juice over the dal while serving. Serve with Basmati rice, roti, paratha, naan, jeera rice, or ghee rice."
    ]
  },
  {
    "slug": "gigantes-plaki-greek-style-baked-white-beans-be6b973bb6d0",
    "old_count": 6,
    "old_last": "Garnish with fresh parsley and serve with feta and crusty bread if desired.",
    "appliances": [{"key": "oven", "required": true, "steps": [1, 4], "origin": "source"}, {"key": "stovetop", "required": true, "steps": [2, 3, 4, 5], "origin": "source"}],
    "ingredients": [
      {"name": "extra virgin olive oil", "quantity": 0.333, "unit": "cup", "metric": {"quantity": 79, "unit": "ml"}, "spoons": {"quantity": 5.33, "unit": "tbsp"}},
      {"name": "yellow onion, peeled and diced", "quantity": 1, "unit": "", "metric": {"quantity": 1, "unit": ""}, "spoons": {"quantity": 1, "unit": ""}},
      {"name": "small carrots, peeled and finely diced", "quantity": 2, "unit": "", "metric": {"quantity": 2, "unit": ""}, "spoons": {"quantity": 2, "unit": ""}},
      {"name": "ribs of celery, finely chopped", "quantity": 2, "unit": "", "metric": {"quantity": 2, "unit": ""}, "spoons": {"quantity": 2, "unit": ""}},
      {"name": "garlic", "quantity": 4, "unit": "cloves", "metric": {"quantity": 4, "unit": "clove"}, "spoons": {"quantity": 4, "unit": "clove"}},
      {"name": "oregano", "quantity": 1, "unit": "teaspoon", "metric": {"quantity": 1, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tsp"}},
      {"name": "paprika", "quantity": 0.5, "unit": "teaspoon", "metric": {"quantity": 1, "unit": "g"}, "spoons": {"quantity": 0.5, "unit": "tsp"}},
      {"name": "garlic powder", "quantity": 1, "unit": "teaspoon", "metric": {"quantity": 3, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tsp"}},
      {"name": "chili flakes", "quantity": 0.25, "unit": "teaspoon", "metric": {"quantity": 1, "unit": "g"}, "spoons": {"quantity": 0.25, "unit": "tsp"}},
      {"name": "salt", "quantity": 1, "unit": "teaspoon", "metric": {"quantity": 6, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tsp"}},
      {"name": "black pepper", "quantity": 0.5, "unit": "teaspoon", "metric": {"quantity": 1, "unit": "g"}, "spoons": {"quantity": 0.5, "unit": "tsp"}},
      {"name": "tomato paste, heaping", "quantity": 1, "unit": "tablespoon", "metric": {"quantity": 16, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tbsp"}},
      {"name": "can of finely diced or crushed tomatoes", "quantity": 1, "unit": "(15 oz)", "metric": {"quantity": 1, "unit": "can"}, "spoons": {"quantity": 1, "unit": "can"}},
      {"name": "large white beans like Lima or butter beans, rinsed and drained", "quantity": 2, "unit": "(15 oz) cans", "metric": {"quantity": 2, "unit": "can"}, "spoons": {"quantity": 2, "unit": "can"}},
      {"name": "broth/stock or water", "quantity": 1, "unit": "cup", "metric": {"quantity": 240, "unit": "ml"}, "spoons": {"quantity": 1, "unit": "cup"}},
      {"name": "bay leaves", "quantity": 2, "unit": "", "metric": {"quantity": 2, "unit": ""}, "spoons": {"quantity": 2, "unit": ""}},
      {"name": "fresh flat-leaf parsley, chopped, plus more for garnish", "quantity": 0.25, "unit": "cup", "metric": {"quantity": 15, "unit": "g"}, "spoons": {"quantity": 4, "unit": "tbsp"}},
      {"name": "chopped fresh dill, plus more for garnish", "quantity": 1, "unit": "tablespoon", "metric": {"quantity": 3, "unit": "g"}, "spoons": {"quantity": 1, "unit": "tbsp"}}
    ],
    "steps": [
      "Preheat the oven to 375°F.",
      "Heat the olive oil over medium heat in a large skillet or Dutch oven. Add the onion, carrots, celery, salt, pepper, garlic powder, paprika, and chili flakes. Sauté, stirring often, for 8–10 minutes, until the vegetables have softened.",
      "Stir in the canned tomatoes, tomato paste, drained beans, broth or water, bay leaves, parsley, and dill. Bring to a gentle simmer, then stir in the beans.",
      "Transfer the skillet or Dutch oven to the preheated oven. Bake for 30–45 minutes, until the sauce has thickened and the beans are very tender. Alternatively, cook on the stovetop, covered, for 30–40 minutes, stirring occasionally and adding a splash of broth or water as needed if the beans get too dry. Continue until the juices have reduced to your desired thickness.",
      "Remove the pan from the oven or stovetop. Remove and discard the bay leaves, then taste and adjust the salt and pepper to taste.",
      "Serve warm, at room temperature, or cold, with a heavy drizzle of olive oil, a sprinkle of feta cheese, and more fresh dill and parsley."
    ]
  },
  {
    "slug": "hash-brown-breakfast-casserole-vegan-ihop-copyca-70ca34fb63d5",
    "old_count": 5,
    "old_last": "Arrange the soy curls on one side of the oiled baking dish and the sliced red onion, mushrooms, and bell pepper on the other side. Drizzle about 2 teaspoons oil over everything. Season the vegetables with salt and pepper to taste. Toss the soy curls on their side of the pan and the vegetables on the other side. It’s okay if they mix a little, but try to keep most soy curls separate so they can crisp a little. Bake for 15 to 20 minutes.",
    "appliances": [{"key": "oven", "required": true, "steps": [1, 5, 7], "origin": "source"}, {"key": "stovetop", "required": true, "steps": [2, 10, 11], "origin": "source"}, {"key": "microwave", "required": false, "steps": [2], "origin": "source", "benefit": "faster", "alternative": "stovetop"}],
    "steps": [
      "Preheat the oven to 425°F and lightly oil a 9×11-inch baking dish or similar-sized dish with about 1 teaspoon oil.",
      "Measure out 4 ounces dry soy curls. Warm 2 cups stock in a microwave or saucepan. Add the soy curls and soak for 15 minutes. While they soak, slice the vegetables and gather the tofu and remaining ingredients.",
      "Drain the plump soy curls and lightly press out some excess moisture. Don’t squeeze them completely dry; they should not be dripping wet.",
      "Put the soy curls in a bowl. Add 1 tablespoon vegan Worcestershire sauce, 1 teaspoon maple syrup, 1/2 teaspoon garlic powder, 1/2 teaspoon onion powder, black pepper to taste, and 1 to 2 teaspoons steak seasoning or Cajun seasoning. Toss to coat and set aside.",
      "Arrange the soy curls on one side of the oiled baking dish and the vegetables on the other. Drizzle about 2 teaspoons oil over everything. Season the vegetables with salt and pepper. Toss the soy curls on their side and the vegetables on theirs; it is fine if they mix a little, but keep most soy curls separate so they can crisp. Bake for 15 to 20 minutes.",
      "Meanwhile, crumble and mash 15 ounces tofu in a bowl. Add the remaining egg-mixture ingredients and mix and mash thoroughly. Add other flavors to the tofu mixture if desired.",
      "When the soy curls start to crisp and the onions and peppers start to turn golden, remove the dish from the oven. Add the tofu mixture and a handful of greens, if using, and gently mix them into the soy curls and vegetables. Return the dish to the oven and bake for another 10 to 15 minutes.",
      "Wash the potato, peel it a little, and grate it using the large holes of a box grater. Put the grated potato in a kitchen towel and wring out as much moisture as possible.",
      "Put the grated potato in a bowl. Add 1 to 2 teaspoons cornstarch, salt, and pepper, and toss to coat.",
      "Heat a skillet over medium-high heat and add 1 teaspoon oil. When the oil is hot, place small portions of grated potato in the skillet so they touch and form one large hash brown. If there are holes, gently nudge the potatoes together with a spatula, but do not press them down.",
      "Cook undisturbed for at least 3 minutes, until the edges are golden brown. Check the underside, then carefully flip the hash brown. Add another teaspoon oil and cook for about 3 more minutes. You may lightly press it once after flipping. Transfer it to a cooling rack or paper-towel-lined plate if the casserole is not ready.",
      "When the casserole is ready, place the hash brown on top. Make another hash brown if needed to cover the casserole. Top with chopped green onion and pepper flakes and serve immediately while the hash browns are crispy. Alternatively, serve the hash browns on the side. Serve with toast, fresh fruit, and sauces such as hot sauce."
    ]
  },
  {
    "slug": "japanese-egg-sandwich-tamago-sando-1ae0ec612c87",
    "old_count": 9,
    "old_last": "Compress the sandwiches: Put the other bread slice, buttered side down, on top of slice with the tamago filling. Place the sandwiches between two plates to compress slightly. Set aside for 5 minutes.",
    "appliances": [{"key": "stovetop", "required": true, "steps": [2], "origin": "source"}],
    "steps": [
      "Gather all the ingredients.",
      "Put 3 large eggs (50 g each without shells) in a medium saucepan. Add enough water to cover them by 1 inch (2.5 cm). Bring to a boil over medium heat and cook for 12 minutes.",
      "Transfer the boiled eggs to iced water to stop the cooking. Let them cool completely, then peel them.",
      "Transfer the peeled eggs to a bowl. Mash them with a fork, creating small, same-sized pieces of egg whites.",
      "Add ¼ tsp sugar and ¼ tsp Diamond Crystal kosher salt to the eggs.",
      "Add ⅛ tsp freshly ground black pepper and 2 tsp milk.",
      "Add 2 Tbsp Japanese Kewpie mayonnaise and mix very well. Taste and sprinkle on more salt and pepper if needed.",
      "Set out 4 slices shokupan (Japanese milk bread). Spread salted butter on the bread slices. Spread the tamago filling on one slice of each sandwich. The butter acts as a moisture barrier, so don't skip it.",
      "Put the other bread slice, buttered side down, on top of the slice with the tamago filling. Place the sandwiches between two plates to compress them slightly. Set aside for 5 minutes.",
      "Cut the crusts off the bread with a sharp knife.",
      "Cut the sandwiches in half and serve.",
      "Store leftovers in an airtight container in the refrigerator for up to 2 days."
    ]
  },
  {
    "slug": "paneer-butter-masala-recipe-47bbe3509970",
    "old_count": 11,
    "old_last": "The supplied structured recipe instructions are truncated during the next step; no further complete steps are available in the source text.",
    "appliances": [{"key": "blender", "required": true, "steps": [2, 3, 4, 5], "origin": "source", "alternative": "immersion_blender"}, {"key": "stovetop", "required": true, "steps": [6, 7, 8, 9, 10, 11, 12, 13, 14, 15], "origin": "source"}],
    "steps": [
      "Soak 18 to 20 whole cashews in ⅓ cup hot water for 15 to 20 minutes. Meanwhile, chop the tomatoes, prepare the ginger-garlic paste and slice the paneer.",
      "Drain the soaked cashews and add them to a blender or mixer-grinder.",
      "Add 2 to 3 tablespoons water and blend to a smooth, fine paste with no tiny bits or chunks of cashew.",
      "Add the roughly chopped tomatoes to the same blender. No need to blanch them first.",
      "Blend to a smooth tomato puree without adding any more water. Set aside.",
      "Melt 2 tablespoons butter in a pan on low heat. Add the tej patta and fry for 2 to 3 seconds, until the fat smells fragrant.",
      "Add the ginger-garlic paste and sauté for about 10 to 12 seconds, until the raw aroma disappears.",
      "Add the tomato puree and mix. Cook for 5 to 6 minutes on low to medium heat, stirring a few times.",
      "Add ½ to 1 teaspoon kashmiri chilli powder and stir. Keep sautéing until the oil starts to leave the sides of the tomato paste and it thickens into one whole lump.",
      "Add the cashew paste and stir well. Sauté for a few minutes, until the oil begins to leave the sides of the masala paste. Keep stirring non-stop, as it cooks quickly, about 3 to 4 minutes on low heat.",
      "Add 1½ cups water (or as required) and mix very well. Simmer on low to medium-low heat until the curry comes to a boil.",
      "After 2 to 3 minutes of boiling, add the julienned ginger, reserving a few pieces for garnish. The curry will begin to thicken.",
      "Add the slit green chillies, salt and sugar (optional, from ¼ to 1 teaspoon depending on the sourness of the tomatoes). Simmer for 3 to 4 minutes until the curry thickens. Mix well and simmer for a minute more.",
      "Once the gravy reaches your desired thickness, add 200 to 250 grams of paneer cubes and stir gently.",
      "Crush 1 teaspoon dry fenugreek leaves (kasuri methi) and add them with ½ to 1 teaspoon garam masala and 2 to 3 tablespoons light cream (optional). Gently mix, then switch off the heat.",
      "Garnish with 1 to 2 tablespoons chopped coriander leaves, the reserved ginger julienne, and optionally a drizzle of cream or 1 to 2 teaspoons butter.",
      "Serve hot with naan, roti, paratha, or steamed basmati or jeera rice. Store leftovers in an airtight container in the refrigerator for up to 1 day and reheat gently with a splash of water or milk."
    ]
  },
  {
    "slug": "pepper-beans-in-creamy-garlic-sauce-with-crispy-4ce7bbfbc0f7",
    "old_count": 5,
    "old_last": "The provided recipe text cuts off before the remaining pepper-bean instructions.",
    "appliances": [{"key": "stovetop", "required": true, "steps": [3, 5, 7], "origin": "source"}, {"key": "food_processor", "required": false, "steps": [2, 4], "origin": "source", "benefit": "faster", "alternative": "by_hand"}, {"key": "air_fryer", "required": false, "steps": [4], "origin": "source", "benefit": "crispier", "alternative": "stovetop"}, {"key": "blender", "required": false, "steps": [6, 7], "origin": "source", "benefit": "smoother_texture", "alternative": "immersion_blender"}],
    "steps": [
      "Drain the cans of chickpeas and white beans and let them drain for a few minutes. Divide the chickpeas into 1 cup for the topping and 1/2 cup for the sauce.",
      "For the topping, add 1 cup chickpeas, 1/2 cup breadcrumbs, 1/2 cup parsley, 1/2 teaspoon onion powder, 1/4 teaspoon salt, 1/2 teaspoon black pepper, and 1 teaspoon thyme to a food processor. Process until coarsely chopped. If you do not have a food processor, chop everything on a cutting board with a knife until coarse.",
      "Heat a skillet over medium heat and add 2 teaspoons olive oil. When hot, add 3 minced garlic cloves, reduce the heat to low, and cook until the garlic just starts to turn golden. Add the chickpea-breadcrumb mixture and 1/2 teaspoon Aleppo pepper flakes. Mix well and cook for 3 to 4 minutes. Add 2 teaspoons onion flakes and cook for another 5 to 7 minutes, until the mixture is becoming crispy.",
      "Air fryer option: Mix the pan-toasted garlic with the chickpea mixture and the remaining topping ingredients, then transfer to an air fryer. Air fry at 370°F (188°C) for 8 to 10 minutes, until crispy. For the quick option, use 1/2 teaspoon garlic powder instead of minced garlic; add everything to the food processor, then air fry for 10 minutes.",
      "For the pepper beans, heat the same skillet over medium heat and add 2 teaspoons olive oil. When hot, add 5 minced garlic cloves, reduce the heat to low, and cook until the garlic starts to pick up a little color. Add 1 to 1 1/2 cups chopped onion and 1/4 teaspoon salt. Mix well so the onion cools the garlic slightly and keeps it from browning too quickly. Increase the heat to medium and cook until the onion is evenly golden. If the pan starts to dry after about 3 to 4 minutes, add a splash of water. Continue cooking until nicely golden, about 6 to 8 minutes.",
      "Meanwhile, blend 1/4 cup cashews, 2 tablespoons hemp seeds, 1/2 cup chickpeas, 1 teaspoon Dijon mustard, 1/4 teaspoon salt, 1 tablespoon nutritional yeast, and 1 cup water until smooth and creamy. Blend for about 1 minute, let sit for 2 to 3 minutes to soften the cashews, then blend again for another 30 seconds to 1 minute until completely smooth. Set aside.",
      "Once the onion is golden, add 1 teaspoon black pepper and 1 teaspoon oregano and mix well. Add 2 to 3 cups kale or spinach and cook until it begins to wilt. Pour in the cream mixture and mix well. Add the 15-ounce can of white beans and stir to combine. Rinse the blender with 1/4 cup water and add it to the pan. Add more water if desired; the cashew cream thickens significantly as it cooks. Partially cover and cook for 3 to 5 minutes, stirring once or twice, until the sauce has thickened evenly.",
      "Taste and adjust the flavor with more salt, black pepper, or herbs such as oregano, fresh basil, or thyme. Switch off the heat and top the beans evenly with the crispy chickpea breadcrumb mixture. Serve immediately with toasted bread, garlic bread, pita, salad, pasta, quinoa, or baked potato or vegetables."
    ]
  },
  {
    "slug": "restaurant-style-vegetable-biryani-veg-biryani-4ed959dca133",
    "old_count": 8,
    "old_last": "Heat 1½ tablespoons oil in a pan or pot over medium heat. Add ½ teaspoon cumin seeds, 1-inch cinnamon stick, 1 bay leaf, 3 whole black peppercorns, the remaining 3 green cardamom, and the remaining 2 cloves. Stir and let the spices sizzle for a few seconds.",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 14], "origin": "source"}, {"key": "mortar_and_pestle", "required": true, "steps": [7], "origin": "source"}],
    "steps": [
      "Soak 1 cup basmati rice in 3 cups water for 30 minutes, then drain. Bring a pot of water to a boil with 3 green cardamom, 2 cloves, and ¾ teaspoon salt. Add the rice and stir.",
      "Cook the rice uncovered over high heat for 6 to 7 minutes, until it is 70–75% cooked and still has a bite. Drain, toss with 1 teaspoon ghee, and set aside.",
      "Heat 1½ tablespoons ghee in a pan over medium heat. Add 1 sliced onion and cook for 8 to 9 minutes, until golden brown and caramelized. Remove to a plate.",
      "Cook 2 tablespoons broken cashews in the same pan for 1 to 2 minutes, until golden brown. Remove and set aside.",
      "Add ½ tablespoon ghee to the pan. Cook 1 cubed potato for 2 minutes, until lightly browned, then remove. Add ½ cup cauliflower florets, 1 diagonally cut carrot, and 5–6 diagonally cut green beans. Sauté for 2 to 3 minutes, until lightly browned, then remove with the potato.",
      "Warm 2 tablespoons milk in a small pan over medium heat. Crush a generous pinch of saffron strands and add them to the milk. Let sit for 10 minutes, then set aside.",
      "Crush 1 inch ginger, 4–5 large garlic cloves, and 2 green chilies with a mortar and pestle. Set aside.",
      "Heat 1½ tablespoons oil in a pan or pot over medium heat. Add ½ teaspoon cumin seeds, 1 inch cinnamon stick, 1 bay leaf, 3 black peppercorns, the remaining 3 green cardamom, and the remaining 2 cloves. Let the spices sizzle for a few seconds.",
      "Add the remaining sliced onion and ¼ teaspoon salt. Cook for 3 to 4 minutes, until light brown. Add the crushed ginger, garlic, and chilies; cook for 2 minutes, until the raw smell goes away.",
      "Remove the pan from the heat and whisk in ⅓ cup plain yogurt continuously until absorbed. Return the pan to the heat, add the pan-fried vegetables, and toss to combine.",
      "Add 1½ teaspoons biryani masala and ½ teaspoon Kashmiri red chili powder and mix. Add ¼ cup water and cook for 6 to 7 minutes, uncovered or covered, until the vegetables are nearly cooked but still firm and little water remains. Remove from the heat.",
      "Grease the bottom of a heavy-bottomed deep pan with a little ghee. Add half the rice, then half the fried onions and cashews, 1 tablespoon chopped cilantro, 1 tablespoon chopped mint, and ½ teaspoon rose water. Add all the vegetables, then the remaining rice. Top with the remaining fried onions and cashews, 1 tablespoon cilantro, and 1 tablespoon mint.",
      "Pour the prepared saffron milk and the remaining 1 teaspoon rose water over the top. Drizzle the remaining 1 teaspoon ghee over the biryani. Sprinkle with biryani masala if desired. Keep rice as the top layer.",
      "Cover the pan tightly with aluminum foil, then fit the lid. Heat a flat pan over medium heat, reduce to the lowest heat once hot, and set the biryani pot on top. Cook for 25 to 30 minutes.",
      "Scoop from the bottom so each serving includes both vegetables and rice. Serve with raita."
    ]
  },
  {
    "slug": "vegan-enchilada-casserole-a1913542c8db",
    "old_count": 15,
    "old_last": "Slowly pour the liquid cashew cheese sauce on top of the filling.",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 5, 6, 7], "origin": "source"}, {"key": "oven", "required": true, "steps": [9, 16], "origin": "source"}, {"key": "blender", "required": true, "steps": [10], "origin": "source"}],
    "steps": [
      "Rehydrate the soy curls. Add the soy curls to a large bowl and cover with boiling water. Let them rehydrate for about 15 minutes until soft.",
      "Drain the rehydrated soy curls, rinse them a few times under cold water, and squeeze them between your hands to remove as much moisture as possible.",
      "Slice the soy curls into 1/2-inch bites to make something that resembles ground meat. Transfer to a bowl.",
      "Add 1 tbsp soy sauce and 1 tsp vegan Worcestershire sauce to the soy curls and toss to coat. Allow them to absorb the sauce for about 10 minutes.",
      "Heat 2 tbsp oil in a large non-stick pan. Once hot, add the 2 minced garlic cloves and 2 minced shallots and sauté for about 2 minutes or until fragrant.",
      "Add the marinated soy curls and sauté for 5 minutes or until slightly brown.",
      "Add the cooked black beans, cooked corn, 2 cups enchilada sauce, 1/4 cup unsweetened vegan yogurt, and 1/4 tsp ground black pepper. Stir to combine with the enchilada sauce. Cook for another 2 minutes and remove from heat.",
      "Taste the filling and adjust the saltiness to your liking.",
      "Preheat the oven to 400 °F (200°C).",
      "Make the cheese sauce. Drain the soaked cashews and transfer them to a high-speed blender. Add 3/4 cup water, 3 tbsp nutritional yeast, 2 tbsp tapioca starch, 1 tsp white miso, 1/2 tsp white vinegar, 1 tsp onion powder, and 3/4 tsp salt. Blend for 15-20 seconds or until smooth. The sauce will be very thin; it will thicken as it cooks.",
      "Spread a very thin layer of the filling on the bottom of a 9×7-inch (23x18cm) baking dish. This layer prevents the tortillas from sticking.",
      "Arrange two tortillas on top of the filling. It's okay if they overlap a little.",
      "Spread half of the enchilada filling on top of the tortillas in an even layer.",
      "Top the filling with another layer of tortillas and finish with the remaining filling.",
      "Slowly pour the cashew cheese sauce on top of the filling.",
      "Bake the casserole for 25-30 minutes or until the top is golden brown. Allow it to cool for a few minutes before serving. This casserole keeps for up to 5 days in the refrigerator."
    ]
  },
  {
    "slug": "vegan-meringue-with-passion-fruit-curd-fefbdc978c3b",
    "old_count": 11,
    "old_last": "In a small bowl, mix the cornflour and water to form a paste. Add the cornflour mixture to the saucepan and simmer for another 3 minutes, whisking vigorously.",
    "appliances": [{"key": "stovetop", "required": true, "steps": [1, 10, 11], "origin": "source"}, {"key": "oven", "required": true, "steps": [3, 8], "origin": "source"}, {"key": "hand_mixer", "required": false, "steps": [4, 5, 13], "origin": "source", "benefit": "less_effort", "alternative": "by_hand"}],
    "steps": [
      "Add 1 cup aquafaba to a saucepan and bring it to a boil. Reduce the heat and simmer until it has reduced by half. After 5 minutes, check the volume; if it is more than half of the original amount, continue simmering until it reduces by half.",
      "Cool the aquafaba to room temperature, pour it into a jar, and refrigerate until chilled.",
      "Preheat the oven to 100°C (212°F). Line a baking pan with parchment paper and dust it with a thin layer of cornflour.",
      "In a large, clean, completely dry, grease-free bowl, whisk the reduced aquafaba and ½ teaspoon cream of tartar on high speed for 10 minutes, until soft peaks form.",
      "Add 1 ¼ cups caster sugar one tablespoon at a time, whisking each tablespoon for about 30 seconds before adding the next. Once all the sugar is incorporated, whisk for another 10 minutes until thick and glossy.",
      "Gently fold in 1 tablespoon sifted cornflour/cornstarch with a spatula until just incorporated. Do not over-mix.",
      "Transfer the meringue to a piping bag fitted with a star nozzle. Pipe nests onto the baking tray, leaving a well in the center and a couple of inches between each nest.",
      "Bake for 2 hours. Leave the meringues in the oven for another 15 minutes with the door ajar. Remove the tray and cool completely for 30–60 minutes before lifting the meringues from the tray.",
      "Scoop the passion fruit flesh and press it through a sieve with the back of a spoon to separate the seeds and extract the pulp. Reserve the seeds for later.",
      "Melt 100 g vegan butter in a saucepan over medium heat. Add ½ cup lemon juice, ½ cup passion fruit pulp, ½ cup caster sugar, and 1 tablespoon lemon zest. Simmer for 5 minutes.",
      "In a small bowl, mix 2 tablespoons cornflour/cornstarch with 2 tablespoons water to make a paste. Add it to the saucepan and simmer for another 3 minutes, whisking vigorously.",
      "Remove the curd from the heat. Add 100 g sweetened condensed oat milk and whisk well. Mix in 1 tablespoon reserved passion fruit seeds. Cool to room temperature for about 30 minutes, then refrigerate until chilled.",
      "Whisk 400 ml chilled coconut whipping cream in a large bowl for 30 seconds to 1 minute, until thickened. Add 1 teaspoon vanilla bean paste and 3 tablespoons cooled lemon passion fruit curd, then whisk to combine.",
      "Transfer the cream to a piping bag until ready to assemble.",
      "Add a couple of tablespoons lemon passion fruit curd to the center of each meringue nest. Pipe a layer of lemon passion fruit cream on top, add more curd, and serve immediately.",
      "If not serving all the nests at once, store them in an airtight container at room temperature for up to 2–3 days. Store the curd and cream in jars or covered bowls in the refrigerator, and assemble the pavlovas just before serving."
    ]
  }
]$cards$::jsonb) as r;

update public.recipe_cards c
set instructions = s.instructions,
    appliances = s.appliances,
    ingredients = coalesce(s.ingredients, c.ingredients),
    diets = case when s.ingredients is null then c.diets end,
    contains = case when s.ingredients is null then c.contains end,
    updated_at = now()
from card_steps s
where c.public_slug = s.slug
  and jsonb_array_length(c.instructions) = s.old_count
  and c.instructions -> -1 ->> 'text' = s.old_last;

update public.recipe_cards c
set ingredients = (
  select jsonb_agg(
    case when i.value ->> 'name' = 'biryani masala' and i.value ->> 'unit' = 'tablespoons'
      then i.value || '{"unit": "teaspoons", "metric": {"unit": "g", "quantity": 4}, "spoons": {"unit": "tsp", "quantity": 1.5}}'::jsonb
      else i.value
    end order by i.position)
  from jsonb_array_elements(c.ingredients) with ordinality as i(value, position)
)
where c.public_slug = 'restaurant-style-vegetable-biryani-veg-biryani-4ed959dca133'
  and c.ingredients @> '[{"name": "biryani masala", "unit": "tablespoons", "quantity": 1.5}]'::jsonb;
