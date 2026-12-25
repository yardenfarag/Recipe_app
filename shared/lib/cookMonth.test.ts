import { describe, expect, it } from 'vitest';

import {
  cookMonthCard,
  monthDishes,
  monthName,
  nextMonth,
  previousMonth,
  summarizeMonth,
  weekStreak,
  withJustCooked,
  type Cook,
} from './cookMonth';

/** Noon on the machine's own clock, as the app would see it. */
const cook = (day: string, recipe_id: string | null = 'soup'): Cook => ({ recipe_id, cooked_at: new Date(`${day}T12:00:00`).toISOString() });
const MONDAY = 1 as const;
const SUNDAY = 0 as const;

describe('months', () => {
  it('step over the ends of years and short months', () => {
    expect(previousMonth('2027-01')).toBe('2026-12');
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-01')).toBe('2027-02');
    expect(nextMonth('2027-02')).toBe('2027-03');
  });

  it('have a name that can start a line', () => {
    expect(monthName('2026-11', 'en')).toBe('November');
    expect(monthName('2026-11', 'es')).toBe('Noviembre');
  });
});

describe('summarizeMonth', () => {
  it('counts meals, deleted recipes too, and what was cooked for the first time ever', () => {
    const cooks = [cook('2026-12-20', 'pie'), cook('2026-12-12', 'soup'), cook('2026-12-03', null), cook('2026-11-02', 'soup')];
    expect(summarizeMonth(cooks, '2026-12', MONDAY)).toMatchObject({ meals: 3, firstTime: 1, bestWeek: null });
    expect(summarizeMonth(cooks, '2026-11', MONDAY)).toMatchObject({ meals: 1, firstTime: 1 });
  });

  it('finds the best week in the week of the language, cut to the month', () => {
    // Sunday 29 November to Saturday 5 December.
    const cooks = [cook('2026-11-30'), cook('2026-12-01'), cook('2026-12-05'), cook('2026-12-06'), cook('2026-12-20')];
    expect(summarizeMonth(cooks, '2026-12', SUNDAY).bestWeek).toEqual({ from: '2026-12-01', to: '2026-12-05', meals: 2 });
    expect(summarizeMonth(cooks, '2026-12', MONDAY).bestWeek).toEqual({ from: '2026-12-01', to: '2026-12-06', meals: 3 });
  });
});

describe('weekStreak', () => {
  // Thursday.
  const today = '2026-12-24';

  it('counts weeks in a row, and a week not cooked in yet does not end it', () => {
    expect(weekStreak([cook('2026-12-22'), cook('2026-12-15'), cook('2026-12-14'), cook('2026-12-08')], today, MONDAY)).toBe(3);
    expect(weekStreak([cook('2026-12-15'), cook('2026-12-08')], today, MONDAY)).toBe(2);
  });

  it('is nothing to show for one week, or once a whole week was missed', () => {
    expect(weekStreak([cook('2026-12-22')], today, MONDAY)).toBe(0);
    expect(weekStreak([cook('2026-12-08'), cook('2026-12-01')], today, MONDAY)).toBe(0);
    expect(weekStreak([], today, MONDAY)).toBe(0);
  });
});

describe('cookMonthCard', () => {
  const at = (today: string, recapSeen: string | null = null) => ({ today, weekStart: MONDAY, recapSeen });

  it('shows nothing until something was cooked', () => {
    expect(cookMonthCard([], at('2026-12-24'))).toBeNull();
    expect(cookMonthCard([cook('2026-10-10')], at('2026-12-24'))).toBeNull();
  });

  it('starts a month with the last one, until it was seen or the month is under way', () => {
    const cooks = [cook('2026-12-01'), cook('2026-11-20'), cook('2026-11-10')];
    expect(cookMonthCard(cooks, at('2026-12-02'))).toMatchObject({ kind: 'recap', month: '2026-11', meals: 2, streak: 0 });
    expect(cookMonthCard(cooks, at('2026-12-02', '2026-11'))).toMatchObject({ kind: 'now', month: '2026-12', meals: 1 });
    expect(cookMonthCard(cooks, at('2026-12-11'))).toMatchObject({ kind: 'now' });
    expect(cookMonthCard([cook('2026-12-01')], at('2026-12-02'))).toMatchObject({ kind: 'now' });
  });
});

describe('withJustCooked', () => {
  const recipe = (id: string, last_cooked_at?: string) => ({ id, last_cooked_at });

  it('adds a cook the record does not have yet, once', () => {
    const cooks = [cook('2026-12-01', 'soup')];
    const later = cook('2026-12-20').cooked_at;
    expect(withJustCooked(cooks, [recipe('soup', later), recipe('pie', later), recipe('cake')])).toHaveLength(3);
    expect(withJustCooked(cooks, [recipe('soup', cooks[0].cooked_at)])).toBe(cooks);
  });
});

describe('monthDishes', () => {
  it('is one line a recipe with the latest photo, and the deleted ones last', () => {
    const soup = { id: 'soup' };
    const rows = [
      { ...cook('2026-12-20', null), photo_url: 'gone.jpg', recipe: null },
      { ...cook('2026-12-18'), photo_url: null, recipe: soup },
      { ...cook('2026-12-10'), photo_url: 'mine.jpg', recipe: soup },
      { ...cook('2026-12-02', null), photo_url: null, recipe: null },
    ];
    expect(monthDishes(rows)).toEqual([
      { recipe: soup, times: 2, lastCookedAt: rows[1].cooked_at, photo: 'mine.jpg' },
      { recipe: null, times: 2, lastCookedAt: rows[0].cooked_at, photo: null },
    ]);
  });
});
