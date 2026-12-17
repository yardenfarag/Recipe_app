/**
 * Homemade treats for dogs and cats (PIN-243). A treat is in the Hub under its own heading and never among the food for
 * people, so a wrong answer about who a recipe is for matters: the moderation check says it (hubModeration.ts), and the
 * word check here holds a card back when the two disagree.
 */
import { findDairy } from './remixRules.ts';
import { normalizeFoodText } from './remixAvoidList.ts';
import { findLabelsToCheck, findPetFoods, PET_KEYS, type PetKey } from './remixPetFoods.ts';

export type { PetKey };

/** Who eats it, as the moderation check answers. */
export const MADE_FOR = ['people', 'dogs', 'cats', 'dogs_and_cats', 'other_animals'] as const;
export type MadeFor = (typeof MADE_FOR)[number];

/** A stored `treat_for`: the pets in it, each once and in the usual order. Null for anything else. */
export function readTreatFor(value: unknown): PetKey[] | null {
  const pets = Array.isArray(value) ? PET_KEYS.filter((pet) => value.includes(pet)) : [];
  return pets.length > 0 ? pets : null;
}

/** The `treat_for` of an answer. Null for people, and for animals the Hub has no place for. */
export function treatForOf(madeFor: MadeFor): PetKey[] | null {
  if (madeFor === 'dogs') return ['dog'];
  if (madeFor === 'cats') return ['cat'];
  return madeFor === 'dogs_and_cats' ? ['dog', 'cat'] : null;
}

// The word check --------------------------------------------------------------------------------

/** Text as normalizeFoodText leaves it: lower case, no accents or vowel marks, punctuation as spaces. */
const words = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'u');

const PET_EN = 'dogs?|doggy|doggie|doggies|pups?|puppy|puppies|cats?|kitty|kitties|kittens?|pets?';

/**
 * Phrases that say a recipe is for a pet. Only clear ones: a cake or cookies "for dogs" count, "black cat cookies" don't.
 * A name with a pet in it is usually food for people: hot dog, corn dog, puppy chow, cat's tongue cookies.
 */
const PET_TREAT_WORDS = [
  // "s" alone is what is left of "dog's".
  words(`(?<!(?:hot|corn|chili|chilli) )(?:${PET_EN})(?: s)? (?:treats?|biscuits?|food|chews?|jerky)`),
  words('pupcakes?|pupsicles?|pup cups?|puppuccinos?'),
  // "Chili sauce for dogs" goes on a hot dog.
  words('(?<!(?:sauce|chili|chilli|relish|slaw|buns?|toppings?) )for (?:(?:your|my|our|the) )?(?:small |senior |older )?(?:dogs|pups|puppies|cats|kitties|kittens|pets)'),
  words('for (?:your|my|our|a) (?:dog|pup|puppy|cat|kitty|kitten|pet)(?! (?:lovers?|owners?|people|person|chow))'),
  // "לשונות חתול" are cookies, and a hot dog is "נקניקייה".
  words('ל(?:כלב|כלבה|כלבים|כלבות|כלבלב|כלבלבים|כלבכם|חתול|חתולה|חתולים|חתולות|חתלתולים|חיית המחמד|חיות מחמד)'),
  words('(?:חטיף|חטיפי|אוכל|מזון|ביסקוויט|ביסקוויטים) (?:כלב|כלבים|חתול|חתולים)'),
  // "Perros" and "perritos" are also hot dogs: "pan para perros", "salsa para perritos calientes".
  words(
    '(?<!(?:pan|panes|pancitos|bollos|salsas?|salchichas?) )para (?:(?:mi|tu|su|el|los|las) )?' +
      '(?:perr[oa]s?|perrit[oa]s?|cachorr[oa]s?|gat[oa]s?|gatit[oa]s?|mascotas?)(?! calientes?)',
  ),
  // "Кошачьи язычки" are cookies. normalizeFoodText turns "й" into "и".
  words('для (?:(?:вашеи|вашего|ваших|моеи|моего|своеи|своего) )?(?:соба\\p{L}+|щен\\p{L}+|кошк\\p{L}+|кошек|кошечк\\p{L}+|кота|котов|котик\\p{L}+|котят\\p{L}*|питомц\\p{L}+)'),
  words('собачь\\p{L}+ (?:печень\\p{L}+|лакомств\\p{L}+|корм\\p{L}*)|кошачь\\p{L}+ (?:лакомств\\p{L}+|корм\\p{L}*)'),
  // normalizeFoodText turns "ة" into "ه".
  words('لل(?:كلاب|كلب|كلبه|جراء|قطط|قطه|حيوانات الاليفه)|ل(?:كلبك|كلابك|قطتك|قططك)'),
  words('(?:طعام|اكل|بسكويت|مكافات|حلوي) (?:ال)?(?:كلاب|قطط)'),
];

const PET_NAMES: Record<PetKey, RegExp> = {
  dog: /(?<![\p{L}\p{N}])(?:dog|pup|[לה]?כלב|perr|cachorr|соба|щен|(?:ال|لل|ل)?(?:كلب|كلاب|جراء))/u,
  cat: /(?<![\p{L}\p{N}])(?:cats?(?![\p{L}\p{N}])|kitt|[לה]?חתול|[לה]?חתלתול|gat[oai]|кош|кот|(?:ال|لل|ل)?قط)/u,
};

/**
 * The pets in a title or tag that clearly says this is a treat for one. Null when nothing does, and both when it only
 * says "pets". An extraction's answer carries it, so the app doesn't fit the dog's biscuits to the cook's diet before
 * the moderation check has said who they are for.
 */
export function petsNamedInTreat(recipe: { title?: unknown; tags?: unknown }): PetKey[] | null {
  const named = [recipe.title, ...(Array.isArray(recipe.tags) ? recipe.tags : [])]
    .filter((text): text is string => typeof text === 'string')
    .map(normalizeFoodText)
    .filter((text) => PET_TREAT_WORDS.some((pattern) => pattern.test(text)));
  if (named.length === 0) return null;
  const pets = PET_KEYS.filter((pet) => named.some((text) => PET_NAMES[pet].test(text)));
  return pets.length > 0 ? pets : [...PET_KEYS];
}

/** Whether the title or a tag clearly says this is a treat for a pet. */
export function soundsLikePetTreat(recipe: { title?: unknown; tags?: unknown }): boolean {
  return petsNamedInTreat(recipe) !== null;
}

// What a treat card may hold ----------------------------------------------------------------------

/**
 * The ingredients that are bad for these pets. Dairy counts for a cat: most can't digest it. So does stock that doesn't
 * say it has no onion or garlic, for both: the page can't ask anyone to check a label it has never seen.
 */
export function badForPets(treatFor: readonly PetKey[], ingredients: unknown): string[] {
  const names = (Array.isArray(ingredients) ? ingredients : [])
    .map((item) => (item as { name?: unknown } | null)?.name)
    .filter((name): name is string => typeof name === 'string');
  const found = treatFor.flatMap((pet) => findPetFoods(names, pet).flatMap((hit) => hit.ingredients));
  return [...new Set([...found, ...findLabelsToCheck(names), ...(treatFor.includes('cat') ? findDairy(names) : [])])];
}

const MEAL_WORDS =
  /\b(?:breakfast|brunch|lunch|dinner|supper|mains?|main (?:course|dish)|desserts?|appetizers?|starters?|side dish(?:es)?)\b/;
/** Dish tags that the meal plan takes as a meal on their own (shared/lib/mealPlan/mealKinds.ts). */
const MEAL_DISHES = new Set([
  'pancake', 'pancakes', 'waffle', 'waffles', 'porridge', 'oatmeal', 'overnight oats', 'french toast', 'granola', 'omelet',
  'omelette', 'frittata', 'shakshuka', 'smoothie bowl', 'salad', 'soup', 'sandwich', 'wrap', 'wraps', 'bowl', 'toast',
  'burger', 'pasta', 'curry', 'stew', 'casserole', 'roast', 'pizza', 'tacos', 'chili', 'risotto', 'stir fry', 'stir-fry',
  'one-pot', 'one-pan',
]);

/** A treat's tags: "snack" first and no meal, so an app that doesn't know treats never plans one for dinner. */
export function treatTags(tags: readonly string[] | null | undefined): string[] {
  const kept = (tags ?? []).filter((tag) => {
    const clean = tag.trim().toLowerCase();
    return clean !== 'snack' && !MEAL_WORDS.test(clean) && !MEAL_DISHES.has(clean);
  });
  return ['snack', ...kept].slice(0, 8);
}
