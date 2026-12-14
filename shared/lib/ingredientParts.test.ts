import { describe, expect, it } from 'vitest';

import { alsoUsedIn, alsoUsedInLabel, groupByHeading, ingredientHeadings, repeatAmount, repeatsInPlainList } from './ingredientParts';

const row = (name: string, part?: string) => ({ name, ...(part === undefined ? {} : { part }) });
const CABBAGE = 'For the cabbage';
const CHICKEN = 'For the chicken';

describe('ingredientHeadings', () => {
  it('shows each heading once, above its first row', () => {
    expect(ingredientHeadings([row('oil', CABBAGE), row('salt', CABBAGE), row('oil', CHICKEN)])).toEqual([CABBAGE, null, CHICKEN]);
  });

  it('a plain list has none, and a row an older app added stays under the heading above it', () => {
    expect(ingredientHeadings([row('oil'), row('salt', '')])).toEqual([null, null]);
    expect(ingredientHeadings([row('oil', CABBAGE), row('pepper'), row('salt', CABBAGE), row('oil', CHICKEN)])).toEqual([CABBAGE, null, null, CHICKEN]);
    expect(ingredientHeadings([row('flour'), row('tomato', 'Sauce')])).toEqual([null, 'Sauce']);
  });
});

describe('alsoUsedIn', () => {
  it('marks the first row of an ingredient another part uses, and only that one', () => {
    const rows = [row('Olive oil, divided', CABBAGE), row('cabbage', CABBAGE), row('olive oil', CHICKEN), row('chicken', CHICKEN)];
    expect(alsoUsedIn(rows)).toEqual([[CHICKEN], [], [], []]);
  });

  it('lists every later part once', () => {
    expect(alsoUsedIn([row('salt', 'A'), row('salt', 'B'), row('salt', 'B'), row('salt', 'C')])).toEqual([['B', 'C'], [], [], []]);
  });

  it('says nothing for a repeat in one part, or in a plain list', () => {
    expect(alsoUsedIn([row('salt', 'A'), row('salt', 'A'), row('egg', 'B')])).toEqual([[], [], []]);
    expect(alsoUsedIn([row('salt'), row('salt')])).toEqual([[], []]);
  });
});

describe('repeatsInPlainList', () => {
  const own = { repeatOf: null, note: null };

  it('puts a repeat under the first row, with what its name adds', () => {
    const rows = [row('soy sauce, divided'), row('beef'), row('Soy sauce (for marinade)'), row('soy sauce')];
    expect(repeatsInPlainList(rows)).toEqual([own, own, { repeatOf: 0, note: 'for marinade' }, { repeatOf: 0, note: null }]);
    expect(repeatsInPlainList([row('garlic, minced'), row('garlic, minced')])[1]).toEqual({ repeatOf: 0, note: null });
    expect(repeatsInPlainList([row('מלח'), row('מלח, לתיבול (בסוף)')])[1]).toEqual({ repeatOf: 0, note: 'לתיבול (בסוף)' });
  });

  it('adds a plus only to an amount with no note: a noted one can be a share of the first', () => {
    expect(repeatAmount('½ tbsp', null)).toBe('+ ½ tbsp');
    expect(repeatAmount('½ cup', 'for marinade')).toBe('½ cup');
    expect(repeatAmount('', null)).toBe('');
  });

  it('leaves a recipe with headings as it is, and rows without a name', () => {
    expect(repeatsInPlainList([row('oil', CABBAGE), row('oil', CABBAGE), row('oil', CHICKEN)])).toEqual([own, own, own]);
    expect(repeatsInPlainList([row(''), row('')])).toEqual([own, own]);
  });
});

describe('alsoUsedInLabel', () => {
  const t = (key: string, { part }: { part: string }) => `${key}|${part}`;

  it('reads on from a heading that starts with "for", in any case', () => {
    expect(alsoUsedInLabel(t, [CHICKEN])).toBe('recipe.alsoForPart|for the chicken');
    expect(alsoUsedInLabel(t, ['FOR THE CHICKEN'])).toBe('recipe.alsoForPart|for the chicken');
    expect(alsoUsedInLabel(t, ['Para el pollo', 'Para la salsa'])).toBe('recipe.alsoForPart|para el pollo, para la salsa');
    expect(alsoUsedInLabel(t, ['Для курицы'])).toBe('recipe.alsoForPart|для курицы');
  });

  it('names any other heading as it is', () => {
    expect(alsoUsedInLabel(t, ['Cream Cheese Frosting'])).toBe('recipe.alsoInPart|Cream Cheese Frosting');
    expect(alsoUsedInLabel(t, [CHICKEN, 'Dressing'])).toBe('recipe.alsoForPart|for the chicken, Dressing');
    expect(alsoUsedInLabel(t, ['Dressing', CHICKEN])).toBe('recipe.alsoInPart|Dressing, for the chicken');
    expect(alsoUsedInLabel(t, ['לעוף'])).toBe('recipe.alsoInPart|לעוף');
    expect(alsoUsedInLabel(t, [])).toBeNull();
  });
});

describe('groupByHeading', () => {
  it('keeps each row its place in the whole list', () => {
    expect(groupByHeading(['a', 'b', 'c'], [null, 'Sauce', null])).toEqual([
      { heading: null, rows: [{ row: 'a', index: 0 }] },
      { heading: 'Sauce', rows: [{ row: 'b', index: 1 }, { row: 'c', index: 2 }] },
    ]);
  });
});
