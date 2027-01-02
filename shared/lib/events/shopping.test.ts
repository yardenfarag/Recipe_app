import { describe, expect, it } from 'vitest';

import type { Ingredient } from '../../types/recipe';
import { eventShopping, shoppingAmountText, type ShoppingDish } from './shopping';

const dish = (title: string, ingredients: Ingredient[], patch: Partial<ShoppingDish> = {}): ShoppingDish => ({
  id: title, title, course: 'main', recipeId: null, ingredients, ownNames: ingredients.map((row) => row.name), times: 1, ...patch,
});
const shop = (dishes: ShoppingDish[], homeNames: string[] = []) => eventShopping(dishes, { homeNames, system: 'original', units: 'metric' });
const read = (dishes: ShoppingDish[]) => Object.fromEntries(shop(dishes).map((line) => [line.name, shoppingAmountText(line, 'en')]));

describe('eventShopping', () => {
  it('scales each dish and adds the same ingredient together', () => {
    const lines = shop([
      dish('Stew', [{ name: 'Garlic cloves, minced', quantity: 2, unit: 'clove' }, { name: 'potatoes', quantity: 500, unit: 'g' }], { times: 2 }),
      dish('Dip', [{ name: 'garlic', quantity: 3, unit: 'clove' }, { name: 'Potato', quantity: 400, unit: 'g' }]),
    ]);
    expect(lines.map((line) => [line.name, shoppingAmountText(line, 'en'), line.dishes])).toEqual([
      ['garlic', '7 cloves', ['Stew', 'Dip']],
      ['Potato', '1.4 kg', ['Stew', 'Dip']],
    ]);
  });

  it('adds up cups and grams through the grams, and lists both when they can’t be added', () => {
    expect(
      read([
        dish('Cake', [{ name: 'flour', quantity: 2, unit: 'cup', metric: { quantity: 250, unit: 'g' } }, { name: 'chickpeas', quantity: 2, unit: 'can' }]),
        dish('Bread', [{ name: 'flour', quantity: 500, unit: 'g' }, { name: 'chickpeas', quantity: 300, unit: 'g' }]),
      ]),
    ).toEqual({ flour: '750 g', chickpeas: '2 cans + 300 g' });
  });

  it('marks what is at home, and leaves water out', () => {
    const lines = shop([dish('Soup', [{ name: 'olive oil', quantity: 2, unit: 'tbsp' }, { name: 'Water', quantity: 1, unit: 'liter' }, { name: 'salt', quantity: 0, unit: '' }])], ['Olive oil']);
    expect(lines.map((line) => [line.name, line.atHome])).toEqual(expect.arrayContaining([['olive oil', true], ['salt', false]]));
    expect(lines).toHaveLength(2);
    expect(lines.find((line) => line.name === 'salt')!.items).toEqual([{ name: 'salt', quantity: null, unit: null }]);
  });

  it('matches the aisle and the pantry by the recipe’s own name when the app is in another language', () => {
    const [line] = shop([dish('מרק', [{ name: 'גזר', quantity: 2, unit: '' }], { ownNames: ['carrots'], recipeId: 'r1' })], ['carrot']);
    expect(line).toMatchObject({ name: 'גזר', aisle: 'produce', atHome: true, items: [{ name: 'גזר', quantity: 2, unit: null, sourceRecipeId: 'r1' }] });
  });

  it('buys what Pinch guessed, together with what a recipe says', () => {
    const guess = { metric: { quantity: 180, unit: 'ml' }, spoons: { quantity: 0.75, unit: 'cup' } };
    const dishes = [dish('Cocoa', [{ name: 'milk', quantity: 0, unit: '', guess }], { times: 2 }), dish('Cake', [{ name: 'milk', quantity: 40, unit: 'ml' }])];
    expect(read(dishes)).toEqual({ milk: '1⅔ cups' }); // 360 ml + 40 ml
  });

  describe('food made without something is its own line (PIN-267)', () => {
    const one = (name: string): Ingredient => ({ name, quantity: 100, unit: 'g' });
    const names = (foods: string[], home: string[] = []) => shop(foods.map((food, index) => dish(`D${index}`, [one(food)])), home);

    it.each([
      ['flour', ['gluten-free flour', 'flour, gluten-free', 'Flour (gluten free)']],
      ['milk', ['dairy-free milk', 'milk, dairy free', 'milk (non-dairy)']],
      ['chocolate', ['nut-free chocolate', 'chocolate, without nuts', 'chocolate (nut free)']],
      ['butter', ['vegan butter', 'butter, vegan', 'butter (vegan)', 'butter (plant-based)']],
      ['קמח', ['קמח ללא גלוטן', 'קמח, ללא גלוטן', 'קמח (נטול גלוטן)']],
      ['חלב', ['חלב ללא לקטוז', 'חלב, נטול לקטוז']],
      ['שוקולד', ['שוקולד בלי אגוזים', 'שוקולד (ללא אגוזים)']],
      ['חמאה', ['חמאה טבעונית', 'חמאה, טבעונית']],
      ['harina', ['harina sin gluten', 'harina, sin gluten', 'harina (libre de gluten)']],
      ['chocolate', ['chocolate sin lácteos', 'chocolate (sin leche)']],
      ['mantequilla', ['mantequilla vegana', 'mantequilla (vegana)']],
      ['мука', ['мука без глютена', 'безглютеновая мука', 'мука (без глютена)']],
      ['шоколад', ['шоколад без орехов', 'шоколад, без орехов', 'шоколад (без орехов)']],
      ['масло', ['веганское масло', 'масло, веганское']],
      ['دقيق', ['دقيق خالي من الغلوتين', 'دقيق، خالي من الغلوتين', 'دقيق (بدون غلوتين)']],
      ['زبدة', ['زبدة نباتية', 'زبدة (نباتية)']],
    ])('%s, and however the other is written: %j', (plain, others) => {
      const lines = names([plain, ...others]);
      expect(lines).toHaveLength(2);
      expect(lines.map((line) => line.dishes.length).sort()).toEqual([1, others.length]);
      const free = lines.find((line) => line.name !== plain)!;
      expect(others).toContain(free.name);
      expect(new Set(lines.map((line) => line.key)).size).toBe(2);
      // Having the plain one at home is not having this one.
      for (const other of others) expect(names([other], [plain])[0].atHome, other).toBe(false);
      expect(names([others[0]], [others[0]])[0].atHome).toBe(true);
      expect(names([plain], [plain])[0].atHome).toBe(true);
    });

    it('goes by the recipe’s own name too, when its translation lost it', () => {
      const lines = shop([
        dish('א', [one('קמח')], { ownNames: ['gluten-free flour'] }),
        dish('ב', [one('קמח')], { ownNames: ['flour'] }),
      ], ['flour']);
      expect(lines.map((line) => [line.dishes, line.atHome])).toEqual([[['א'], false], [['ב'], true]]);
    });

    it('still shares a line when only the preparation differs', () => {
      for (const same of [
        ['Garlic cloves, minced', 'garlic', 'garlic (crushed)'],
        ['olive oil', 'extra virgin olive oil'],
        ['onion, finely chopped', 'onions'],
        ['butter, softened', 'Butter (melted)', 'butter'],
      ]) expect(names(same), same.join()).toHaveLength(1);
    });

    it('does not take free-range eggs for egg-free', () => {
      expect(names(['eggs, free-range'], ['eggs'])[0].atHome).toBe(true);
    });
  });
});
