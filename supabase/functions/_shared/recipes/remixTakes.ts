/**
 * Remix 2.0 (PIN-204): up to three takes on one remix, each a full recipe that passed the rule check.
 *
 * 1. Plan (task `remix_plan`, only when more than one take is wanted): N clearly different angles for this dish and
 *    goal, such as "Crispy tofu", "Seitan tenders" and "Cauliflower bites" for vegan tenders. If it fails, generic
 *    angles stand in, so the remix still runs.
 * 2. Takes (task `remix_take`), in parallel: the whole recipe for each angle, with its name, swaps and what it removed.
 * 3. Rule check (remixRules.ts) on every take, as soon as it arrives. A take that breaks a hard rule (diet, allergy…)
 *    gets one repair call with its violations listed, and is dropped if it still fails.
 * 4. A take that passes is cut to the database limits and goes out at once through `onTakes` (PIN-206), so the app
 *    can show it while the others are still being written; its appliances are re-derived alongside when its steps
 *    changed, and it goes out again with them.
 * 5. Once the first take is ready, the others get a grace window to catch up. Whatever isn't ready then is abandoned
 *    (drop reason `late`), so one stalled call doesn't hold up the takes that are done (52 s remixes, 4 Dec 2026).
 *    When the takes are streamed, the cook already has one, so the window is longer (STREAM_TIMING).
 *
 * Every call runs against one deadline, so the whole remix ends well inside the app's limit; with a take ready, it
 * answers by about 30 s (45 s when streamed).
 */

import { generateLlmJson, resolveTaskModel, sanitizeLlmText } from '../llm/llmClient.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import { appliancesForRecipe, stepsChanged } from './enrich/recipeAppliances.ts';
import { fitRecipeToLimits } from './recipeLimits.ts';
import { normalizeFoodText } from './remixAvoidList.ts';
import {
  generateRemixTake,
  recipeLanguageName,
  remixGoal,
  type RemixAngle,
  type RemixTakeDraft,
  type TransformedRecipe,
  type TransformRecipeInput,
} from './recipeVariant.ts';
import { checkRemixTake, describeViolations, type RemixRuleCode, type RemixViolation } from './remixRules.ts';

export const MAX_REMIX_TAKES = 3;

/** From the start of the request: the remix stops starting new work after this. The app gives up at 90 s. */
export const REMIX_DEADLINE_MS = 55_000;
const PLAN_TIMEOUT_MS = 10_000;
/**
 * Sol writes a take in 12–18 s. A call still open at 30 s has stalled (the 4 Dec calls hung to 35 s on "The body read
 * timed out"), and ending it there leaves a one-take remix enough time for its retry on the fallback model. A one-take
 * remix doesn't wait that long for the fallback: it asks it at HEDGE_AFTER_MS.
 */
const TAKE_TIMEOUT_MS = 30_000;
const REPAIR_TIMEOUT_MS = 30_000;
/**
 * A retry or a repair writes a whole take, so it needs a take's time to be worth starting: 18 s, the slow end of Sol's
 * 12–18 s. Every one started with about 13 s timed out (4 Dec 2026).
 */
export const MIN_FULL_TAKE_MS = 18_000;
/**
 * Once the first take is ready, how long the others get. Takes run in parallel on the same model and prompt, so in a
 * good remix they land within a few seconds of each other; 10 s covers that spread, even for a long rewrite (a keto
 * pastry took 18 s for the first take and lost the other two at a 7 s window, 4 Dec 2026). A take that isn't there by
 * then has stalled or is being repaired or retried: waiting for it would roughly double the cook's wait.
 */
export const TAKE_GRACE_MS = 10_000;
/**
 * From the start of the remix: with at least one take ready, stop waiting here even inside the grace window. The
 * appliances call (Luna, a few seconds) comes after, so the cook has an answer by about 35 s at worst.
 */
export const COLLECT_BY_MS = 30_000;
/**
 * A one-take remix (kitchen auto-apply, older apps) has no other take to show when its call stalls. Healthy ones end
 * by 23 s, appliances included (Nov–Dec 2026), so a take still open at 20 s gets the fallback model writing it too,
 * and the first good answer wins. Waiting out Sol's 30 s first left Sonnet 21 s, too little (11 Dec 2026).
 */
export const HEDGE_AFTER_MS = 20_000;
/** Kept free for the appliances call after the takes. */
const APPLIANCES_RESERVE_MS = 4_000;
/** Per appliances call (Luna, no reasoning: a few seconds). A failed one leaves the recipe's current list. */
const APPLIANCES_TIMEOUT_MS = 8_000;
const MIN_APPLIANCES_MS = 2_500;
const MIN_CALL_MS = 5_000;

/** The waiting rules, overridable in tests. */
export interface RemixTiming {
  graceMs: number;
  collectByMs: number;
  minFullTakeMs: number;
  hedgeAfterMs: number;
}

const DEFAULT_TIMING: RemixTiming = {
  graceMs: TAKE_GRACE_MS,
  collectByMs: COLLECT_BY_MS,
  minFullTakeMs: MIN_FULL_TAKE_MS,
  hedgeAfterMs: HEDGE_AFTER_MS,
};

/**
 * When the takes are streamed (PIN-206), the cook is looking at the first one while the others finish, so waiting for
 * them costs nothing on screen. The longer window leaves room for a retry or a repair of a whole take (18 s), which
 * is what used to cut a remix to two takes on a slow day.
 */
export const STREAM_TIMING: RemixTiming = {
  graceMs: 25_000,
  collectByMs: 45_000,
  minFullTakeMs: MIN_FULL_TAKE_MS,
  hedgeAfterMs: HEDGE_AFTER_MS,
};

/** The take as the app receives it (shared/lib/supabase/transformRecipe.ts, RemixTake). */
export interface RemixTakePayload {
  id: string;
  name: string;
  summary: string;
  key_swaps: { old: string; new: string }[];
  recipe: RemixRecipePayload;
}

export type RemixRecipePayload = Omit<TransformedRecipe, 'usage'> & { appliances?: unknown };

/**
 * Rules a take may not break and still reach the cook: the diet, the cook's allergies, kosher meat with dairy, and a
 * recipe that is empty, lost its steps or didn't change. The rest (a summary that claims too much, a missing amount,
 * high-protein without a new source) are logged and the take is kept as it is: a repair takes as long as a take, so
 * it would hold up the answer or be abandoned (4 Dec 2026).
 */
const HARD_RULES = new Set<RemixRuleCode>(['forbidden', 'allergen', 'meat_with_dairy', 'no_ingredients', 'no_steps', 'unchanged']);

export function breaksHardRule(violations: RemixViolation[]): boolean {
  return violations.some((v) => HARD_RULES.has(v.rule));
}

/** `late`: not ready when the answer went out (its call, retry or repair was abandoned). */
export type RemixDropReason = 'error' | 'empty' | 'rules' | 'repair_error' | 'no_time' | 'duplicate' | 'late';

export interface RemixRunStats {
  takes_requested: number;
  takes_returned: number;
  takes_dropped: number;
  /** Where the angles came from: the plan call, the generic fallback, or none (one take). */
  plan: 'model' | 'fallback' | 'none';
  repairs_tried: number;
  /** Takes whose call threw and were tried once more on the fallback model. */
  retries_tried: number;
  /** One-take remixes whose take was still open at HEDGE_AFTER_MS, so the fallback model wrote it too. */
  hedges_tried: number;
  /** Violations found on first check, over all takes. */
  rule_violations_found: number;
  /** Of those, the ones on takes that passed after their repair. */
  rule_violations_repaired: number;
  /** Each rule that fired at least once, first check or after repair. */
  rule_codes: RemixRuleCode[];
  /** What fired, as `rule:ingredient`, first check and after repair (at most 20). */
  rule_hits: string[];
  drop_reasons: RemixDropReason[];
  /** Takes not ready when the answer went out, as `<take number>:<what was running>` (`3:take`, `2:repair`, `1:retry`). */
  takes_abandoned: string[];
  /** From the start of the remix to the first take ready, when one was. */
  first_take_ms?: number;
  /** From the start of the remix to each returned take going out, in order (PIN-206). */
  takes_ready_ms: number[];
  /** Whether the takes went out one by one as they were ready (PIN-206). */
  streamed: boolean;
  /** From the start of the remix to when it stopped waiting for takes. */
  takes_ms: number;
  /** The models that wrote the takes and repairs (OpenRouter's slug). */
  take_models: string[];
  plan_model?: string;
}

export interface RemixRunResult {
  takes: RemixTakePayload[];
  usages: LlmUsageSnapshot[];
  stats: RemixRunStats;
  /** Appliance fields for the usage row: flat for one take (as before PIN-204), per take otherwise. */
  applianceMetadata: Record<string, unknown>;
  /** The first error when every take call threw, so the caller answers remix_failed as before. */
  error?: unknown;
}

export interface RemixRunOptions {
  /** How many takes to make, 1 to MAX_REMIX_TAKES. */
  takes: number;
  /** When to stop starting new work (ms since epoch). */
  deadline: number;
  now?: () => number;
  /**
   * PIN-206: called with every take ready so far, each time one is added or gets its appliances. Called in order, and
   * not awaited: the caller keeps its own writes in order. Given, the remix waits longer for the rest (STREAM_TIMING).
   */
  onTakes?: (takes: RemixTakePayload[]) => void;
  /** Tests only: shorter waits. */
  timing?: Partial<RemixTiming>;
}

export function clampTakes(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_REMIX_TAKES, Math.max(1, Math.round(value)));
}

// ---------------------------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------------------------

const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    takes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { name: { type: 'string' }, approach: { type: 'string' } },
        required: ['name', 'approach'],
      },
    },
  },
  required: ['takes'],
};

function planSystemPrompt(count: number): string {
  return `You plan the versions of one recipe that a cook chooses between when adapting it to a goal.

Propose exactly ${count} versions. Each one fully meets the goal and keeps the dish recognisable, and they differ clearly from each other in the main swap, the technique or the style, so a cook would really choose between them. Base them on this dish's actual ingredients, not generic ideas.
- The first version is the closest to the original that still meets the goal.
- name: 2–4 words in the recipe's language (the language of its title and ingredients), saying what makes the version different ("Crispy tofu", "Seitan tenders", "Cauliflower bites").
- approach: one line in English: the main swaps, and how it is cooked.
- When the goal needs only a small change (one allergy, one swap, kosher or halal for a dish that is nearly there), make the versions differ in the replacement, the cooking method (fried, baked, air-fried) or the flavour.
Return ONLY data matching the schema.`;
}

function planUserText(input: TransformRecipeInput): string {
  const ingredients = input.ingredients.map((i) => `- ${i.name}`).join('\n');
  const steps = input.instructions
    .map((s) => `${s.step}. ${s.text}`)
    .join('\n')
    .slice(0, 1_500);
  return `Goal: ${remixGoal(input)}\n\nRecipe language: ${recipeLanguageName(input)}\nRecipe title: ${input.title}\n\nIngredients:\n${ingredients}\n\nSteps:\n${steps}`;
}

/** Stand-ins when the plan call fails: still three different directions, named by each take itself. */
const FALLBACK_ANGLES: RemixAngle[] = [
  {
    name: 'Closest to the original',
    approach: 'Change only what the goal needs and keep everything else as close to the original as possible.',
  },
  {
    name: 'Bolder swap',
    approach:
      'Use a different main replacement from the closest version: a more adventurous ingredient or flavour that still suits the dish.',
  },
  {
    name: 'Quick and simple',
    approach: 'The easiest version: everyday supermarket ingredients, the fewest steps and a simpler cooking method.',
  },
];

export function fallbackAngles(count: number): RemixAngle[] {
  return FALLBACK_ANGLES.slice(0, count);
}

/** The plan's angles, cleaned: named, distinct, at most `count`; topped up from the fallback when short. */
export function anglesFromPlan(data: unknown, count: number): RemixAngle[] {
  const raw = (data && typeof data === 'object' && Array.isArray((data as { takes?: unknown }).takes))
    ? (data as { takes: unknown[] }).takes
    : [];
  const angles: RemixAngle[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const { name, approach } = item as { name?: unknown; approach?: unknown };
    const cleanName = typeof name === 'string' ? sanitizeLlmText(name).trim().slice(0, 60) : '';
    const cleanApproach = typeof approach === 'string' ? sanitizeLlmText(approach).trim().slice(0, 300) : '';
    const key = cleanName.toLowerCase();
    if (!cleanName || !cleanApproach || seen.has(key)) continue;
    seen.add(key);
    angles.push({ name: cleanName, approach: cleanApproach });
    if (angles.length === count) break;
  }
  for (const fallback of FALLBACK_ANGLES) {
    if (angles.length >= count) break;
    if (!seen.has(fallback.name.toLowerCase())) angles.push(fallback);
  }
  return angles;
}

async function planAngles(
  input: TransformRecipeInput,
  count: number,
  timeoutMs: number,
  usages: LlmUsageSnapshot[],
): Promise<{ angles: RemixAngle[]; source: 'model' | 'fallback'; model?: string }> {
  if (timeoutMs < MIN_CALL_MS) return { angles: fallbackAngles(count), source: 'fallback' };
  try {
    const { data, usage, model } = await generateLlmJson<unknown>({
      kind: 'remix_plan',
      systemPrompt: planSystemPrompt(count),
      parts: [{ text: planUserText(input) }],
      responseSchema: PLAN_SCHEMA,
      timeoutMs,
      maxOutputTokens: 400,
      context: 'remixTakes.ts: planAngles',
    });
    usages.push(usage);
    const angles = anglesFromPlan(data, count);
    const fromModel = angles.filter((angle) => !FALLBACK_ANGLES.includes(angle)).length;
    return { angles, source: fromModel > 0 ? 'model' : 'fallback', model };
  } catch (err) {
    console.warn('[remix] plan failed, using generic angles', err instanceof Error ? err.message.slice(0, 300) : err);
    return { angles: fallbackAngles(count), source: 'fallback' };
  }
}

// ---------------------------------------------------------------------------------------------
// Takes
// ---------------------------------------------------------------------------------------------

type CheckedTake =
  | { ok: true; draft: RemixTakeDraft; angle?: RemixAngle; found: RemixViolation[]; repaired: boolean }
  | { ok: false; reason: RemixDropReason; found: RemixViolation[]; error?: unknown };

function ruleInput(input: TransformRecipeInput, draft: RemixTakeDraft) {
  return {
    original: { ingredients: input.ingredients, instructions: input.instructions },
    take: draft,
    variant: input.variant,
    instruction: input.instruction,
  };
}

/** Runs the remix. Throws only on a bug; model failures come back as dropped takes (and `error`). */
export async function runRemix(input: TransformRecipeInput, options: RemixRunOptions): Promise<RemixRunResult> {
  const now = options.now ?? Date.now;
  const timing: RemixTiming = { ...(options.onTakes ? STREAM_TIMING : DEFAULT_TIMING), ...options.timing };
  const startedAt = now();
  const left = () => options.deadline - now();
  const count = clampTakes(options.takes);
  const usages: LlmUsageSnapshot[] = [];
  const firedCodes = new Set<RemixRuleCode>();
  const hits: string[] = [];
  const record = (violations: RemixViolation[]) => {
    for (const v of violations) {
      firedCodes.add(v.rule);
      if (hits.length < 20) hits.push(v.ingredient ? `${v.rule}:${v.ingredient}` : v.rule);
    }
  };

  // 1. Angles.
  let angles: (RemixAngle | undefined)[] = [undefined];
  let planSource: RemixRunStats['plan'] = 'none';
  let planModel: string | undefined;
  if (count > 1) {
    const planned = await planAngles(input, count, Math.min(PLAN_TIMEOUT_MS, left() - 20_000), usages);
    angles = planned.angles;
    planSource = planned.source;
    planModel = planned.model;
  }
  const names = angles.map((angle) => angle?.name ?? '');

  // 2. Takes, in parallel, each checked (and retried or repaired once) as soon as it arrives.
  const takeTimeout = Math.max(MIN_CALL_MS, Math.min(TAKE_TIMEOUT_MS, left() - APPLIANCES_RESERVE_MS));
  const results: (CheckedTake | undefined)[] = angles.map(() => undefined);
  const stages: ('take' | 'retry' | 'repair')[] = angles.map(() => 'take');
  const foundAt: RemixViolation[][] = angles.map(() => []);
  let firstReadyAt: number | undefined;
  // Set once the answer is being put together: late calls are no longer waited for, counted or followed up.
  let collected = false;
  let wake = () => {};

  /** When to stop waiting: the grace window after the first ready take, cut at COLLECT_BY_MS; the deadline at most. */
  const stopAt = () =>
    firstReadyAt === undefined
      ? options.deadline
      : Math.min(options.deadline, firstReadyAt + timing.graceMs, Math.max(startedAt + timing.collectByMs, firstReadyAt));
  /** Time for one more whole take (a retry or a repair), or 0 when it couldn't finish before the answer goes out. */
  const fullTakeBudget = (cap: number) => {
    const budget = Math.min(cap, left() - APPLIANCES_RESERVE_MS, stopAt() - now());
    return !collected && budget >= timing.minFullTakeMs ? budget : 0;
  };
  const late: CheckedTake = { ok: false, reason: 'late', found: [] };

  let repairsTried = 0;
  let retriesTried = 0;
  let hedgesTried = 0;
  const fallbackModel = resolveTaskModel('remix_take').fallbacks[0];

  /**
   * A take's first draft. The task model writes it, and the fallback model writes it too, once, when:
   *  - the call threw (OpenAI refused a prompt as flagged, 2 Dec 2026), which OpenRouter doesn't fall back on for a 400;
   *  - or a one-take remix is still waiting at hedgeAfterMs (HEDGE_AFTER_MS): the call has probably stalled.
   * Either only when a whole take still fits. The first good draft wins, and the other call is left to end on its own
   * timeout (the LLM client takes no abort signal). Rejects with the task model's error when neither answers.
   */
  const firstDraft = (index: number): Promise<RemixTakeDraft> => {
    const angle = angles[index];
    const primary = generateRemixTake(input, { angle, otherAngles: names, timeoutMs: takeTimeout });
    if (!fallbackModel) return primary;
    return new Promise<RemixTakeDraft>((resolve, reject) => {
      let settled = false;
      let running = 1;
      let backupStarted = false;
      let primaryError: unknown;
      let hedgeTimer: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        settled = true;
        clearTimeout(hedgeTimer);
      };
      const succeed = (draft: RemixTakeDraft) => {
        if (settled) return;
        finish();
        resolve(draft);
      };
      const fail = (err: unknown) => {
        running -= 1;
        if (settled || running > 0) return;
        finish();
        reject(primaryError ?? err);
      };
      const startBackup = (): boolean => {
        if (backupStarted || settled) return false;
        const budget = fullTakeBudget(TAKE_TIMEOUT_MS);
        if (budget === 0) return false;
        backupStarted = true;
        running += 1;
        stages[index] = 'retry';
        generateRemixTake(input, { angle, otherAngles: names, model: fallbackModel, timeoutMs: budget }).then(
          succeed,
          (err) => {
            if (!collected && !settled) console.error('[remix] take failed on the fallback model', err);
            fail(err);
          },
        );
        return true;
      };
      if (count === 1) {
        hedgeTimer = setTimeout(() => {
          if (!startBackup()) return;
          hedgesTried += 1;
          console.warn('[remix] take still open, asking the fallback model too', {
            model: fallbackModel,
            after_ms: timing.hedgeAfterMs,
          });
        }, timing.hedgeAfterMs);
      }
      primary.then(succeed, (err) => {
        primaryError = err;
        if (!collected && !settled) {
          console.error('[remix] take failed', err);
          if (startBackup()) retriesTried += 1;
        }
        fail(err);
      });
    });
  };

  const makeTake = async (index: number): Promise<CheckedTake> => {
    const angle = angles[index];
    let draft: RemixTakeDraft;
    try {
      draft = await firstDraft(index);
    } catch (takeError) {
      if (collected) return late;
      return { ok: false, reason: 'error', found: [], error: takeError };
    }
    if (collected) return late;
    if (draft.usage) usages.push(draft.usage);
    const found = checkRemixTake(ruleInput(input, draft));
    foundAt[index] = found;
    record(found);
    if (found.length === 0) return { ok: true, draft, angle, found, repaired: false };
    // An empty answer is the model refusing a request that isn't about the recipe: not something to repair.
    if (found.some((v) => v.rule === 'no_ingredients')) return { ok: false, reason: 'empty', found };
    // Only a safety or diet problem keeps a take from the cook (a strict check dropped every take of two remixes on
    // 2 Dec 2026), and only that is worth a repair.
    if (!breaksHardRule(found)) return { ok: true, draft, angle, found, repaired: false };
    const budget = fullTakeBudget(REPAIR_TIMEOUT_MS);
    if (budget === 0) return { ok: false, reason: 'no_time', found };
    repairsTried += 1;
    stages[index] = 'repair';
    try {
      const fixed = await generateRemixTake(input, {
        angle,
        otherAngles: names,
        repair: { draft, violations: describeViolations(found) },
        timeoutMs: budget,
      });
      if (collected) return late;
      if (fixed.usage) usages.push(fixed.usage);
      const after = checkRemixTake(ruleInput(input, fixed));
      record(after);
      if (after.length > 0) {
        console.warn('[remix] take still breaks the rules after repair', {
          angle: angle?.name,
          rules: after.map((v) => `${v.rule}:${v.ingredient ?? ''}`),
        });
        if (!breaksHardRule(after)) return { ok: true, draft: fixed, angle, found, repaired: false };
        return { ok: false, reason: 'rules', found };
      }
      return { ok: true, draft: fixed, angle, found, repaired: true };
    } catch (err) {
      if (collected) return late;
      console.error('[remix] repair failed', err);
      return { ok: false, reason: 'repair_error', found, error: err };
    }
  };

  // 3. A take that passes goes out at once (PIN-206): dropped when it has the same ingredients as one already out
  // (two takes with the same ingredients aren't two choices), cut to the database limits, and published to the
  // caller. Its appliances are re-derived alongside when its steps changed (ADR 017), and it is published again with
  // them. Takes go out in the order they are ready, so a list on screen only ever grows at the end.
  const ready: RemixTakePayload[] = [];
  const readyMs: number[] = [];
  const readyLists = new Set<string>();
  const applianceCalls: Promise<void>[] = [];
  const perTakeAppliances: Record<string, unknown>[] = [];
  const publish = () => {
    if (!options.onTakes || collected) return;
    try {
      options.onTakes(ready.map((take) => ({ ...take, recipe: { ...take.recipe } })));
    } catch (err) {
      console.warn('[remix] publishing the takes failed', err instanceof Error ? err.message : err);
    }
  };
  const accept = (take: Extract<CheckedTake, { ok: true }>): CheckedTake => {
    const list = ingredientList(take.draft);
    if (readyLists.has(list)) return { ok: false, reason: 'duplicate', found: take.found };
    readyLists.add(list);
    const { usage: _usage, name, key_swaps, removed: _removed, ...unfitted } = take.draft;
    const fitted = fitRecipeToLimits(unfitted);
    const recipe: RemixRecipePayload = { ...fitted, calories: fitted.calories ?? undefined };
    const slot = ready.length;
    const id = `t${slot + 1}`;
    const payload: RemixTakePayload = { id, name: name || take.angle?.name || '', summary: recipe.summary, key_swaps, recipe };
    ready.push(payload);
    readyMs.push(now() - startedAt);
    publish();
    if (stepsChanged(input.instructions, recipe.instructions)) {
      const timeoutMs = Math.min(APPLIANCES_TIMEOUT_MS, left() - 500);
      if (timeoutMs < MIN_APPLIANCES_MS) {
        perTakeAppliances[slot] = { take: id, appliances_skipped: 'no_time' };
      } else {
        applianceCalls.push(
          appliancesForRecipe(recipe, usages, { timeoutMs })
            .then((derived) => {
              // When `appliances` is left out, the app keeps the recipe's current list.
              payload.recipe = { ...payload.recipe, appliances: derived.appliances };
              perTakeAppliances[slot] = { take: id, ...derived.metadata };
              publish();
            })
            .catch((err) => {
              perTakeAppliances[slot] = { take: id, appliances_error: err instanceof Error ? err.message.slice(0, 200) : 'failed' };
            }),
        );
      }
    }
    return take;
  };

  angles.forEach((_, index) => {
    makeTake(index)
      .catch((err): CheckedTake => ({ ok: false, reason: 'error', found: [], error: err }))
      .then((result) => {
        if (collected) return;
        const final = result.ok ? accept(result) : result;
        results[index] = final;
        if (final.ok && firstReadyAt === undefined) firstReadyAt = now();
        wake();
      });
  });

  // 4. Wait for every take, or until the grace window after the first ready one closes. The LLM client takes no
  // abort signal, so a late call isn't cancelled: it runs out on its own timeout and its result is ignored.
  while (results.some((result) => result === undefined)) {
    const waitMs = stopAt() - now();
    if (waitMs <= 0) break;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, waitMs);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
  collected = true;
  wake = () => {};
  const takesMs = now() - startedAt;

  const abandoned: string[] = [];
  const checked: CheckedTake[] = results.map((result, index) => {
    if (result) return result;
    abandoned.push(`${index + 1}:${stages[index]}`);
    return { ...late, found: foundAt[index] };
  });
  if (abandoned.length > 0) {
    console.warn('[remix] answering without late takes', { abandoned, takes_ms: takesMs });
  }

  // 5. The appliances still on their way (each within its own timeout, inside the deadline).
  await Promise.all(applianceCalls);
  const takes = ready;

  const kept = checked.filter((c): c is Extract<CheckedTake, { ok: true }> => c.ok);
  const dropped = checked.filter((c): c is Extract<CheckedTake, { ok: false }> => !c.ok);
  const repairedCount = kept.filter((c) => c.repaired).reduce((sum, c) => sum + c.found.length, 0);
  const takeModels = [...new Set(usages.filter((u) => u.kind === 'remix_take').map((u) => u.model))];
  const stats: RemixRunStats = {
    takes_requested: count,
    takes_returned: takes.length,
    takes_dropped: dropped.length,
    plan: planSource,
    repairs_tried: repairsTried,
    retries_tried: retriesTried,
    hedges_tried: hedgesTried,
    rule_violations_found: checked.reduce((sum, c) => sum + c.found.length, 0),
    rule_violations_repaired: repairedCount,
    rule_codes: [...firedCodes],
    rule_hits: hits,
    drop_reasons: dropped.map((d) => d.reason),
    takes_abandoned: abandoned,
    ...(firstReadyAt !== undefined ? { first_take_ms: firstReadyAt - startedAt } : {}),
    takes_ready_ms: readyMs,
    takes_ms: takesMs,
    streamed: Boolean(options.onTakes),
    take_models: takeModels,
    ...(planModel ? { plan_model: planModel } : {}),
  };

  const applianceList = perTakeAppliances.filter(Boolean);
  const applianceMetadata = count === 1
    ? (() => {
      const { take: _take, ...flat } = applianceList[0] ?? {};
      return flat;
    })()
    : applianceList.length > 0
    ? { appliances_by_take: applianceList }
    : {};

  const allThrew = checked.every((c) => !c.ok && c.reason === 'error');
  return {
    takes,
    usages,
    stats,
    applianceMetadata,
    ...(allThrew ? { error: (checked[0] as { error?: unknown }).error } : {}),
  };
}

/** A take's ingredients as one comparable string, to spot two takes that are the same choice. */
function ingredientList(draft: RemixTakeDraft): string {
  return draft.ingredients.map((i) => normalizeFoodText(i.name)).sort().join('|');
}
