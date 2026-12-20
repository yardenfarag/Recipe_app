/**
 * Fills calories, time, cost, effort and tags on full Hub cards and Library recipes that lack them, and servings the source
 * didn't give (missingEstimates.ts).
 *
 * fill-recipe-estimates runs this from a cron job. It catches what extract-recipe couldn't fill before it
 * answered (out of time, a failed call), recipes saved before Dec 2026, and any other path that saves a full
 * recipe without them. Each row is tried once (`estimates_tried_at`), so a recipe the model can't estimate isn't
 * asked about every run.
 *
 * The database and the task are passed in, so this is tested without either (estimatesSweep_test.ts).
 */

import { AppError } from '../../core/errors.ts';
import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import {
  type EstimatePatch,
  type EstimateSource,
  type MissingEstimateField,
  missingEstimates,
  patchedFields,
} from './missingEstimates.ts';

export type EstimatesSweepTable = 'recipe_cards' | 'recipes';

export interface EstimatesSweepRow extends EstimateSource {
  id: string;
  calories: number | null;
  estimated_time_minutes: number | null;
  cost_estimate: string | null;
  effort_level: string | null;
  tags: string[] | null;
  treat_for?: string[] | null;
  /** Library recipes only. With `treat_for`, it says when no tags is on purpose (tagsLeftOut). */
  inspired_by?: unknown;
  /** Library recipes only: fields the cook set by hand are never estimated. */
  locked_fields?: string[] | null;
  /** Library recipes only: filled fields come off it. */
  missing_fields?: string[] | null;
}

export interface EstimatesSweepDb {
  /** Full rows missing any of them, not tried yet, newest first, at most `limit`. */
  fetchPending(limit: number): Promise<EstimatesSweepRow[]>;
  /**
   * Writes the patch and marks the row tried, only while every patched field still holds what we read (empty, or
   * the model's 0 calories); false when the row changed between our read and our write.
   */
  save(row: EstimatesSweepRow, patch: EstimatePatch): Promise<boolean>;
  /** Marks the row tried without changing anything else. */
  markTried(id: string): Promise<void>;
}

export type EstimateRowFn = (
  row: EstimatesSweepRow,
  fields: MissingEstimateField[],
) => Promise<{ patch: EstimatePatch; usage: LlmUsageSnapshot | null }>;

export interface EstimatesSweepResult {
  scanned: number;
  updated: number;
  /** Tried, but the model settled none of the missing fields (or they're all locked). */
  unfilled: number;
  /** Rows that changed between our read and our write. */
  skipped: number;
  /** Left untried: the run's time ran out or the provider is out of credit. */
  deferred: number;
  usages: LlmUsageSnapshot[];
  errors: string[];
}

/** OpenRouter answers 402 when the prepaid balance is spent (FetchError details.status). */
function isOutOfCredit(error: unknown): boolean {
  if (error instanceof AppError && error.details?.status === 402) return true;
  return error instanceof Error && /status=402\b/.test(error.message);
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);

/**
 * One run over one table. Never throws for a single row: a failed call marks the row tried (so one bad recipe
 * can't use up every run), except when the provider is out of credit, which stops the run and leaves the rest
 * for later. Rows go `concurrency` at a time; none starts after `stopAt`.
 */
export async function runEstimatesSweep(
  db: EstimatesSweepDb,
  estimate: EstimateRowFn,
  options: { limit: number; concurrency: number; stopAt: number; now?: () => number },
): Promise<EstimatesSweepResult> {
  const now = options.now ?? Date.now;
  const rows = await db.fetchPending(options.limit);
  const result: EstimatesSweepResult = {
    scanned: rows.length,
    updated: 0,
    unfilled: 0,
    skipped: 0,
    deferred: 0,
    usages: [],
    errors: [],
  };
  let stopped = false;

  const one = async (row: EstimatesSweepRow) => {
    const fields = missingEstimates(row, row.locked_fields ?? []);
    if (fields.length === 0) {
      await db.markTried(row.id);
      result.unfilled += 1;
      return;
    }
    let patch: EstimatePatch;
    try {
      const estimated = await estimate(row, fields);
      if (estimated.usage) result.usages.push(estimated.usage);
      patch = estimated.patch;
    } catch (error) {
      if (isOutOfCredit(error)) {
        stopped = true;
        result.deferred += 1;
        result.errors.push('stopped: the model provider reported 402 (out of credit)');
        return;
      }
      result.errors.push(`${row.id}: ${message(error)}`);
      await db.markTried(row.id);
      result.unfilled += 1;
      return;
    }
    if (patchedFields(patch).length === 0) {
      await db.markTried(row.id);
      result.unfilled += 1;
      return;
    }
    if (await db.save(row, patch)) {
      result.updated += 1;
    } else {
      await db.markTried(row.id);
      result.skipped += 1;
    }
  };

  for (let i = 0; i < rows.length; i += options.concurrency) {
    const chunk = rows.slice(i, i + options.concurrency);
    if (stopped || now() >= options.stopAt) {
      result.deferred += rows.length - i;
      break;
    }
    await Promise.all(
      chunk.map((row) =>
        one(row).catch((error) => {
          result.errors.push(`${row.id}: save failed: ${message(error)}`);
        })
      ),
    );
  }
  return result;
}

/** missing_fields after a patch: the filled fields come off. */
export function remainingMissingFields(missing: string[] | null | undefined, patch: EstimatePatch): string[] {
  const filled: string[] = patchedFields(patch);
  return (missing ?? []).filter((field) => !filled.includes(field));
}
