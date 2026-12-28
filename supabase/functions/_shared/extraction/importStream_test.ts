import { assertEquals } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { createRequestHandler, type ObserveDeps, type RequestLog } from '../core/observe.ts';
import { draftEvent, type ImportEvent, streamImport, wantsStages } from './importStream.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const eventsIn = (text: string): ImportEvent[] =>
  text.split('\n\n').filter((part) => part.startsWith('data: ')).map((part) => JSON.parse(part.slice(6)));

const post = (headers: Record<string, string> = {}) =>
  new Request('https://x.supabase.co/functions/v1/extract-recipe', { method: 'POST', headers });

function fakeDeps() {
  const logs: RequestLog[] = [];
  const reports: string[] = [];
  const deps: ObserveDeps = {
    log: (line) => logs.push(line),
    reportException: () => reports.push('exception'),
    reportMessage: (message) => reports.push(message),
    flush: () => Promise.resolve(),
  };
  return { deps, logs, reports };
}

Deno.test('only a caller that asks gets stages', () => {
  assertEquals(wantsStages(post({ Accept: 'text/event-stream' })), true);
  assertEquals(wantsStages(post({ Accept: '*/*' })), false);
  assertEquals(wantsStages(post()), false);
});

Deno.test('stages, then the draft, then exactly the JSON answer', async () => {
  const res = streamImport((report) => {
    report({ type: 'stage', stage: 'reading' });
    report({ type: 'draft', title: 'Soup', ingredients: ['leek'] });
    return Promise.resolve(json({ status: 'full', tokens_charged: 1 }));
  });
  assertEquals(res.headers.get('Content-Type'), 'text/event-stream; charset=utf-8');
  assertEquals(eventsIn(await res.text()), [
    { type: 'stage', stage: 'reading' },
    { type: 'draft', title: 'Soup', ingredients: ['leek'] },
    { type: 'result', http_status: 200, body: { status: 'full', tokens_charged: 1 } },
  ]);
});

Deno.test('a refusal keeps its own status and body', async () => {
  const res = streamImport(() => {
    throw HttpError.withBody(402, { status: 'failed', code: 'insufficient_credits' });
  });
  assertEquals(eventsIn(await res.text()), [
    { type: 'result', http_status: 402, body: { status: 'failed', code: 'insufficient_credits' } },
  ]);
});

Deno.test('an app that goes away does not stop the import', async () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let settled = false;
  const { deps, logs } = fakeDeps();
  const handle = createRequestHandler('extract-recipe', () =>
    streamImport(async (report) => {
      await held;
      report({ type: 'stage', stage: 'finishing' });
      settled = true;
      return json({ status: 'full' });
    }), deps);
  const res = await handle(post());
  await res.body!.cancel();
  assertEquals(logs.length, 0);
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assertEquals(settled, true);
  assertEquals(logs.map((line) => line.status), [200]);
});

Deno.test('the log line and the report say how the stream ended, not that it began', async () => {
  const { deps, logs, reports } = fakeDeps();
  const handle = createRequestHandler(
    'extract-recipe',
    () => streamImport(() => Promise.resolve(json({ status: 'failed', code: 'metering_error' }, 500))),
    deps,
  );
  const res = await handle(post());
  assertEquals(res.status, 200);
  await res.text();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assertEquals(logs.map(({ status, code }) => ({ status, code })), [{ status: 500, code: 'metering_error' }]);
  assertEquals(reports, ['extract-recipe ended 500 (metering_error)']);
});

Deno.test('a quiet stream sends keep-alives', async () => {
  const res = streamImport(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return json({});
  }, 10);
  assertEquals((await res.text()).includes(': wait\n\n'), true);
});

Deno.test('a draft needs a title and ingredients', () => {
  assertEquals(draftEvent({ title: ' Soup ', ingredients: [{ name: 'leek' }, { name: ' ' }, {}] }), {
    type: 'draft',
    title: 'Soup',
    ingredients: ['leek'],
  });
  assertEquals(draftEvent({ title: '', ingredients: [{ name: 'leek' }] }), null);
  assertEquals(draftEvent({ title: 'Soup', ingredients: [] }), null);
});
