/**
 * One batch of a label backfill: the admin functions that fill a label (diets and foods, courses, or the notes on what
 * looks wrong) on Hub cards and Library recipes not checked yet. A row is pending while its label is null.
 *
 * The database and the check are passed in, so the batch logic is tested without a network or a database
 * (labelBackfill_test.ts). backfill-diets, backfill-courses and backfill-checks wire in Supabase.
 */

import type { LlmUsageSnapshot } from '../../llm/pricing.ts';
import type { DietsRecipeInput } from './recipeDiets.ts';

export const MAX_LABEL_BACKFILL_BATCH = 20;

export type PendingRow = { id: string } & DietsRecipeInput & { servings?: unknown };

export interface LabelBackfillDb<Label> {
  /** Rows without the label and id > after, ordered by id, at most `limit`. */
  fetchPending(after: string | null, limit: number): Promise<PendingRow[]>;
  /** Rows still without it, for a dry run. */
  countPending(): Promise<number>;
  /** Writes only if the label is still null; returns false when someone else got there first. */
  save(id: string, label: Label): Promise<boolean>;
}

/** One check. `label` is null when it failed. */
export type DeriveLabelFn<Label> = (
  row: PendingRow,
) => Promise<{ label: Label | null; usages: LlmUsageSnapshot[]; error?: string }>;

export type LabelBackfillResult = {
  scanned: number;
  /** Rows that now have a label (including an empty one). */
  updated: number;
  /** Rows the task could not check. They stay null and are not retried in this pass. */
  stillNull: number;
  /** Rows another writer filled between our read and our write. */
  skipped: number;
  /** Pass this as `after` for the next batch; null when done. */
  nextCursor: string | null;
  usages: LlmUsageSnapshot[];
  errors: string[];
};

export function clampLabelBatchSize(value: unknown): number {
  const n = typeof value === 'number' && Number.isInteger(value) ? value : MAX_LABEL_BACKFILL_BATCH;
  return Math.min(Math.max(n, 1), MAX_LABEL_BACKFILL_BATCH);
}

/** Runs one batch. Never throws for a single bad row; a failed row is reported and stays null. */
export async function runLabelBackfillBatch<Label>(
  db: LabelBackfillDb<Label>,
  derive: DeriveLabelFn<Label>,
  options: { after: string | null; limit: number },
): Promise<LabelBackfillResult> {
  const rows = await db.fetchPending(options.after, options.limit);
  const result: LabelBackfillResult = {
    scanned: rows.length,
    updated: 0,
    stillNull: 0,
    skipped: 0,
    nextCursor: rows.length === options.limit ? rows[rows.length - 1].id : null,
    usages: [],
    errors: [],
  };

  for (const row of rows) {
    const derived = await derive(row);
    result.usages.push(...derived.usages);
    if (derived.error) result.errors.push(`${row.id}: ${derived.error}`);
    if (derived.label === null) {
      result.stillNull += 1;
      continue;
    }
    try {
      if (await db.save(row.id, derived.label)) result.updated += 1;
      else result.skipped += 1;
    } catch (error) {
      result.stillNull += 1;
      result.errors.push(`${row.id}: save failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return result;
}
