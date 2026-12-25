import { describe, expect, it } from 'vitest';

import ar from '../i18n/locales/ar';
import en from '../i18n/locales/en';
import es from '../i18n/locales/es';
import he from '../i18n/locales/he';
import ru from '../i18n/locales/ru';

import {
  ALLERGEN_KEYS,
  DISLIKE_SUGGESTION_KEYS,
  MAX_AVOID_INSTRUCTION_CHARS,
  allergenFor,
  allergyInstruction,
  cleanAvoidItems,
  dislikeSuggestionFor,
  findAvoidMatches,
  fitInstruction,
  makeWithoutInstruction,
  withoutNegatedPhrases,
  type AllergenKey,
  type AvoidList,
} from './avoidList';

const NOTHING: AvoidList = { allergies: [], otherAllergies: [], dislikes: [] };

function allergensIn(name: string): AllergenKey[] {
  const matches = findAvoidMatches([name], { ...NOTHING, allergies: [...ALLERGEN_KEYS] });
  return matches.allergies.map((hit) => hit.allergen!).sort();
}

function dislikesIn(name: string, dislikes: string[]): string[] {
  return findAvoidMatches([name], { ...NOTHING, dislikes }).dislikes.map((hit) => hit.item);
}

describe('findAvoidMatches: allergens', () => {
  it.each<[string, AllergenKey[]]>([
    ['unsalted butter', ['milk']],
    ['Heavy cream', ['milk']],
    ['grated Parmesan', ['milk']],
    ['2 large eggs', ['eggs']],
    ['mayonnaise', ['eggs']],
    ['salmon fillets', ['fish']],
    ['anchovies', ['fish']],
    ['Worcestershire sauce', ['fish']],
    ['raw shrimp, peeled', ['shellfish']],
    ['oyster sauce', ['shellfish']],
    ['chopped walnuts', ['tree_nuts']],
    ['almond milk', ['tree_nuts']],
    ['basil pesto', ['tree_nuts']],
    ['creamy peanut butter', ['peanuts']],
    ['all-purpose flour', ['gluten']],
    ['spaghetti', ['gluten']],
    ['rolled oats', ['gluten']],
    ['soy sauce', ['gluten', 'soy']],
    ['firm tofu', ['soy']],
    ['toasted sesame oil', ['sesame']],
    ['tahini', ['sesame']],
    ['egg noodles', ['eggs', 'gluten']],
    ['almond butter', ['tree_nuts']],
  ])('%s', (name, expected) => {
    expect(allergensIn(name)).toEqual([...expected].sort());
  });

  it.each([
    'coconut milk',
    'eggplant',
    'butternut squash',
    'ground nutmeg',
    'cocoa butter',
    'cream of tartar',
    'rice flour',
    'gluten-free flour',
    'corn tortillas',
    'rice noodles',
    'water chestnuts',
    'oyster mushrooms',
    'פטריות אויסטר',
    'vegan butter',
    'dairy-free cheese',
    'olive oil',
    'ginger beer',
    'creamy salsa verde',
    'coconut',
    'celery',
  ])('%s has none of the allergens', (name) => {
    expect(allergensIn(name)).toEqual([]);
  });

  it('only reports allergens on the cook’s list', () => {
    const matches = findAvoidMatches(['butter', 'peanuts'], { ...NOTHING, allergies: ['peanuts'] });
    expect(matches.allergies).toEqual([{ item: 'peanuts', allergen: 'peanuts', ingredients: ['peanuts'] }]);
    expect(matches.byIngredient).toEqual([null, 'allergy']);
  });

  it('lists every ingredient behind one allergen', () => {
    const matches = findAvoidMatches(['butter', 'salt', 'whole milk'], { ...NOTHING, allergies: ['milk'] });
    expect(matches.allergies[0].ingredients).toEqual(['butter', 'whole milk']);
  });
});

describe('meat', () => {
  const noMeat = { ...NOTHING, allergies: ['meat'] as AllergenKey[] };
  const flagged = (name: string) => findAvoidMatches([name], noMeat).allergies.length > 0;

  it.each([
    'steak', 'Beef strips', 'beef brisket, trimmed', 'chicken thighs', 'low sodium chicken broth', 'bacon', 'lard or tallow',
    'lamb shoulder', 'duck breast', 'turkey bacon', 'chicken marinated in soy sauce', 'bone broth', 'gelatin',
    'בשר טחון', 'חזה עוף', 'פרגיות עוף', 'סטייק אנטריקוט', 'שייטל, פרוס דק', 'נקניקיות', 'הודו טחון', 'חזיר',
    'carne picada', 'filet de pollo', 'jamón serrano', 'куриное филе', 'говяжий фарш', 'свинина', 'لحم بالعظم', 'صدور الدجاج',
  ])('%s is meat', (name) => {
    expect(flagged(name)).toBe(true);
  });

  it.each([
    'salmon', 'tuna steak', 'swordfish, cut into steaks', 'crab meat', 'eggs', 'chicken eggs', 'goat cheese', 'milk',
    'tofu', 'vegan sausage', 'plant-based chicken', 'cauliflower steaks', 'coconut meat', 'kidney beans', 'beef tomatoes',
    'hamburger buns', 'chicken seasoning', 'hen of the woods', 'oyster mushrooms', 'vegetable broth', 'pâte à tartiner',
    'דג סלמון', 'ביצי עוף', 'תבלין גריל עוף', 'לחמניות המבורגר', 'נקניקיות טבעוניות', 'אגוז הודו', 'טופו',
    'huevos de gallina', 'carne de coco', 'куриные яйца', 'крабовое мясо', 'بيض دجاج',
  ])('%s is not', (name) => {
    expect(flagged(name)).toBe(false);
  });

  it.each(['meat', 'Meat', 'בשר', 'הבשר', 'carne', 'мясо', 'لحم', 'اللحوم'])('a typed "%s" stands for all of it', (typed) => {
    expect(allergenFor(typed)).toBe('meat');
    const list = { ...NOTHING, otherAllergies: [typed] };
    for (const name of ['Beef strips', 'chicken thighs', 'חזה עוף']) {
      expect(findAvoidMatches([name], list).allergies).toEqual([{ item: typed, ingredients: [name] }]);
    }
    expect(findAvoidMatches(['salmon', 'eggs'], list).allergies).toEqual([]);
  });

  it('a typed "beef" or "chicken" stays that one food', () => {
    for (const typed of ['beef', 'chicken', 'עוף', 'pollo', 'ham']) expect(allergenFor(typed)).toBeNull();
    const matches = findAvoidMatches(['beef strips', 'chicken thighs'], { ...NOTHING, dislikes: ['chicken'] });
    expect(matches.byIngredient).toEqual([null, 'dislike']);
  });

  it('pork is still a dislike of its own', () => {
    expect(findAvoidMatches(['bacon', 'beef'], { ...NOTHING, dislikes: ['חזיר'] }).byIngredient).toEqual(['dislike', null]);
  });
});

describe('findAvoidMatches: other languages', () => {
  it.each<[string, AllergenKey[]]>([
    ['חמאה', ['milk']],
    ['שמנת מתוקה', ['milk']],
    ['גבינת שמנת', ['milk']],
    ['3 ביצים', ['eggs']],
    ['קמח לבן', ['gluten']],
    ['רוטב סויה', ['gluten', 'soy']],
    ['טחינה גולמית', ['sesame']],
    ['חמאת בוטנים', ['peanuts']],
    ['אגוזי מלך', ['tree_nuts']],
    ['פילה דג', ['fish']],
    ['mantequilla', ['milk']],
    ['huevos', ['eggs']],
    ['harina de trigo', ['gluten']],
    ['nueces picadas', ['tree_nuts']],
    ['salsa de soja', ['gluten', 'soy']],
    ['gambas peladas', ['shellfish']],
    ['сливочное масло', ['milk']],
    ['молока', ['milk']],
    ['яйца', ['eggs']],
    ['пшеничная мука', ['gluten']],
    ['грецкие орехи', ['tree_nuts']],
    ['соевый соус', ['gluten', 'soy']],
    ['креветки', ['shellfish']],
    ['الحليب', ['milk']],
    ['زبدة', ['milk']],
    ['بيض', ['eggs']],
    ['دقيق', ['gluten']],
    ['لوز مطحون', ['tree_nuts']],
    ['فول سوداني', ['peanuts']],
    ['طحينة', ['sesame']],
  ])('%s', (name, expected) => {
    expect(allergensIn(name)).toEqual([...expected].sort());
  });

  it.each([
    'חלב קוקוס',
    'אגוז מוסקט',
    'קמח שקדים',
    'קמח אורז',
    'ללא גלוטן קמח',
    'שמן זית',
    'leche de coco',
    'nuez moscada',
    'harina de maíz',
    'pasta de tomate',
    'aceite de oliva',
    'кокосовое молоко',
    'мускатный орех',
    'рисовая мука',
    'томатная паста',
    'сельдерей',
    'растительное масло',
    'حليب جوز الهند',
    'جوزة الطيب',
    'دقيق الذرة',
    'ماء حار',
  ])('%s is not milk, eggs, fish, shellfish, peanuts, gluten, soy or sesame', (name) => {
    const found = allergensIn(name).filter((key) => key !== 'tree_nuts');
    expect(found).toEqual([]);
  });

  it('does not call nutmeg or coconut a tree nut in any language', () => {
    for (const name of ['אגוז מוסקט', 'nuez moscada', 'мускатный орех', 'جوز الهند', 'جوز الطيب']) {
      expect(allergensIn(name)).toEqual([]);
    }
  });
});

describe('findAvoidMatches: typed items', () => {
  it('matches a typed dislike by name, forgiving plurals', () => {
    expect(dislikesIn('2 beets, roasted', ['beet'])).toEqual(['beet']);
    expect(dislikesIn('blueberries', ['blueberry'])).toEqual(['blueberry']);
    expect(dislikesIn('pearl barley', ['pear'])).toEqual([]);
  });

  it('uses the built-in word list when a typed dislike names one', () => {
    expect(dislikesIn('fresh coriander leaves', ['Cilantro'])).toEqual(['Cilantro']);
    expect(dislikesIn('ground coriander', ['Cilantro'])).toEqual([]);
    expect(dislikesIn('кинза', ['Cilantro'])).toEqual(['Cilantro']);
    expect(dislikesIn('extra virgin olive oil', ['olives'])).toEqual([]);
    expect(dislikesIn('kalamata olives', ['olives'])).toEqual(['olives']);
    expect(dislikesIn('פטריות שמפיניון', ['mushrooms'])).toEqual(['mushrooms']);
  });

  it.each([
    ['tomato paste', 'tomato'],
    ['2 tbsp tomato paste', 'עגבניות'],
    ['רסק עגבניות', 'עגבניות'],
    ['pasta de tomate', 'tomate'],
    ['томатная паста', 'помидоры'],
    ['томат-паста', 'помидоры'],
    ['معجون الطماطم', 'طماطم'],
  ])('%s is not a tomato dislike (%s)', (name, dislike) => {
    expect(dislikesIn(name, [dislike])).toEqual([]);
  });

  it('still flags tomatoes you can taste', () => {
    expect(dislikesIn('cherry tomatoes', ['עגבניות'])).toEqual(['עגבניות']);
    expect(dislikesIn('tomato sauce', ['tomato'])).toEqual(['tomato']);
    expect(dislikesIn('passata', ['tomato'])).toEqual(['tomato']);
    expect(dislikesIn('sun-dried tomatoes', ['tomato'])).toEqual(['tomato']);
  });

  it('is cautious with a typed allergy', () => {
    const matches = findAvoidMatches(['cornstarch', 'celery stalks'], {
      ...NOTHING,
      otherAllergies: ['corn', 'celery'],
    });
    expect(matches.allergies.map((hit) => hit.item)).toEqual(['corn', 'celery']);
    expect(matches.byIngredient).toEqual(['allergy', 'allergy']);
  });

  it('marks an ingredient as an allergy when it is both', () => {
    const matches = findAvoidMatches(['peanut butter'], {
      allergies: ['peanuts'],
      otherAllergies: [],
      dislikes: ['peanut butter'],
    });
    expect(matches.byIngredient).toEqual(['allergy']);
    expect(matches.dislikes).toHaveLength(1);
  });

  it('finds nothing for an empty list', () => {
    expect(findAvoidMatches(['butter'], NOTHING)).toEqual({
      allergies: [],
      dislikes: [],
      byIngredient: [null],
    });
  });
});

describe('dislike suggestions', () => {
  const locales = { en, he, es, ru, ar };

  it.each(Object.entries(locales))('%s chip labels match their own word list', (_name, locale) => {
    for (const key of DISLIKE_SUGGESTION_KEYS) {
      expect(dislikeSuggestionFor(locale.avoid.suggestions[key])).toBe(key);
    }
  });

  it.each(Object.entries(locales))('%s: typing the Meat chip’s label means meat', (_name, locale) => {
    expect(allergenFor(locale.avoid.allergens.meat)).toBe('meat');
  });

  it('does not treat an unrelated word as a suggestion', () => {
    expect(dislikeSuggestionFor('beets')).toBeNull();
    expect(dislikeSuggestionFor('')).toBeNull();
  });
});

describe('cleanAvoidItems', () => {
  it('drops blanks and repeats, and keeps the limit', () => {
    expect(cleanAvoidItems([' Celery ', 'celery', '', 3, 'Mustard', 'Kiwi'], 2)).toEqual(['Celery', 'Mustard']);
  });

  it('returns an empty list for anything that is not a list', () => {
    expect(cleanAvoidItems('celery', 5)).toEqual([]);
  });
});

describe('remix instructions', () => {
  it('names allergies first and stays inside the limit', () => {
    const list: AvoidList = { allergies: ['peanuts', 'milk'], otherAllergies: ['celery'], dislikes: ['olives'] };
    const matches = findAvoidMatches(['butter', 'kalamata olives'], list);
    const text = makeWithoutInstruction(list, matches)!;
    expect(text.startsWith('I am allergic to milk and dairy, peanuts, celery')).toBe(true);
    expect(text).toContain('I do not like olives');
    expect(text.length).toBeLessThanOrEqual(MAX_AVOID_INSTRUCTION_CHARS);
  });

  it('leaves out dislikes that are not in the recipe', () => {
    const list: AvoidList = { allergies: [], otherAllergies: [], dislikes: ['olives', 'garlic'] };
    const text = makeWithoutInstruction(list, findAvoidMatches(['garlic cloves'], list))!;
    expect(text).toContain('garlic');
    expect(text).not.toContain('olives');
  });

  it('asks to work around missing appliances, after allergies and dislikes', () => {
    const list: AvoidList = { allergies: ['peanuts'], otherAllergies: [], dislikes: ['olives'] };
    const matches = findAvoidMatches(['olives'], list);
    const text = makeWithoutInstruction(list, matches, 'My kitchen has no stand mixer: change the steps so I can make it without it')!;
    expect(text.indexOf('allergic')).toBeLessThan(text.indexOf('do not like'));
    expect(text.indexOf('do not like')).toBeLessThan(text.indexOf('stand mixer'));
    expect(text.endsWith('Keep the rest of the dish the same')).toBe(true);
  });

  it('works for appliances alone, with nothing on the avoid list', () => {
    const text = makeWithoutInstruction(NOTHING, findAvoidMatches(['flour'], NOTHING), 'My kitchen has no blender: change the steps so I can make it without it');
    expect(text).toBe('My kitchen has no blender: change the steps so I can make it without it. Keep the rest of the dish the same');
  });

  it('has no allergy sentence without allergies', () => {
    expect(allergyInstruction(NOTHING)).toBeNull();
  });

  it('drops a whole sentence that does not fit, never half of one', () => {
    expect(fitInstruction(['abc', 'defgh', 'ij'], 8)).toBe('abc. ij');
    expect(fitInstruction([null, null])).toBeNull();
  });
});

describe('"X-free" ingredients (PIN-204)', () => {
  const tomatoes = { ...NOTHING, dislikes: ['tomato'] };

  it.each([
    'vegan tomato-free chilli-garlic sauce',
    'tomato free ketchup',
    'chilli sauce without tomato',
    'רוטב צ׳ילי ללא עגבניות',
  ])('%s is not tomato', (name) => {
    expect(findAvoidMatches([name], tomatoes).dislikes).toEqual([]);
  });

  it('still finds the thing itself next to an X-free word', () => {
    expect(findAvoidMatches(['tomato-free sauce', 'cherry tomatoes'], tomatoes).byIngredient).toEqual([null, 'dislike']);
  });

  it('fish-free sauce is not fish, and gluten-free flour stays clear', () => {
    const allergic = { ...NOTHING, allergies: ['fish', 'gluten'] as AllergenKey[] };
    const matches = findAvoidMatches(['fish-free Schezwan sauce', 'gluten-free flour', 'anchovies'], allergic);
    expect(matches.byIngredient).toEqual([null, null, 'allergy']);
  });

  it('withoutNegatedPhrases takes the phrase out', () => {
    expect(withoutNegatedPhrases('vegan tomato-free chilli-garlic sauce')).toBe('vegan chilli-garlic sauce');
    expect(withoutNegatedPhrases('sauce free of nuts')).toBe('sauce');
  });
});

describe('the chili dislike in Hebrew', () => {
  it.each([
    'פלפלים חריפים',
    'גמבות חריפות',
    'סריראצ׳ה',
    "סרירצ'ה",
    'רוטב טבסקו',
    'פלפל קאיין',
    'ממרח גוצ׳וג׳אנג',
    'גוצ׳וגארו',
    'פלפלי שיפקה',
  ])('%s is chili', (name) => {
    expect(dislikesIn(name, ['חריף'])).toEqual(['חריף']);
  });

  it.each(['פפריקה לא חריפה', 'רוטב לא חריף', 'פלפלים לא חריפים', 'פפריקה מתוקה'])('%s is not', (name) => {
    expect(dislikesIn(name, ['חריף'])).toEqual([]);
  });

  it('still finds chili named next to "not spicy"', () => {
    expect(dislikesIn('צ׳ילי לא חריף', ['חריף'])).toEqual(['חריף']);
  });
});

describe('the chili dislike in every language', () => {
  it.each(['spicy', 'spicy food', 'comida picante', 'острое', 'حار', 'אוכל חריף'])('a typed "%s" is chili', (typed) => {
    expect(dislikeSuggestionFor(typed)).toBe('chili');
  });

  it.each(['spicy salsa', 'peri peri sauce', 'аджика', 'صلصة التاباسكو', 'فلفل أحمر حار', 'فلفل كايين'])(
    '%s is chili',
    (name) => {
      expect(dislikesIn(name, ['chili'])).toEqual(['chili']);
    },
  );

  it.each(['not spicy paprika', 'non-spicy sauce', 'salsa sin picante', 'не острый перец', 'فلفل غير حار', 'ماء حار'])(
    '%s is not',
    (name) => {
      expect(dislikesIn(name, ['chili'])).toEqual([]);
    },
  );
});

describe('plurals and spellings the word lists missed', () => {
  it.each<[string, string]>([
    ['كسبرة خضراء', 'cilantro'],
    ['שמפיניונים', 'mushrooms'],
    ['репчатому луку', 'onion'],
    ['بصلتين', 'onion'],
    ['باذنجانة', 'eggplant'],
  ])('%s is %s', (name, dislike) => {
    expect(dislikesIn(name, [dislike])).toEqual([dislike]);
  });

  it.each<[string, AllergenKey]>([
    ['بيضتين', 'eggs'],
    ['שרימפסים', 'shellfish'],
    ['לחמים', 'gluten'],
  ])('%s is %s', (name, allergen) => {
    expect(allergensIn(name)).toContain(allergen);
  });
});
