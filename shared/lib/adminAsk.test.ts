import { describe, expect, it } from 'vitest';

import {
  askDishes, askEaters, askLanguages, askOutcomes, askQuestionsLine, askRefusals, askReuseSavings, askSeconds, askServings,
  type AskStats,
} from './adminAsk';

const stats = (fields: Partial<AskStats> = {}): AskStats => ({
  since: '2026-12-14T00:00:00Z', asks: 0, people: 0, recipes: 0, cost_usd: 0,
  refused: 0, imports: 0, no_credits: 0, daily_limit: 0, failed: 0,
  questions_asked: 0, questions_followed: 0, recipes_skipped: 0,
  plain: 0, reused: 0, written_cost_usd: null, reused_cost_usd: null, written_ms: null, reused_ms: null, kept: 0,
  dishes: [], dishes_hidden: 0, cuisines: [], languages: [], servings: [], eaters: [], refusals: [], days: [],
  ...fields,
});

const labels = (items: { label: string }[]) => items.map((item) => item.label);

describe('the Ask Pinch statistics', () => {
  it('lists how asks ended, without the empty ones and never below zero', () => {
    expect(askOutcomes(stats({ recipes: 3, refused: 5, questions_asked: 2, questions_followed: 1 }))).toEqual([
      { label: 'Refused', value: 5 },
      { label: 'Got a recipe', value: 3 },
      { label: 'Left at the questions', value: 1 },
    ]);
    // Trying again after an error sends the same answers twice.
    expect(askOutcomes(stats({ questions_asked: 1, questions_followed: 3 }))).toEqual([]);
  });

  it('works out what kept recipes saved, and nothing before there is a recipe to compare with', () => {
    expect(askReuseSavings(stats({ reused: 10, written_cost_usd: 0.04, reused_cost_usd: 0.0001 }))).toBeCloseTo(0.399);
    expect(askReuseSavings(stats({ reused: 0, written_cost_usd: 0.04 }))).toBeNull();
    expect(askReuseSavings(stats({ reused: 2 }))).toBeNull();
  });

  it('says labels in words', () => {
    const servings = [{ label: '2', count: 4 }, { label: null, count: 1 }, { label: '1', count: 1 }];
    expect(labels(askServings(stats({ servings })))).toEqual(['2 servings', 'Not said', '1 serving']);
    expect(labels(askLanguages(stats({ languages: [{ label: 'he', count: 1 }, { label: 'xx', count: 1 }] })))).toEqual(['Hebrew', 'xx']);
    expect(labels(askEaters(stats({ eaters: [{ label: 'dog', count: 1 }] })))).toEqual(['Dog treats']);
    const refusals = [{ label: 'harmful', count: 1 }, { label: 'some_new', count: 1 }];
    expect(labels(askRefusals(stats({ refusals })))).toEqual(['Harmful', 'some new']);
    const dishes = [{ label: 'shakshuka', count: 3, reused: 2 }, { label: 'pizza', count: 1, reused: 0 }];
    expect(askDishes(stats({ dishes })).map((item) => item.sub)).toEqual(['2 given again', undefined]);
    expect([askSeconds(38_800), askSeconds(1_716), askSeconds(null)]).toEqual(['39 s', '1.7 s', '—']);
  });

  it('sums up the questions', () => {
    expect(askQuestionsLine(stats())).toBeNull();
    expect(askQuestionsLine(stats({ asks: 8, questions_asked: 2, recipes_skipped: 1 }))).toBe(
      'Pinch asked questions on 2 asks (25%). 1 recipe came after skipping them.',
    );
  });
});
