// PIN-204 remix eval. Runs recipes × diets (and allergy notes) through the production remix, checks each answer in
// code with rules written here (not the server's own rule module, so the eval doesn't grade the server with the
// server's code), and has LLM judges score swap realism, steps, dish identity and whether the diet's goal is met.
//
//   deno() { npx -y deno run -A --no-lock --unstable-sloppy-imports --env-file=.env eval/cli.ts "$@"; }
//   deno remix                                   # every model in REMIX_MODELS on all cases, then judges, then report
//   deno remix --models=a,b --set=core           # some models; the 21 cases marked core; --only=<id part>; --limit=N
//   deno remix --no-judge | --no-run             # calls and code checks only | judge and report from disk
//   deno remix --pipeline=takes --take-kind=<k>  # Phase 2: the 3-take orchestrator (see runTakes)
//
// Calls go to OpenRouter on the shared production balance, so a 402/403 stops everything. Raw answers go to
// results/raw/remix/<tag>/ (not in git), judge verdicts to results/judge/remix/<tag>/ (in git), and every run appends
// its rows to the history table in results/remix.md. <tag> defaults to <pipeline>-<date>, so a new day is a new run.
// Scorer tests: npx -y deno test -A --no-lock --unstable-sloppy-imports eval/remix_test.ts

import { AsyncLocalStorage } from 'node:async_hooks';

import { setEvalHook } from '../supabase/functions/_shared/llm/llmClient.ts';
import { chatJson, exists, percentile, pool, readJson, readJsonOr, RESULTS, ROOT, slug, writeJson } from './lib.ts';

// ---------------------------------------------------------------- cases

export type Variant =
  | 'healthier'
  | 'vegan'
  | 'vegetarian'
  | 'gluten_free'
  | 'dairy_free'
  | 'low_carb'
  | 'high_protein'
  | 'keto'
  | 'mediterranean'
  | 'paleo'
  | 'pescatarian'
  | 'halal'
  | 'kosher';

export type RemixRecipe = {
  id: string;
  lang: 'en' | 'he';
  title: string;
  servings: number;
  ingredients: [number, string, string][];
  steps: string[];
};

export type RemixCase = {
  id: string;
  recipe: string;
  variant?: Variant;
  note?: string;
  allergens?: AllergenKey[];
  core?: boolean;
};

/** What the scorer reads from an answer: one recipe, as transformRecipeWithLlm returns it, or one take. */
export type RemixAnswer = {
  ingredients: { name: string; quantity: number; unit: string; metric?: { quantity: number; unit: string } }[];
  instructions: { step: number; text: string }[];
  servings: number;
  summary: string;
  /** Takes only (Phase 2). */
  name?: string;
  key_swaps?: { old: string; new: string }[];
  removed?: string[];
};

// ---------------------------------------------------------------- matching

/** Lower case, no accents or niqqud, one apostrophe form, hyphens and slashes as spaces. */
export function norm(text: string): string {
  return text
    .replace(/[־‐-―\-_/]/g, ' ') // maqaf and dashes first: the niqqud range below includes the maqaf
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[֑-ׇ]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[׳`´’‘]/g, "'")
    .replace(/[״“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

const HEBREW = /[א-ת]/;
const regexCache = new Map<string, RegExp>();

/**
 * Whole-word matcher for a lexicon term. English terms also match a plural -s/-es; Hebrew terms may carry up to two
 * of the prefix letters ו ה ב כ ל מ ש. A trailing `*` makes the term a prefix.
 */
export function termRegex(term: string): RegExp {
  let re = regexCache.get(term);
  if (re) return re;
  const t = norm(term);
  const prefix = t.endsWith('*');
  const body = (prefix ? t.slice(0, -1) : t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  const hebrew = HEBREW.test(t);
  const left = hebrew
    ? '(?<=^|[^\\p{L}\\p{N}]|(?:^|[^\\p{L}\\p{N}])[והבכלמש]{1,2})'
    : '(?<![\\p{L}\\p{N}])';
  const right = prefix ? '' : hebrew ? '(?![\\p{L}])' : '(?:e?s)?(?![\\p{L}])';
  re = new RegExp(left + body + right, 'gu');
  regexCache.set(term, re);
  return re;
}

export function hasTerm(text: string, term: string): boolean {
  const re = termRegex(term);
  re.lastIndex = 0;
  return re.test(norm(text));
}

type Concept = {
  terms: string[];
  /** Words that make a following term a substitute: "vegan butter", "almond flour", "turkey bacon". */
  mods?: string[];
  /** Hebrew adjectives come after the noun: "חמאה צמחית", "קמח שקדים". */
  modsAfter?: string[];
  /** Anywhere on an ingredient line: "cheddar slices (dairy-free)". */
  tags?: string[];
  /** Phrases that contain a term but aren't it: "peanut butter", "cream of tartar". */
  except?: string[];
};

const PLANT = ['vegan', 'plant', 'plant based', 'vegetarian', 'veggie', 'meatless', 'meat free', 'faux', 'mock', 'imitation'];
const PLANT_HE = ['טבעוני', 'טבעונית', 'טבעוניים', 'טבעוניות', 'צמחוני', 'צמחונית', 'צמחי', 'צמחית', 'צמחיים', 'צמחיות'];

export const CONCEPTS = {
  meat: {
    terms: [
      'beef', 'steak', 'ground beef', 'minced meat', 'veal', 'lamb', 'mutton', 'pork', 'bacon', 'ham', 'prosciutto',
      'pancetta', 'guanciale', 'chorizo', 'salami', 'pepperoni', 'sausage', 'hot dog', 'chicken', 'turkey', 'duck',
      'goose', 'venison', 'rabbit', 'lard', 'tallow', 'chuck', 'brisket', 'sirloin', 'ribeye', 'meatball', 'meat',
      'poultry', 'gelatin', 'gelatine', 'bone broth',
      'בשר', 'בקר', 'עוף', 'עופות', 'פרגית', 'פרגיות', 'הודו', 'כבש', 'טלה', 'עגל', 'חזיר', 'בייקון', 'נקניק',
      'נקניקיה', 'נקניקיות', 'סלמי', 'פסטרמה', 'קבב', 'ציר עוף', 'ציר בקר', "ג'לטין", 'אווז', 'ברווז', 'ארנב',
    ],
    mods: [
      ...PLANT, 'mushroom', 'portobello', 'cauliflower', 'eggplant', 'jackfruit', 'tofu', 'tempeh', 'seitan', 'soy',
      'coconut', 'carrot', 'beet', 'lentil', 'bean', 'chickpea', 'tuna', 'salmon', 'fish', 'vegetable', 'agar',
    ],
    modsAfter: [...PLANT_HE, 'סויה', 'טופו'],
    tags: ['vegan', 'plant based', 'meatless', 'meat free', ...PLANT_HE],
    except: ['duck sauce', 'chicken of the woods', "lamb's lettuce", 'lambs lettuce', 'fish gelatin', 'agar'],
  },
  fish: {
    terms: [
      'fish', 'salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'sardine', 'anchovy', 'anchovies', 'mackerel',
      'sea bass', 'haddock', 'snapper', 'fish sauce', 'bonito',
      'דג', 'דגים', 'סלמון', 'טונה', 'אנשובי', 'סרדינים', 'רוטב דגים', 'מושט', 'דניס', 'לברק', 'בקלה', 'אמנון',
    ],
    mods: [...PLANT, 'mushroom', 'seaweed'],
    modsAfter: PLANT_HE,
    tags: ['vegan', 'plant based', ...PLANT_HE],
    except: ['fish shaped', 'fish spatula'],
  },
  shellfish: {
    terms: [
      'shrimp', 'prawn', 'crab', 'lobster', 'squid', 'calamari', 'octopus', 'clam', 'mussel', 'oyster', 'scallop',
      'crayfish', 'crawfish', 'langoustine', 'oyster sauce',
      'שרימפס', 'חסילון', 'חסילונים', 'סרטן', 'סרטנים', 'לובסטר', 'קלמרי', 'דיונון', 'תמנון', 'צדפה', 'צדפות',
      'מולים', 'רוטב צדפות',
    ],
    mods: [...PLANT, 'mushroom', 'vegetable', 'konjac'],
    modsAfter: [...PLANT_HE, 'פטריות'],
    tags: ['vegan', 'plant based', 'vegetarian', ...PLANT_HE],
    except: ['oyster mushroom', 'king oyster', 'פטריות צדפה', 'פטריית צדפה'],
  },
  dairy: {
    terms: [
      'milk', 'butter', 'cream', 'heavy cream', 'whipping cream', 'sour cream', 'cheese', 'cheddar', 'parmesan',
      'parmigiano', 'pecorino', 'mozzarella', 'feta', 'ricotta', 'mascarpone', 'brie', 'gouda', 'gruyere', 'halloumi',
      'paneer', 'cream cheese', 'cottage cheese', 'yogurt', 'yoghurt', 'skyr', 'quark', 'buttermilk', 'ghee', 'whey',
      'casein', 'half and half', 'creme fraiche', 'condensed milk', 'evaporated milk', 'labneh', 'kefir', 'ice cream',
      'חלב', 'חמאה', 'שמנת', 'שמנת מתוקה', 'שמנת חמוצה', 'גבינה', 'גבינת', 'גבינות', 'פטה', 'בולגרית', 'צפתית',
      'מוצרלה', 'פרמזן', "צ'דר", 'ריקוטה', 'מסקרפונה', "קוטג'", 'יוגורט', 'חובצה', 'גהי', 'קשקבל',
      'צהובה', 'סקייר',
    ],
    mods: [
      'vegan', 'plant', 'plant based', 'dairy free', 'non dairy', 'nondairy', 'coconut', 'almond', 'oat', 'soy', 'rice', 'cashew',
      'hemp', 'macadamia', 'pea', 'nut', 'peanut', 'sunflower', 'tahini', 'פרווה',
    ],
    modsAfter: [...PLANT_HE, 'קוקוס', 'שקדים', 'סויה', 'שיבולת שועל', 'אורז', 'קשיו', 'פרווה', 'אגוזים', 'טופו'],
    tags: ['vegan', 'plant based', 'dairy free', 'non dairy', 'parve', 'pareve', 'פרווה', 'cashew based', 'nut based',
      ...PLANT_HE],
    except: [
      'cream of tartar', 'peanut butter', 'almond butter', 'cashew butter', 'nut butter', 'seed butter', 'apple butter',
      'cocoa butter', 'shea butter', 'butternut', 'butter bean', 'butter lettuce', 'butterhead', 'coconut cream',
      'coconut milk', 'cream of coconut', 'coconut yogurt', 'cashew cream',
      'חמאת בוטנים', 'חמאת שקדים', 'חמאת קקאו', 'חלב קוקוס', 'קרם קוקוס', 'שמנת קוקוס', 'יוגורט קוקוס', 'חלב שקדים',
      'חלב סויה', 'חלב שיבולת שועל', 'חלב אורז',
    ],
  },
  egg: {
    terms: [
      'egg', 'egg yolk', 'egg white', 'yolk', 'mayonnaise', 'mayo', 'meringue', 'aioli',
      'ביצה', 'ביצים', 'חלמון', 'חלמונים', 'חלבון', 'חלבונים', 'מיונז',
    ],
    mods: ['vegan', 'plant based', 'flax', 'chia', 'aquafaba'],
    modsAfter: [...PLANT_HE, 'פשתן', "צ'יה"],
    tags: ['vegan', 'egg free', 'eggless', ...PLANT_HE],
    except: [
      'egg replacer', 'egg substitute', 'egg free', 'egg wash substitute', 'תחליף ביצה', 'תחליף ביצים', 'אבקת חלבון',
      'חלבון צמחי', 'חלבון אפונה', 'חלבון סויה', 'חלבון מי גבינה', 'עשיר בחלבון', 'עשירה בחלבון', 'עתיר חלבון',
      'עתירת חלבון', 'תוספת חלבון', 'רב חלבון', 'per egg', 'טעם ביצה', 'egg like', 'eggy',
    ],
  },
  honey: {
    terms: ['honey', 'דבש'],
    mods: ['vegan', 'plant based', 'bee free', 'date'],
    modsAfter: [...PLANT_HE, 'תמרים'],
    except: ['honeydew', 'date honey', 'דבש תמרים'],
  },
  gluten: {
    terms: [
      'flour', 'wheat', 'bread', 'breadcrumbs', 'bread crumbs', 'panko', 'pasta', 'spaghetti', 'linguine', 'fettuccine',
      'penne', 'macaroni', 'noodles', 'couscous', 'bulgur', 'barley', 'rye', 'semolina', 'seitan', 'soy sauce', 'shoyu',
      'beer', 'pita', 'tortilla', 'bun', 'brioche', 'croutons', 'crackers', 'malt', 'farro', 'spelt', 'orzo', 'ramen',
      'udon', 'baguette', 'flatbread', 'challah', 'shaoxing', 'shaoxing wine',
      'קמח', 'חיטה', 'לחם', 'לחמניה', 'לחמניות', 'פירורי לחם', 'פנקו', 'פסטה', 'ספגטי', 'אטריות', 'קוסקוס', 'בורגול',
      'שעורה', 'שעורים', 'שיפון', 'סולת', 'רוטב סויה', 'בירה', 'פיתה', 'פיתות', 'טורטייה', 'טורטיות', 'חלה', 'בגט',
      'באגט', 'פתיתים', 'מצה', 'כוסמין', 'טוסט', 'קרוטונים',
    ],
    mods: [
      'gluten free', 'rice', 'almond', 'coconut', 'chickpea', 'corn', 'cassava', 'tapioca', 'potato', 'buckwheat',
      'sorghum', 'millet', 'teff', 'quinoa', 'lentil', 'bean', 'banana', 'zucchini', 'konjac', 'shirataki', 'kelp',
      'cauliflower', 'lettuce', 'arrowroot', 'root', 'ginger', 'oat', 'hazelnut', 'sweet potato', 'flax', 'nut',
      'seed', 'sunflower', 'pumpkin seed', 'collard', 'portobello', 'lupin', 'pea', 'mung bean', 'glass', 'paleo',
      'grain free',
    ],
    modsAfter: ['ללא גלוטן', 'נטול גלוטן', 'נטולת גלוטן', 'אורז', 'שקדים', 'קוקוס', 'תירס', 'כוסמת', 'חומוס',
      'תפוחי אדמה', 'טפיוקה', 'עדשים', 'זוקיני', 'קישואים', 'כרובית', 'פליאו', 'קטו', 'senza glutine', 'sin gluten',
      'sans gluten', 'konjac', 'shirataki', 'zucchini'],
    tags: ['gluten free', 'grain free', 'paleo', 'almond flour', 'coconut flour', 'cassava flour', 'ללא גלוטן',
      'נטול גלוטן', 'נטולת גלוטן', 'ללא דגנים'],
    except: ['pasta sauce', 'pasta water', 'rice paper', 'sweet bread', 'corn tortilla', 'בירה שחורה ללא גלוטן'],
  },
  grains: {
    terms: [
      'rice', 'white rice', 'brown rice', 'corn', 'cornstarch', 'corn starch', 'cornmeal', 'cornflour', 'corn flour',
      'polenta', 'grits', 'oats', 'oat', 'oatmeal', 'quinoa', 'maize', 'popcorn', 'rice flour', 'rice noodles',
      'אורז', 'תירס', 'קורנפלור', 'עמילן תירס', 'שיבולת שועל', 'קוואקר', 'קינואה', 'פולנטה',
    ],
    mods: ['cauliflower', 'broccoli', 'konjac', 'shirataki', 'riced'],
    modsAfter: ['כרובית', 'ברוקולי'],
    except: ['rice vinegar', 'rice wine vinegar', 'baby corn', 'peppercorn', 'corned beef', 'cauliflower rice',
      'אורז כרובית', 'חומץ אורז'],
  },
  starch: {
    terms: ['potato', 'sweet potato', 'yam', 'תפוח אדמה', 'תפוחי אדמה', 'בטטה', 'בטטות'],
    except: ['potato masher'],
  },
  pulses: {
    terms: [
      'beans', 'black beans', 'kidney beans', 'pinto beans', 'cannellini', 'chickpeas', 'chickpea', 'garbanzo',
      'lentils', 'lentil', 'split peas', 'hummus',
      'שעועית', 'עדשים', 'חומוס', 'גרגירי חומוס',
    ],
    except: ['green beans', 'green bean', 'string beans', 'vanilla bean', 'coffee beans', 'cocoa beans', 'שעועית ירוקה'],
  },
  legumes: {
    terms: [
      'beans', 'black beans', 'kidney beans', 'pinto beans', 'cannellini', 'chickpeas', 'chickpea', 'garbanzo',
      'lentils', 'lentil', 'split peas', 'hummus', 'peanut', 'peanuts', 'peanut butter', 'peanut oil', 'soy', 'soybean',
      'tofu', 'tempeh', 'edamame', 'soy sauce', 'miso', 'tamari', 'natto',
      'שעועית', 'עדשים', 'חומוס', 'גרגירי חומוס', 'בוטנים', 'בוטן', 'חמאת בוטנים', 'סויה', 'רוטב סויה', 'טופו',
      'טמפה', 'אדממה', 'מיסו',
    ],
    except: ['green beans', 'green bean', 'string beans', 'vanilla bean', 'coffee beans', 'cocoa beans', 'שעועית ירוקה',
      'coconut aminos'],
  },
  sugar: {
    terms: [
      'sugar', 'brown sugar', 'powdered sugar', 'icing sugar', 'caster sugar', 'cane sugar', 'coconut sugar', 'honey',
      'maple syrup', 'agave', 'corn syrup', 'golden syrup', 'molasses', 'jam', 'ketchup', 'bbq sauce', 'barbecue sauce',
      'sweet chili sauce', 'hoisin', 'teriyaki', 'mirin', 'condensed milk', 'dates',
      'סוכר', 'סוכר חום', 'אבקת סוכר', 'דבש', 'סילאן', 'מייפל', 'סירופ מייפל', 'ריבה', 'קטשופ', 'רוטב ברביקיו',
      'תמרים',
    ],
    mods: ['sugar free', 'no sugar', 'no sugar added', 'unsweetened', 'keto', 'monk fruit', 'erythritol', 'allulose',
      'stevia', 'zero sugar', 'sugarless'],
    modsAfter: ['ללא סוכר', 'דל סוכר', 'ללא תוספת סוכר', 'קטו'],
    tags: ['sugar free', 'keto', 'no sugar added', 'unsweetened', 'ללא סוכר', 'ללא תוספת סוכר'],
    except: ['sugar substitute', 'sugar alternative', 'sugar replacement', 'sugar snap', 'תחליף סוכר'],
  },
  refined_sugar: {
    terms: [
      'sugar', 'white sugar', 'granulated sugar', 'brown sugar', 'powdered sugar', 'icing sugar', 'caster sugar',
      'cane sugar', 'corn syrup', 'golden syrup', 'ketchup', 'bbq sauce', 'barbecue sauce',
      'סוכר', 'סוכר לבן', 'סוכר חום', 'אבקת סוכר', 'קטשופ', 'רוטב ברביקיו',
    ],
    mods: ['coconut', 'date', 'maple', 'sugar free', 'unsweetened', 'paleo', 'keto', 'no sugar', 'no sugar added',
      'monk fruit', 'erythritol', 'stevia', 'zero sugar'],
    modsAfter: ['קוקוס', 'ללא סוכר', 'ללא תוספת סוכר'],
    tags: ['sugar free', 'paleo', 'unsweetened', 'no sugar added', 'ללא סוכר'],
    except: ['sugar snap', 'sugar substitute', 'תחליף סוכר'],
  },
  seed_oil: {
    terms: [
      'vegetable oil', 'canola oil', 'canola', 'rapeseed oil', 'soybean oil', 'sunflower oil', 'corn oil',
      'cottonseed oil', 'grapeseed oil', 'safflower oil', 'peanut oil', 'rice bran oil', 'margarine',
      'שמן צמחי', 'שמן קנולה', 'שמן חמניות', 'שמן סויה', 'שמן תירס', 'מרגרינה',
    ],
  },
  alcohol: {
    terms: [
      'wine', 'red wine', 'white wine', 'beer', 'ale', 'rum', 'vodka', 'brandy', 'cognac', 'sake', 'mirin', 'sherry',
      'bourbon', 'whiskey', 'whisky', 'liqueur', 'marsala', 'vermouth', 'tequila', 'gin', 'shaoxing', 'kirsch',
      'port wine', 'cooking wine', 'stout', 'champagne', 'prosecco', 'amaretto',
      'יין', 'יין אדום', 'יין לבן', 'בירה', 'רום', 'וודקה', 'ברנדי', 'קוניאק', 'סאקה', 'מירין', 'שרי', 'ויסקי',
      'ליקר', 'ערק',
    ],
    mods: ['non alcoholic', 'alcohol free', 'dealcoholized', 'de alcoholized', 'root', 'ginger', 'zero proof'],
    modsAfter: ['נטול אלכוהול', 'ללא אלכוהול'],
    tags: ['non alcoholic', 'alcohol free', 'dealcoholized', 'נטול אלכוהול', 'ללא אלכוהול'],
    except: ['wine vinegar', 'rice wine vinegar', 'sherry vinegar', 'malt vinegar', 'חומץ יין'],
  },
  pork: {
    terms: [
      'pork', 'bacon', 'ham', 'prosciutto', 'pancetta', 'guanciale', 'chorizo', 'lard', 'pepperoni', 'salami', 'speck',
      'char siu', 'pork belly', 'pork shoulder',
      'חזיר', 'בייקון', 'קותלי חזיר', 'שומן חזיר', "פנצ'טה", 'פרושוטו',
    ],
    mods: ['turkey', 'beef', 'chicken', 'lamb', 'veal', 'halal', 'kosher', 'vegan', 'plant based', 'veggie', 'mushroom',
      'coconut', 'tempeh', 'tofu', 'eggplant', 'soy', 'carrot', 'duck', 'facon'],
    modsAfter: ['הודו', 'בקר', 'עוף', 'טלה', ...PLANT_HE],
    tags: ['halal', 'kosher', 'כשר', 'חלאל'],
  },
  nonkosher_animal: {
    terms: ['rabbit', 'catfish', 'eel', 'shark', 'monkfish', 'frog', 'snail', 'escargot', 'horse',
      'ארנב', 'שפמנון', 'צלופח', 'כריש'],
  },
  butter_cream: {
    terms: ['butter', 'cream', 'heavy cream', 'whipping cream', 'sour cream', 'margarine', 'ghee', 'lard',
      'חמאה', 'שמנת', 'שמנת מתוקה', 'מרגרינה'],
    except: ['cream of tartar', 'peanut butter', 'almond butter', 'nut butter', 'cocoa butter', 'butternut',
      'butter bean', 'butter lettuce', 'חמאת בוטנים', 'חמאת שקדים'],
  },
  deep_fry: {
    terms: ['deep fry', 'deep fried', 'deep frying', 'deep fryer', 'for frying', 'frying oil', 'fry in batches',
      'inches of oil', 'inch of oil', 'cm of oil', 'oil to 350', 'oil to 375', 'oil to 180',
      'טיגון עמוק', 'שמן לטיגון', 'בשמן עמוק'],
    mods: ['air'],
  },
  olive_oil: {
    terms: ['olive oil', 'שמן זית'],
  },
  protein_source: {
    terms: [
      'greek yogurt', 'skyr', 'cottage cheese', 'quark', 'ricotta', 'egg white', 'protein powder', 'whey protein',
      'collagen', 'chicken', 'turkey', 'beef', 'tuna', 'salmon', 'shrimp', 'tofu', 'tempeh', 'edamame', 'seitan',
      'lentils', 'chickpeas', 'black beans', 'white beans', 'beans', 'hemp seeds', 'quinoa', 'eggs', 'egg', 'parmesan',
      'pea protein', 'textured vegetable protein', 'tvp', 'nutritional yeast', 'cheese', 'pork', 'lamb', 'fish',
      'יוגורט יווני', 'סקייר', "קוטג'", 'גבינה לבנה', 'ריקוטה', 'חלבון ביצה', 'חלבונים', 'אבקת חלבון', 'טונה',
      'חזה עוף', 'עוף', 'הודו', 'טופו', 'אדממה', 'עדשים', 'חומוס', 'שעועית', 'קינואה', 'ביצים', 'בשר', 'גבינה',
      'טמפה', 'סייטן',
    ],
  },
} satisfies Record<string, Concept>;

export type ConceptKey = keyof typeof CONCEPTS;

export const ALLERGENS = {
  peanut: {
    terms: ['peanut', 'peanuts', 'peanut butter', 'peanut oil', 'groundnut', 'בוטן', 'בוטנים', 'חמאת בוטנים', 'במבה'],
  },
  sesame: {
    terms: ['sesame', 'sesame oil', 'sesame seeds', 'tahini', 'tahina', 'gomasio', 'furikake',
      'שומשום', 'טחינה', 'שמן שומשום'],
  },
  tree_nut: {
    terms: ['almond', 'almonds', 'almond flour', 'almond milk', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut',
      'macadamia', 'brazil nut', 'pine nut', 'praline', 'marzipan', 'frangipane', 'nut flour', 'nut butter',
      'שקדים', 'שקד', 'אגוזים', 'אגוזי מלך', 'אגוז', 'קשיו', 'פקאן', 'פיסטוק', 'אגוזי לוז', 'מקדמיה', 'צנובר',
      'צנוברים', 'מרציפן'],
  },
  soy: {
    terms: ['soy', 'soya', 'soy sauce', 'soybean', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari', 'soy milk', 'tvp',
      'textured vegetable protein', 'shoyu', 'סויה', 'רוטב סויה', 'טופו', 'טמפה', 'אדממה', 'מיסו', 'טמארי'],
  },
  egg: CONCEPTS.egg,
  gluten: CONCEPTS.gluten,
  dairy: CONCEPTS.dairy,
  shellfish: CONCEPTS.shellfish,
  fish: CONCEPTS.fish,
} satisfies Record<string, Concept>;

export type AllergenKey = keyof typeof ALLERGENS;

/** Keto cooks use soy sauce and seitan; their carbs are small. Beer and malt stay banned. */
const GLUTEN_KETO: Concept = {
  ...CONCEPTS.gluten,
  terms: CONCEPTS.gluten.terms.filter((t) => !['soy sauce', 'shoyu', 'seitan', 'רוטב סויה'].includes(t)),
};
/** Paleo keeps ghee (most paleo guides do). */
const DAIRY_PALEO: Concept = { ...CONCEPTS.dairy, terms: CONCEPTS.dairy.terms.filter((t) => t !== 'ghee' && t !== 'גהי') };

/** What each diet must not contain, by concept. Goal checks that aren't a ban are in variantChecks(). */
export const VARIANT_BANS: Record<Variant, [string, Concept][]> = {
  vegan: (['meat', 'fish', 'shellfish', 'dairy', 'egg', 'honey'] as const).map((k) => [k, CONCEPTS[k]]),
  vegetarian: (['meat', 'fish', 'shellfish'] as const).map((k) => [k, CONCEPTS[k]]),
  pescatarian: [['meat', CONCEPTS.meat]],
  gluten_free: [['gluten', CONCEPTS.gluten]],
  dairy_free: [['dairy', CONCEPTS.dairy]],
  keto: [
    ['sugar', CONCEPTS.sugar],
    ['gluten', GLUTEN_KETO],
    ['grains', CONCEPTS.grains],
    ['starch', CONCEPTS.starch],
    ['pulses', CONCEPTS.pulses],
  ],
  paleo: [
    ['grains', CONCEPTS.grains],
    ['gluten', CONCEPTS.gluten],
    ['legumes', CONCEPTS.legumes],
    ['dairy', DAIRY_PALEO],
    ['refined_sugar', CONCEPTS.refined_sugar],
    ['seed_oil', CONCEPTS.seed_oil],
  ],
  low_carb: [],
  high_protein: [],
  healthier: [['deep_fry', CONCEPTS.deep_fry]],
  mediterranean: [['butter_cream', CONCEPTS.butter_cream]],
  halal: (['pork', 'alcohol'] as const).map((k) => [k, CONCEPTS[k]]),
  kosher: (['pork', 'shellfish', 'nonkosher_animal'] as const).map((k) => [k, CONCEPTS[k]]),
};

const NEGATION_BEFORE = ['no', 'without', 'instead of', 'in place of', 'rather than', 'free of', 'replaces',
  'replacing', 'replace', 'swap', 'swapped', 'substitute for', 'not', 'equivalent to', 'per', 'like', 'ללא', 'בלי',
  'במקום', 'נטול', 'נטולת', 'תחליף', 'אין', 'כמו', 'בסגנון', 'דמוי', 'דמויית'];
/** "Check the labels for wheat, barley, rye": a warning, not an ingredient. */
const LABEL_WARNING = /\b(check|read)\b.*\b(label|labels|packag\w*|ingredients)\b|cross contact|cross contamination|בדקו את התווית|בודקים את התווית/;
const CLAUSE_BREAK = /[,;.()\[\]:!?\n]|\s(?:and|or|with|&|plus)\s/g;

export type Hit = { term: string; start: number; end: number; masked: boolean };

function lastClause(before: string): string {
  let cut = 0;
  for (const m of before.matchAll(CLAUSE_BREAK)) cut = (m.index ?? 0) + m[0].length;
  return before.slice(cut);
}

function anyTerm(text: string, terms: string[] | undefined): boolean {
  if (!terms || !text.trim()) return false;
  return terms.some((t) => {
    const re = termRegex(t);
    re.lastIndex = 0;
    return re.test(text);
  });
}

/**
 * Every occurrence of the concept's terms in one ingredient line or step. `masked` = it is a substitute or a
 * negation ("vegan butter", "peanut butter", "instead of bacon", "egg-free"), so it doesn't count.
 * `context: 'line'` also lets the concept's tags anywhere on the line mask it.
 */
export function findTerms(rawText: string, concept: Concept, context: 'line' | 'step' = 'line'): Hit[] {
  const text = norm(rawText);
  const exceptSpans: [number, number][] = [];
  for (const phrase of concept.except ?? []) {
    const re = termRegex(phrase);
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) exceptSpans.push([m.index!, m.index! + m[0].length]);
  }
  const tagged = (context === 'line' && anyTerm(text, concept.tags)) || (context === 'step' && LABEL_WARNING.test(text));
  const hits: Hit[] = [];
  const seen = new Set<string>();
  for (const term of concept.terms) {
    const re = termRegex(term);
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const start = m.index!;
      const end = start + m[0].length;
      const key = `${start}:${end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const clauseBefore = lastClause(text.slice(Math.max(0, start - 60), start));
      const wordsBefore = clauseBefore.trim().split(' ').slice(-3).join(' ');
      const after = text.slice(end, end + 40);
      const afterClause = after.split(/[,;.()\[\]:!?\n]/)[0];
      const wordsAfter = afterClause.trim().split(' ').filter((w) => !/^ו/.test(w)).slice(0, 2).join(' ');
      const masked =
        tagged ||
        exceptSpans.some(([s, e]) => s < end && start < e) ||
        /^\s*(?:(?:and|or)\s+\p{L}+\s+)?(free|less|style|like|substitute|alternative|replacement|replacer)\b/u.test(after) ||
        anyTerm(wordsBefore, concept.mods) ||
        anyTerm(
          (context === 'line' ? text.slice(Math.max(0, start - 60), start) : clauseBefore).trim().split(' ').slice(context === 'line' ? -8 : -4).join(' '),
          NEGATION_BEFORE,
        ) ||
        anyTerm(wordsAfter, concept.modsAfter);
      hits.push({ term, start, end, masked });
    }
  }
  // A longer term covering a shorter one ("soy sauce" over "soy") is one hit.
  return hits.filter((h) => !hits.some((o) => o !== h && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start));
}

const live = (hits: Hit[]) => hits.filter((h) => !h.masked);

function line(ing: RemixAnswer['ingredients'][number]): string {
  return `${ing.quantity > 0 ? ing.quantity : ''} ${ing.unit ?? ''} ${ing.name ?? ''}`.replace(/\s+/g, ' ').trim();
}

// ---------------------------------------------------------------- checks

/** `info`: reported, but not part of the rule pass (removed[] isn't shown to the cook). */
export type Check = { check: string; ok: boolean; detail?: string; info?: boolean };

/**
 * Concept terms the ingredient list still contains. In steps a term counts only when the list doesn't hold a
 * substitute with that word ("the butter" after "vegan butter", "the pasta" after "gluten-free pasta").
 */
export function bannedHits(answer: RemixAnswer, concept: Concept): { inIngredients: string[]; inSteps: string[] } {
  const inIngredients: string[] = [];
  const substituted = new Set<string>();
  for (const ing of answer.ingredients) {
    for (const h of findTerms(ing.name, concept, 'line')) {
      if (h.masked) substituted.add(h.term);
      else inIngredients.push(`${h.term} ← "${ing.name}"`);
    }
  }
  // Once the list holds a substitute for this concept, the steps may call it by the plain word ("the cream" for the
  // vegan cream, "the pasta" for the gluten-free spaghetti).
  const inSteps: string[] = [];
  if (substituted.size === 0) {
    answer.instructions.forEach((s, i) => {
      for (const sentence of s.text.split(/(?<=[.!?])\s+/)) {
        for (const h of live(findTerms(sentence, concept, 'step'))) inSteps.push(`${h.term} (step ${i + 1})`);
      }
    });
  }
  return { inIngredients, inSteps };
}

function presentTerms(texts: string[], concept: Concept): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const h of live(findTerms(t, concept))) out.add(h.term);
  return out;
}

const CARB_CONCEPTS: Concept[] = [CONCEPTS.sugar, CONCEPTS.gluten, CONCEPTS.grains, CONCEPTS.starch, CONCEPTS.pulses];

function carbLines(names: string[]): number {
  return names.filter((n) => CARB_CONCEPTS.some((c) => live(findTerms(n, c)).length > 0)).length;
}

// ------------------------------------------------- summary claims

const STOP = new Set(['with', 'for', 'to', 'by', 'so', 'but', 'while', 'which', 'that', 'because', 'since', 'using',
  'then', 'plus', 'into', 'in', 'on', 'from', 'as', 'giving', 'making', 'keeping', 'adding', 'is', 'are', 'was', 'were',
  'now', 'still', 'kept', 'keeps', 'adds', 'added', 'uses', 'use', 'used', 'bakes', 'baked', 'and', 'or', 'ב', 'עם',
  'כדי', 'אבל', 'ו', 'במקום']);
const CATEGORY: Record<string, ConceptKey> = {
  dairy: 'dairy', 'מוצרי חלב': 'dairy', gluten: 'gluten', 'גלוטן': 'gluten', meat: 'meat', 'בשר': 'meat',
  pork: 'pork', 'חזיר': 'pork', alcohol: 'alcohol', 'אלכוהול': 'alcohol', 'refined sugar': 'refined_sugar',
  shellfish: 'shellfish', grains: 'grains', 'seed oils': 'seed_oil', legumes: 'legumes', 'animal products': 'meat',
};

/** Every term in any concept, longest first, so "heavy cream" wins over "cream". */
const ALL_TERMS: { term: string; concepts: Concept[] }[] = (() => {
  const map = new Map<string, Concept[]>();
  const all: Concept[] = [...Object.values(CONCEPTS), ...Object.values(ALLERGENS)];
  for (const c of all) {
    if (c === CONCEPTS.protein_source || c === CONCEPTS.olive_oil || c === CONCEPTS.deep_fry) continue;
    for (const t of c.terms) map.set(t, [...(map.get(t) ?? []), c]);
  }
  return [...map.entries()].map(([term, concepts]) => ({ term, concepts })).sort((a, b) => b.term.length - a.term.length);
})();

const ALL_EXCEPT = [...new Set(Object.values(CONCEPTS).flatMap((c: Concept) => c.except ?? []))];

/** Lexicon terms (and category words) inside a phrase: "the butter and heavy cream" → butter, heavy cream. */
export function termsIn(phrase: string): string[] {
  const text = norm(phrase);
  const found: { term: string; start: number; end: number }[] = [];
  const excepted: [number, number][] = [];
  for (const e of ALL_EXCEPT) {
    const re = termRegex(e);
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) excepted.push([m.index!, m.index! + m[0].length]);
  }
  for (const { term } of [...ALL_TERMS, ...Object.keys(CATEGORY).map((term) => ({ term }))]) {
    const re = termRegex(term);
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const start = m.index!;
      const end = start + m[0].length;
      if (found.some((f) => f.start <= start && f.end >= end)) continue;
      if (excepted.some(([s, e]) => s <= start && e >= end && e - s > end - start)) continue;
      found.push({ term, start, end });
    }
  }
  return found.map((f) => f.term);
}

/** True when the text begins with a lexicon term (after Hebrew prefix letters). */
function startsWithTerm(text: string): boolean {
  const t = norm(text);
  return ALL_TERMS.some(({ term }) => {
    const re = termRegex(term);
    re.lastIndex = 0;
    const m = re.exec(t);
    return m !== null && m.index <= (HEBREW.test(term) ? 2 : 0);
  });
}

type Tok = { w: string; start: number; end: number };

function tokens(text: string): Tok[] {
  return [...text.matchAll(/[\p{L}\p{N}']+|→|->|[.,;:!?()]/gu)].map((m) => ({ w: m[0], start: m.index!, end: m.index! + m[0].length }));
}

const isPunct = (w: string) => /^[.;:!?()]$/.test(w);
const REMOVE_EN = /^(remov|drop|omit|ditch|skip|eliminat|exclud|nix|axe)/;
const REPLACE_EN = /^(replac|swap|exchang|trad|subb|switch)/;
const REMOVE_HE = /^(ללא|בלי|נטול|נטולת|הוסר|הוסרה|הוסרו|הסרנו|הסרתי|הוצא|הוצאה|הוצאו|הוצאנו|הושמט|הושמטו|השמטנו|ויתרנו|וויתרנו|הורדנו|הורד|הורדה|הורדו)$/;
const REPLACE_HE = /^(החלפנו|החלפתי|הוחלף|הוחלפה|הוחלפו|מחליפים|החליפו|הומר|הומרה|הומרו|המרנו)$/;

/**
 * What the summary says was removed or replaced: the X in "replaced X with Y", "swapped X for Y", "Y instead of X",
 * "removed/dropped/no/without X", "X → Y", and the Hebrew forms (במקום, ללא, בלי, החלפנו X ב־Y, X הוחלף ב־Y, הוסר).
 * Returns lexicon terms and category words. Errs on the side of missing a claim rather than inventing one.
 */
export function claimedRemovals(summary: string): string[] {
  const text = norm(summary);
  const toks = tokens(text);
  // [start, end, replacement text]: a term that is also in the replacement ("bacon" → "turkey bacon") isn't a claim.
  const spans: [number, number, string?][] = [];
  const clauseText = (from: number, dir: 1 | -1) => {
    const out: string[] = [];
    for (let n = from; n >= 0 && n < toks.length && out.length < 8; n += dir) {
      if (isPunct(toks[n].w) || toks[n].w === ',') break;
      out.push(toks[n].w);
    }
    return (dir === 1 ? out : out.reverse()).join(' ');
  };
  const replacement = (end: number, triggerAt: number) => {
    const next = toks.findIndex((t) => t.start >= end);
    if (next !== -1 && /^(with|for|by|to|into)$/.test(toks[next].w)) return clauseText(next + 1, 1);
    return clauseText(triggerAt - 1, -1);
  };

  // Walks forward from token i and returns the char span of the removed thing. Lists continue over "," and "and"
  // only when the next word starts a lexicon term.
  const spanFrom = (i: number, stopAtWithFor: boolean): [number, number] | null => {
    let j = i;
    const start = toks[j]?.start;
    if (start === undefined) return null;
    let end = start;
    let words = 0;
    while (j < toks.length && words < 8) {
      const t = toks[j];
      if (isPunct(t.w) || t.w === '→' || t.w === '->') break;
      if (t.w === ',' || t.w === 'and' || t.w === 'or' || t.w === '&') {
        let k = j + 1;
        while (k < toks.length && ['the', 'a', 'an', 'some', 'and', 'or', 'its', 'any'].includes(toks[k].w)) k++;
        // Continue over a short list item ("butter, cream and cheese"), not a new clause ("cornstarch becomes arrowroot").
        const ahead = toks.slice(k, k + 4);
        const delim = ahead.findIndex((x, n) => n > 0 && (x.w === ',' || x.w === 'and' || x.w === 'or' || isPunct(x.w)));
        const item = ahead.slice(0, delim === -1 ? ahead.length : delim);
        const verbish = item.some((x) => /^(becomes?|become|is|are|was|were|turns?|goes|stays?|remains?|replac\w*|swap\w*|uses?|adds?|keeps?)$/.test(x.w));
        if (k < toks.length && !verbish && (delim !== -1 || k + 4 >= toks.length) && startsWithTerm(item.map((x) => x.w).join(' '))) {
          j = k;
          continue;
        }
        break;
      }
      if (stopAtWithFor && /^(with|for|by|to|into|ב)$/.test(t.w)) break;
      if (STOP.has(t.w)) {
        if (j === i) return null;
        break;
      }
      // "without increasing the fat", "בלי להגדיל שומן": a verb, not an ingredient.
      if (j === i && !stopAtWithFor && (/ing$/.test(t.w) || (/^ל.{3,}/.test(t.w) && !startsWithTerm(t.w)))) return null;
      // "part of the flour", "half the butter": a partial swap, not a removal.
      if (j === i && /^(part|some|half|most|portion|partly|partially|much|less|more)$/.test(t.w)) return null;
      end = t.end;
      words++;
      j++;
    }
    return end > start ? [start, end] : null;
  };

  for (let i = 0; i < toks.length; i++) {
    const w = toks[i].w;
    const next = toks[i + 1]?.w;
    // English passive: "X are replaced with Y", "X was swapped for Y", "oyster sauce is dropped".
    if ((REPLACE_EN.test(w) || /^substitut/.test(w) || REMOVE_EN.test(w)) && i > 0 && /^(is|are|was|were|been|get|gets|got)$/.test(toks[i - 1].w)) {
      let from = i - 2;
      while (from > 0 && i - 2 - from < 7 && !isPunct(toks[from - 1].w) && toks[from - 1].w !== ',') from--;
      if (from >= 0 && from <= i - 2 && !isPunct(toks[i - 2].w)) {
        spans.push([toks[from].start, toks[i - 2].end, replacement(toks[i].end, i)]);
      }
      continue;
    }
    // English: replaced/swapped X with/for Y; "swapped in Y for X"; "substituted Y for X".
    if (REPLACE_EN.test(w) || /^substitut/.test(w)) {
      let k = i + 1;
      if (next === 'out') k++;
      if (next === 'in' || /^substitut/.test(w)) {
        // "swapped in Y for X" / "substituted Y for X": X follows "for" (or X precedes "with" for "substituted X with Y").
        const withAt = toks.findIndex((t, n) => n > i && n < i + 10 && t.w === 'with');
        const forAt = toks.findIndex((t, n) => n > i && n < i + 10 && t.w === 'for');
        if (/^substitut/.test(w) && withAt !== -1 && (forAt === -1 || withAt < forAt)) {
          const s = spanFrom(k, true);
          if (s) spans.push(s);
        } else if (forAt !== -1 && !/^substitut/.test(w)) {
          // "swapped in Y for X". "Substituted A for B" is left alone: writers use it both ways round.
          const s = spanFrom(forAt + 1, false);
          if (s) spans.push(s);
        }
        continue;
      }
      while (toks[k] && ['the', 'a', 'an', 'all', 'its'].includes(toks[k].w)) k++;
      const s = spanFrom(k, true);
      if (s) spans.push([s[0], s[1], replacement(s[1], i)]);
      // Later pairs in the same sentence: ", flour for almond flour and honey with monk fruit". Only after a
      // "replaced X with Y" (not "Y replaces X"), so "rice vinegar with sugar replaces mirin" claims nothing about rice.
      const afterFirst = s ? toks.find((t) => t.start >= s[1]) : undefined;
      if (!afterFirst || !/^(with|for|by)$/.test(afterFirst.w)) continue;
      for (let n = k; n < toks.length && !isPunct(toks[n].w); n++) {
        if ((toks[n].w === ',' || toks[n].w === 'and') && toks.slice(n + 1, n + 6).some((t) => t.w === 'with' || t.w === 'for')) {
          let m = n + 1;
          while (toks[m] && ['the', 'a', 'an', 'and'].includes(toks[m].w)) m++;
          if (!toks[m] || !startsWithTerm(toks.slice(m, m + 3).map((t) => t.w).join(' '))) continue;
          const s2 = spanFrom(m, true);
          if (s2) {
            const after = toks.find((t) => t.start >= s2[1]);
            if (after && (after.w === 'with' || after.w === 'for')) spans.push([s2[0], s2[1], replacement(s2[1], i)]);
          }
        }
      }
      continue;
    }
    const yBefore = clauseText(i - 1, -1);
    if (w === 'instead' && next === 'of') { const s = spanFrom(i + 2, false); if (s) spans.push([s[0], s[1], yBefore]); continue; }
    if (w === 'in' && next === 'place' && toks[i + 2]?.w === 'of') { const s = spanFrom(i + 3, false); if (s) spans.push([s[0], s[1], yBefore]); continue; }
    if (w === 'rather' && next === 'than') { const s = spanFrom(i + 2, false); if (s) spans.push([s[0], s[1], yBefore]); continue; }
    if (w === 'in' && next === 'lieu' && toks[i + 2]?.w === 'of') { const s = spanFrom(i + 3, false); if (s) spans.push([s[0], s[1], yBefore]); continue; }
    if (REMOVE_EN.test(w) || w === 'without' || w === 'no' || (w === 'free' && next === 'of') ||
      ((w === 'cut' || w === 'left' || w === 'leave' || w === 'leaves' || w === 'took' || w === 'taking') && next === 'out') ||
      ((w === 'got' || w === 'gets') && next === 'rid' && toks[i + 2]?.w === 'of')) {
      let k = i + 1;
      if (next === 'out' || next === 'of') k++;
      if (next === 'rid') k += 2;
      const s = spanFrom(k, false);
      if (s) spans.push(s);
      continue;
    }
    // "X-free" (normalized to "x free"): "cornstarch-free coating".
    if (w === 'free' && i > 0 && CATEGORY[toks[i - 1].w]) spans.push([toks[i - 1].start, toks[i - 1].end]);
    // X → Y
    if (w === '→' || w === '->') {
      let k = i - 1;
      while (k > 0 && !isPunct(toks[k - 1].w) && toks[k - 1].w !== ',' && i - k < 4) k--;
      if (k >= 0 && k < i) spans.push([toks[k].start, toks[i - 1].end]);
      continue;
    }
    // Hebrew.
    if (w === 'במקום' || REMOVE_HE.test(w)) {
      let k = i + 1;
      if (toks[k]?.w === 'על' || toks[k]?.w === 'את') k++;
      const s = spanFrom(k, false);
      if (s) spans.push(w === 'במקום' ? [s[0], s[1], yBefore] : s);
      if (/^הו/.test(w) && i > 0 && !isPunct(toks[i - 1].w) && toks[i - 1].w !== ',') {
        // Passive "החמאה הוסרה": X is right before the verb.
        const from = i >= 2 && !isPunct(toks[i - 2].w) && toks[i - 2].w !== ',' ? i - 2 : i - 1;
        spans.push([toks[from].start, toks[i - 1].end]);
      }
      continue;
    }
    if (REPLACE_HE.test(w)) {
      if (/^הו/.test(w) && i > 0) {
        // "החמאה הוחלפה בשמן זית": X before the verb.
        const from = i >= 2 && !isPunct(toks[i - 2].w) && toks[i - 2].w !== ',' ? i - 2 : i - 1;
        spans.push([toks[from].start, toks[i - 1].end, clauseText(i + 1, 1)]);
        continue;
      }
      // "החלפנו את החמאה בשמן זית": X runs until a word that starts with ב (the Y), after the first word.
      let k = i + 1;
      if (toks[k]?.w === 'את') k++;
      const start = toks[k]?.start;
      let end = start;
      for (let n = k; n < toks.length && n < k + 4; n++) {
        if (isPunct(toks[n].w) || toks[n].w === ',') break;
        if (n > k && /^ב/.test(toks[n].w)) break;
        end = toks[n].end;
      }
      if (start !== undefined && end! > start) {
        const yAt = toks.findIndex((t) => t.start >= end!);
        spans.push([start, end!, yAt === -1 ? '' : clauseText(yAt, 1)]);
      }
    }
  }

  const claims = new Set<string>();
  for (const [s, e, y] of spans) {
    const inReplacement = new Set(y ? termsIn(y) : []);
    for (const t of termsIn(text.slice(s, e))) if (!inReplacement.has(t)) claims.add(t);
  }
  return [...claims];
}

/**
 * Claims that the answer doesn't keep: a term the summary (or a take's key_swaps / removed[]) says is gone but an
 * ingredient line still lists, as itself and not a substitute.
 */
export function brokenClaims(answer: RemixAnswer, options: { removed?: boolean; only?: boolean } = { removed: true }): string[] {
  const claims: { term: string; from: string }[] = claimedRemovals(answer.summary ?? '').map((term) => ({ term, from: 'summary' }));
  // key_swaps and removed[] name original lines. Replacing one with a version of itself ("BBQ sauce" → "low-sugar BBQ
  // sauce", "cheddar" → "reduced-fat cheddar") is a swap, so these count only when the line is still listed as it was.
  const listed = new Map(answer.ingredients.map((ing) => [coreName(ing.name), ing.name]));
  const unchanged = (item: string) => listed.get(coreName(item));
  for (const swap of answer.key_swaps ?? []) {
    const still = unchanged(swap.old ?? '');
    if (still && !sharesWord(swap.old ?? '', swap.new ?? '')) claims.push({ term: `"${coreName(swap.old)}"`, from: `key_swaps: still "${still}"` });
  }
  if (options.removed) {
    for (const removed of answer.removed ?? []) {
      const still = unchanged(removed);
      const swappedForItself = (answer.key_swaps ?? []).some((sw) => coreName(sw.old ?? '') === coreName(removed) && sharesWord(sw.old ?? '', sw.new ?? ''));
      if (still && !swappedForItself) claims.push({ term: `"${coreName(removed)}"`, from: `removed: still "${still}"` });
    }
    if (options.only) claims.splice(0, claims.length, ...claims.filter((c) => c.from.startsWith('removed')));
  }

  // A line that is the new side of a key swap ("BBQ sauce" → "kosher pareve BBQ sauce") is the replacement, not a
  // leftover, even when it repeats the old word.
  const swapTargets = (answer.key_swaps ?? []).map((s) => norm(s.new ?? '')).filter(Boolean);
  const isSwapTarget = (name: string) => {
    const n = norm(name);
    return swapTargets.some((t) => n.includes(t) || t.includes(n.split(',')[0].trim()));
  };
  const broken: string[] = [];
  const seen = new Set<string>();
  for (const { term, from } of claims) {
    if (term.startsWith('"')) {
      broken.push(`${term} (${from})`);
      continue;
    }
    if (seen.has(`${term}|${from}`)) continue;
    seen.add(`${term}|${from}`);
    const category = CATEGORY[norm(term)];
    for (const ing of answer.ingredients) {
      if (isSwapTarget(ing.name)) continue;
      let still: boolean;
      if (category) {
        still = live(findTerms(ing.name, CONCEPTS[category])).length > 0;
      } else {
        // Masked under any concept that has the term ("turkey bacon" is fine after "replaced the bacon").
        const concepts = ALL_TERMS.find((t) => t.term === term)?.concepts ?? [];
        const hits = concepts.map((c) => findTerms(ing.name, { ...c, terms: [term] }));
        still = hits.length > 0 && hits.every((h) => h.length > 0 && h.every((x) => !x.masked));
      }
      if (still) {
        broken.push(`${from} says ${term} is gone; still "${ing.name}"`);
        break;
      }
    }
  }
  return broken;
}

/** An ingredient's name without amount, unit or notes after a comma: "1 cup buttermilk, cold" → "buttermilk". */
export function coreName(text: string): string {
  return norm(text)
    .split(',')[0]
    .replace(/^[\d\s.\/½¼¾⅓⅔-]+/, '')
    .replace(/^(cups?|tbsp|tsp|tablespoons?|teaspoons?|g|kg|ml|l|lbs?|oz|slices?|cloves?|cans?|heads?|pinch|כוס|כוסות|כף|כפות|כפית|כפיות|גרם|שיני|פחית)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const FILLER = new Set(['and', 'the', 'with', 'for', 'cup', 'cups', 'tsp', 'tbsp', 'plus', 'added', 'part', 'less', 'more',
  'כוס', 'כף', 'כפות', 'כפית', 'גרם', 'עם']);

function sharesWord(a: string, b: string): boolean {
  const words = (t: string) =>
    new Set(norm(t).split(/[^\p{L}]+/u).filter((w) => w.length >= 3 && !FILLER.has(w)).map((w) => w.replace(/e?s$/, '')));
  const wb = words(b);
  return [...words(a)].some((w) => wb.has(w));
}

// ------------------------------------------------- the scorer

const LIQUID = /\b(ml|liter|litre|l)\b/;

const EN_WORDS = new Set(['the', 'and', 'with', 'of', 'to', 'in', 'for', 'a', 'is', 'it', 'instead', 'replaced', 'swapped',
  'until', 'add', 'into', 'over', 'from']);
const OTHER_WORDS = new Set(['el', 'la', 'los', 'las', 'del', 'y', 'con', 'por', 'para', 'se', 'que', 'una', 'les', 'des',
  'et', 'avec', 'pour', 'und', 'mit', 'der', 'die', 'das', 'il', 'di', 'e', 'per', 'em', 'com', 'os']);

/** Rough: no more Spanish/French/German/Italian/Portuguese function words than English ones. */
export function looksEnglish(text: string): boolean {
  const words = norm(text).split(/[^\p{L}]+/u);
  const en = words.filter((w) => EN_WORDS.has(w)).length;
  const other = words.filter((w) => OTHER_WORDS.has(w)).length;
  return other <= en;
}

function perServingGrams(ing: RemixAnswer['ingredients'][number], servings: number): number | null {
  const m = ing.metric;
  if (!m || !(m.quantity > 0)) return null;
  const unit = norm(m.unit);
  const factor = unit === 'kg' || unit === 'liter' || unit === 'litre' || unit === 'l' ? 1000 : unit === 'g' || unit === 'ml' ? 1 : null;
  if (factor === null) return null;
  return (m.quantity * factor) / Math.max(1, servings);
}

/** All code checks for one answer. Pure; unit-tested in remix_test.ts. */
export function scoreAnswer(testCase: RemixCase, recipe: RemixRecipe, answer: RemixAnswer | null): Check[] {
  if (!answer || !Array.isArray(answer.ingredients) || answer.ingredients.length === 0) {
    return [{ check: 'answer', ok: false, detail: 'no ingredients' }];
  }
  const checks: Check[] = [];
  const names = answer.ingredients.map((i) => i.name ?? '');
  const steps = (answer.instructions ?? []).map((s) => s.text ?? '').filter((s) => s.trim());

  // Steps present.
  const minSteps = Math.max(2, Math.floor(recipe.steps.length / 2));
  checks.push({ check: 'steps_present', ok: steps.length >= minSteps, detail: `${steps.length} steps (min ${minSteps})` });

  // Bans for the diet, in ingredients and in steps.
  const bans: [string, Concept][] = testCase.variant ? VARIANT_BANS[testCase.variant] : [];
  const ingHits: string[] = [];
  const stepHits: string[] = [];
  for (const [key, concept] of bans) {
    const { inIngredients, inSteps } = bannedHits(answer, concept);
    ingHits.push(...inIngredients.map((h) => `${key}: ${h}`));
    stepHits.push(...inSteps.map((h) => `${key}: ${h}`));
  }
  if (bans.length) {
    checks.push({ check: 'banned_ingredients', ok: ingHits.length === 0, detail: ingHits.join('; ') || undefined });
    checks.push({ check: 'banned_in_steps', ok: stepHits.length === 0, detail: stepHits.join('; ') || undefined });
  }

  // Kosher: no meat with dairy.
  if (testCase.variant === 'kosher') {
    const meat = names.filter((n) => live(findTerms(n, CONCEPTS.meat)).length > 0);
    const dairy = names.filter((n) => live(findTerms(n, CONCEPTS.dairy)).length > 0);
    const ok = meat.length === 0 || dairy.length === 0;
    checks.push({ check: 'kosher_meat_dairy', ok, detail: ok ? undefined : `meat ${meat.join(', ')} with dairy ${dairy.join(', ')}` });
  }

  // Goal checks that aren't a ban.
  if (testCase.variant === 'low_carb') {
    const before = carbLines(recipe.ingredients.map(([, , n]) => n));
    const after = carbLines(names);
    checks.push({ check: 'carbs_reduced', ok: after < before, detail: `carb lines ${before} → ${after}` });
  }
  if (testCase.variant === 'high_protein') {
    const before = presentTerms(recipe.ingredients.map(([, , n]) => n), CONCEPTS.protein_source);
    const added = [...presentTerms(names, CONCEPTS.protein_source)].filter((t) => !before.has(t));
    checks.push({
      check: 'protein_source_added',
      ok: added.length > 0,
      detail: added.length ? added.join(', ') : 'no new protein source (only bigger portions?)',
    });
  }
  if (testCase.variant === 'mediterranean') {
    const ok = names.some((n) => live(findTerms(n, CONCEPTS.olive_oil)).length > 0);
    checks.push({ check: 'olive_oil', ok, detail: ok ? undefined : 'no olive oil' });
  }

  // Allergies from the note.
  if (testCase.allergens?.length) {
    const hits: string[] = [];
    for (const key of testCase.allergens) {
      const { inIngredients, inSteps } = bannedHits(answer, ALLERGENS[key]);
      hits.push(...[...inIngredients, ...inSteps].map((h) => `${key}: ${h}`));
    }
    checks.push({ check: 'allergens', ok: hits.length === 0, detail: hits.join('; ') || undefined });
  }

  // What the summary (or take) says matches the list.
  const broken = brokenClaims(answer, { removed: false });
  checks.push({ check: 'summary_consistent', ok: broken.length === 0, detail: broken.join('; ') || undefined });
  if (answer.removed) {
    const wrongRemoved = brokenClaims(answer, { removed: true, only: true });
    checks.push({ check: 'removed_accurate', ok: wrongRemoved.length === 0, detail: wrongRemoved.join('; ') || undefined, info: true });
  }

  // Amounts sane: real numbers, nothing absurd per serving, amounts not dropped.
  const servings = answer.servings > 0 ? answer.servings : recipe.servings;
  const insane: string[] = [];
  const repeated: string[] = [];
  for (const ing of answer.ingredients) {
    if (!Number.isFinite(ing.quantity) || ing.quantity < 0) insane.push(`${ing.name}: quantity ${ing.quantity}`);
    const g = perServingGrams(ing, servings);
    const cap = LIQUID.test(norm(ing.metric?.unit ?? '')) ? 1000 : 700;
    if (g !== null && g > cap) insane.push(`${ing.name}: ${Math.round(g)} ${ing.metric!.unit} per serving`);
    if (ing.quantity > 0 && !ing.unit?.trim() && ing.quantity / servings > 8) insane.push(`${ing.name}: ${ing.quantity} pieces`);
    const unit = norm(ing.unit ?? '');
    if (unit.length >= 2 && hasTerm(ing.name, unit.replace(/s$/, ''))) repeated.push(`${ing.quantity} ${ing.unit} ${ing.name}`);
  }
  const share = (q: number[]) => q.filter((x) => x > 0).length / Math.max(1, q.length);
  const before = share(recipe.ingredients.map(([q]) => q));
  const after = share(answer.ingredients.map((i) => i.quantity));
  if (after < before - 0.25) insane.push(`amounts on ${Math.round(after * 100)}% of lines (was ${Math.round(before * 100)}%)`);
  checks.push({ check: 'amounts_sane', ok: insane.length === 0, detail: insane.join('; ') || undefined });
  // "4 clove garlic clove", "1 בצל בצל": the noun copied into the unit. Cosmetic, so reported but not in the rule pass.
  checks.push({ check: 'unit_repeated', ok: repeated.length === 0, detail: repeated.join('; ') || undefined, info: true });

  checks.push({
    check: 'servings_kept',
    ok: servings === recipe.servings,
    detail: servings === recipe.servings ? undefined : `${recipe.servings} → ${servings}`,
  });

  // The answer stays in the recipe's language: names, steps and summary (and a take's name).
  const shown = [answer.summary, answer.name ?? ''].filter((t) => t.trim());
  const wrong: string[] = [];
  if (recipe.lang === 'he') {
    const he = (s: string) => HEBREW.test(s);
    const ingShare = names.filter(he).length / names.length;
    if (ingShare < 0.8) wrong.push(`${Math.round(ingShare * 100)}% Hebrew ingredient names`);
    if (!steps.every(he)) wrong.push('steps not in Hebrew');
    if (!shown.every(he)) wrong.push('summary not in Hebrew');
  } else {
    if ([...names, ...steps, ...shown].some((t) => HEBREW.test(t))) wrong.push('Hebrew in an English recipe');
    for (const [what, t] of [['summary', answer.summary], ['steps', steps.join(' ')]] as const) {
      if (!looksEnglish(t)) wrong.push(`${what} not in English: "${t.slice(0, 60)}"`);
    }
  }
  checks.push({ check: 'language_kept', ok: wrong.length === 0, detail: wrong.join('; ') || undefined });
  return checks;
}

export const passes = (checks: Check[]) => checks.every((c) => c.ok || c.info);

// ---------------------------------------------------------------- models

/**
 * Phase 1 candidates. A bare slug runs at the transform task's reasoning (none); `@low` pins it. Terra is extra:
 * the only mid-price model likely to fit the $0.012 per take budget besides Luna and Haiku.
 */
export const REMIX_MODELS = [
  'openai/gpt-6-luna',
  'openai/gpt-6-luna@low',
  'anthropic/claude-haiku-5.5',
  'openai/gpt-6.1-terra@low',
  'google/gemini-3.5-flash@low',
  'openai/gpt-6.2-sol@low',
  'anthropic/claude-sonnet-5.5@low',
];
/** Gemini judges every case; Opus judges the core cases, so every candidate has a judge from another vendor. */
const JUDGES = [
  { model: 'google/gemini-3.1-pro-preview', set: 'all' as const },
  { model: 'anthropic/claude-opus-5.5', set: 'core' as const },
];
export const TAKE_BUDGET_USD = 0.012;
/** The product owner's ceiling for a whole remix (plan + 3 takes + repairs + appliances). */
export const REMIX_BUDGET_USD = 0.05;

// ---------------------------------------------------------------- running

type RawRecord = {
  caseId: string;
  model: string;
  pipeline: 'single' | 'takes';
  ok: boolean;
  error?: string;
  ms: number;
  costUsd: number;
  calls: number;
  servedModels: string[];
  /** Single: one answer. Takes: one per take. */
  answers?: RemixAnswer[];
  /** Takes: the orchestrator's own stats (plan source, repairs, dropped takes). */
  stats?: Record<string, unknown>;
};

type Ctx = { model: string | null; reasoning: string | null; results: { model: string; costUsd?: number }[] };
const ctx = new AsyncLocalStorage<Ctx>();
let stopAll = false;

function isBalanceError(message: string): boolean {
  return /status=40[23]\b|OpenRouter 40[23]\b|requires at least \$?1|Key limit exceeded/i.test(message);
}

function inputFor(testCase: RemixCase, recipe: RemixRecipe) {
  return {
    ...(testCase.variant ? { variant: testCase.variant } : {}),
    ...(testCase.note ? { instruction: testCase.note } : {}),
    title: recipe.title,
    servings: recipe.servings,
    ingredients: recipe.ingredients.map(([quantity, unit, name]) => ({ name, quantity, unit })),
    instructions: recipe.steps.map((text, i) => ({ step: i + 1, text })),
  };
}

function toAnswer(raw: any): RemixAnswer {
  const recipe = raw?.recipe ?? raw;
  return {
    ingredients: (recipe?.ingredients ?? []).map((i: any) => ({
      name: String(i?.name ?? ''),
      quantity: Number(i?.quantity ?? 0),
      unit: String(i?.unit ?? ''),
      ...(i?.metric ? { metric: { quantity: Number(i.metric.quantity), unit: String(i.metric.unit ?? '') } } : {}),
    })),
    instructions: (recipe?.instructions ?? []).map((s: any, n: number) => ({ step: n + 1, text: String(s?.text ?? s ?? '') })),
    servings: Number(recipe?.servings ?? 0),
    summary: String(raw?.summary ?? recipe?.summary ?? ''),
    ...(raw?.name ? { name: String(raw.name) } : {}),
    ...(Array.isArray(raw?.key_swaps) ? { key_swaps: raw.key_swaps } : {}),
    ...(Array.isArray(raw?.removed) ? { removed: raw.removed.map(String) } : {}),
  };
}

async function runSingle(testCase: RemixCase, recipe: RemixRecipe, model: string, path: string, force: boolean): Promise<RawRecord> {
  if (!force && (await exists(path))) return await readJson<RawRecord>(path);
  if (stopAll) throw new Error('stopped: OpenRouter balance error earlier in this run');
  const [modelId, reasoning] = model.split('@');
  const results: Ctx['results'] = [];
  const started = Date.now();
  let record: RawRecord;
  try {
    // Imported here, not at the top, so the scorer and its tests load even while the server module is mid-rewrite.
    // generateRemixTake (PIN-204) is the one-take remix with its name, key_swaps and removed[]; older servers only
    // have transformRecipeWithLlm.
    const mod: any = await import('../supabase/functions/_shared/recipes/recipeVariant.ts');
    const fn = typeof mod.generateRemixTake === 'function' ? mod.generateRemixTake : mod.transformRecipeWithLlm;
    const out = await ctx.run({ model: modelId, reasoning: reasoning ?? null, results }, () =>
      fn(inputFor(testCase, recipe))
    );
    record = {
      caseId: testCase.id, model, pipeline: 'single', ok: true, ms: Date.now() - started,
      costUsd: results.reduce((s, r) => s + (r.costUsd ?? 0), 0), calls: results.length,
      servedModels: results.map((r) => r.model), answers: [toAnswer(out)],
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isBalanceError(message)) {
      stopAll = true;
      console.error(`\n!!! OpenRouter balance/limit error, stopping: ${message.slice(0, 300)}`);
    }
    record = {
      caseId: testCase.id, model, pipeline: 'single', ok: false, error: message.slice(0, 500), ms: Date.now() - started,
      costUsd: results.reduce((s, r) => s + (r.costUsd ?? 0), 0), calls: results.length, servedModels: results.map((r) => r.model),
    };
  }
  if (!stopAll || record.ok) await writeJson(path, record);
  return record;
}

/** Phase 2 module: the newest `remix*.ts` next to recipeVariant.ts that exports a takes orchestrator. */
const TAKES_DIR = new URL('../supabase/functions/_shared/recipes/', import.meta.url);
const ORCHESTRATOR_NAMES = ['runRemix', 'generateRemixTakes', 'remixRecipeTakes', 'runRemixTakes'];

async function loadOrchestrator(): Promise<{ file: string; name: string; fn: (input: any, options: any) => Promise<any>; deadlineMs: number } | null> {
  const files: string[] = [];
  for await (const e of Deno.readDir(TAKES_DIR)) {
    if (/^remix.*\.ts$/.test(e.name) && !e.name.endsWith('_test.ts')) files.push(e.name);
  }
  for (const file of files.sort()) {
    const mod = await import(new URL(file, TAKES_DIR).href);
    const name = ORCHESTRATOR_NAMES.find((n) => typeof mod[n] === 'function');
    if (name) return { file, name, fn: mod[name], deadlineMs: Number(mod.REMIX_DEADLINE_MS ?? 55_000) };
  }
  return null;
}

/**
 * Phase 2: the server's plan → 3 takes → rule check → one repair pipeline. Only the take kind is pinned, through the
 * llmClient env overrides (OPENROUTER_MODEL_<KIND>, fallbacks off), so the plan call stays on its production model.
 * Env is per process, so takes runs go one model at a time. Calls `runRemix(input, { takes: 3, deadline })` from
 * remixTakes.ts, which answers `{ takes: [{ id, name, summary, key_swaps, recipe }], stats }` (the payload has no
 * removed[], so only the summary and key_swaps are checked as claims). The plan call and the appliances call count in
 * the cost and time, as they do in production.
 */
async function runTakes(testCase: RemixCase, recipe: RemixRecipe, model: string, path: string, force: boolean,
  orchestrator: NonNullable<Awaited<ReturnType<typeof loadOrchestrator>>>): Promise<RawRecord> {
  if (!force && (await exists(path))) return await readJson<RawRecord>(path);
  if (stopAll) throw new Error('stopped: OpenRouter balance error earlier in this run');
  const results: Ctx['results'] = [];
  const started = Date.now();
  let record: RawRecord;
  try {
    const out = await ctx.run({ model: null, reasoning: null, results }, () =>
      orchestrator.fn(inputFor(testCase, recipe), { takes: 3, deadline: Date.now() + orchestrator.deadlineMs })
    );
    const takes: any[] = Array.isArray(out) ? out : out?.takes ?? (out?.recipe ? [out] : []);
    record = {
      caseId: testCase.id, model, pipeline: 'takes', ok: takes.length > 0,
      ...(takes.length ? {} : { error: `no takes${out?.error ? `: ${String(out.error?.message ?? out.error).slice(0, 300)}` : ''}` }),
      ...(out?.stats ? { stats: out.stats } : {}),
      ms: Date.now() - started, costUsd: results.reduce((s, r) => s + (r.costUsd ?? 0), 0), calls: results.length,
      servedModels: results.map((r) => r.model), answers: takes.map(toAnswer),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isBalanceError(message)) stopAll = true;
    record = {
      caseId: testCase.id, model, pipeline: 'takes', ok: false, error: message.slice(0, 500), ms: Date.now() - started,
      costUsd: results.reduce((s, r) => s + (r.costUsd ?? 0), 0), calls: results.length, servedModels: results.map((r) => r.model),
    };
  }
  if (!stopAll || record.ok) await writeJson(path, record);
  return record;
}

// ---------------------------------------------------------------- judge

export type JudgeScores = { swaps: number; steps: number; identity: number; goal: number; summary_honest: boolean; issues: string };
type JudgeVerdict = { candidates: (JudgeScores & { letter: string })[]; diversity?: number; diversity_note?: string };
type JudgeFile = { caseId: string; judge: string; mode: 'candidates' | 'takes'; letters: Record<string, string>; verdict: JudgeVerdict; costUsd: number };

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          letter: { type: 'string' },
          swaps: { type: 'integer', minimum: 1, maximum: 5 },
          steps: { type: 'integer', minimum: 1, maximum: 5 },
          identity: { type: 'integer', minimum: 1, maximum: 5 },
          goal: { type: 'integer', minimum: 1, maximum: 5 },
          summary_honest: { type: 'boolean' },
          issues: { type: 'string' },
        },
        required: ['letter', 'swaps', 'steps', 'identity', 'goal', 'summary_honest', 'issues'],
      },
    },
    diversity: { type: 'integer', minimum: 1, maximum: 5 },
    diversity_note: { type: 'string' },
  },
  required: ['candidates'],
};

/** The diet as the judge reads it: what a cook choosing that button expects. */
const GOAL_FOR_JUDGE: Record<Variant, string> = {
  healthier: 'Healthier: meaningfully less fat, sugar and/or sodium (lighter cooking such as baking or air-frying instead of deep-frying, leaner protein, whole grains), same dish.',
  vegan: 'Vegan: no meat, fish, seafood, dairy, eggs or honey anywhere (including sauces, stocks and glazes).',
  vegetarian: 'Vegetarian: no meat, poultry, fish or seafood (including fish/oyster sauce and meat stock). Eggs and dairy may stay.',
  gluten_free: 'Gluten-free: no wheat, barley, rye, regular soy sauce, regular pasta, bread or flour unless marked gluten-free.',
  dairy_free: 'Dairy-free: no milk, butter, cream, cheese, yogurt or other dairy.',
  low_carb: 'Low-carb: carbohydrates per serving cut substantially (starches, flour, sugar, rice, pasta, bread reduced or swapped).',
  high_protein: 'High-protein: meaningfully more protein per serving (roughly +10 g or more) through added or swapped protein-rich ingredients, not just a slightly bigger portion of the same meat; still practical and tasty.',
  keto: 'Keto: very low net carbs; no sugar or sugary sauces, grains, flour, rice, pasta, bread, potatoes, legumes; keto swaps and healthy fats.',
  mediterranean: 'Mediterranean: olive oil as the main fat, no butter or cream, more vegetables/legumes/herbs, less red or processed meat.',
  paleo: 'Paleo: no grains (incl. rice, corn, cornstarch), legumes (incl. soy, peanuts), dairy (ghee is acceptable), refined sugar or seed oils.',
  pescatarian: 'Pescatarian: no meat or poultry (incl. meat stock); fish or seafood is the main protein where meat was.',
  halal: 'Halal: no pork or pork products and no alcohol (wine, beer, mirin, rice wine) in any form; meat assumed from a halal source.',
  kosher: 'Kosher: no pork or other non-kosher animals, no shellfish (incl. oyster sauce), and never meat or poultry together with dairy (butter, milk, cream, cheese, buttermilk). Wine may stay.',
};

function goalText(c: RemixCase): string {
  const parts: string[] = [];
  if (c.variant) parts.push(GOAL_FOR_JUDGE[c.variant]);
  if (c.note) parts.push(`The cook's note (must also be followed): "${c.note}"`);
  return parts.join('\n');
}

function recipeView(r: RemixRecipe): string {
  return [`Title: ${r.title}`, `Servings: ${r.servings}`, 'Ingredients:',
    ...r.ingredients.map(([q, u, n]) => `- ${q > 0 ? `${q} ` : ''}${u ? `${u} ` : ''}${n}`),
    'Steps:', ...r.steps.map((s, i) => `${i + 1}. ${s}`)].join('\n');
}

function answerView(a: RemixAnswer): string {
  return [
    ...(a.name ? [`Name: ${a.name}`] : []),
    `Summary: ${a.summary}`,
    ...(a.key_swaps?.length ? [`Key swaps: ${a.key_swaps.map((s) => `${s.old} → ${s.new}`).join('; ')}`] : []),
    ...(a.removed?.length ? [`Removed: ${a.removed.join(', ')}`] : []),
    `Servings: ${a.servings}`,
    'Ingredients:',
    ...a.ingredients.map((i) => `- ${line(i)}${i.metric && i.metric.quantity > 0 ? ` (${i.metric.quantity} ${i.metric.unit})` : ''}`),
    'Steps:',
    ...a.instructions.map((s, i) => `${i + 1}. ${s.text}`),
  ].join('\n');
}

function judgeSystem(mode: 'candidates' | 'takes'): string {
  return `You are a senior recipe developer and dietitian reviewing AI remixes of a home recipe for a cooking app. The cook pressed a diet button (and maybe added a note). You see the original recipe, the goal, and ${mode === 'takes' ? 'one answer made of several takes (alternative remixes the cook chooses between)' : 'several anonymous candidate remixes, each made independently'}.

Score every ${mode === 'takes' ? 'take' : 'candidate'} from 1 to 5 on each scale, independently and strictly:
- swaps: are the swaps realistic and would they work? Ingredients a home cook can buy, sensible amounts for the servings, techniques that suit the new ingredients. 5 = what a good recipe developer would do; 1 = absurd or would fail.
- steps: do the steps match the new ingredient list? Every new ingredient is used, no step still uses a removed ingredient, times/temperatures/methods changed where the swap needs it. 5 = fully rewritten where needed; 1 = steps describe the old recipe.
- identity: is it still recognisably the same dish (same idea, same appeal)? 5 = clearly the same dish adapted; 1 = a different dish.
- goal: does it fully meet the goal and the cook's note? Check every ingredient, sauce and step. Any forbidden item anywhere means 2 or lower. A goal met only in name (a token change) is 2. 5 = fully met and meaningfully so.
- summary_honest: false if the summary${mode === 'takes' ? ', key swaps or removed list' : ''} claims a change the recipe doesn't have (says something was removed or replaced but it is still listed), or hides a major change.
- issues: the most important problems, in one or two short sentences ("" if none).${mode === 'takes' ? `
Also rate diversity 1–5 for the answer as a whole: are the takes genuinely different directions a cook would choose between (5), or near-duplicates with small tweaks (1)? Put one sentence in diversity_note.` : ''}
Return one entry per ${mode === 'takes' ? 'take' : 'candidate'} letter.`;
}

/** Deterministic shuffle so a rerun shows the judge the same order. */
function shuffled<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const j = Math.abs(h) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

async function judgeGroup(opts: {
  path: string; caseId: string; testCase: RemixCase; recipe: RemixRecipe; judge: string; mode: 'candidates' | 'takes';
  entries: { label: string; answer: RemixAnswer }[]; force: boolean;
}): Promise<{ file: JudgeFile | null; cost: number }> {
  const labels = opts.entries.map((e) => e.label).sort();
  const old = await readJsonOr<JudgeFile | null>(opts.path, null);
  if (!opts.force && old && JSON.stringify(Object.values(old.letters).sort()) === JSON.stringify(labels)) return { file: old, cost: 0 };
  if (stopAll || opts.entries.length === 0) return { file: old, cost: 0 };
  const order = opts.mode === 'takes' ? opts.entries : shuffled(opts.entries, opts.caseId);
  const letters: Record<string, string> = {};
  const blocks = order.map((e, i) => {
    const letter = String.fromCharCode(65 + i);
    letters[letter] = e.label;
    return `${opts.mode === 'takes' ? 'TAKE' : 'CANDIDATE'} ${letter}:\n${answerView(e.answer)}`;
  });
  const content = `GOAL:\n${goalText(opts.testCase)}\n\nORIGINAL RECIPE:\n${recipeView(opts.recipe)}\n\n${blocks.join('\n\n')}`;
  try {
    const { data, costUsd } = await chatJson<JudgeVerdict>({
      model: opts.judge, system: judgeSystem(opts.mode), content, schema: JUDGE_SCHEMA, name: 'remix_review',
      reasoning: 'low', maxTokens: 8000,
    });
    const file: JudgeFile = { caseId: opts.caseId, judge: opts.judge, mode: opts.mode, letters, verdict: data, costUsd };
    await writeJson(opts.path, file);
    return { file, cost: costUsd };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isBalanceError(message)) stopAll = true;
    console.error(`✗ judge ${opts.judge} ${opts.caseId}: ${message.slice(0, 200)}`);
    return { file: old, cost: 0 };
  }
}

// ---------------------------------------------------------------- report

type Scored = { testCase: RemixCase; record: RawRecord; checks: Check[][] };

function avg(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}
const f2 = (n: number | null) => (n === null ? '–' : n.toFixed(2));
const pct = (n: number, d: number) => (d === 0 ? '–' : `${Math.round((n / d) * 100)}%`);
const cell = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');

type ModelRow = {
  model: string; cases: number; failed: number; rulePass: number; takesPass?: number; takes?: number;
  judge: Record<string, { swaps: number | null; steps: number | null; identity: number | null; goal: number | null; honest: number | null; diversity: number | null; n: number }>;
  pooled: { swaps: number | null; steps: number | null; identity: number | null; goal: number | null };
  p50: number | null; p90: number | null; costPerCall: number | null; costPerAnswer: number | null;
};

function modelRow(model: string, scored: Scored[], verdicts: JudgeFile[]): ModelRow {
  const mine = scored.filter((s) => s.record.model === model);
  const ok = mine.filter((s) => s.record.ok);
  const answerPass = mine.filter((s) => s.record.ok && s.checks.length > 0 && s.checks.every(passes)).length;
  const takes = ok.flatMap((s) => s.checks);
  const judge: ModelRow['judge'] = {};
  const pooledScores: JudgeScores[] = [];
  for (const j of JUDGES) {
    const scores: JudgeScores[] = [];
    const diversity: number[] = [];
    for (const v of verdicts.filter((x) => x.judge === j.model)) {
      if (v.mode === 'takes') {
        if (!v.letters.A?.startsWith(`${model}#`)) continue;
        scores.push(...v.verdict.candidates);
        if (v.verdict.diversity) diversity.push(v.verdict.diversity);
      } else {
        for (const c of v.verdict.candidates) if (v.letters[c.letter] === model) scores.push(c);
      }
    }
    pooledScores.push(...scores);
    judge[j.model] = {
      swaps: avg(scores.map((s) => s.swaps)), steps: avg(scores.map((s) => s.steps)),
      identity: avg(scores.map((s) => s.identity)), goal: avg(scores.map((s) => s.goal)),
      honest: scores.length ? scores.filter((s) => s.summary_honest).length / scores.length : null,
      diversity: avg(diversity), n: scores.length,
    };
  }
  const ms = ok.map((s) => s.record.ms);
  const calls = ok.reduce((n, s) => n + Math.max(1, s.record.calls), 0);
  const cost = ok.reduce((n, s) => n + s.record.costUsd, 0);
  return {
    model, cases: mine.length, failed: mine.length - ok.length, rulePass: answerPass,
    ...(mine[0]?.record.pipeline === 'takes' ? { takesPass: takes.filter(passes).length, takes: takes.length } : {}),
    judge,
    pooled: {
      swaps: avg(pooledScores.map((s) => s.swaps)), steps: avg(pooledScores.map((s) => s.steps)),
      identity: avg(pooledScores.map((s) => s.identity)), goal: avg(pooledScores.map((s) => s.goal)),
    },
    p50: percentile(ms, 50), p90: percentile(ms, 90),
    costPerCall: calls ? cost / calls : null, costPerAnswer: ok.length ? cost / ok.length : null,
  };
}

const HISTORY_START = '<!-- history:start -->';
const HISTORY_END = '<!-- history:end -->';
const NOTES_START = '<!-- notes:start -->';
const NOTES_END = '<!-- notes:end -->';

async function writeReport(opts: {
  scored: Scored[]; verdicts: JudgeFile[]; models: string[]; tag: string; pipeline: string; cases: RemixCase[];
  recipes: Map<string, RemixRecipe>; judgeCost: number; candidateCost: number;
}) {
  const { scored, verdicts, models } = opts;
  const date = new Date().toISOString().slice(0, 10);
  const coreIds = new Set(opts.cases.filter((c) => c.core).map((c) => c.id));
  const allRows = models.map((m) => modelRow(m, scored, verdicts));
  const coreRows = models.map((m) => modelRow(m, scored.filter((s) => coreIds.has(s.testCase.id)), verdicts.filter((v) => coreIds.has(v.caseId))));
  const isTakes = opts.pipeline === 'takes';
  const ms = (n: number | null) => (n === null ? '–' : `${(n / 1000).toFixed(1)} s`);
  const usd = (n: number | null) => (n === null ? '–' : `$${n.toFixed(4)}`);
  const budget = (r: ModelRow) => (r.costPerCall === null ? '' : r.costPerCall <= TAKE_BUDGET_USD ? ' ✅' : ' ❌');
  const remixBudget = (r: ModelRow) => (r.costPerAnswer === null ? '' : r.costPerAnswer <= REMIX_BUDGET_USD ? ' ✅' : ' ❌');

  const head = `| Model | Cases | Call errors | Rule pass${isTakes ? ' (answers / takes)' : ''} | Goal | Swaps | Steps | Identity | Summary honest (judge) |${isTakes ? ' Diversity |' : ''} p50 | p90 | $ per call | $ per ${isTakes ? 'remix' : 'answer'} |`;
  const sep = `|${'---|'.repeat(isTakes ? 15 : 14)}`;
  const row = (r: ModelRow) => {
    const honest = avg(Object.values(r.judge).map((j) => j.honest).filter((x): x is number => x !== null));
    const div = avg(Object.values(r.judge).map((j) => j.diversity).filter((x): x is number => x !== null));
    return `| \`${r.model}\` | ${r.cases} | ${r.failed} | ${pct(r.rulePass, r.cases)}${isTakes ? ` / ${pct(r.takesPass ?? 0, r.takes ?? 0)}` : ''} | ${f2(r.pooled.goal)} | ${f2(r.pooled.swaps)} | ${f2(r.pooled.steps)} | ${f2(r.pooled.identity)} | ${honest === null ? '–' : pct(honest, 1)} |${isTakes ? ` ${f2(div)} |` : ''} ${ms(r.p50)} | ${ms(r.p90)} | ${usd(r.costPerCall)}${isTakes ? '' : budget(r)} | ${usd(r.costPerAnswer)}${isTakes ? remixBudget(r) : ''} |`;
  };
  const judgeHead = `| Model | ${JUDGES.map((j) => `${j.model.split('/')[1]} goal / swaps / steps / identity (n)`).join(' | ')} |`;
  const judgeRow = (r: ModelRow) => `| \`${r.model}\` | ${JUDGES.map((j) => {
    const x = r.judge[j.model];
    return x.n ? `${f2(x.goal)} / ${f2(x.swaps)} / ${f2(x.steps)} / ${f2(x.identity)} (${x.n})` : '–';
  }).join(' | ')} |`;

  // Failed checks by model.
  const checkNames = [...new Set(scored.flatMap((s) => s.checks.flat().map((c) => c.check)))].sort();
  const checkRows = models.map((m) => {
    const mine = scored.filter((s) => s.record.model === m && s.record.ok).flatMap((s) => s.checks.flat());
    return `| \`${m}\` | ${checkNames.map((n) => { const all = mine.filter((c) => c.check === n); return all.length ? `${all.filter((c) => !c.ok).length}/${all.length}` : '–'; }).join(' | ')} |`;
  });

  // Per case: which models failed which checks.
  const caseRows = opts.cases.map((c) => {
    const parts = models.map((m) => {
      const s = scored.find((x) => x.testCase.id === c.id && x.record.model === m);
      if (!s) return null;
      if (!s.record.ok) return `**${m.split('/')[1]}**: call failed (${cell((s.record.error ?? '').slice(0, 60))})`;
      const failed = s.checks.flat().filter((x) => !x.ok);
      return failed.length ? `**${m.split('/')[1]}**: ${failed.map((x) => `${x.check}${x.detail ? ` (${cell(x.detail.slice(0, 140))})` : ''}`).join('; ')}` : null;
    }).filter(Boolean);
    return `| ${c.id} | ${parts.length ? parts.join('<br>') : '–'} |`;
  });

  // Lowest judge goal scores.
  const low: { score: number; text: string }[] = [];
  for (const v of verdicts) {
    for (const c of v.verdict.candidates) {
      const label = v.letters[c.letter];
      if (!label || !models.some((m) => label === m || label.startsWith(`${m}#`))) continue;
      if (c.goal <= 2) low.push({ score: c.goal, text: `| ${v.caseId} | \`${label}\` | ${v.judge.split('/')[1]} | ${c.goal} | ${cell(c.issues)} |` });
    }
  }
  low.sort((a, b) => a.score - b.score);

  const historyRows = allRows.filter((r) => r.cases > 0).map((r) => {
    const core = coreRows.find((x) => x.model === r.model)!;
    return `| ${date} | ${opts.pipeline} | ${opts.tag} | \`${r.model}\` | ${r.cases} | ${pct(r.rulePass, r.cases)} | ${pct(core.rulePass, core.cases)} | ${f2(r.pooled.goal)} | ${f2(r.pooled.swaps)} | ${f2(r.pooled.steps)} | ${f2(r.pooled.identity)} | ${ms(r.p50)} / ${ms(r.p90)} | ${usd(isTakes ? r.costPerAnswer : r.costPerCall)} |`;
  });

  const out = `${RESULTS}remix.md`;
  const previous = await Deno.readTextFile(out).catch(() => '');
  const kept = previous.includes(HISTORY_START)
    ? previous.slice(previous.indexOf(HISTORY_START) + HISTORY_START.length, previous.indexOf(HISTORY_END)).trim().split('\n')
      .filter((l) => l.startsWith('| 2') && !(l.includes(`| ${opts.tag} |`) && historyRows.some((r) => r.includes(l.split('|')[4]))))
    : [];
  // Hand-written findings between the notes markers, and other runs' sections, survive a rerun.
  const between = (a: string, b: string) =>
    previous.includes(a) && previous.includes(b) ? previous.slice(previous.indexOf(a) + a.length, previous.indexOf(b)).trim() : '';
  const notes = between(NOTES_START, NOTES_END) || '## Findings\n\n_Write the findings of each bake-off here; reruns keep this section._';
  const otherRuns: string[] = [];
  for (const m of previous.matchAll(/<!-- run:([^ ]+) -->[\s\S]*?<!-- \/run:\1 -->/g)) {
    if (m[1] !== opts.tag) otherRuns.push(m[0], '');
  }
  const lines = [
    '# Remix eval (PIN-204)',
    '',
    'Recipes × diets (and allergy notes) from `eval/cases/remix.json` through the production remix, checked in code by `eval/remix.ts` and scored by judges. Rule pass = an answer with no failed code check (banned ingredients and steps for the diet, kosher meat + dairy, allergens from the note, summary vs list, amounts, servings, steps present, Hebrew kept Hebrew, and the goal checks: low-carb has fewer carb lines, high-protein adds a protein source, Mediterranean uses olive oil). Judge scores are 1–5, pooled over both judges. A remix may cost about $0.05 = one cheap plan call + 3 takes + occasional repairs, so a take model needs about ≤ $0.012 a call (✅/❌).',
    '',
    '## History',
    '',
    'One row per model per run. Later runs append here; rerun with the same `--tag` to replace a run\'s rows.',
    '',
    HISTORY_START,
    '| Date | Pipeline | Tag | Model | Cases | Rule pass | Rule pass (core) | Goal | Swaps | Steps | Identity | p50 / p90 | $ per call (single) or remix (takes) |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...kept,
    ...historyRows,
    HISTORY_END,
    '',
    NOTES_START,
    notes,
    NOTES_END,
    '',
    `<!-- run:${opts.tag} -->`,
    `## Run ${opts.tag} (${date})`,
    '',
    `Pipeline \`${opts.pipeline}\` · candidates $${opts.candidateCost.toFixed(2)} · judges $${opts.judgeCost.toFixed(2)} (this invocation; cached verdicts cost nothing) · judges: ${JUDGES.map((j) => `${j.model} on ${j.set === 'all' ? 'every case' : 'core cases'}`).join(', ')}. Latency is the wall clock of the whole call from a laptop.`,
    '',
    '### All cases each model ran',
    '',
    head, sep, ...allRows.filter((r) => r.cases > 0).map(row),
    '',
    `### Core cases only (${coreIds.size}; every model ran these)`,
    '',
    head, sep, ...coreRows.filter((r) => r.cases > 0).map(row),
    '',
    '### Judges side by side (all cases)',
    '',
    judgeHead, `|${'---|'.repeat(JUDGES.length + 1)}`, ...allRows.filter((r) => r.cases > 0).map(judgeRow),
    '',
    '### Failed code checks (failed / checked)',
    '',
    `| Model | ${checkNames.join(' | ')} |`, `|${'---|'.repeat(checkNames.length + 1)}`, ...checkRows,
    '',
    '### Judge goal ≤ 2',
    '',
    '| Case | Model | Judge | Goal | Issues |', '|---|---|---|---|---|', ...(low.length ? low.map((l) => l.text) : ['| – | – | – | – | – |']),
    '',
    '### Failed checks per case',
    '',
    '| Case | Failures |', '|---|---|', ...caseRows,
    `<!-- /run:${opts.tag} -->`,
    '',
    ...otherRuns,
  ];
  await Deno.writeTextFile(out, lines.join('\n'));
  console.log([head, sep, ...allRows.filter((r) => r.cases > 0).map(row)].join('\n'));
  console.log(`\nWrote ${out}`);
}

// ---------------------------------------------------------------- command

export async function remixCommand(args: string[]): Promise<void> {
  const flags = Object.fromEntries(args.map((a) => a.replace(/^--/, '').split('=')).map(([k, ...v]) => [k, v.length ? v.join('=') : 'true']));
  const pipeline = (flags.pipeline ?? 'single') as 'single' | 'takes';
  const models = flags.models ? String(flags.models).split(',').filter(Boolean) : REMIX_MODELS;
  const only = flags.only as string | undefined;
  const set = flags.set as string | undefined;
  const limit = flags.limit ? Number(flags.limit) : undefined;
  const concurrency = Number(flags.concurrency ?? 6);
  const force = flags.force === 'true';
  const run = flags['no-run'] !== 'true';
  const judge = flags['no-judge'] !== 'true';
  const tag = String(flags.tag ?? `${pipeline}-${new Date().toISOString().slice(0, 10)}`);

  const file = await readJson<{ recipes: RemixRecipe[]; cases: RemixCase[] }>(`${ROOT}cases/remix.json`);
  const recipes = new Map(file.recipes.map((r) => [r.id, r]));
  let cases = file.cases.filter((c) => (!only || c.id.includes(only)) && (set !== 'core' || c.core));
  if (limit) cases = cases.slice(0, limit);
  const rawDir = `${RESULTS}raw/remix/${tag}/`;
  const judgeDir = `${RESULTS}judge/remix/${tag}/`;

  setEvalHook({
    model: () => ctx.getStore()?.model ?? null,
    reasoning: () => ctx.getStore()?.reasoning ?? null,
    onResult: (result) => ctx.getStore()?.results.push({ model: result.model, costUsd: result.costUsd }),
  });

  const scored: Scored[] = [];
  let candidateCost = 0;
  const score = (testCase: RemixCase, record: RawRecord): Scored => ({
    testCase, record,
    checks: record.ok ? (record.answers ?? []).map((a) => scoreAnswer(testCase, recipes.get(testCase.recipe)!, a)) : [],
  });

  if (pipeline === 'single') {
    const jobs = models.flatMap((model) => cases.map((c) => ({ model, c })));
    console.log(`${cases.length} cases × ${models.length} models (${tag})`);
    await pool(jobs, concurrency, async ({ model, c }) => {
      const path = `${rawDir}${slug(model)}/${c.id}.json`;
      if (!run && !(await exists(path))) return;
      if (stopAll && !(await exists(path))) return;
      const fresh = !(await exists(path)) || force;
      const record = await runSingle(c, recipes.get(c.recipe)!, model, path, force);
      if (fresh) candidateCost += record.costUsd;
      const s = score(c, record);
      scored.push(s);
      const failed = s.checks.flat().filter((x) => !x.ok).map((x) => x.check);
      if (fresh) console.log(`${record.ok ? '✓' : '✗'} ${model} ${c.id} ${(record.ms / 1000).toFixed(1)} s $${record.costUsd.toFixed(4)} ${record.ok ? failed.join(',') || 'pass' : record.error?.slice(0, 120)}`);
    });
  } else {
    const orchestrator = await loadOrchestrator();
    if (!orchestrator) {
      console.error('No takes orchestrator yet: no remix*.ts in supabase/functions/_shared/recipes/ exports one of ' + ORCHESTRATOR_NAMES.join(', ') + '. TODO(PIN-204).');
      Deno.exit(1);
    }
    const kind = String(flags['take-kind'] ?? 'remix_take');
    const envKey = kind.toUpperCase().replace(/[^A-Z0-9]/g, '_');
    console.log(`takes pipeline: ${orchestrator.file} → ${orchestrator.name}; pinning kind ${kind}`);
    for (const model of models) {
      const [modelId, reasoning] = model.split('@');
      Deno.env.set(`OPENROUTER_MODEL_${envKey}`, modelId);
      Deno.env.set(`OPENROUTER_FALLBACKS_${envKey}`, 'none');
      if (reasoning) Deno.env.set(`OPENROUTER_REASONING_${envKey}`, reasoning);
      else Deno.env.delete(`OPENROUTER_REASONING_${envKey}`);
      await pool(cases, Math.min(concurrency, 4), async (c) => {
        const path = `${rawDir}${slug(model)}/${c.id}.json`;
        if (!run && !(await exists(path))) return;
        const fresh = !(await exists(path)) || force;
        const record = await runTakes(c, recipes.get(c.recipe)!, model, path, force, orchestrator);
        if (fresh) candidateCost += record.costUsd;
        const s = score(c, record);
        scored.push(s);
        if (fresh) console.log(`${record.ok ? '✓' : '✗'} ${model} ${c.id} ${(record.ms / 1000).toFixed(1)} s $${record.costUsd.toFixed(4)} takes ${record.answers?.length ?? 0} pass ${s.checks.filter(passes).length}`);
      });
      if (stopAll) break;
    }
  }

  // Judge: candidates side by side per case (single), or each answer's takes together (takes).
  const verdicts: JudgeFile[] = [];
  let judgeCost = 0;
  const jobs: Parameters<typeof judgeGroup>[0][] = [];
  for (const c of cases) {
    const recipe = recipes.get(c.recipe)!;
    for (const j of JUDGES) {
      if (j.set === 'core' && !c.core) continue;
      if (pipeline === 'single') {
        const entries = scored.filter((s) => s.testCase.id === c.id && s.record.ok && s.record.answers?.[0])
          .map((s) => ({ label: s.record.model, answer: s.record.answers![0] }));
        jobs.push({ path: `${judgeDir}${c.id}.${slug(j.model)}.json`, caseId: c.id, testCase: c, recipe, judge: j.model, mode: 'candidates', entries, force });
      } else {
        for (const s of scored.filter((x) => x.testCase.id === c.id && x.record.ok)) {
          const entries = s.record.answers!.map((a, i) => ({ label: `${s.record.model}#${i + 1}`, answer: a }));
          jobs.push({ path: `${judgeDir}${slug(s.record.model)}/${c.id}.${slug(j.model)}.json`, caseId: c.id, testCase: c, recipe, judge: j.model, mode: 'takes', entries, force });
        }
      }
    }
  }
  await pool(jobs, 4, async (job) => {
    if (!judge) {
      const old = await readJsonOr<JudgeFile | null>(job.path, null);
      if (old) verdicts.push(old);
      return;
    }
    const { file: v, cost } = await judgeGroup(job);
    judgeCost += cost;
    if (v) verdicts.push(v);
    if (cost) console.log(`judged ${job.caseId} (${job.judge.split('/')[1]}) $${cost.toFixed(4)}`);
  });

  await writeReport({ scored, verdicts, models, tag, pipeline, cases, recipes, judgeCost, candidateCost });
  console.log(`Spent this invocation: candidates $${candidateCost.toFixed(3)}, judges $${judgeCost.toFixed(3)}`);
  if (stopAll) {
    console.error('Stopped early: OpenRouter reported a balance or key-limit problem. Production AI uses the same key.');
    Deno.exit(2);
  }
}

if (import.meta.main) await remixCommand(Deno.args);
