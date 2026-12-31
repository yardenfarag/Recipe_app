import { handler } from '../_shared/core/handler.ts';
import { type Db, toJson } from '../_shared/core/supabaseAdmin.ts';
import { SINGLE_PORTION_MAX_CALORIES } from '../_shared/recipes/calories.ts';
import {
  type EstimatesSweepDb,
  type EstimatesSweepRow,
  type EstimatesSweepTable,
  remainingMissingFields,
  runEstimatesSweep,
} from '../_shared/recipes/enrich/estimatesSweep.ts';
import { guessAmounts } from '../_shared/recipes/enrich/guessAmounts.ts';
import { type GuessSweepDb, type GuessSweepRow, runGuessSweep } from '../_shared/recipes/enrich/guessSweep.ts';
import { estimateMissing } from '../_shared/recipes/enrich/missingEstimates.ts';
import { estimateRecipeFields } from '../_shared/recipes/recipeEstimates.ts';

/**
 * POST from the cron job (migration 20261208120000_fill_recipe_estimates: every 10 minutes, x-email-cron-secret)
 * -> { status: 'ok', recipe_cards: {...}, recipes: {...}, amounts: { recipe_cards: {...}, recipes: {...} } }
 *
 * Gives full Hub cards and Library recipes the calories, cooking time, cost, effort and tags they lack, and servings when
 * the source didn't say (1 serving of 1,500 kcal or more), about 20 of each a run (estimatesSweep.ts). Cards first:
 * Hub saves copy them. About 0.0003 dollars a row (recipe_estimates).
 *
 * Then Pinch's guess for amounts the source left out, about 20 more of each (guessSweep.ts, ADR 047).
 */

const PER_TABLE = 20;
const CONCURRENCY = 4;
const ESTIMATE_TIMEOUT_MS = 25_000;
/** No row starts after this; the slowest one then still ends well inside the 150 s limit. */
const RUN_BUDGET_MS = 100_000;

// A row this picks that turns out to lack nothing (tags the cook removed, or left out on purpose: tagsLeftOut) is marked
// tried by the sweep, so it is picked once.
// Under 20 kcal for a whole recipe is the extraction model's "can't tell" (MIN_ESTIMATED_TOTAL_CALORIES); 1 serving
// of 1,500 kcal or more is its "the source didn't say" (SINGLE_PORTION_MAX_CALORIES).
const NEEDS_ESTIMATES = 'calories.is.null,calories.lt.20,estimated_time_minutes.is.null,cost_estimate.is.null,' +
  `effort_level.is.null,tags.eq.{},and(servings.lte.1,calories.gte.${SINGLE_PORTION_MAX_CALORIES})`;

function sweepDb(admin: Db, table: EstimatesSweepTable): EstimatesSweepDb {
  // The columns read and written exist on both tables; typed as recipes so one set of filters serves both.
  const from = () => admin.from(table as 'recipes');
  const isRecipes = table === 'recipes';
  const columns = 'id, title, source_language, servings, ingredients, instructions, calories, estimated_time_minutes, cost_estimate, effort_level, tags, treat_for' +
    (isRecipes ? ', locked_fields, missing_fields, inspired_by' : '');
  return {
    async fetchPending(limit) {
      let query = from()
        .select(columns)
        .eq('extraction_status', 'full')
        .is('estimates_tried_at', null)
        .or(NEEDS_ESTIMATES);
      // A recipe whose estimates the editor is recalculating is left to the editor.
      if (isRecipes) query = query.filter('recalc_pending', 'eq', '{}');
      const { data, error } = await query.order('created_at', { ascending: false }).limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as EstimatesSweepRow[];
    },
    async save(row, patch) {
      const update: Record<string, unknown> = {
        ...patch,
        ...(patch.nutrition !== undefined ? { nutrition: patch.nutrition ? toJson(patch.nutrition) : null } : {}),
        estimates_tried_at: new Date().toISOString(),
      };
      if (!isRecipes) {
        // Cards keep no reasoning.
        delete update.calories_reasoning;
        delete update.time_reasoning;
      } else {
        update.missing_fields = remainingMissingFields(row.missing_fields, patch);
      }
      let query = from().update(update as never).eq('id', row.id);
      // A no-op when the cook (or the editor) changed one of them since our read.
      for (const field of ['servings', 'calories', 'estimated_time_minutes', 'cost_estimate', 'effort_level'] as const) {
        if (patch[field] === undefined) continue;
        const read = row[field];
        query = read == null ? query.is(field, null) : query.eq(field, read);
      }
      if (patch.tags !== undefined) query = query.filter('tags', 'eq', '{}');
      const { data, error } = await query.select('id');
      if (error) throw new Error(error.message);
      return (data ?? []).length > 0;
    },
    async markTried(id) {
      const { error } = await from()
        .update({ estimates_tried_at: new Date().toISOString() } as never)
        .eq('id', id);
      if (error) throw new Error(error.message);
    },
  };
}

function guessDb(admin: Db, table: EstimatesSweepTable): GuessSweepDb {
  return {
    async fetchPending(limit) {
      const { data, error } = await admin.rpc('recipes_with_blank_amounts', { p_table: table, p_limit: limit });
      if (error) throw new Error(error.message);
      return (data ?? []) as GuessSweepRow[];
    },
    async save(row, guesses) {
      const { data, error } = await admin.rpc('save_amount_guesses', {
        p_table: table,
        p_id: row.id,
        p_version: row.version,
        p_guesses: toJson(Object.fromEntries(guesses)),
      });
      if (error) throw new Error(error.message);
      return data === true;
    },
  };
}

handler(
  {
    name: 'fill-recipe-estimates',
    auth: 'secret',
    secret: { header: 'x-email-cron-secret', rpc: 'email_cron_secret_matches' },
    // Called by pg_net only.
    cors: false,
    body: 'none',
  },
  async ({ admin, log }) => {
    const started = Date.now();
    const stopAt = started + RUN_BUDGET_MS;
    const summary: Record<string, unknown> = {};
    for (const table of ['recipe_cards', 'recipes'] as const) {
      const result = await runEstimatesSweep(
        sweepDb(admin, table),
        (row, fields) => estimateMissing(row, fields, estimateRecipeFields, ESTIMATE_TIMEOUT_MS),
        { limit: PER_TABLE, concurrency: CONCURRENCY, stopAt },
      );
      const { usages, errors, ...counts } = result;
      summary[table] = { ...counts, errors: errors.slice(0, 5) };
      if (result.scanned > 0) {
        await log.usage({
          action: 'estimates_sweep',
          status: errors.length > 0 ? 'partial' : 'ok',
          usages,
          tokensCharged: 0,
          durationMs: Date.now() - started,
          metadata: { table, ...counts, errors: errors.slice(0, 10) },
        });
      }
    }
    // After the estimates: a guess is for the recipe's servings, which they may have just filled in.
    const amounts: Record<string, unknown> = {};
    for (const table of ['recipe_cards', 'recipes'] as const) {
      const amountsStarted = Date.now();
      const { usages, errors, ...counts } = await runGuessSweep(guessDb(admin, table), guessAmounts, {
        limit: PER_TABLE,
        concurrency: CONCURRENCY,
        stopAt,
        timeoutMs: ESTIMATE_TIMEOUT_MS,
      });
      amounts[table] = { ...counts, errors: errors.slice(0, 5) };
      if (counts.scanned > 0) {
        await log.usage({
          action: 'estimates_sweep',
          status: errors.length > 0 ? 'partial' : 'ok',
          usages,
          tokensCharged: 0,
          durationMs: Date.now() - amountsStarted,
          metadata: { table, task: 'amount_guesses', ...counts, errors: errors.slice(0, 10) },
        });
      }
    }
    return { status: 'ok', ...summary, amounts };
  },
);
