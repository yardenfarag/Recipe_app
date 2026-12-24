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
});
