import { describe, expect, it } from 'vitest';

import type { CookEvent } from '../../types/event';
import type { TFunction } from 'i18next';
import { changesMenu, countdownText, daysBetween, detailsOf, dishesToList, eventDateText, isDishGone, newEventDetails, splitEvents, suggestedDate } from './eventView';
import type { MenuDish, MenuView } from './menu';
import type { ShoppingDish } from './shopping';

const event = (id: string, date: string): CookEvent => ({
  id,
  name: id,
  date,
  people: 6,
  needs: [],
  courses: { starter: 1, main: 2, side: 1, dessert: 1 },
  missingAppliances: [],
  dishes: [],
  share: null,
});
const t = ((key: string, values?: Record<string, unknown>) => [key, values?.count].filter((part) => part != null).join(' ')) as unknown as TFunction;

describe('when an event is', () => {
  it('counts calendar days, also across a clock change', () => {
    expect(daysBetween('2026-12-13', '2026-12-18')).toBe(5);
    expect(daysBetween('2026-03-26', '2026-03-28')).toBe(2);
    expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2);
  });

  it('says today, tomorrow or how many days', () => {
    const on = (date: string) => countdownText(event('x', date), '2026-12-13', t);
    expect(on('2026-12-13')).toBe('events.isToday');
    expect(on('2026-12-14')).toBe('events.isTomorrow');
    expect(on('2026-12-18')).toBe('events.isInDays 5');
  });

  it('puts the nearest first, and the latest of the past ones', () => {
    const { upcoming, past } = splitEvents([event('c', '2026-12-20'), event('a', '2026-11-01'), event('b', '2026-12-13'), event('z', '2026-12-01')], '2026-12-13');
    expect(upcoming.map((one) => one.id)).toEqual(['b', 'c']);
    expect(past.map((one) => one.id)).toEqual(['z', 'a']);
  });

  it('names the year only when it could be mistaken', () => {
    expect(eventDateText('2026-12-18', 'en', '2026-12-13')).toBe('Friday, December 18');
    expect(eventDateText('2027-01-02', 'en', '2026-12-13')).toBe('Saturday, January 2');
    expect(eventDateText('2025-01-02', 'en', '2026-12-13')).toContain('2025');
  });

  it('suggests the coming Friday, never today', () => {
    expect(suggestedDate('2026-12-13')).toBe('2026-12-18');
    expect(suggestedDate('2026-12-18')).toBe('2026-12-25');
  });
});

describe('a new event', () => {
  it('starts with nothing assumed when the kitchen could not be read', () => {
    expect(newEventDetails('2026-12-13', null, null)).toMatchObject({ needs: [], missingAppliances: [], people: 6 });
  });
});

describe('changing an event', () => {
  it('looks for dishes again only when its rules changed', () => {
    const before = detailsOf({ ...event('x', '2026-12-18'), missingAppliances: ['oven', 'grill'] });
    expect(changesMenu(before, { ...before, name: 'Lunch', date: '2026-12-19', people: 12, missingAppliances: ['grill', 'oven'] })).toBe(false);
    expect(changesMenu(before, { ...before, missingAppliances: [] })).toBe(true);
    expect(changesMenu(before, { ...before, courses: { ...before.courses, main: 3 } })).toBe(true);
    expect(changesMenu(before, { ...before, needs: [{ kind: 'diet', key: 'vegan', guests: 1 }] })).toBe(true);
  });
});

describe('what still has to go on the shopping list', () => {
  const on = (id: string, listedTimes: number | null) => ({ id, listedAt: listedTimes == null ? null : '2026-12-14', listedTimes });
  const view = { dishes: [on('new', null), on('enough', 2), on('less', 3), on('more', 1.5)] } as unknown as MenuView;
  const dishes = ['new', 'enough', 'less', 'more'].map((id) => ({ id, times: 2 }) as ShoppingDish);
  const left = (everything?: boolean) => dishesToList(view, dishes, everything).map((dish) => [dish.id, dish.times]);

  it('is the new dishes, and only the difference when more guests come', () => {
    expect(left()).toEqual([['new', 2], ['more', 0.5]]);
  });

  it('is everything when asked', () => {
    expect(left(true)).toEqual([['new', 2], ['enough', 2], ['less', 2], ['more', 2]]);
  });
});

describe('a dish whose recipe is gone', () => {
  const dish = (id: string, candidate: unknown = null) => ({ id, candidate }) as MenuDish;
  const row = (id: string, cardId: string | null) => ({ id, course: 'main' as const, position: 0, title: id, recipeId: null, cardId, addedByHost: false, listedAt: null, listedTimes: null });

  it('is only called gone once the recipes were read', () => {
    const menu = { dishes: [row('a', 'card')] };
    expect(isDishGone(dish('a'), menu, false)).toBe(false);
    expect(isDishGone(dish('a'), menu, true)).toBe(true);
    expect(isDishGone(dish('a', {}), menu, true)).toBe(false);
    // Its row points nowhere any more.
    expect(isDishGone(dish('b'), { dishes: [row('b', null)] }, false)).toBe(true);
  });
});
