// The public recipe collections at pinch-app.io/recipes/<slug>: which recipes each one holds, and its words.
// They give every public recipe page a link from somewhere on the site, and give search engines a page for
// "vegan desserts" or "air fryer recipes". A rule reads three things a Hub card already has: its tags (free
// lower-case words in the recipe's own language), its diets (the app's diet keys) and its time.
//
// English only for now: the tags below are English words, so a collection holds English recipes.

export interface Collection {
  slug: string;
  group: CollectionGroup;
  /** Page heading and link text. */
  name: string;
  /** Short name for the sidebar and the photo tiles, when the heading without "recipes" doesn't read well. */
  label?: string;
  /** Under the heading, and the search description. One or two plain sentences. */
  intro: string;
  /** The recipe has at least one of these tags. */
  tags?: readonly string[];
  /** The recipe has none of these tags. */
  notTags?: readonly string[];
  /** The recipe fits this diet as written (`recipe_cards.diets`). */
  diet?: string;
  maxMinutes?: number;
}

export const COLLECTION_GROUPS = ['meals', 'diets', 'quick', 'ingredients', 'cuisines'] as const;
export type CollectionGroup = (typeof COLLECTION_GROUPS)[number];

export const GROUP_NAMES: Record<CollectionGroup, string> = {
  meals: 'By meal',
  diets: 'By diet',
  quick: 'Quick and easy',
  ingredients: 'By ingredient',
  cuisines: 'By cuisine',
};

/**
 * Second check on the diet labels, from the allergens found in each recipe (`recipe_cards.contains`): a recipe with
 * any of these stays off that diet's pages. No kosher or halal pages yet: until December 2026 the kosher label was on
 * pork recipes and on meat cooked with butter. Check the corrected labels on real cards before adding them.
 */
export const DIET_NEVER_CONTAINS: Record<string, readonly string[]> = {
  vegan: ['milk', 'eggs', 'fish', 'shellfish', 'pork'],
  vegetarian: ['fish', 'shellfish', 'pork'],
  gluten_free: ['gluten'],
  dairy_free: ['milk'],
};

const DESSERT = [
  'dessert', 'desserts', 'cake', 'cakes', 'cookies', 'cookie', 'brownies', 'pie', 'cheesecake', 'ice cream', 'pudding',
  'tart', 'cupcakes', 'fudge', 'truffles',
];
const BREAKFAST = ['breakfast', 'brunch', 'pancakes', 'waffles', 'oatmeal', 'granola', 'french toast'];
const MAIN = ['dinner', 'main', 'main course', 'main-course', 'main dish', 'main-dish', 'mains', 'supper'];

export const COLLECTIONS: readonly Collection[] = [
  { slug: 'breakfast', group: 'meals', name: 'Breakfast recipes', intro: 'Pancakes, eggs, oats and other ways to start the day, from quick weekday plates to a slow weekend brunch.', tags: BREAKFAST },
  { slug: 'dinner', group: 'meals', name: 'Dinner recipes', intro: 'Mains for any night of the week: pasta, curries, roasts, stir-fries and plenty you can make in one pan.', tags: MAIN, notTags: DESSERT },
  { slug: 'desserts', group: 'meals', name: 'Dessert recipes', label: 'Desserts', intro: 'Cakes, cookies, brownies, cheesecakes and other sweet things to bake, chill or share.', tags: DESSERT },
  { slug: 'soups', group: 'meals', name: 'Soup recipes', label: 'Soups', intro: 'Warming bowls, from smooth vegetable soups to brothy noodles and filling chicken soup.', tags: ['soup', 'soups'] },
  { slug: 'salads', group: 'meals', name: 'Salad recipes', label: 'Salads', intro: 'Fresh salads to serve on the side or eat as a whole meal, with their dressings.', tags: ['salad', 'salads'] },
  { slug: 'side-dishes', group: 'meals', name: 'Side dish recipes', label: 'Side dishes', intro: 'Potatoes, vegetables, breads and other sides to go with the main dish.', tags: ['side dish', 'side-dish', 'side', 'sides', 'side dishes'] },
  { slug: 'appetizers', group: 'meals', name: 'Appetizer recipes', label: 'Appetizers', intro: 'Dips, bites and small plates to put out before dinner or at a party.', tags: ['appetizer', 'appetizers', 'starter', 'dip', 'finger food'], notTags: DESSERT },
  { slug: 'snacks', group: 'meals', name: 'Snack recipes', label: 'Snacks', intro: 'Small things to eat between meals: bars, bites, muffins and savory snacks.', tags: ['snack', 'snacks'] },

  { slug: 'vegan', group: 'diets', name: 'Vegan recipes', intro: 'Recipes with no meat, fish, eggs, dairy or honey, for breakfast, dinner and dessert.', diet: 'vegan' },
  { slug: 'vegan-dinners', group: 'diets', name: 'Vegan dinner recipes', label: 'Vegan dinners', intro: 'Filling plant-based mains: tofu, beans, lentils, noodles and curries.', diet: 'vegan', tags: MAIN, notTags: DESSERT },
  { slug: 'vegan-desserts', group: 'diets', name: 'Vegan dessert recipes', label: 'Vegan desserts', intro: 'Sweet things made without eggs, dairy or honey.', diet: 'vegan', tags: DESSERT },
  { slug: 'vegetarian-dinners', group: 'diets', name: 'Vegetarian dinner recipes', label: 'Vegetarian dinners', intro: 'Meat-free mains for any night: pasta, curries, bakes and more.', diet: 'vegetarian', tags: MAIN, notTags: DESSERT },
  { slug: 'gluten-free', group: 'diets', name: 'Gluten-free recipes', intro: 'Recipes made without wheat, barley or rye, from dinners to baking.', diet: 'gluten_free' },
  { slug: 'gluten-free-dinners', group: 'diets', name: 'Gluten-free dinner recipes', label: 'Gluten-free dinners', intro: 'Mains made without wheat, barley or rye.', diet: 'gluten_free', tags: MAIN, notTags: DESSERT },
  { slug: 'gluten-free-desserts', group: 'diets', name: 'Gluten-free dessert recipes', label: 'Gluten-free desserts', intro: 'Cakes, cookies and other sweet things made without wheat flour.', diet: 'gluten_free', tags: DESSERT },
  { slug: 'dairy-free', group: 'diets', name: 'Dairy-free recipes', intro: 'Recipes made without milk, butter, cream or cheese.', diet: 'dairy_free' },
  { slug: 'dairy-free-desserts', group: 'diets', name: 'Dairy-free dessert recipes', label: 'Dairy-free desserts', intro: 'Sweet things made without milk, butter or cream.', diet: 'dairy_free', tags: DESSERT },
  { slug: 'high-protein', group: 'diets', name: 'High-protein recipes', intro: 'Recipes with plenty of protein in each serving, from chicken and fish to eggs, beans and tofu.', diet: 'high_protein' },
  { slug: 'high-protein-breakfast', group: 'diets', name: 'High-protein breakfast recipes', intro: 'Breakfasts with plenty of protein to keep you full through the morning.', diet: 'high_protein', tags: BREAKFAST },
  { slug: 'low-carb', group: 'diets', name: 'Low-carb recipes', intro: 'Meals that go easy on bread, pasta, rice and sugar.', diet: 'low_carb' },
  { slug: 'keto', group: 'diets', name: 'Keto recipes', intro: 'Very low-carb recipes that fit a keto diet.', diet: 'keto' },
  { slug: 'paleo', group: 'diets', name: 'Paleo recipes', intro: 'Recipes made without grains, beans, dairy or refined sugar.', diet: 'paleo' },
  { slug: 'mediterranean-diet', group: 'diets', name: 'Mediterranean diet recipes', label: 'Mediterranean', intro: 'Vegetables, fish, beans, whole grains and olive oil.', diet: 'mediterranean' },

  { slug: '30-minute-dinners', group: 'quick', name: '30-minute dinner recipes', label: '30-minute dinners', intro: 'Mains that take half an hour or less from start to finish.', tags: MAIN, notTags: DESSERT, maxMinutes: 30 },
  { slug: 'one-pot', group: 'quick', name: 'One-pot and one-pan recipes', label: 'One pot or pan', intro: 'Everything cooks in one pot, pan or tray, so there is less to wash up.', tags: ['one-pot', 'one pot', 'one-pan', 'one pan', 'sheet pan', 'sheet-pan', 'traybake'] },
  { slug: 'air-fryer', group: 'quick', name: 'Air fryer recipes', intro: 'Crisp results from the air fryer, with the temperature and time for each step where the original gives them.', tags: ['air fryer', 'air-fryer', 'air-fried', 'air fried'] },
  { slug: 'slow-cooker', group: 'quick', name: 'Slow cooker recipes', intro: 'Put it on in the morning and come back to a finished meal.', tags: ['slow cooker', 'slow-cooker', 'slow-cooked', 'slow cooked', 'crockpot', 'crock pot'] },
  { slug: 'no-bake', group: 'quick', name: 'No-bake recipes', intro: 'Treats and snacks that set in the fridge or freezer, or just need mixing. No oven needed.', tags: ['no-bake', 'no bake'] },
  { slug: 'meal-prep', group: 'quick', name: 'Meal prep recipes', intro: 'Cook once and eat for days: recipes that keep well in the fridge.', tags: ['meal prep', 'meal-prep', 'make-ahead', 'make ahead'] },

  { slug: 'chicken', group: 'ingredients', name: 'Chicken recipes', intro: 'Thighs, breasts, wings and whole birds: baked, fried, grilled and simmered.', tags: ['chicken', 'chicken breast', 'chicken thighs', 'chicken wings'] },
  { slug: 'beef', group: 'ingredients', name: 'Beef recipes', intro: 'Steaks, stews, meatballs and ground beef dinners.', tags: ['beef', 'ground beef', 'steak'] },
  { slug: 'salmon', group: 'ingredients', name: 'Salmon recipes', intro: 'Salmon baked, pan-fried, air-fried and served in bowls.', tags: ['salmon'] },
  { slug: 'shrimp', group: 'ingredients', name: 'Shrimp recipes', intro: 'Quick-cooking shrimp for pasta, stir-fries, tacos and salads.', tags: ['shrimp', 'prawns', 'prawn'] },
  { slug: 'tofu', group: 'ingredients', name: 'Tofu recipes', intro: 'Tofu fried, baked, scrambled and simmered in sauce.', tags: ['tofu'] },
  { slug: 'eggs', group: 'ingredients', name: 'Egg recipes', label: 'Eggs', intro: 'Omelettes, frittatas, shakshuka and other dishes built around eggs.', tags: ['eggs', 'egg', 'omelette', 'omelet', 'frittata', 'shakshuka'] },
  { slug: 'pasta', group: 'ingredients', name: 'Pasta recipes', intro: 'Creamy, tomatoey, baked and one-pot pasta dishes.', tags: ['pasta', 'spaghetti', 'lasagna', 'gnocchi'] },
  { slug: 'potato', group: 'ingredients', name: 'Potato recipes', label: 'Potatoes', intro: 'Roast, mash, gratins, salads and soups made with potatoes.', tags: ['potato', 'potatoes', 'sweet potato', 'sweet potatoes'] },
  { slug: 'chocolate', group: 'ingredients', name: 'Chocolate recipes', intro: 'Cakes, cookies, brownies and no-bake treats for chocolate lovers.', tags: ['chocolate'] },

  { slug: 'italian', group: 'cuisines', name: 'Italian recipes', intro: 'Pasta, risotto, focaccia and other Italian favorites to cook at home.', tags: ['italian', 'italian-inspired', 'italian-american'] },
  { slug: 'greek', group: 'cuisines', name: 'Greek recipes', intro: 'Greek dishes with lemon, olive oil, herbs, feta and yogurt.', tags: ['greek', 'greek-inspired'] },
  { slug: 'indian', group: 'cuisines', name: 'Indian recipes', intro: 'Curries, dals, rice dishes and breads.', tags: ['indian', 'indian-inspired'] },
  { slug: 'mexican', group: 'cuisines', name: 'Mexican recipes', intro: 'Tacos, enchiladas, salsas and more.', tags: ['mexican', 'mexican-inspired', 'tex-mex'] },
  { slug: 'chinese', group: 'cuisines', name: 'Chinese recipes', intro: 'Stir-fries, noodles, dumplings and takeout favorites made at home.', tags: ['chinese', 'chinese-inspired', 'chinese-american'] },
  { slug: 'thai', group: 'cuisines', name: 'Thai recipes', intro: 'Curries, noodles and salads with lime, chili and fish sauce.', tags: ['thai', 'thai-inspired'] },
  { slug: 'japanese-korean', group: 'cuisines', name: 'Japanese and Korean recipes', intro: 'Rice bowls, noodles, pancakes and spicy stews.', tags: ['japanese', 'korean', 'japanese-inspired', 'korean-inspired'] },
  { slug: 'middle-eastern', group: 'cuisines', name: 'Middle Eastern recipes', intro: 'Israeli, Lebanese and Turkish dishes, from hummus and salads to grilled meat and pastries.', tags: ['middle eastern', 'middle-eastern', 'israeli', 'lebanese', 'turkish', 'persian', 'syrian', 'palestinian', 'moroccan'] },
];

/** Every English recipe, newest first. Not in COLLECTIONS: it isn't a topic, and no recipe page links to it as one. */
export const ALL_RECIPES: Collection = {
  slug: 'all',
  group: 'meals',
  name: 'All recipes',
  label: 'All recipes',
  intro: 'Every recipe in the Pinch Cooking Hub, newest first.',
};

/** The photo tiles that open /recipes/: a few popular topics, so nobody has to read the whole list first. */
export const FEATURED: readonly Collection[] = [
  '30-minute-dinners',
  'desserts',
  'vegan',
  'chicken',
  'high-protein',
  'breakfast',
  'pasta',
  'soups',
].flatMap((slug) => COLLECTIONS.find((collection) => collection.slug === slug) ?? []);

export function labelOf({ label, name }: Collection): string {
  return label ?? name.replace(/ recipes$/, '');
}

const BY_SLUG = new Map([...COLLECTIONS, ALL_RECIPES].map((collection) => [collection.slug, collection]));

export function collectionBySlug(slug: string): Collection | undefined {
  return BY_SLUG.get(slug);
}

export interface Classified {
  tags?: string[] | null;
  diets?: string[] | null;
  contains?: string[] | null;
  estimated_time_minutes?: number | null;
}

/** The same rule as `collectionFilters` in hub.ts, for one recipe already in hand. */
export function inCollection(recipe: Classified, collection: Collection): boolean {
  const tags = new Set(recipe.tags ?? []);
  if (collection.tags && !collection.tags.some((tag) => tags.has(tag))) return false;
  if (collection.notTags?.some((tag) => tags.has(tag))) return false;
  if (collection.diet) {
    if (!recipe.diets?.includes(collection.diet)) return false;
    const never = DIET_NEVER_CONTAINS[collection.diet];
    if (never && (!recipe.contains || never.some((allergen) => recipe.contains?.includes(allergen)))) return false;
  }
  if (collection.maxMinutes) {
    const time = recipe.estimated_time_minutes;
    if (typeof time !== 'number' || time <= 0 || time > collection.maxMinutes) return false;
  }
  return true;
}

/** Narrow topics say more about a recipe than wide ones: "Vegan dessert recipes" before "Dessert recipes". */
function narrowness(collection: Collection): number {
  return (collection.tags ? 1 : 0) + (collection.diet ? 1 : 0) + (collection.maxMinutes ? 1 : 0);
}

/** The collections a recipe page links to, narrowest first. */
export function collectionsFor(recipe: Classified, limit = 6): Collection[] {
  return COLLECTIONS.filter((collection) => inCollection(recipe, collection))
    .sort((a, b) => narrowness(b) - narrowness(a))
    .slice(0, limit);
}
