/**
 * An import that says where it is while it works (PIN-200). An app asks for it with `Accept: text/event-stream`; every
 * other caller, store builds included, keeps getting the one JSON answer.
 *
 * One JSON object per `data:` line:
 *   { type: 'stage', stage }                  the import moved on. Stages come in order, and some may be left out.
 *   { type: 'draft', title, ingredients }     a whole recipe was read; the last checks are still running.
 *   { type: 'translation', from, to }         the recipe is also being translated, from its language into the app's,
 *                                             before the answer (PIN-252). Sent once, when that is known.
 *   { type: 'result', http_status, body }     always last: exactly the status and body the JSON answer would have had.
 *
 * Nothing about the import itself changes: the same code runs, reserves and settles the credit, whoever is listening.
 */
import { corsHeaders } from '../core/cors.ts';
import { HttpError } from '../core/httpError.ts';
import { finishesLater } from '../core/observe.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

/** `translating`: everything else is done, and the answer waits for the recipe in the app's language (PIN-252). */
export type ImportStage = 'reading' | 'checking' | 'writing' | 'finishing' | 'translating';

export type ImportEvent =
  | { type: 'stage'; stage: ImportStage }
  | { type: 'draft'; title: string; ingredients: string[] }
  | { type: 'translation'; from: string; to: string }
  | { type: 'result'; http_status: number; body: unknown };

export type ReportProgress = (event: Exclude<ImportEvent, { type: 'result' }>) => void;

/** Sent when nothing else was, so no proxy or phone takes a long video for a dead connection. */
const KEEP_ALIVE_MS = 10_000;
const MAX_DRAFT_INGREDIENTS = 60;

export function wantsStages(req: Request): boolean {
  return req.headers.get('Accept')?.includes('text/event-stream') === true;
}

/** What the app may show before the last checks: the title and the ingredients' names. Null when there is too little. */
export function draftEvent(recipe: { title?: unknown; ingredients?: unknown }): ImportEvent & { type: 'draft' } | null {
  const title = typeof recipe.title === 'string' ? recipe.title.trim() : '';
  const ingredients = (Array.isArray(recipe.ingredients) ? recipe.ingredients : [])
    .map((row) => (typeof row?.name === 'string' ? row.name.trim() : ''))
    .filter(Boolean)
    .slice(0, MAX_DRAFT_INGREDIENTS);
  return title && ingredients.length > 0 ? { type: 'draft', title, ingredients } : null;
}

async function answerOf(run: () => Promise<Response>): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await run();
  } catch (err) {
    if (err instanceof HttpError) {
      res = err.toResponse();
    } else {
      // Outside the wrapper's reach by now, so this is the report to Sentry (observe.ts) and the same 500 body.
      console.error('[extract-recipe] import failed', err);
      return {
        status: 500,
        body: { status: 'failed', code: 'internal_error', message: 'Something went wrong. Please try again.' },
      };
    }
  }
  return { status: res.status, body: await res.json().catch(() => null) };
}

/**
 * Runs an import and streams its progress. The import starts at once and always runs to its end: an app that goes
 * away stops the messages, never the work, so the credit is settled as it would have been.
 */
export function streamImport(run: (report: ReportProgress) => Promise<Response>, keepAliveMs = KEEP_ALIVE_MS): Response {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  const send = (text: string) => {
    try {
      controller?.enqueue(encoder.encode(text));
    } catch {
      controller = null;
    }
  };
  const sendEvent = (event: ImportEvent) => send(`data: ${JSON.stringify(event)}\n\n`);

  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      send(': ok\n\n');
    },
    cancel() {
      controller = null;
    },
  });

  const keepAlive = setInterval(() => send(': wait\n\n'), keepAliveMs);
  const outcome = answerOf(() => run(sendEvent)).then((answer) => {
    clearInterval(keepAlive);
    sendEvent({ type: 'result', http_status: answer.status, body: answer.body });
    try {
      controller?.close();
    } catch {
      // The app left between the two.
    }
    const code = (answer.body as { code?: unknown } | null)?.code;
    return { status: answer.status, code: answer.status >= 400 && typeof code === 'string' ? code.slice(0, 80) : null };
  });
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(outcome);

  return finishesLater(
    new Response(body, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      },
    }),
    outcome,
  );
}
