import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';

import { cookCountAfter, cookCountOf, cookedLine, cookedTileLabel, isNewCook } from './cooks';

const t = ((key: string, values?: Record<string, unknown>) =>
  `${key}${values ? ` ${JSON.stringify(values)}` : ''}`) as unknown as TFunction;

const FRIDAY = '2026-12-04T18:00:00Z';

describe('cook counts', () => {
  it('is 0 until the recipe is cooked, and at least 1 once there is a last time', () => {
    expect(cookCountOf({})).toBe(0);
    expect(cookCountOf({ cook_count: 3 })).toBe(0);
    expect(cookCountOf({ last_cooked_at: FRIDAY })).toBe(1);
    expect(cookCountOf({ last_cooked_at: FRIDAY, cook_count: 0 })).toBe(1);
    expect(cookCountOf({ last_cooked_at: FRIDAY, cook_count: 4 })).toBe(4);
  });

  it('counts another cook only an hour or more after the last', () => {
    expect(isNewCook(undefined, FRIDAY)).toBe(true);
    expect(isNewCook(FRIDAY, FRIDAY)).toBe(false);
    expect(isNewCook(FRIDAY, '2026-12-04T18:59:59Z')).toBe(false);
    expect(isNewCook(FRIDAY, '2026-12-04T19:00:00Z')).toBe(true);
    expect(isNewCook(FRIDAY, '2026-12-03T18:00:00Z')).toBe(false);
  });

  it('adds one for a new cook and keeps the count for the same one', () => {
    expect(cookCountAfter({}, FRIDAY)).toBe(1);
    expect(cookCountAfter({ last_cooked_at: FRIDAY, cook_count: 1 }, '2026-12-04T18:05:00Z')).toBe(1);
    expect(cookCountAfter({ last_cooked_at: FRIDAY, cook_count: 1 }, '2026-12-06T18:00:00Z')).toBe(2);
  });
});

describe('cooked labels', () => {
  it('a tile says when after the first cook, then how many times', () => {
    expect(cookedTileLabel({}, t, 'en')).toBeNull();
    expect(cookedTileLabel({ last_cooked_at: FRIDAY, cook_count: 1 }, t, 'en')).toBe('recipe.cookedShort {"date":"Dec 4"}');
    expect(cookedTileLabel({ last_cooked_at: FRIDAY, cook_count: 4 }, t, 'en')).toBe('recipe.cookedTimes {"count":4}');
  });

  it('the recipe page says how many times, when, and the note', () => {
    expect(cookedLine({}, t, 'en')).toBe('');
    expect(cookedLine({ last_cooked_at: FRIDAY }, t, 'en')).toBe('recipe.cookedOn {"date":"Dec 4"}');
    expect(cookedLine({ last_cooked_at: FRIDAY, cook_count: 2, cook_note: ' less salt ' }, t, 'en')).toBe(
      'recipe.cookedTimes {"count":2} · recipe.cookedOnWithNote {"date":"Dec 4","note":"less salt"}',
    );
  });
});
