import { describe, expect, it } from 'vitest';

import type { ShoppingListItem } from '../../types/shoppingList';
import { amountText } from './amounts';
import { addedToLines, editFields, editPatch, KEPT_SEPARATE, linesForName, namesToKeep, shoppingLines, type LineOptions, type ShoppingLine } from './lines';
import { recipeNames } from './recipeNames';

let count = 0;
/** A row on the list. `recipe` null: the cook typed it. */
function row(name: string, quantity: number | null = null, unit: string | null = null, more: Partial<ShoppingListItem> & { recipe?: string | null } = {}): ShoppingListItem {
  count += 1;
  const { recipe = `r${count}`, ...rest } = more;
  const created_at = `2027-01-01T00:00:00.${String(count).padStart(3, '0')}Z`;
  return { id: `i${String(count).padStart(3, '0')}`, name, quantity, unit, checked: false, created_at, updated_at: created_at, ...(recipe ? { sourceRecipeIds: [recipe] } : {}), ...rest };
}
const EN: LineOptions = { language: 'en' };
const text = (line: ShoppingLine) => [line.name, amountText(line.amounts, 'en')].filter(Boolean).join(' · ') + (line.checked ? ' ✓' : '');
const list = (items: ShoppingListItem[]) => shoppingLines(items, EN).map(text);

describe('what combines by itself', () => {
  it('the list from the ticket, as a shopper would write it', () => {
    const items = [
      row('Fine sea salt', 1, 'tsp'),
      row('finely ground sea salt', 2, 'tsp'),
      row('Salt, for taste', 2 / 3, 'to taste'),
      row('black pepper', 1, 'tsp'),
      row('ground black pepper', 0.5, 'tsp'),
      row('salt, pepper, spices of choice', 2, 'to coat'),
      row('bell pepper, cored, seeded, membranes removed, cubed', 1),
      row('bell pepper', 2),
      row('onion, diced', 1),
      row('onion', 200, 'g'),
    ];
    const lines = shoppingLines(items, EN);
    expect(lines.map((line) => `${line.aisle}: ${text(line)}`)).toEqual([
      'produce: bell pepper · 3',
      'spices: black pepper · 1½ tsp',
      'spices: Fine sea salt · 3 tsp',
      'produce: onion · 1 + 200 g',
      'spices: salt, pepper, spices of choice',
    ]);
    expect(lines.map((line) => line.recipeCount)).toEqual([2, 2, 3, 2, 1]);
    expect(lines.every((line) => line.alike.length === 0)).toBe(true);
  });

  it('a loose name takes the specific one, when there is only one it could be', () => {
    expect(list([row('salt'), row('fine sea salt')])).toEqual(['fine sea salt']);
    expect(list([row('pepper', 1, 'tsp'), row('black pepper', 1, 'tsp')])).toEqual(['black pepper · 2 tsp']);
    expect(list([row('butter', 50, 'g'), row('unsalted butter', 50, 'g')])).toEqual(['unsalted butter · 100 g']);
    expect(list([row('salt'), row('fine sea salt'), row('flaky salt')])).toEqual(['fine sea salt', 'flaky salt', 'salt']);
  });

  it('an unknown food only goes with the very same name', () => {
    expect(list([row('guanciale', 100, 'g'), row('Guanciale', 50, 'g'), row('pancetta')])).toEqual(['guanciale · 150 g', 'pancetta']);
  });
});

describe('what stays separate', () => {
  it('two kinds, with "Combine" on offer', () => {
    for (const [a, b] of [['flaky salt', 'fine sea salt'], ['onion', 'red onion'], ['fresh parsley', 'parsley'], ['milk', 'whole milk'], ['בצל', 'בצל סגול']]) {
      const lines = shoppingLines([row(a), row(b)], EN);
      expect(lines).toHaveLength(2);
      expect(lines.map((line) => line.alike)).toEqual([[lines[1].id], [lines[0].id]]);
    }
  });

  it('different foods, with nothing on offer', () => {
    const pairs = [
      ['coconut milk', 'milk'], ['brown sugar', 'sugar'], ['peanut butter', 'butter'], ['sweet potato', 'potato'], ['garlic powder', 'garlic'],
      ['gluten-free flour', 'flour'], ['lactose-free milk', 'milk'], ['vegan butter', 'butter'], ['lemon juice', 'lemon'], ['salt and pepper', 'salt'],
      ['butter or oil', 'butter'], ['green onion', 'onion'], ['bell pepper', 'black pepper'], ['חלב קוקוס', 'חלב'], ['קמח ללא גלוטן', 'קמח'],
      ['leche de coco', 'leche'], ['коричневый сахар', 'сахар'], ['زبدة الفول السوداني', 'زبدة'],
    ];
    for (const [a, b] of pairs) {
      const lines = shoppingLines([row(a), row(b)], EN);
      expect([a, b, lines.length, lines.flatMap((line) => line.alike)]).toEqual([a, b, 2, []]);
    }
  });

  it('what is bought already: the food gets a fresh line', () => {
    const bought = row('onion', 2, null, { checked: true });
    expect(list([bought, row('onion, diced', 1)])).toEqual(['onion · 1', 'onion · 2 ✓']);
    expect(shoppingLines([bought, row('red onion')], EN).flatMap((line) => line.alike)).toEqual([]);
  });
});

describe('the cook’s own choice', () => {
  const apart = { lineGroup: KEPT_SEPARATE };

  it('"Keep separate" holds, also for the same food from the next recipe', () => {
    const items = [row('salt', 1, 'tsp', apart), row('fine sea salt', 2, 'tsp', apart)];
    expect(list(items)).toEqual(['fine sea salt · 2 tsp', 'salt · 1 tsp']);
    expect(list([...items, row('salt', 3, 'tsp')])).toEqual(['fine sea salt · 2 tsp', 'salt · 1 tsp', 'salt · 3 tsp']);
    expect(shoppingLines(items, EN)[0].alike).toHaveLength(1);
  });

  it('"Combine" holds, and the next one of either joins', () => {
    const together = { lineGroup: 'g1' };
    const items = [row('onion', 1, null, together), row('red onion', 2, null, together)];
    expect(list(items)).toEqual(['onion · 3']);
    expect(list([...items, row('red onions, sliced', 1)])).toEqual(['onion · 4']);
  });
});

describe('the app’s language', () => {
  const he: LineOptions = {
    language: 'he',
    names: recipeNames(
      [
        {
          id: 'soup',
          title: 'Soup',
          source_language: 'en',
          ingredients: [{ name: 'guanciale, diced', quantity: 1, unit: '' }, { name: 'onion, diced', quantity: 1, unit: '' }],
          translations: { he: { ingredients: [{ name: 'גואנצ׳לה, חתוכה לקוביות', quantity: 1, unit: '' }, { name: 'בצל, קצוץ', quantity: 1, unit: '' }] } },
        },
        { id: 'pasta', title: 'פסטה', source_language: 'he', ingredients: [{ name: 'גואנצ׳לה', quantity: 1, unit: '' }] },
        { id: 'new', title: 'Cake', source_language: 'en', ingredients: [{ name: 'mascarpone', quantity: 1, unit: '' }] },
      ],
      'he',
    ),
  };
  const shown = (items: ShoppingListItem[]) => shoppingLines(items, he).map((line) => line.name);

  it('shows a recipe’s items in it, and keeps the original for the tapped view', () => {
    const [line] = shoppingLines([row('onion, diced', 1, null, { recipe: 'soup' })], he);
    expect(line.name).toBe('בצל');
    expect(line.items[0].name).toBe('onion, diced');
  });

  it('joins two languages when a saved translation says it is the same', () => {
    expect(shown([row('guanciale, diced', 1, null, { recipe: 'soup' }), row('גואנצ׳לה', 1, null, { recipe: 'pasta' })])).toEqual(['גואנצ׳לה']);
  });

  it('shows the original when there is no translation yet, or the recipe is someone else’s', () => {
    expect(shown([row('mascarpone', 1, null, { recipe: 'new' })])).toEqual(['mascarpone']);
    expect(shown([row('onion, diced', 1, null, { recipe: 'not-mine' })])).toEqual(['onion']);
  });

  it('leaves what the cook typed as it was typed', () => {
    expect(shown([row('Onion, diced please', null, null, { recipe: null })])).toEqual(['Onion, diced please']);
    expect(shown([row('onion, diced', null, null, { recipe: null })])).toEqual(['onion, diced']);
  });
});

describe('adding to the list', () => {
  it('says what it joined and what stayed apart', () => {
    const existing = [row('onion'), row('salt', null, null, { lineGroup: KEPT_SEPARATE }), row('milk', 1, null, { checked: true })];
    const added = [row('onion, diced'), row('salt', null, null, { lineGroup: KEPT_SEPARATE }), row('milk'), row('bread')];
    expect(addedToLines(existing, added, EN)).toEqual({ joined: [{ name: 'onion', rest: [existing[0].id] }], separate: ['salt'], newLines: 3 });
  });

  it('knows while typing which line it is about', () => {
    const items = [row('fine sea salt'), row('red onion'), row('milk', 1, null, { checked: true })];
    const lines = shoppingLines(items, EN);
    const found = (name: string) => linesForName(name, items, lines, EN).map((line) => line.name);
    expect(found('Salt')).toEqual(['fine sea salt']);
    expect(found('onion')).toEqual([]);
    expect(found('milk')).toEqual([]);
    expect(found(' ')).toEqual([]);
  });
});

describe('changing a line', () => {
  it('starts from what is shown and sends only what changed', () => {
    const [line] = shoppingLines([row('onion, diced', 1), row('onion', 2)], EN);
    expect(editFields(line)).toEqual({ name: 'onion', quantity: 3, unit: null });
    expect(editPatch(line, editFields(line))).toEqual({});
    expect(editPatch(line, { name: 'shallots', quantity: 3, unit: '' })).toEqual({ name: 'shallots' });
    expect(editPatch(line, { name: 'onion', quantity: 4, unit: ' ' })).toEqual({ quantity: 4, unit: null });
  });

  it('leaves the amount empty when there are two, and drops a number that means nothing', () => {
    const [both] = shoppingLines([row('onion', 1), row('onion', 200, 'g')], EN);
    expect(editFields(both)).toEqual({ name: 'onion', quantity: null, unit: null });
    const [taste] = shoppingLines([row('salt', 2, 'to taste')], EN);
    expect(editFields(taste)).toEqual({ name: 'salt', quantity: null, unit: 'to taste' });
  });

  it('remembers what is always at home under every name recipes use', () => {
    const [line] = shoppingLines([row('ground black pepper, to taste'), row('פלפל שחור')], EN);
    expect(namesToKeep(line)).toEqual(['פלפל שחור', 'ground black pepper']);
  });
});
