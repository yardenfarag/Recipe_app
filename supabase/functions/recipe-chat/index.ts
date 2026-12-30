import { corsHeaders, jsonResponse } from '../_shared/core/cors.ts';
import { hasNoDailyCaps, readDailyAiUsage, refundDailyAiUsage, reserveDailyAiUsageCount, currentUtcDate } from '../_shared/core/dailyAiUsage.ts';
import { handler, HttpError } from '../_shared/core/handler.ts';
import { streamLlmText } from '../_shared/llm/llmStream.ts';
import { streamSpeech } from '../_shared/llm/speech.ts';
import { mayUseChat } from '../_shared/recipeChat/access.ts';
import { type AskDeps, askEvents, type ChatEvent, fixedByWords } from '../_shared/recipeChat/ask.ts';
import { runCheck } from '../_shared/recipeChat/check.ts';
import { isPassFor, openTicket, recordReport, recordVote, sealSayPass, sealTicket } from '../_shared/recipeChat/feedback.ts';
import { loadChatKitchen } from '../_shared/recipeChat/kitchen.ts';
import { type ChatCounter, CHAT_LIMITS, leftToday, reserveQuestion, resetsAt, settleQuestion } from '../_shared/recipeChat/limits.ts';
import { loadChatRecipe } from '../_shared/recipeChat/recipe.ts';
import { MAX_CHAT_BODY_BYTES, parseChatRequest } from '../_shared/recipeChat/request.ts';
import { fixedTopicIn } from '../_shared/recipeChat/safetyWords.ts';
import { isAnswerOf, SPEECH_MODEL, SPEECH_VOICES, speechCostUsd, speechUnits, spokenText } from '../_shared/recipeChat/speak.ts';
import { loadSuggestions, saveSuggestions, suggestionsKey, writeSuggestions } from '../_shared/recipeChat/suggest.ts';

/**
 * POST → Pinchat, the cooking assistant on a recipe (PIN-245, ADR 046). Signed-in cooks only.
 *
 *   { action: 'open', recipe, language, view? }
 *       → { status: 'ok', suggestions: string[] | null, left: { questions, photos } | null }
 *   { action: 'ask', recipe, language, view?, question, photo?, servings?, step?, history? }
 *       → a stream of events, one JSON object per `data:` line (ask.ts, `ChatEvent`)
 *       → or, before any stream: 429 { status: 'failed', code: 'daily_limit' | 'photo_limit', left, resets_at }
 *   { action: 'vote', ticket, vote: 'up' | 'down' }           → { status: 'ok' }
 *   { action: 'report', ticket, recipe, question, answer, note?, photo? }   → { status: 'ok' }
 *   { action: 'speak', ticket, answer, language }   (ticket: a whole answer's ticket, or one sentence's pass)
 *       → the answer as MP3 sound, in Pinchat's voice for that language
 *       → or 400 (not an answer Pinchat wrote, or too long), 429 { code: 'daily_limit' }, 503: the app then
 *         reads with the device's own voice
 *
 * The web app adds `app: 'web'` to every action; a phone adds nothing.
 *
 * `recipe` is `{ kind: 'library', id }`, `{ kind: 'hub', id }` or `{ kind: 'share', token }`. The recipe's text is
 * loaded here, never taken from the app.
 *
 * Nothing a cook asks, nothing Pinchat answers, no photo and no sound is stored or logged, except a report the cook
 * sends.
 * Off for everyone but admins until the switch on the admin page says `everyone`, or `web` for the web app alone, so
 * merging deploys it dark.
 */
const notEnabled = new HttpError(404, 'not_enabled', 'Pinchat is not on yet.');
const tryAgain = new HttpError(503, 'try_again', "Couldn't answer. Try again.");

const encoder = new TextEncoder();
const sse = (event: ChatEvent) => encoder.encode(`data: ${JSON.stringify(event)}\n\n`);

/** The events as a response the app reads piece by piece. When the app goes away, `gone` is aborted. */
function eventStream(events: AsyncGenerator<ChatEvent>, gone: AbortController, neverStarted?: () => Promise<unknown>): Response {
  let started = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      // Opens the stream at once, so the app knows the question arrived.
      controller.enqueue(encoder.encode(': ok\n\n'));
    },
    async pull(controller) {
      started = true;
      try {
        const { value, done } = await events.next();
        if (done) controller.close();
        else controller.enqueue(sse(value));
      } catch (err) {
        // Only the kind of error: its message could hold a piece of a prompt.
        console.error('[recipe-chat] stream failed', err instanceof Error ? err.name : 'error');
        controller.enqueue(sse({ type: 'error', code: 'failed', left: null }));
        controller.close();
      }
    },
    async cancel() {
      gone.abort();
      // The app went away before the first event was asked for: the answer never began, so nothing counts.
      if (!started) await neverStarted?.().catch(() => null);
      await events.return(undefined).catch(() => null);
    },
  });
  return new Response(body, {
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

handler(
  { name: 'recipe-chat', auth: 'user', maxBodyBytes: MAX_CHAT_BODY_BYTES, input: parseChatRequest },
  async ({ input, user, admin, authed, log, req }) => {
    // An anonymous session is not a cook with an account: each new one would get a full day's questions.
    if (user.is_anonymous === true || !(await mayUseChat(admin, user.id, input.app))) throw notEnabled;

    const usageDate = currentUtcDate();
    const counter: ChatCounter = {
      reserve: (action, limit) => reserveDailyAiUsageCount(admin, user.id, action, limit, usageDate),
      refund: (action) => refundDailyAiUsage(admin, user.id, action, usageDate),
      read: (actions) => readDailyAiUsage(admin, user.id, actions, usageDate),
      uncapped: () => hasNoDailyCaps(admin, user.id),
    };
    const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    if (!secret) throw tryAgain;

    if (input.action === 'vote' || input.action === 'report') {
      const ticket = await openTicket(input.ticket, user.id, secret);
      if (!ticket) throw new HttpError(400, 'invalid_request', 'Unknown answer.');
      const reserved = await counter.reserve(input.action === 'vote' ? 'chat_vote' : 'chat_report', input.action === 'vote' ? CHAT_LIMITS.votes : CHAT_LIMITS.reports);
      if (reserved.status === 'limited') throw new HttpError(429, 'daily_limit', 'daily_limit');
      if (reserved.status === 'error') throw tryAgain;
      if (input.action === 'vote') {
        if (!(await recordVote(admin, ticket, input.vote))) throw tryAgain;
        return { status: 'ok' };
      }
      // The title is read again here: the report says which recipe, and the app is not asked.
      const recipe = await loadChatRecipe({ authed, admin }, input.recipe, null).catch(() => null);
      const kept = await recordReport(admin, {
        userId: user.id,
        ticket,
        recipe: input.recipe,
        recipeTitle: recipe?.title ?? null,
        question: input.question,
        answer: input.answer,
        note: input.note,
        photo: input.photo,
      });
      if (!kept) throw tryAgain;
      return { status: 'ok' };
    }

    if (input.action === 'speak') {
      // Only what Pinchat itself wrote for this cook is read: a whole answer by its ticket, which holds the answer's
      // fingerprint, or one sentence by its pass, while the rest is still being written.
      const ticket = await openTicket(input.ticket, user.id, secret);
      const whole = ticket !== null && (await isAnswerOf(ticket, input.answer));
      if (!whole && !(await isPassFor(input.ticket, input.answer, user.id, secret))) throw new HttpError(400, 'invalid_request', 'Unknown answer.');
      const text = spokenText(input.answer);
      // Counted by length, so twenty short sentences and five long answers come to the same.
      const units = speechUnits(text);
      const giveBack = async (count: number) => {
        for (let unit = 0; unit < count; unit += 1) await counter.refund('chat_speak').catch(() => null);
      };
      for (let taken = 0; taken < units; taken += 1) {
        const reserved = await counter.reserve('chat_speak', CHAT_LIMITS.spoken);
        if (reserved.status === 'ok') continue;
        await giveBack(taken);
        if (reserved.status === 'limited') throw new HttpError(429, 'daily_limit', 'daily_limit');
        throw tryAgain;
      }
      const metadata = { language: input.language, chars: [...text].length, whole };
      try {
        const speech = await streamSpeech({
          model: SPEECH_MODEL,
          voice: SPEECH_VOICES[input.language],
          text,
          timeoutMs: 15_000,
          signal: req.signal,
          context: 'recipe-chat: speak',
        });
        await log
          .usage({ action: 'recipe_chat_speak', platform: 'unknown', status: 'ok', pricedCall: { model: SPEECH_MODEL, costUsd: speechCostUsd(text), promptTokens: 0 }, metadata })
          .catch(() => null);
        return new Response(speech.audio, {
          headers: { ...corsHeaders, 'Content-Type': speech.contentType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
        });
      } catch (err) {
        // Nothing was read, so nothing counts. Only the kind of error: its message never holds the text, and stays out anyway.
        console.warn('[recipe-chat] speak failed', err instanceof Error ? err.name : 'error');
        await giveBack(units);
        await log.usage({ action: 'recipe_chat_speak', platform: 'unknown', status: 'error', metadata }).catch(() => null);
        throw new HttpError(503, 'try_again', "Couldn't read that aloud. Try again.");
      }
    }

    const recipe = await loadChatRecipe({ authed, admin }, input.recipe, input.view);

    if (input.action === 'open') {
      const left = await leftToday(counter);
      const key = await suggestionsKey(recipe);
      let suggestions = await loadSuggestions(admin, key, input.language);
      if (!suggestions) {
        const reserved = await counter.reserve('chat_suggest', CHAT_LIMITS.suggestions);
        if (reserved.status === 'ok') {
          try {
            const written = await writeSuggestions(recipe, input.language);
            await log.usage({
              action: 'recipe_chat_suggest',
              platform: 'unknown',
              status: written.questions.length > 0 ? 'ok' : 'empty',
              usages: [written.usage],
              metadata: { recipe_kind: recipe.kind, language: input.language },
            });
            if (written.questions.length > 0) {
              suggestions = written.questions;
              await saveSuggestions(admin, key, input.language, suggestions);
            }
          } catch (err) {
            // The app keeps its general questions. The try is not given back: a recipe written to make this call
            // fail could otherwise be opened without end.
            console.warn('[recipe-chat] suggestions failed', err instanceof Error ? err.name : 'error');
            await log
              .usage({ action: 'recipe_chat_suggest', platform: 'unknown', status: 'error', metadata: { recipe_kind: recipe.kind, language: input.language } })
              .catch(() => null);
          }
        }
      }
      return { status: 'ok', suggestions, left };
    }

    // ── ask ──
    const deps: AskDeps = {
      counter,
      check: (check, signal) => runCheck(check, signal),
      answer: ({ systemPrompt, parts, photo, signal }) =>
        streamLlmText({
          kind: 'recipe_chat_answer',
          systemPrompt,
          parts,
          maxOutputTokens: 700,
          firstTextTimeoutMs: photo ? 7_000 : 4_500,
          timeoutMs: 45_000,
          signal,
          context: 'recipe-chat: answer',
        }),
      sealTicket: (ticket) => sealTicket(ticket, user.id, secret),
      sealSay: (sentence) => sealSayPass(sentence, user.id, secret),
      log: (entry) => log.usage({ action: 'recipe_chat', platform: 'unknown', status: entry.status, usages: entry.usages, metadata: entry.metadata }),
      now: Date.now,
      newId: () => crypto.randomUUID(),
    };

    const gone = new AbortController();
    req.signal?.addEventListener('abort', () => gone.abort(), { once: true });

    // Before anything is counted: an emergency gets its text whatever today's count is.
    const byWords = fixedTopicIn(input.question);
    if (byWords) return eventStream(fixedByWords(byWords, input, recipe, deps), gone);

    // Read before a question is taken: without the cook's allergies there is no answer, and nothing to give back.
    const kitchen = await loadChatKitchen(admin, user).catch(() => {
      throw tryAgain;
    });

    const reserved = await reserveQuestion(counter, input.photo !== null);
    if (!reserved.ok) {
      if (reserved.code === 'metering_error') throw tryAgain;
      await log.usage({ action: 'recipe_chat', platform: 'unknown', status: reserved.code, metadata: { recipe_kind: recipe.kind, photo: input.photo !== null } });
      return jsonResponse({ status: 'failed', code: reserved.code, message: reserved.code, left: await leftToday(counter), resets_at: resetsAt() }, 429);
    }
    return eventStream(
      askEvents({ request: input, recipe, kitchen, reservation: reserved.reservation }, deps, gone.signal),
      gone,
      () => settleQuestion(counter, reserved.reservation, 'free'),
    );
  },
);
