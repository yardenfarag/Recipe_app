/**
 * Gives the recipes and Hub cards saved before headings existed their parts (workOutParts.ts). The migration
 * 20261214200000_fill_ingredient_parts queued every one that lists an ingredient twice; fill-ingredient-parts works
 * the queue off. A row leaves the queue once the model answered, whatever the answer, or after three failed tries.
 *
 * The database and the task are passed in, so this is tested without either (partsSweep_test.ts).
 */

import { AppError } from '../../core/errors.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import { needsParts, type PartsSource, type WorkedOutParts } from './workOutParts.ts';

export interface PartsSweepRow extends PartsSource {
  source: 'card' | 'recipe';
  id: string;
}

export interface PartsSweepDb {
  fetchQueued(limit: number): Promise<PartsSweepRow[]>;
  /** Writes the headings on the row and its translations; false when its ingredients changed since the read. */
  save(row: PartsSweepRow, worked: WorkedOutParts): Promise<boolean>;
  removeFromQueue(row: PartsSweepRow): Promise<void>;
  /** A failed call or a refused write: the row goes to the back of the queue, and off it after its third. */
  countFailure(row: PartsSweepRow): Promise<void>;
}

export interface PartsSweepResult {
  scanned: number;
  updated: number;
  /** One dish without parts, or an answer we couldn't use. */
  withoutParts: number;
  failed: number;
  /** Changed by the cook since the read; asked about again later. */
  skipped: number;
  /** Left for the next run: out of time or out of credit. */
  deferred: number;
  usages: LlmUsageSnapshot[];
  errors: string[];
}

function isOutOfCredit(error: unknown): boolean {
  if (error instanceof AppError && error.details?.status === 402) return true;
  return error instanceof Error && /status=402\b/.test(error.message);
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/** One run. Never throws for a single row, and stops at the first 402: every later call would fail too. */
export async function runPartsSweep(
  db: PartsSweepDb,
  work: (row: PartsSweepRow) => Promise<{ parts: WorkedOutParts | null; usage: LlmUsageSnapshot | null }>,
  options: { limit: number; concurrency: number; stopAt: number; now?: () => number },
): Promise<PartsSweepResult> {
  const now = options.now ?? Date.now;
  const rows = await db.fetchQueued(options.limit);
  const result: PartsSweepResult = {
    scanned: rows.length,
    updated: 0,
    withoutParts: 0,
    failed: 0,
    skipped: 0,
    deferred: 0,
    usages: [],
    errors: [],
  };
  let stopped = false;

  const one = async (row: PartsSweepRow) => {
    let worked: WorkedOutParts | null = null;
    // Edited since it was queued: it may have headings by now, or no repeat.
    if (needsParts(row.ingredients)) {
      try {
        const answer = await work(row);
        if (answer.usage) result.usages.push(answer.usage);
        worked = answer.parts;
      } catch (error) {
        if (isOutOfCredit(error)) {
          stopped = true;
          result.deferred += 1;
          result.errors.push('stopped: the model provider reported 402 (out of credit)');
          return;
        }
        result.errors.push(`${row.id}: ${message(error)}`);
        result.failed += 1;
        await db.countFailure(row);
        return;
      }
    }
    if (worked && !(await db.save(row, worked))) {
      result.skipped += 1;
      await db.countFailure(row);
      return;
    }
    if (worked) result.updated += 1;
    else result.withoutParts += 1;
    await db.removeFromQueue(row);
  };

  for (let i = 0; i < rows.length; i += options.concurrency) {
    if (stopped || now() >= options.stopAt) {
      result.deferred += rows.length - i;
      break;
    }
    await Promise.all(
      rows.slice(i, i + options.concurrency).map((row) =>
        one(row).catch((error) => {
          result.errors.push(`${row.id}: database: ${message(error)}`);
        })
      ),
    );
  }
  return result;
}
