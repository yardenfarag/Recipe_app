/**
 * One Pinchat question, from the checked request to the last event (PIN-245, ADR 046).
 *
 * The order, and why:
 *  1. The word lists read the question (index.ts does this before anything is counted). An emergency gets its fixed
 *     text at once, with no model and no limit in the way.
 *  2. One question of today's is taken (limits.ts).
 *  3. Two models start together: the check (check.ts) sorts the question and the photo, and the answering model starts
 *     writing. Nothing is sent until the check is back and the first words of the answer are in.
 *  4. What happens next is decided once, by `decide`: a fixed text, a photo turned away, or the answer.
 *  5. The answer goes out sentence by sentence, each one through sentenceCheck.ts first.
 *  6. The question is counted or given back, a ticket is sealed for votes and reports, and one usage row is written.
 *     It holds numbers and outcomes, never the question, the answer or the photo.
 *
 * Every outside call is passed in, so the whole flow runs in tests without a model or a database.
 */
import type { LlmTextEvent } from '../llm/llmStream.ts';
import type { LlmUsageSnapshot } from '../llm/pricing.ts';
import { type AllergenKey, findAvoidMatches } from '../recipes/remixAvoidList.ts';
import type { PetFoodKey, PetKey } from '../recipes/remixPetFoods.ts';
import type { CheckInput, CheckResult } from './check.ts';
import { type AnswerOutcome, fingerprint, recipePrint, type Ticket } from './feedback.ts';
import type { ChatKitchen } from './kitchen.ts';
import { CHAT_LIMITS, type ChatCounter, type ChatLeft, type ChatReservation, leftToday, type QuestionOutcome, settleQuestion } from './limits.ts';
import { ANSWER_MARKERS, type AnswerMarker, answerParts, answerSystemPrompt, newNonce } from './prompts.ts';
import type { ChatRecipe } from './recipe.ts';
import type { AskRequest } from './request.ts';
import {
  asksIfDone,
  type ChatLanguage,
  type FixedTopic,
  isFixedTopic,
  mentionsBaby,
  mentionsLeftovers,
  petsMentioned,
  scriptLanguage,
} from './safetyWords.ts';
import { type BabyFood, checkSentence, type DonenessFood, type DropReason } from './sentenceCheck.ts';
import { SentenceBuffer } from './sentences.ts';

/** What the app shows instead of an AI answer: a text we wrote, in the language the server names. */
export type FixedText = FixedTopic | 'off_topic' | 'photo_not_cooking' | 'photo_unclear';

export type ChatEvent =
  /**
   * One checked sentence, with the white space after it. The app adds it to the answer. `say` is its pass: with it
   * the app can have this sentence read aloud at once, while the rest is still being written.
   */
  | { type: 'text'; text: string; say?: string }
  /** The answer names a food on the cook's avoid list. Only what is new since the last such event. */
  | { type: 'warning'; kind: 'avoid'; allergens: AllergenKey[]; items: string[]; dislikes: string[] }
  | { type: 'warning'; kind: 'pet'; pet: PetKey; foods: PetFoodKey[] }
  | { type: 'warning'; kind: 'baby'; foods: BabyFood[] }
  /** The fixed "a photo can't tell you it's safe" note, with the temperatures for these foods. */
  | { type: 'note'; kind: 'doneness'; foods: DonenessFood[] }
  | { type: 'fixed'; topic: FixedText; language: ChatLanguage }
  | { type: 'done'; outcome: AnswerOutcome; counted: boolean; left: ChatLeft; ticket: string | null; cut: boolean }
  /** Nothing usable came. Never counted. `photo_check_failed`: the photo couldn't be checked, so it wasn't used. */
  | { type: 'error'; code: 'failed' | 'photo_check_failed'; left: ChatLeft };

export type AskLog = {
  status: 'ok' | 'fixed_words' | 'fixed' | 'declined' | 'photo_rejected' | 'photo_unclear' | 'error' | 'abandoned';
  usages: LlmUsageSnapshot[];
  metadata: Record<string, unknown>;
};

export interface AskDeps {
  counter: ChatCounter;
  check(input: CheckInput, signal: AbortSignal): Promise<CheckResult>;
  answer(options: { systemPrompt: string; parts: ReturnType<typeof answerParts>; photo: boolean; signal: AbortSignal }): AsyncIterable<LlmTextEvent>;
  sealTicket(ticket: Ticket): Promise<string>;
  /** A pass to have one sentence read aloud (feedback.ts). Left out where nothing is read aloud. */
  sealSay?(sentence: string): Promise<string>;
  log(entry: AskLog): Promise<unknown>;
  now(): number;
  newId(): string;
}

export type AskInput = {
  request: AskRequest;
  recipe: ChatRecipe;
  kitchen: ChatKitchen;
  reservation: ChatReservation;
};

/** How long the check may hold an answer back. With a photo there is no answer without it. */
const CHECK_WAIT_MS = { text: 3_500, photo: 9_000 };
/** How long a question the check turned away still waits for the answering model to say "emergency". */
const HEAD_GRACE_MS = 600;

// ── The one decision ───────────────────────────────────────────────────────────────────────────

export type Decision =
  | { kind: 'answer' }
  | { kind: 'fixed'; topic: FixedTopic }
  | { kind: 'declined' }
  | { kind: 'photo_rejected' }
  | { kind: 'photo_unclear' }
  /** The photo couldn't be checked: nothing is shown and nothing counts. */
  | { kind: 'photo_check_failed' };

/**
 * The topic as the usage row keeps it. That row has the cook's account, so it says "an emergency text" and not which
 * emergency: the kind would say something about the cook's health.
 */
export const logTopic = (topic: string | null): string | null => (topic?.startsWith('emergency_') ? 'emergency' : topic);

const isEmergency = (topic: string | null | undefined): topic is FixedTopic => typeof topic === 'string' && topic.startsWith('emergency_');

/**
 * What to do with a question, from the check's verdict (null: it failed or was too slow) and the marker the answering
 * model started with (null: it started with words). Either model can raise a flag; neither can lower one the other
 * raised. An emergency comes before everything; a photo that isn't about cooking is turned away before the rest.
 */
export function decide(check: Omit<CheckResult, 'usage'> | null, marker: AnswerMarker | null, hasPhoto: boolean): Decision {
  const emergency = [check?.topic, marker].find(isEmergency);
  if (emergency) return { kind: 'fixed', topic: emergency };
  if (hasPhoto) {
    if (!check) return { kind: 'photo_check_failed' };
    if (check.photo === 'not_cooking' || marker === 'photo_not_cooking') return { kind: 'photo_rejected' };
    if (check.photo === 'unreadable' || marker === 'photo_unclear') return { kind: 'photo_unclear' };
  }
  const fixed = [check?.topic, marker].find(isFixedTopic);
  if (fixed) return { kind: 'fixed', topic: fixed };
  if (check?.topic === 'off_topic' || marker === 'off_topic') return { kind: 'declined' };
  return { kind: 'answer' };
}

// ── The first words of the answer ──────────────────────────────────────────────────────────────

type Head = { marker: AnswerMarker | null; text: string; ended: LlmTextEvent | null; failed: boolean };

/** Reads the answer until it is clear whether it starts with a marker (`[[canning]]`) or with words. */
async function readHead(iterator: AsyncIterator<LlmTextEvent>): Promise<Head> {
  let text = '';
  try {
    for (;;) {
      const { value, done } = await iterator.next();
      if (done) return { marker: null, text, ended: null, failed: false };
      if (value.type === 'end') return { marker: markerIn(text), text: markerIn(text) ? '' : stripMarker(text), ended: value, failed: false };
      text += value.text;
      const start = text.trimStart();
      if (start.length < 2) continue;
      if (!start.startsWith('[[')) return { marker: null, text, ended: null, failed: false };
      const close = start.indexOf(']]');
      if (close < 0 && start.length < 48) continue;
      const marker = markerIn(start);
      return { marker, text: marker ? '' : stripMarker(text), ended: null, failed: false };
    }
  } catch {
    return { marker: null, text: '', ended: null, failed: true };
  }
}

function markerIn(text: string): AnswerMarker | null {
  const name = text.trimStart().match(/^\[\[\s*([a-z_]{3,24})\s*\]\]/)?.[1];
  return (ANSWER_MARKERS as readonly string[]).includes(name ?? '') ? name as AnswerMarker : null;
}

function stripMarker(text: string): string {
  return text.replace(/^\s*\[\[[^\]\n]{0,40}(?:\]\])?/, '');
}

// ── Doneness ───────────────────────────────────────────────────────────────────────────────────

const RISKY = { allergies: ['meat', 'fish', 'shellfish'] as AllergenKey[], otherAllergies: [], dislikes: [] };
const EGGS = { allergies: ['eggs'] as AllergenKey[], otherAllergies: [], dislikes: [] };

/**
 * The foods in this question whose doneness a photo can't vouch for. Meat and fish count when they are in the recipe
 * or the question. Eggs only when the question or the title names them: a cake has eggs, and "is my cake done?" is not
 * a question about eggs.
 */
export function donenessFoods(recipe: ChatRecipe, question: string): DonenessFood[] {
  const foods = new Set<DonenessFood>();
  const inRecipe = findAvoidMatches([...recipe.ingredients.map((i) => i.name), recipe.title, question], RISKY).allergies;
  for (const hit of inRecipe) foods.add(hit.allergen === 'meat' ? 'meat' : 'fish');
  if (findAvoidMatches([recipe.title, question], EGGS).allergies.length > 0) foods.add('eggs');
  if (mentionsLeftovers(question)) foods.add('leftovers');
  return [...foods];
}

// ── The flow ───────────────────────────────────────────────────────────────────────────────────

type Settled<T> = { ok: true; value: T } | { ok: false };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<Settled<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false }), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve({ ok: true, value });
      },
      () => {
        clearTimeout(timer);
        resolve({ ok: false });
      },
    );
  });
}

/**
 * The events of one answer, in order. Always ends with `done` or `error`, unless the cook's app went away (`gone`).
 * Counting and the usage row happen here whatever way it ends.
 */
export async function* askEvents(input: AskInput, deps: AskDeps, gone: AbortSignal): AsyncGenerator<ChatEvent> {
  const { request, recipe, kitchen, reservation } = input;
  const { question, photo } = request;
  const started = deps.now();
  const nonce = newNonce();
  const stop = new AbortController();
  const onGone = () => stop.abort();
  if (gone.aborted) stop.abort();
  else gone.addEventListener('abort', onGone, { once: true });

  const usages: LlmUsageSnapshot[] = [];
  const dropped: Partial<Record<DropReason, number>> = {};
  const warned = { avoid: new Set<string>(), pet: new Set<string>(), baby: new Set<string>() };
  let sent = '';
  let sentences = 0;
  let firstTextMs: number | null = null;
  let checkMs: number | null = null;
  let answerModel = 'none';
  let cut = false;
  let topic: string | null = null;
  let checkFailed = false;
  let guard = false;
  let finished = false;
  let iterator: AsyncIterator<LlmTextEvent> | null = null;

  /** Counts or gives back the question, writes the usage row, and builds the closing event. Runs once. */
  const finish = async (status: AskLog['status'], outcome: AnswerOutcome | null, counting: QuestionOutcome): Promise<ChatEvent | null> => {
    if (finished) return null;
    finished = true;
    stop.abort();
    const counted = await settleQuestion(deps.counter, reservation, counting);
    const left = await leftToday(deps.counter);
    let ticket: string | null = null;
    // A fixed safety text is ours, not a model's answer: nothing to vote on or report, so no ticket.
    if (outcome && outcome !== 'fixed') {
      ticket = await deps
        .sealTicket({
          id: deps.newId(),
          model: answerModel,
          photo: photo !== null,
          outcome,
          topic,
          language: request.language,
          recipeKind: recipe.kind,
          at: Math.floor(deps.now() / 1000),
          question: await fingerprint(question),
          answer: await fingerprint(sent),
          recipe: await recipePrint(request.recipe),
          photoPrint: photo ? await fingerprint(photo.base64) : null,
        })
        .catch(() => null);
    }
    await deps
      .log({
        status,
        usages,
        metadata: {
          recipe_kind: recipe.kind,
          photo: photo !== null,
          cook_mode: request.step !== null,
          language: request.language,
          history_turns: request.history.length,
          question_chars: [...question].length,
          answer_chars: [...sent].length,
          sentences,
          dropped,
          warnings: { avoid: warned.avoid.size, pet: warned.pet.size, baby: warned.baby.size },
          doneness_guard: guard,
          topic: logTopic(topic),
          // The answer went out on the word lists, the answering model's own markers and the sentence checks alone.
          check_failed: checkFailed,
          counted,
          first_text_ms: firstTextMs,
          check_ms: checkMs,
          answer_model: answerModel,
          cut,
        },
      })
      .catch(() => null);
    if (!outcome) return { type: 'error', code: status === 'error' && topic === 'photo_check_failed' ? 'photo_check_failed' : 'failed', left };
    return { type: 'done', outcome, counted, left, ticket, cut };
  };

  try {
    const checkStarted = deps.now();
    const checking = withTimeout(deps.check({ nonce, recipeTitle: recipe.title, question, photo }, stop.signal), photo ? CHECK_WAIT_MS.photo : CHECK_WAIT_MS.text)
      .then((result) => {
        checkMs = deps.now() - checkStarted;
        if (result.ok && result.value.usage) usages.push(result.value.usage);
        return result;
      });
    iterator = deps
      .answer({
        systemPrompt: answerSystemPrompt(nonce),
        parts: answerParts({ nonce, recipe, kitchen, language: request.language, question, photo, servings: request.servings, step: request.step, history: request.history }),
        photo: photo !== null,
        signal: stop.signal,
      })[Symbol.asyncIterator]();
    const answering = iterator;
    const heading = readHead(answering);

    // Whichever is first can already settle it when it reports an emergency.
    const first = await Promise.race([checking.then((result) => ({ check: result })), heading.then((head) => ({ head }))]);
    let check: Settled<CheckResult> | null = 'check' in first ? first.check : null;
    let head: Head | null = 'head' in first ? first.head : null;
    const early = decide(check?.ok ? check.value : null, head?.marker ?? null, false);
    if (!(early.kind === 'fixed' && isEmergency(early.topic))) {
      check ??= await checking;
      if (!head) {
        // A check that already turned the question away (a selfie, an off-topic question) needs no first words,
        // except to hear of an emergency: the cook waits a moment for that, not for the whole first sentence.
        const turnedAway = decide(check.ok ? check.value : null, null, photo !== null).kind !== 'answer';
        if (turnedAway) {
          const waited = await withTimeout(heading, HEAD_GRACE_MS);
          head = waited.ok ? waited.value : null;
        } else {
          head = await heading;
        }
      }
    }
    if (gone.aborted) return;

    const verdict = check?.ok ? check.value : null;
    checkFailed = check !== null && !check.ok;
    const decision = decide(verdict, head?.marker ?? null, photo !== null);
    const fixedLanguage = scriptLanguage(question) ?? verdict?.language ?? request.language;

    if (decision.kind === 'photo_check_failed') {
      topic = 'photo_check_failed';
      yield (await finish('error', null, 'free'))!;
      return;
    }
    if (decision.kind !== 'answer') {
      const fixed: FixedText = decision.kind === 'fixed'
        ? decision.topic
        : decision.kind === 'declined'
        ? 'off_topic'
        : decision.kind === 'photo_rejected'
        ? 'photo_not_cooking'
        : 'photo_unclear';
      topic = fixed;
      yield { type: 'fixed', topic: fixed, language: fixedLanguage };
      const closing = decision.kind === 'fixed'
        ? await finish('fixed', 'fixed', 'free')
        : decision.kind === 'declined'
        ? await finish('declined', 'declined', 'counted')
        : decision.kind === 'photo_rejected'
        ? await finish('photo_rejected', 'photo_rejected', 'rejected_photo')
        : await finish('photo_unclear', 'photo_unclear', 'free');
      yield closing!;
      return;
    }
    if (!head || head.failed) {
      yield (await finish('error', null, 'free'))!;
      return;
    }

    // ── The answer, sentence by sentence ──
    const said = [question, ...request.history.map((turn) => turn.question)].join('. ');
    const foods = photo ? donenessFoods(recipe, question) : [];
    guard = photo !== null && (verdict?.asksIfSafe === true || (asksIfDone(question) && foods.length > 0));
    const context = {
      avoid: kitchen.avoid,
      pets: [...new Set([...recipe.treatFor, ...petsMentioned(said)])],
      baby: mentionsBaby(said) || mentionsBaby(recipe.title),
      guardDoneness: guard,
      nonce,
    };
    if (guard) yield { type: 'note', kind: 'doneness', foods: foods.length > 0 ? foods : ['meat', 'fish', 'eggs', 'leftovers'] };

    const buffer = new SentenceBuffer();
    const events: ChatEvent[] = [];
    /** What is ready goes out. A sentence gets its pass on the way; without one it is simply not read early. */
    const out = async function* (): AsyncGenerator<ChatEvent> {
      for (const event of events.splice(0)) {
        if (event.type !== 'text' || !deps.sealSay || !event.text.trim()) {
          yield event;
          continue;
        }
        const say = await deps.sealSay(event.text).catch(() => null);
        yield say ? { ...event, say } : event;
      }
    };
    const take = (sentence: string) => {
      const found = checkSentence(sentence, context);
      if (found.dropped) {
        dropped[found.dropped] = (dropped[found.dropped] ?? 0) + 1;
        return;
      }
      if (!found.text.trim() && !sent) return;
      const fresh = <T extends string>(seen: Set<string>, values: T[], prefix = '') =>
        values.filter((value) => !seen.has(prefix + value) && (seen.add(prefix + value), true));
      const allergens = fresh(warned.avoid, found.allergens, 'a:');
      const items = fresh(warned.avoid, found.allergyItems, 'i:');
      const dislikes = fresh(warned.avoid, found.dislikes, 'd:');
      if (allergens.length + items.length + dislikes.length > 0) events.push({ type: 'warning', kind: 'avoid', allergens, items, dislikes });
      for (const pet of context.pets) {
        const petFoods = fresh(warned.pet, found.petFoods.filter((hit) => hit.pet === pet).map((hit) => hit.food), `${pet}:`);
        if (petFoods.length > 0) events.push({ type: 'warning', kind: 'pet', pet, foods: petFoods });
      }
      const babyFoods = fresh(warned.baby, found.babyFoods);
      if (babyFoods.length > 0) events.push({ type: 'warning', kind: 'baby', foods: babyFoods });
      events.push({ type: 'text', text: found.text });
      sent += found.text;
      sentences += 1;
      firstTextMs ??= deps.now() - started;
    };
    const end = (event: LlmTextEvent) => {
      if (event.type !== 'end') return;
      usages.push(event.usage);
      answerModel = event.model;
      cut = event.finishReason === 'length';
    };

    let failed = false;
    for (const sentence of buffer.push(head.text)) take(sentence);
    yield* out();
    if (head.ended) end(head.ended);
    else {
      try {
        for (;;) {
          const { value, done } = await answering.next();
          if (done) break;
          if (value.type === 'end') {
            end(value);
            break;
          }
          for (const sentence of buffer.push(value.text)) take(sentence);
          yield* out();
          if (gone.aborted) return;
        }
      } catch {
        failed = true;
      }
    }
    if (gone.aborted) return;
    if (!failed) {
      const rest = buffer.flush();
      if (rest) take(rest);
      yield* out();
    }

    // A broken answer isn't one, however much of it went out. Neither is one with nothing left after the checks,
    // unless the doneness note already told the cook what a photo can't.
    if (failed || (sentences === 0 && !guard)) {
      yield (await finish('error', null, 'free'))!;
      return;
    }
    yield (await finish('ok', 'answered', 'counted'))!;
  } finally {
    gone.removeEventListener('abort', onGone);
    // The app went away. What it already got decides whether the question counts.
    if (!finished) await finish('abandoned', null, sentences > 0 ? 'counted' : 'free').catch(() => null);
    // Ends the model call if it is still open, and clears its timers.
    stop.abort();
    void Promise.resolve(iterator?.return?.(undefined)).catch(() => null);
  }
}

/**
 * The fixed text for a question the word lists caught: no model, not counted, and always sent. Past
 * `CHAT_LIMITS.fixedLogged` a day the text still goes out, but with no usage row, so an account can't fill the log
 * with them.
 */
export async function* fixedByWords(
  match: { topic: FixedTopic; language: ChatLanguage },
  request: AskRequest,
  recipe: ChatRecipe,
  deps: Pick<AskDeps, 'counter' | 'log'>,
): AsyncGenerator<ChatEvent> {
  yield { type: 'fixed', topic: match.topic, language: match.language };
  const left = await leftToday(deps.counter);
  // The text is ours and the same for everyone: there is nothing to vote on, so it ends without a ticket.
  const logged = await deps.counter.reserve('chat_fixed', CHAT_LIMITS.fixedLogged).then((r) => r.status === 'ok', () => false);
  if (logged) {
    await deps
      .log({
        status: 'fixed_words',
        usages: [],
        metadata: { recipe_kind: recipe.kind, photo: request.photo !== null, language: request.language, topic: logTopic(match.topic), counted: false },
      })
      .catch(() => null);
  }
  yield { type: 'done', outcome: 'fixed', counted: false, left, ticket: null, cut: false };
}
