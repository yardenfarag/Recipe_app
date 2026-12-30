/**
 * Which meals a recipe suits, read from its tags (PIN-77). Tags are free lower-case labels in the recipe's own language
 * (the tag rule in recipeExtraction.ts), so this looks for known words in the app's five languages: English first in
 * each list, then Hebrew, Spanish, Russian and Arabic. A recipe with no meal word is treated as a main dish (lunch or
 * dinner).
 */
import type { MealKind } from '../../types/mealPlan';

const BREAKFAST = [
  'breakfast', 'brunch', 'pancake', 'pancakes', 'waffle', 'waffles', 'porridge', 'oatmeal', 'overnight oats',
  'french toast', 'granola', 'omelet', 'omelette', 'frittata', 'shakshuka', 'smoothie bowl',
  'ארוחת בוקר', 'בראנץ׳', "בראנץ'", 'בראנץ', 'פנקייק', 'פנקייקים', 'וופל', 'דייסה', 'גרנולה', 'חביתה', 'שקשוקה',
  'desayuno', 'tortitas', 'panqueques', 'gofres', 'avena',
  'завтрак', 'бранч', 'блины', 'блинчики', 'оладьи', 'сырники', 'вафли', 'каша', 'овсянка', 'омлет', 'гранола',
  'فطور', 'إفطار', 'بانكيك', 'وافل', 'شوفان', 'عجة', 'شكشوكة', 'جرانولا',
];
const SNACK = [
  'snack', 'snacks', 'appetizer', 'appetizers', 'dip', 'energy balls', 'protein balls', 'bites', 'bars', 'crackers',
  'smoothie', 'drink', 'hummus', 'muffins', 'muffin', 'trail mix',
  'חטיף', 'חטיפים', 'נשנוש', 'ארוחת ביניים', 'מנה ראשונה', 'מתאבן', 'מטבל', 'ממרח', 'כדורי אנרגיה', 'חטיפי אנרגיה',
  'קרקרים', 'שייק', 'סמוזי', 'משקה', 'חומוס', 'מאפינס',
  'aperitivo', 'aperitivos', 'entrante', 'entrantes', 'tentempié', 'merienda', 'barritas', 'galletas saladas', 'batido',
  'bebida',
  'закуска', 'закуски', 'перекус', 'дип', 'батончики', 'крекеры', 'смузи', 'напиток', 'хумус', 'маффины',
  'سناك', 'وجبة خفيفة', 'مقبلات', 'تغميسة', 'كرات الطاقة', 'سموذي', 'مشروب', 'حمص', 'مافن',
];
const LUNCH = [
  'lunch', 'salad', 'soup', 'sandwich', 'wrap', 'wraps', 'bowl', 'toast', 'burger',
  'ארוחת צהריים', 'צהריים', 'סלט', 'מרק', 'כריך', 'סנדוויץ׳', "סנדוויץ'", 'ראפ', 'טוסט', 'המבורגר',
  'almuerzo', 'comida', 'ensalada', 'sopa', 'sándwich', 'bocadillo', 'bol', 'tostada', 'hamburguesa',
  'обед', 'салат', 'суп', 'сэндвич', 'бутерброд', 'боул', 'тост', 'бургер',
  'غداء', 'سلطة', 'شوربة', 'حساء', 'ساندويتش', 'سندويش', 'توست', 'برجر', 'برغر',
];
const DINNER = [
  'dinner', 'main', 'main course', 'main-course', 'mains', 'supper', 'pasta', 'curry', 'stew', 'casserole', 'roast',
  'pizza', 'tacos', 'chili', 'risotto', 'stir fry', 'stir-fry', 'one-pot', 'one-pan',
  'ארוחת ערב', 'מנה עיקרית', 'עיקרית', 'פסטה', 'קארי', 'תבשיל', 'קדרה', 'צלי', 'פיצה', 'טאקו', 'ריזוטו', 'מוקפץ',
  'סיר אחד', 'סיר-אחד',
  'cena', 'plato principal', 'principal', 'guiso', 'estofado', 'cazuela', 'asado', 'salteado',
  'ужин', 'основное блюдо', 'второе блюдо', 'паста', 'карри', 'рагу', 'жаркое', 'запеканка', 'пицца', 'тако', 'чили',
  'ризотто',
  'عشاء', 'طبق رئيسي', 'وجبة رئيسية', 'معكرونة', 'باستا', 'كاري', 'يخنة', 'طاجن', 'بيتزا', 'تاكو', 'ريزوتو',
];
const DESSERT = [
  'dessert', 'desserts', 'cake', 'cookies', 'cookie', 'sweets', 'brownies', 'pie', 'cheesecake',
  'קינוח', 'קינוחים', 'עוגה', 'עוגות', 'עוגיות', 'עוגייה', 'ממתק', 'ממתקים', 'בראוניז', 'פאי', 'עוגת גבינה',
  'postre', 'postres', 'pastel', 'tarta', 'bizcocho', 'galletas', 'galleta', 'dulce', 'dulces',
  'десерт', 'десерты', 'торт', 'печенье', 'сладости', 'брауни', 'чизкейк',
  'حلى', 'حلويات', 'حلوى', 'تحلية', 'كيك', 'كيكة', 'كعكة', 'كوكيز', 'بسكويت', 'براونيز', 'تشيز كيك',
];

/** Make-ahead snacks: one batch covers the next days. */
const BATCHES = [
  'bars', 'bites', 'energy balls', 'protein balls', 'crackers', 'granola', 'muffins', 'muffin', 'cookies',
  'חטיפי אנרגיה', 'כדורי אנרגיה', 'קרקרים', 'גרנולה', 'מאפינס', 'עוגיות',
  'barritas', 'galletas saladas', 'galletas',
  'батончики', 'крекеры', 'гранола', 'маффины', 'печенье',
  'كرات الطاقة', 'جرانولا', 'مافن', 'كوكيز', 'بسكويت',
];

/**
 * Dish types that shouldn't fall on the same meal two days running, each under its English name with the words that
 * mean it: "מרק" one day and "soup" the next are the same kind of dish.
 */
const DISH_TYPES: readonly (readonly [string, readonly string[]])[] = [
  ['pasta', ['pasta', 'פסטה', 'паста', 'معكرونة', 'باستا']],
  ['soup', ['soup', 'מרק', 'sopa', 'суп', 'شوربة', 'حساء']],
  ['salad', ['salad', 'סלט', 'ensalada', 'салат', 'سلطة']],
  ['curry', ['curry', 'קארי', 'карри', 'كاري']],
  ['stew', ['stew', 'תבשיל', 'guiso', 'estofado', 'рагу', 'يخنة']],
  ['tacos', ['tacos', 'טאקו', 'тако', 'تاكو']],
  ['pizza', ['pizza', 'פיצה', 'пицца', 'بيتزا']],
  ['risotto', ['risotto', 'ריזוטו', 'ризотто', 'ريزوتو']],
  ['chili', ['chili', 'צ׳ילי', "צ'ילי", 'чили']],
  ['eggs', ['eggs', 'ביצים', 'huevos', 'яйца', 'بيض']],
  ['pancakes', ['pancakes', 'פנקייק', 'פנקייקים', 'tortitas', 'panqueques', 'блины', 'оладьи', 'بانكيك']],
];

function has(tags: Set<string>, words: readonly string[]): boolean {
  return words.some((word) => tags.has(word));
}

export type MealFit = {
  /** Meals the recipe suits. Never empty. */
  kinds: MealKind[];
  /** A sweet dish: allowed as a snack, after the savoury ones. Never a main meal. */
  dessert: boolean;
  /** A make-ahead snack that lasts a few days. */
  batch: boolean;
  /** The first dish type its tags name, in English, to keep two days running from being the same kind of dish. */
  dishType: string | null;
};

export function mealFit(tags: readonly string[] | null | undefined): MealFit {
  const set = new Set((tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean));
  const kinds = new Set<MealKind>();
  const dessert = has(set, DESSERT);
  if (has(set, BREAKFAST)) kinds.add('breakfast');
  if (has(set, SNACK) || dessert) kinds.add('snack');
  if (has(set, LUNCH)) kinds.add('lunch');
  if (has(set, DINNER)) kinds.add('dinner');
  // A plain dessert isn't a meal, even when it is also tagged "breakfast" (Nutella French toast).
  if (dessert && !has(set, LUNCH) && !has(set, DINNER)) {
    kinds.delete('lunch');
    kinds.delete('dinner');
  }
  if (kinds.size === 0) {
    kinds.add('lunch');
    kinds.add('dinner');
  }
  return {
    kinds: [...kinds],
    dessert,
    batch: has(set, BATCHES),
    dishType: DISH_TYPES.find(([, words]) => has(set, words))?.[0] ?? null,
  };
}
