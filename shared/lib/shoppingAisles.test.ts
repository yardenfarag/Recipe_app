import { describe, expect, it } from 'vitest';

import { type ShoppingAisle, shoppingAisleForName } from './shoppingAisles';

describe('shoppingAisles', () => {
  it('puts scallions in produce', () => {
    expect(shoppingAisleForName('scallions')).toBe('produce');
  });

  it('puts chicken in meat and flour in pantry', () => {
    expect(shoppingAisleForName('chicken thighs')).toBe('meat');
    expect(shoppingAisleForName('all-purpose flour')).toBe('pantry');
  });

  it('does not mis-file eggplant, ground cumin, or black pepper', () => {
    expect(shoppingAisleForName('eggplant')).toBe('produce');
    expect(shoppingAisleForName('ground cumin')).toBe('spices');
    expect(shoppingAisleForName('black pepper')).toBe('spices');
    expect(shoppingAisleForName('eggs')).toBe('dairy');
    expect(shoppingAisleForName('ground beef')).toBe('meat');
  });

  const shelves: [ShoppingAisle, string[]][] = [
    // Mixed seasonings, which used to sit with the vegetables because of the pepper in them.
    ['spices', ['salt, pepper, spices of choice', 'salt and pepper', 'מלח, פלפל ותבלינים לפי הטעם', 'sal y pimienta al gusto', 'соль и перец по вкусу', 'ملح وفلفل حسب الذوق']],
    ['spices', ['garlic powder', 'red pepper flakes', 'dried basil', 'oregano', 'cloves', 'אבקת שום', 'ajo en polvo', 'луковый порошок', 'مسحوق الثوم']],
    ['produce', ['tomatoes', 'onions', 'garlic cloves', 'fresh thyme', 'בצל', 'פלפל אדום', 'cebolla', 'лук', 'بصل', 'green beans', 'butternut squash']],
    ['pantry', ['chicken stock', 'tomato paste', 'coconut milk', 'peanut butter', 'dried mushrooms', 'pickled onions', 'apple juice', 'חלב קוקוס', 'caldo de pollo', 'оливковое масло', 'زيت زيتون']],
    ['dairy', ['unsalted butter', 'חמאה ללא מלח', 'mantequilla sin sal', 'сливочное масло', 'cream cheese', 'ביצים', 'huevos', 'молоко', 'حليب']],
    ['meat', ['ground beef', 'חזה עוף', 'pollo', 'говядина', 'دجاج']],
    ['seafood', ['salmon', 'סלמון', 'gambas', 'креветки', 'سمك']],
    ['bakery', ['bread', 'פיתות', 'хлеб', 'خبز']],
    ['frozen', ['frozen peas', 'אפונה קפואה']],
    ['other', ['water', 'paper towels', '']],
  ];
  it.each(shelves)('%s: %j', (aisle, names) => {
    expect(names.filter((name) => shoppingAisleForName(name) !== aisle)).toEqual([]);
  });
});
