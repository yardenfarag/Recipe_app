/**
 * What a name says the food is made without: "gluten-free flour", "flour (dairy free)", "קמח ללא גלוטן" (PIN-267).
 * For someone with an allergy that is another product, so it must never be bought as the plain one.
 */
import { foodWords } from './ingredientSwaps';

/** The same thing in every language, as each language writes it after "without" and before "-free". */
const WITHOUT: Record<string, string> = {
  gluten: 'gluten|גלוטן|глютена|الغلوتين|غلوتين|الجلوتين|جلوتين|الغلوتن|غلوتن',
  wheat: 'wheat|חיטה|trigo|пшеницы|القمح|قمح',
  dairy: 'dairy|milk|casein|חלב|מוצרי חלב|lacteos|leche|lactea|lacteo|молока|молочных продуктов|الحليب|حليب|الألبان|ألبان|منتجات الألبان',
  lactose: 'lactose|לקטוז|lactosa|лактозы|اللاكتوز|لاكتوز',
  egg: 'egg|ביצים|ביצה|huevo|huevos|яиц|البيض|بيض',
  nut: 'nut|tree nut|אגוזים|frutos secos|nueces|nuez|орехов|المكسرات|مكسرات',
  peanut: 'peanut|בוטנים|cacahuete|cacahuetes|cacahuate|mani|арахиса|الفول السوداني|فول سوداني',
  soy: 'soy|soya|סויה|soja|сои|الصويا|صويا',
  sesame: 'sesame|שומשום|sesamo|кунжута|السمسم|سمسم',
  fish: 'fish|דגים|pescado|рыбы|السمك|سمك',
  shellfish: 'shellfish|פירות ים|mariscos|моллюсков|المحار|محار',
  sugar: 'sugar|סוכר|azucar|сахара|السكر|سكر',
};
const BEFORE = ['without', 'free of', 'free from', 'non', 'no', 'ללא', 'בלי', 'נטול', 'נטולת', 'נטולי', 'נטולות', 'sin', 'libre de', 'без', 'خالي من', 'خال من', 'خالية من', 'بدون', 'بلا'];
/** Said in one word, or without naming what is left out. */
const WHOLE: Record<string, string> = {
  gluten: 'gf|безглютеновый|безглютеновая|безглютеновое|безглютеновые|безглютеновой|безглютеновую|безглютенового',
  dairy: 'безмолочный|безмолочная|безмолочное|безмолочные',
  lactose: 'безлактозный|безлактозная|безлактозное|безлактозные|безлактозного|безлактозной|deslactosada|deslactosado',
  sugar: 'sugarless',
  vegan: 'vegan|plant based|טבעוני|טבעונית|טבעוניים|טבעוניות|צמחי|צמחית|על בסיס צמחי|vegano|vegana|veganos|veganas|веганский|веганская|веганское|веганские|веганского|веганской|نباتي|نباتية',
};

const PHRASES: { mark: string; words: string[] }[] = [
  ...Object.entries(WITHOUT).flatMap(([mark, names]) =>
    names.split('|').flatMap((name) => [`${name} free`, ...BEFORE.map((before) => `${before} ${name}`)].map((text) => ({ mark, words: foodWords(text) }))),
  ),
  ...Object.entries(WHOLE).flatMap(([mark, names]) => names.split('|').map((name) => ({ mark, words: foodWords(name) }))),
]
  // The longest first: "tree nut free" before "nut free".
  .sort((a, b) => b.words.length - a.words.length);
const STARTS = new Map<string, typeof PHRASES>();
for (const phrase of PHRASES) STARTS.set(phrase.words[0], [...(STARTS.get(phrase.words[0]) ?? []), phrase]);

/** Takes those phrases out of a name's words (foodWords): what is left, and what it is made without. */
export function readDietWords(words: string[]): { rest: string[]; marks: string[] } {
  const rest: string[] = [];
  const marks = new Set<string>();
  for (let at = 0; at < words.length; ) {
    const found = STARTS.get(words[at])?.find(
      (phrase) =>
        phrase.words.every((word, index) => words[at + index] === word) &&
        // "Large egg, free range" is an egg.
        !(phrase.words[phrase.words.length - 1] === 'free' && words[at + phrase.words.length] === 'range'),
    );
    if (found) {
      marks.add(found.mark);
      at += found.words.length;
    } else {
      rest.push(words[at]);
      at += 1;
    }
  }
  return { rest, marks: [...marks].sort() };
}
