import { describe, expect, it } from 'vitest';

import { readFoodName, type FoodAmount } from './foodName';

const some: FoodAmount = { quantity: null, unit: null };
const shown = (name: string, amount = some) => readFoodName(name, amount).name;
const same = (a: string, b: string, amount = some) => readFoodName(a, amount).key === readFoodName(b, amount).key;

describe('the name on the list, without the preparation', () => {
  it.each([
    // The ones from the ticket.
    ['bell pepper, cored, seeded, membranes removed, cubed', 'bell pepper'],
    ['Salt, for taste', 'Salt'],
    ['onion, diced', 'onion'],
    // English
    ['garlic cloves, smashed and peeled', 'garlic cloves'],
    ['finely chopped red onion', 'red onion'],
    ['fresh parsley, chopped, plus more for garnish', 'fresh parsley'],
    ['butter (at room temperature)', 'butter'],
    ['beef, cut into 2 cm cubes', 'beef'],
    ['olive oil, plus more for drizzling', 'olive oil'],
    ['honey (optional)', 'honey'],
    // Hebrew
    ['בצל קצוץ דק', 'בצל'],
    ['פלפל, ללא גרעינים, חתוך לקוביות', 'פלפל'],
    ['מלח, לפי הטעם', 'מלח'],
    ['חמאה, בטמפרטורת החדר', 'חמאה'],
    // Spanish
    ['cebolla, finamente picada', 'cebolla'],
    ['pimiento rojo, sin semillas, en tiras', 'pimiento rojo'],
    ['sal al gusto', 'sal'],
    // Russian
    ['мелко нарезанный лук', 'лук'],
    ['болгарский перец, очищенный от семян, нарезанный', 'болгарский перец'],
    ['соль по вкусу', 'соль'],
    // Arabic
    ['بصل، مفروم ناعم', 'بصل'],
    ['طماطم، مقطعة', 'طماطم', { quantity: 2, unit: null }],
    ['ملح، حسب الذوق', 'ملح'],
  ] as [string, string, FoodAmount?][])('%s → %s', (written, name, amount) => {
    expect(shown(written, amount)).toBe(name);
  });

  it.each([
    // Another product.
    'ground beef', 'ground cinnamon', 'sliced almonds', 'bread, sliced', 'peeled shrimp', 'roasted peanuts', 'roasted red peppers', 'smoked paprika',
    'dried oregano', 'frozen peas', 'canned chickpeas', 'boneless chicken thighs', 'unsalted butter', 'toasted sesame oil', 'carne, picada', 'carne picada',
    'queso rallado', 'בשר טחון', 'גבינה מגורדת', 'בצל מטוגן', 'חמאה ללא מלח', 'говяжий фарш', 'جبن مبشور',
    // What it is made into.
    'lemon juice', 'lemon zest', 'apple juice', 'מיץ לימון',
    // Allergies and diets.
    'flour, gluten-free', 'milk, lactose-free', 'butter, vegan', 'coconut milk, unsweetened', 'קמח, ללא גלוטן', 'harina, sin gluten', 'мука, без глютена', 'دقيق، خالي من الغلوتين',
    // Something to choose, or a mix.
    'butter or oil', 'חמאה או שמן', 'mantequilla o aceite', 'масло или маргарин', 'زبدة أو زيت', 'salt, pepper, spices of choice', 'cheese, 33%', '1,5% milk',
  ])('%s stays whole', (written) => {
    expect(shown(written)).toBe(written);
  });

  it('keeps "chopped" for tomatoes that may come in a can', () => {
    expect(shown('tomatoes, chopped', { quantity: 2, unit: null })).toBe('tomatoes');
    expect(shown('tomatoes, chopped', { quantity: 1, unit: 'can' })).toBe('tomatoes, chopped');
    expect(shown('tomatoes, chopped', { quantity: 400, unit: 'g' })).toBe('tomatoes, chopped');
    expect(shown('chopped tomatoes')).toBe('chopped tomatoes');
  });

  it('never comes out empty', () => {
    for (const name of ['chopped', 'to taste', '(optional)', ', diced', '!', '']) expect(shown(name)).toBe(name.trim());
  });
});

describe('the same thing to buy', () => {
  it.each([
    ['black pepper', 'ground black pepper'],
    ['onion, diced', 'Onions'],
    ['fine sea salt', 'finely ground sea salt'],
    ['garlic', 'garlic cloves'],
    ['scallions', 'green onion'],
    ['butter, unsalted', 'unsalted butter'],
    ['large eggs', 'egg'],
    ['בצל', 'onion'],
    ['פלפל שחור גרוס', 'черный молотый перец'],
    ['aceite de oliva', 'زيت زيتون'],
    ['קמח, ללא גלוטן', 'קמח ללא גלוטן'],
  ])('%s = %s', (a, b) => expect(same(a, b)).toBe(true));

  it.each([
    // Different foods.
    ['coconut milk', 'milk'], ['brown sugar', 'sugar'], ['peanut butter', 'butter'], ['sweet potato', 'potato'], ['cream cheese', 'cream'], ['baking soda', 'baking powder'],
    ['garlic powder', 'garlic'], ['onion powder', 'onion'], ['tomato paste', 'tomato'], ['lemon juice', 'lemon'], ['chicken stock', 'chicken'], ['egg noodles', 'egg'], ['rice vinegar', 'rice'],
    ['ground beef', 'beef'], ['ground cinnamon', 'cinnamon sticks'], ['חלב קוקוס', 'חלב'], ['סוכר חום', 'סוכר'], ['leche de coco', 'leche'], ['кокосовое молоко', 'молоко'], ['حليب جوز الهند', 'حليب'],
    // Allergies and diets.
    ['gluten-free flour', 'flour'], ['lactose-free milk', 'milk'], ['vegan butter', 'butter'], ['unsweetened coconut milk', 'coconut milk'], ['קמח ללא גלוטן', 'קמח'], ['молоко без лактозы', 'молоко'],
    // Kinds.
    ['flaky salt', 'fine sea salt'], ['red onion', 'onion'], ['salted butter', 'unsalted butter'], ['whole milk', 'milk'],
    // Not sure.
    ['parsley', 'fresh parsley'], ['butter or oil', 'butter'], ['cream, 33%', 'cream'],
  ])('%s ≠ %s', (a, b) => expect(same(a, b)).toBe(false));

  it('tells a pepper from a spoon of pepper', () => {
    const spoon = { quantity: 1, unit: 'tsp' };
    expect(readFoodName('pepper', spoon).food).toBe('pepper (spice)');
    expect(readFoodName('פלפל', { quantity: 2, unit: null }).food).toBeNull();
  });

  it('keeps cans apart from fresh ones', () => {
    expect(readFoodName('tomatoes', { quantity: 2, unit: 'can' }).key).not.toBe(readFoodName('tomatoes', { quantity: 2, unit: null }).key);
  });
});
