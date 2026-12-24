/**
 * Gives saved recipes and Hub cards the amounts their source left out (guessAmounts.ts, ADR 047): recipes from before
 * Dec 2026, imports that ran out of time, and ingredients that came in blank with a swap or an adaptation.
 * fill-recipe-estimates runs it after the estimates, because a guess is for the recipe's servings.
 *
 * A row that keeps a blank is tried up to three times, an hour apart, per set of ingredients (`amounts_tries`, cleared by
 * the database when they change). The database and the task are passed in, so this is tested without either (guessSweep_test.ts).
 */

import { AppError } from '../../core/errors.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import type { AmountGuess } from '../amountGuess.ts';
import type { guessAmounts, GuessSource } from './guessAmounts.ts';

export interface GuessSweepRow extends GuessSource {
  id: string;
  /** The ingredients and servings it was read with. */
  version: string;
}

export interface GuessSweepDb {
  /** Rows with blank amounts that are due: never tried first, newest first. */
  fetchPending(limit: number): Promise<GuessSweepRow[]>;
  /** Adds the guesses and marks the row tried, only while it is still the version we read. False when it changed. */
  save(row: GuessSweepRow, guesses: Map<number, AmountGuess>): Promise<boolean>;
}

export interface GuessSweepResult {
  scanned: number;
  updated: number;
  /** Tried, with no usable guess. */
  unfilled: number;
  /** Changed between our read and our write: picked up again next run. */
  skipped: number;
  /** Left untried: the run's time ran out or the provider is out of credit. */
  deferred: number;
  usages: LlmUsageSnapshot[];
  errors: string[];
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);
const outOfCredit = (error: unknown) =>
  (error instanceof AppError && error.details?.status === 402) || /status=402\b/.test(message(error));

/** One run over one table, `concurrency` rows at a time; none starts after `stopAt`. Never throws for a single row. */
export async function runGuessSweep(
  db: GuessSweepDb,
  guess: typeof guessAmounts,
  options: { limit: number; concurrency: number; stopAt: number; timeoutMs?: number },
): Promise<GuessSweepResult> {
  const result: GuessSweepResult = { scanned: 0, updated: 0, unfilled: 0, skipped: 0, deferred: 0, usages: [], errors: [] };
  if (Date.now() >= options.stopAt) return result;
  const rows = await db.fetchPending(options.limit);
  result.scanned = rows.length;
  let stopped = false;

  const one = async (row: GuessSweepRow) => {
    let guesses = new Map<number, AmountGuess>();
    try {
      const answer = await guess(row, { timeoutMs: options.timeoutMs });
      if (answer.usage) result.usages.push(answer.usage);
      guesses = answer.guesses;
    } catch (error) {
      if (outOfCredit(error)) {
        stopped = true;
        result.deferred += 1;
        result.errors.push('stopped: the model provider reported 402 (out of credit)');
        return;
      }
      // Marked tried below, so one bad recipe can't use up every run.
      result.errors.push(`${row.id}: ${message(error)}`);
    }
    if (!(await db.save(row, guesses))) result.skipped += 1;
    else if (guesses.size > 0) result.updated += 1;
    else result.unfilled += 1;
  };

  for (let i = 0; i < rows.length; i += options.concurrency) {
    if (stopped || Date.now() >= options.stopAt) {
      result.deferred += rows.length - i;
      break;
    }
    await Promise.all(
      rows.slice(i, i + options.concurrency).map((row) =>
        one(row).catch((error) => {
          result.errors.push(`${row.id}: save failed: ${message(error)}`);
        })
      ),
    );
  }
  return result;
}
