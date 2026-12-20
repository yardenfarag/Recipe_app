/** The Ask Pinch page of the admin area: the counts from `admin_ask_stats` and how they read. English only. */
import { formatPercent, num, plural } from './adminDashboard';
import { getAppLanguageLabel, isAppLanguageCode } from './appLanguages';

/** The details of an ask are deleted after 90 days, so there is no longer range. */
export const ASK_STATS_RANGES = [7, 30, 90] as const;
export type AskStatsRange = (typeof ASK_STATS_RANGES)[number];

export type AskCount = { label: string | null; count: number };

export type AskStats = {
  since: string;
  /** An ask that got questions and was sent again with the answers counts once. */
  asks: number;
  people: number;
  recipes: number;
  cost_usd: number;
  refused: number;
  imports: number;
  no_credits: number;
  daily_limit: number;
  failed: number;
  questions_asked: number;
  questions_followed: number;
  recipes_skipped: number;
  plain: number;
  reused: number;
  written_cost_usd: number | null;
  reused_cost_usd: number | null;
  written_ms: number | null;
  reused_ms: number | null;
  kept: number;
  dishes: { label: string; count: number; reused: number }[];
  /** Recipes whose ask left something out, so the dish was not saved. */
  dishes_hidden: number;
  cuisines: AskCount[];
  languages: AskCount[];
  servings: AskCount[];
  eaters: AskCount[];
  refusals: AskCount[];
  days: { date: string; recipes: number }[];
};

export type AskRankItem = { label: string; value: number; sub?: string };

/** What giving kept recipes saved: each one costs a reading instead of a whole recipe. Null until there is both. */
export function askReuseSavings({ reused, written_cost_usd, reused_cost_usd }: AskStats): number | null {
  if (!num(reused) || written_cost_usd == null) return null;
  return Math.max(0, num(reused) * (num(written_cost_usd) - num(reused_cost_usd)));
}

/** "41 s", or a dash when there is none. */
export function askSeconds(ms: number | null): string {
  if (ms == null) return '—';
  const seconds = num(ms) / 1000;
  return `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`;
}

/** How asks ended, the most common first. An ask still waiting for its answers is "Left at the questions". */
export function askOutcomes(stats: AskStats): AskRankItem[] {
  return [
    { label: 'Got a recipe', value: num(stats.recipes) },
    { label: 'Left at the questions', value: Math.max(0, num(stats.questions_asked) - num(stats.questions_followed)) },
    { label: 'Refused', value: num(stats.refused) },
    { label: 'Sent to import (a link or a whole recipe)', value: num(stats.imports) },
    { label: 'Out of credits', value: num(stats.no_credits) },
    { label: 'Reached the daily limit', value: num(stats.daily_limit) },
    { label: 'Failed', value: num(stats.failed) },
  ]
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);
}

export function askDishes({ dishes }: AskStats): AskRankItem[] {
  return dishes.map((dish) => ({
    label: dish.label,
    value: num(dish.count),
    sub: num(dish.reused) ? `${num(dish.reused)} given again` : undefined,
  }));
}

const EATERS: Record<string, string> = { people: 'Food', drink: 'Drinks', baby: 'Baby food', dog: 'Dog treats', cat: 'Cat treats' };

const REFUSALS: Record<string, string> = {
  not_food: 'Not about food',
  harmful: 'Harmful',
  instructions_only: 'Only tried to change the instructions',
  gibberish: 'Made no sense',
  cannabis: 'Cannabis',
  other_pet: 'A treat for another animal',
  writer_refused: 'Stopped while writing',
};

function named(items: AskCount[], name: (label: string) => string | undefined): AskRankItem[] {
  return items.map((item) => ({ label: name(item.label ?? '') ?? (item.label ?? '').replaceAll('_', ' '), value: num(item.count) }));
}

export const askCuisines = (stats: AskStats) => named(stats.cuisines, (label) => label);
export const askEaters = (stats: AskStats) => named(stats.eaters, (label) => EATERS[label]);
export const askRefusals = (stats: AskStats) => named(stats.refusals, (label) => REFUSALS[label]);
export const askServings = (stats: AskStats) => named(stats.servings, (label) => (label ? plural(num(label), 'serving') : 'Not said'));
export const askLanguages = (stats: AskStats) =>
  named(stats.languages, (label) => (isAppLanguageCode(label) ? getAppLanguageLabel(label) : undefined));

/** One line on the questions, or null when Pinch asked none. */
export function askQuestionsLine(stats: AskStats): string | null {
  const asked = num(stats.questions_asked);
  if (!asked) return null;
  const skipped = num(stats.recipes_skipped);
  const after = skipped ? ` ${plural(skipped, 'recipe')} came after skipping them.` : '';
  return `Pinch asked questions on ${plural(asked, 'ask')} (${formatPercent(asked, stats.asks)}).${after}`;
}
