import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

import { readSharedVersion, readSwaps, sharedSwapText, sharedVersionTitle } from './shareVersion';

/** The key and its variables. */
const t = ((key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key)) as unknown as TFunction;

describe('a shared version', () => {
  it('reads the swaps and the name, and drops everything else', () => {
    const answer = {
      name: ' Dana ',
      swaps: [{ from: 'Cream', to: 'Coconut milk', because: { kind: 'allergy' } }, { from: 'Peanuts', to: null }, { to: 'x' }, null, 'junk'],
      because: 'allergy',
    };
    expect(readSharedVersion(answer)).toEqual({
      name: 'Dana',
      swaps: [
        { from: 'Cream', to: 'Coconut milk' },
        { from: 'Peanuts', to: null },
      ],
    });
  });

  it('has no name when none was shared', () => {
    expect(readSharedVersion({ swaps: [] })).toEqual({ swaps: [] });
    expect(readSharedVersion({ swaps: [], name: '@@@' })).toEqual({ swaps: [] });
  });

  it('is nothing on an unchanged recipe and on links from before', () => {
    for (const value of [undefined, null, 'x', []]) expect(readSharedVersion(value)).toBeNull();
    expect(readSwaps(undefined)).toEqual([]);
  });

  it('writes the title and the swaps around the names, each in its own direction', () => {
    expect(sharedVersionTitle({}, t)).toBe('recipe.shareVersion.title');
    expect(sharedVersionTitle({ name: 'Dana' }, t)).toBe('recipe.shareVersion.titleNamed {"name":"\u2068Dana\u2069"}');
    expect(sharedSwapText({ from: 'Heavy cream', to: 'Coconut milk' }, t)).toBe(
      'madeYours.swap {"from":"\u2068heavy cream\u2069","to":"\u2068coconut milk\u2069"}',
    );
    expect(sharedSwapText({ from: 'Peanuts', to: null }, t)).toBe('madeYours.without {"from":"\u2068peanuts\u2069"}');
  });
});
