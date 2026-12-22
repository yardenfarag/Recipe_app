import type { CreditReservation, QuotaSnapshot } from '../core/quotas.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import type { RecipeAppliance } from './enrich/appliances.ts';
import type { LlmRecipe } from '../extraction/recipeExtraction.ts';
import { classifyLlmRecipe } from '../extraction/classifyRecipe.ts';
import { inventedRecipe } from './inventedRecipe.ts';
import { normalizeRecipeTags } from './tags.ts';
import { blockingProblem, excludedAllergens } from './askChecks.ts';
import type { AskKitchen } from './askKitchen.ts';
import type { AskReading } from './askRead.ts';
import { type KeptRecipe, plainAsk, type ReuseKey, reuseKey } from './askReuse.ts';
import { isLinkOnly, type AskRequest } from './askRequest.ts';
import type { SearchOutcome, Source } from './askSearch.ts';
import { copyOverlap, COPY_LOG_SHARE, GROUNDING, type WriteAskInput, type WriteAskResult } from './askWrite.ts';

/**
 * Ask Pinch from ask to recipe (PIN-65, ADR 045, docs/plan/ask-pinch-v1-assumptions.md). The steps are passed in, so
 * every path is tested without a model, a search or a database (askPinch_test.ts):
 *
 *   read (free, capped) → refuse | import | questions | brief
 *   reserve 1 credit → a kept recipe for the same plain ask, if there is one → finalize
 *                    → or search (never fails the ask) → write (+1 fix) → draw (never fails the ask) → finalize
 *
 * A failed write refunds the credit. A failed drawing doesn't: the recipe is what was paid for.
 */

export type AskDeps = {
  dailyRead: () => Promise<'ok' | 'limited' | 'error'>;
  kitchen: () => Promise<AskKitchen>;
  read: (request: AskRequest, kitchen: AskKitchen) => Promise<{ reading: AskReading; usage: LlmUsageSnapshot }>;
  canStart: () => Promise<{ ok: boolean; code?: string; snapshot: QuotaSnapshot | null }>;
  reserve: () => Promise<{ ok: true; reservation: CreditReservation } | { ok: false; code: string; snapshot: QuotaSnapshot | null }>;
  finalize: (reservation: CreditReservation) => Promise<boolean>;
  /** Gives the credit back. False when it couldn't be confirmed (compensation pending). */
  refund: (reservation: CreditReservation, reason: string, afterFinalizeFailure?: boolean) => Promise<boolean>;
  snapshot: () => Promise<QuotaSnapshot | null>;
  /** The recipes kept from plain asks (askReuse.ts). None of these fail an ask. */
  reuse: {
    find: (key: ReuseKey, again: boolean) => Promise<KeptRecipe | null>;
    give: (id: string) => Promise<void>;
    keep: (key: ReuseKey, recipe: unknown) => Promise<void>;
  };
  search: (query: string, language: string) => Promise<SearchOutcome>;
  write: (input: WriteAskInput) => Promise<WriteAskResult>;
  appliances: (recipe: LlmRecipe, usages: LlmUsageSnapshot[], timeoutMs: number) => Promise<{ appliances: RecipeAppliance[] | null; metadata: Record<string, unknown> }>;
  draw: (recipe: { title: string; ingredients: unknown; drink: boolean }, timeoutMs: number) => Promise<{ url: string | null; usage: LlmUsageSnapshot | null; error?: string }>;
  /** Tags for a recipe the writer gave none (PIN-247). Throws when the call fails; the recipe is saved without them. */
  tags: (recipe: LlmRecipe, timeoutMs: number) => Promise<{ tags: string[]; usage: LlmUsageSnapshot | null }>;
  now: () => number;
};

/** What ask-recipe sends back, and what it logs. */
export type AskOutcome = {
  httpStatus: number;
  body: Record<string, unknown>;
  /** The cook's credits after this ask, for quotaFields. Absent when not looked up. */
  snapshot?: QuotaSnapshot | null;
  log: {
    status: string;
    usages: LlmUsageSnapshot[];
    tokensCharged: number;
    metadata: Record<string, unknown>;
    errorMessage?: string;
  };
};

/**
 * The whole ask at worst, server side (assumptions doc §3): read 12 s, search 15 s, write 60 s, then the drawing and the
 * appliances side by side in 20 s. A fix try (30 s) runs only when the first recipe came early. Typically 40-60 s. Under
 * the Edge Functions' 150 s wall clock.
 */
export const ASK_BUDGET_MS = 120_000;
/** No second try at the recipe once this much has gone, so it and the drawing still fit. Asked after the first try. */
const RETRY_BEFORE_MS = 55_000;
/** No drawing after this: the recipe opens with the placeholder. */
const DRAW_BEFORE_MS = 95_000;
export const DRAW_TIMEOUT_MS = 20_000;
/** Each appliance call, of at most two (the list, then a check of any tips). They run next to the drawing. */
export const APPLIANCES_TIMEOUT_MS = 10_000;
/** Runs beside the drawing, so it adds no wait. */
export const TAGS_TIMEOUT_MS = 10_000;

/**
 * A recipe for people is saved with tags, or it is in no tag-based list on pinch-app.io/recipes. The writer is asked for
 * them; when it gives none they are filled here, where who the recipe is for is known. The estimates filler can then
 * leave every Ask recipe as it is (tagsLeftOut): one without tags is baby food or a treat (ADR 045, PIN-247).
 */
function tagsFor(recipe: LlmRecipe, eater: string, deps: AskDeps): Promise<{ tags: string[]; usage: LlmUsageSnapshot | null; error?: string }> {
  if (eater !== 'people' || normalizeRecipeTags(recipe.tags).length > 0) return Promise.resolve({ tags: [], usage: null });
  return deps.tags(recipe, TAGS_TIMEOUT_MS).then(
    (filled) => ({ tags: normalizeRecipeTags(filled.tags), usage: filled.usage }),
    (err) => ({ tags: [], usage: null, error: (err instanceof Error ? err.message : String(err)).slice(0, 200) }),
  );
}

/** The sites an Ask recipe names, at most GROUNDING: [] when it was written without sources (never null). */
export function inspiredBy(sources: Source[]): { site: string; url: string }[] {
  return sources.slice(0, GROUNDING).map((s) => ({ site: s.host, url: s.url }));
}

/**
 * What an ask was about, for the statistics: the dish and its tags, never the cook's words (assumptions doc §9). An ask
 * that leaves something out gives no dish, since "nut-free cookies" can say what someone is allergic to.
 */
export function askTags(request: AskRequest, { brief }: AskReading): Record<string, unknown> {
  const answers = request.clarification?.answers ?? [];
  const said = { ask: request.ask, answers: answers.map((a) => a.answer), skipped: false };
  const leavesOut = brief.without.length > 0 || excludedAllergens(brief, said).length > 0;
  return {
    dish: leavesOut ? null : brief.dish.toLowerCase() || null,
    cuisine: brief.cuisine.toLowerCase() || null,
    kind: brief.kind,
    servings: brief.servings,
    max_minutes: brief.maxMinutes,
    answered: answers.length,
    skipped: request.clarification?.skipped ?? false,
  };
}

/** At most this many ingredients are named when an ask is refused for what it can't leave out. */
const MAX_NAMED = 3;

type Answer = { httpStatus: number; body: Record<string, unknown>; snapshot?: QuotaSnapshot | null };

function failed(httpStatus: number, code: string, message: string, extra: Record<string, unknown> = {}): Answer {
  return { httpStatus, body: { status: 'failed', platform: 'unknown', code, message, tokens_charged: 0, ...extra } };
}

export async function runAsk(request: AskRequest, deps: AskDeps): Promise<AskOutcome> {
  const started = deps.now();
  const usages: LlmUsageSnapshot[] = [];
  const meta: Record<string, unknown> = {
    ask_chars: request.ask.length,
    app_language: request.language,
    clarified: request.clarification !== null,
    credit: 'none',
  };
  const done = (
    out: Answer,
    status: string,
    tokensCharged = 0,
    errorMessage?: string,
  ): AskOutcome => ({ ...out, log: { status, usages, tokensCharged, metadata: meta, errorMessage } });

  // A link alone is an import, decided in code: free and uncapped.
  if (isLinkOnly(request.ask)) {
    meta.verdict = 'import';
    return done(failed(200, 'ask_is_import', 'This looks like a link. Pinch imports it instead.', { import: 'link' }), 'read_import');
  }

  // Out of credits: said before any model call. The reservation below is still the real check.
  const start = await deps.canStart();
  if (!start.ok && start.code === 'insufficient_credits') {
    return done({ ...failed(402, 'insufficient_credits', 'insufficient_credits'), snapshot: start.snapshot }, 'insufficient_credits');
  }

  const capped = await deps.dailyRead();
  if (capped === 'limited') return done(failed(429, 'daily_limit', 'daily_limit'), 'daily_limit');
  if (capped === 'error') return done(failed(500, 'metering_error', 'metering_error'), 'metering_error');

  let kitchen: AskKitchen;
  let read: Awaited<ReturnType<AskDeps['read']>>;
  try {
    // First the kitchen: the reading asks when the ask goes against its settings.
    kitchen = await deps.kitchen();
    read = await deps.read(request, kitchen);
  } catch (err) {
    // Both models failed or ran out of time, or the kitchen profile couldn't be read. Nothing was charged.
    meta.ms_read = deps.now() - started;
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    return done(failed(502, 'try_again', "Pinch couldn't read that just now. Please try again."), 'read_error', 0, message);
  }
  const { reading } = read;
  usages.push(read.usage);
  meta.ms_read = deps.now() - started;
  meta.verdict = reading.verdict;
  meta.ask_language = reading.brief.askLanguage || null;

  if (reading.verdict === 'refuse') {
    meta.reason = reading.reason;
    return done(failed(200, 'ask_refused', "Pinch can't make a recipe for that.", { reason: reading.reason }), 'read_refuse');
  }
  if (reading.verdict === 'import') {
    return done(failed(200, 'ask_is_import', 'This looks like a recipe. Pinch imports it instead.', { import: 'text' }), 'read_import');
  }
  if (reading.verdict === 'ask') {
    meta.questions = reading.questions.length;
    return done(
      { httpStatus: 200, body: { status: 'needs_clarification', platform: 'unknown', questions: reading.questions, tokens_charged: 0 } },
      'read_ask',
    );
  }

  Object.assign(meta, askTags(request, reading), { eater: reading.brief.eater });
  const reserved = await deps.reserve();
  if (!reserved.ok) {
    return done(
      {
        ...failed(reserved.code === 'metering_error' ? 500 : 402, reserved.code, reserved.code === 'insufficient_credits' ? 'insufficient_credits' : 'metering_error'),
        snapshot: reserved.snapshot,
      },
      reserved.code,
    );
  }
  let reservation: CreditReservation | null = reserved.reservation;
  meta.credit = 'reserved';

  const refund = async (reason: string, afterFinalizeFailure = false) => {
    if (!reservation) return true;
    const ok = await deps.refund(reservation, reason, afterFinalizeFailure);
    meta.credit = ok ? 'refunded' : 'pending';
    if (ok) reservation = null;
    return ok;
  };

  /** The recipe is ready: the credit is spent, and the cook gets it. `after` runs once it is paid for. */
  const handOver = async (recipe: Record<string, unknown>, status: string, after: () => Promise<void>): Promise<AskOutcome> => {
    if (!reservation) throw new Error('credit reservation lost');
    if (!(await deps.finalize(reservation))) {
      const ok = await refund('finalize_failed', true);
      return done(
        failed(500, ok ? 'metering_error' : 'compensation_pending', 'metering_error', ok ? {} : { compensation_pending: true, tokens_charged: 1 }),
        'failed',
      );
    }
    meta.credit = 'finalized';
    // Paid for by now: a failed look at the balance, or at the kept recipes, must not lose the recipe.
    const [snapshot] = await Promise.all([deps.snapshot().catch(() => null), after().catch(() => undefined)]);
    meta.ms_total = deps.now() - started;
    return done({ httpStatus: 200, body: { status, platform: 'unknown', recipe, tokens_charged: 1 }, snapshot }, 'ok', 1);
  };

  try {
    const key = reuseKey(request, reading.brief, kitchen);
    meta.plain = key !== null;
    const kept = key ? await deps.reuse.find(key, reservation.replayed === true) : null;
    meta.reused = kept !== null;
    if (kept) return await handOver(kept.recipe, 'full', () => deps.reuse.give(kept.id));

    // A recipe others may get is written from the dish alone, never from this cook's words.
    const { ask, brief } = key ? plainAsk(key, reading.brief) : { ask: request.ask, brief: reading.brief };
    const searched = await deps.search(brief.query, brief.askLanguage || request.language);
    const sources = searched.sources.slice(0, GROUNDING);
    Object.assign(meta, {
      search_provider: 'brave',
      search_error: searched.error,
      pages_read: searched.pagesRead,
      rated_pages: searched.sources.filter((s) => s.rating).length,
      ms_search: searched.ms,
    });

    const writeStarted = deps.now();
    const written = await deps.write({
      ask,
      brief,
      answers: request.clarification?.answers ?? [],
      skipped: request.clarification?.skipped ?? false,
      language: request.language,
      sources,
      kitchen,
      mayRetry: () => deps.now() - started < RETRY_BEFORE_MS,
    });
    usages.push(...written.usages);
    meta.ms_write = deps.now() - writeStarted;
    meta.write_retried = written.retried;
    // Pages about another dish are neither used nor named on the recipe.
    meta.sources_left_out = sources.length - written.sources.length;
    meta.grounded = written.sources.length > 0;

    const llmRecipe = written.recipe;
    if (!llmRecipe) {
      if (written.refused) meta.reason = 'writer_refused';
      const ok = await refund(written.refused ? 'writer_refused' : 'no_recipe_written');
      if (!ok) return done(failed(500, 'compensation_pending', 'metering_error', { compensation_pending: true, tokens_charged: 1 }), 'failed');
      if (written.refused) return done(failed(200, 'ask_refused', "Pinch can't make a recipe for that.", { reason: 'not_food' }), 'read_refuse');
      return done(failed(200, 'no_recipe', "Pinch couldn't write that recipe. Try asking another way."), 'failed');
    }
    // Still something a pet, a baby or this cook must not get (askChecks.ts): never handed over, and free.
    const blocking = blockingProblem(written.problems);
    if (blocking) {
      meta.problem = blocking.kind;
      const ok = await refund(`${blocking.kind}_left`);
      if (!ok) return done(failed(500, 'compensation_pending', 'metering_error', { compensation_pending: true, tokens_charged: 1 }), 'failed');
      // Old app builds don't know the code and show their usual "couldn't write that recipe".
      return done(
        failed(200, 'ask_cant_leave_out', "Pinch couldn't write that recipe without what it must leave out. Try asking another way.", {
          problem: blocking.kind,
          ingredients: blocking.ingredients.slice(0, MAX_NAMED),
        }),
        'failed',
      );
    }
    // An allergen the ask didn't ask for that survived the fix: kept, and the app's avoid warning shows it.
    if (written.problems.length) meta.problem = 'avoid_kept';

    meta.copy_overlap = copyOverlap(llmRecipe, written.sources);
    if ((meta.copy_overlap as number) > COPY_LOG_SHARE) meta.copy_flag = true;

    const { status, missingFields } = classifyLlmRecipe(llmRecipe);
    const [{ appliances, metadata: applianceMetadata }, drawn, filled] = await Promise.all([
      deps.appliances(llmRecipe, usages, APPLIANCES_TIMEOUT_MS),
      deps.now() - started < DRAW_BEFORE_MS
        ? deps.draw({ title: llmRecipe.title, ingredients: llmRecipe.ingredients, drink: brief.kind === 'drink' }, DRAW_TIMEOUT_MS)
        : Promise.resolve({ url: null, usage: null, error: 'out_of_time' }),
      tagsFor(llmRecipe, brief.eater, deps),
    ]);
    if (drawn.usage) usages.push(drawn.usage);
    if (filled.usage) usages.push(filled.usage);
    Object.assign(meta, applianceMetadata, { drawn: drawn.url !== null, draw_error: drawn.error ?? null });
    if (filled.usage || filled.error) Object.assign(meta, { tags_filled: filled.tags.length, tags_error: filled.error ?? null });

    const pet = brief.eater === 'dog' || brief.eater === 'cat' ? brief.eater : null;
    const recipe = {
      ...inventedRecipe(llmRecipe, {
        language: request.language,
        originalUrl: null,
        platform: 'unknown',
        imageUrl: drawn.url,
        sourceVideoUrl: null,
        aiLabel: null,
        status,
        missingFields,
        appliances,
      }),
      image_generated: drawn.url !== null,
      inspired_by: inspiredBy(written.sources),
      treat_for: pet ? [pet] : null,
      // A treat or baby food has no diets (ADR 044, ADR 045).
      ...(brief.eater === 'people' ? (filled.tags.length ? { tags: filled.tags } : {}) : { tags: [] as string[] }),
    };

    // Only a whole recipe with its drawing, no open problem and its own wording is worth giving again.
    const worthKeeping = key && status === 'full' && drawn.url && written.problems.length === 0 && !meta.copy_flag;
    return await handOver(recipe, status, () => (worthKeeping ? deps.reuse.keep(key, recipe) : Promise.resolve()));
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    const ok = await refund('ask_error');
    if (!ok) return done(failed(500, 'compensation_pending', 'metering_error', { compensation_pending: true, tokens_charged: 1 }), 'error', 0, message);
    return done(failed(500, 'try_again', 'Something went wrong while writing this recipe. Please try again.'), 'error', 0, message);
  }
}
