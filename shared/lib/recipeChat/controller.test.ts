import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../supabase/client', () => ({
  supabaseEndpoint: () => ({ url: 'https://example.test', key: 'anon' }),
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'token' } } }) } },
}));

import type { ChatFetch, ChatFetchResponse } from './api';
import { type AskContext, createChatController } from './controller';
import type { ChatStorage } from './store';

const recipe = { kind: 'library', id: '0b0e7c7e-1111-4111-8111-111111111111' } as const;
const context: AskContext = { recipe, language: 'en', view: null, servings: null, step: null };

function memoryStorage(): ChatStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    keys: () => [...data.keys()],
  };
}

const sse = (events: unknown[]) => `: ok\n\n${events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')}`;

function json(body: unknown, status = 200): ChatFetchResponse {
  return { ok: status < 400, status, text: async () => JSON.stringify(body) };
}

/** A stream the test feeds by hand, and that ends with an error when the request is aborted. */
function liveStream(signal?: AbortSignal) {
  const encoder = new TextEncoder();
  const queue: (Uint8Array | 'end')[] = [];
  let wake: (() => void) | null = null;
  let aborted = false;
  signal?.addEventListener('abort', () => {
    aborted = true;
    wake?.();
  });
  const response: ChatFetchResponse = {
    ok: true,
    status: 200,
    text: async () => '',
    body: {
      getReader: () => ({
        async read() {
          for (;;) {
            if (aborted) throw new Error('aborted');
            const next = queue.shift();
            if (next === 'end') return { done: true };
            if (next) return { done: false, value: next };
            await new Promise<void>((resolve) => (wake = resolve));
          }
        },
        cancel: () => undefined,
      }),
    },
  };
  return {
    response,
    send(events: unknown[]) {
      queue.push(encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')));
      wake?.();
    },
    end() {
      queue.push('end');
      wake?.();
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const DONE = { type: 'done', outcome: 'answered', counted: true, left: { questions: 19, photos: 10 }, ticket: 'aaaaaaaaaaaaaaaa.bbbb', cut: false };

describe('createChatController', () => {
  let storage: ReturnType<typeof memoryStorage>;
  let calls: { body: Record<string, unknown> }[];

  beforeEach(() => {
    storage = memoryStorage();
    calls = [];
  });

  function controllerWith(answer: (body: Record<string, unknown>, signal?: AbortSignal) => ChatFetchResponse | Promise<ChatFetchResponse>, extra: { silenceMs?: number } = {}) {
    const fetchImpl: ChatFetch = async (_url, init) => {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      calls.push({ body });
      return answer(body, init.signal);
    };
    let id = 0;
    return createChatController({ fetch: fetchImpl, storage, userId: 'u1', recipe, now: () => 1_800_000_000_000 + id, newId: () => `m${(id += 1)}`, ...extra });
  }

  const opens = (body: Record<string, unknown>) =>
    body.action === 'open' ? json({ status: 'ok', suggestions: ['Can I freeze it?'], left: { questions: 20, photos: 10 } }) : null;

  it('asks the server what is left, and for questions to try, as the panel opens', async () => {
    const controller = controllerWith((body) => opens(body) ?? json({}));
    await controller.open(context);
    expect(calls.map((call) => call.body.action)).toEqual(['open']);
    expect(controller.getState()).toMatchObject({ ready: true, suggestions: ['Can I freeze it?'], left: { questions: 20, photos: 10 } });
  });

  it('asks, shows the answer as it arrives, and keeps it on the device', async () => {
    const controller = controllerWith((body) => opens(body) ?? { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Yes. ' }, { type: 'text', text: 'Same amount.' }, DONE]) });
    await controller.open(context);
    const seen: string[] = [];
    controller.subscribe(() => seen.push(controller.getState().messages[0]?.text ?? ''));
    expect(await controller.ask('  Can I use butter?  ', null, { ...context, servings: 8, step: 3 })).toBe('sent');

    const [message] = controller.getState().messages;
    expect(message).toMatchObject({ question: 'Can I use butter?', text: 'Yes. Same amount.', phase: 'done', step: 3, ticket: 'aaaaaaaaaaaaaaaa.bbbb' });
    expect(seen).toContain('Yes. ');
    expect(controller.getState().left).toEqual({ questions: 19, photos: 10 });
    expect(calls[1].body).toMatchObject({ action: 'ask', question: 'Can I use butter?', servings: 8, step: 3, photo: null, history: [] });

    const later = controllerWith((body) => opens(body) ?? json({}));
    await later.open(context);
    expect(later.getState().messages.map((item) => item.text)).toEqual(['Yes. Same amount.']);
  });

  it('whoever asked can watch each sentence arrive, with its pass, before the answer is whole', async () => {
    let stream!: ReturnType<typeof liveStream>;
    const controller = controllerWith((body, signal) => opens(body) ?? (stream = liveStream(signal)).response);
    await controller.open(context);
    const watched: { type: string; text?: string; say?: string | null; id: string; phase: string }[] = [];
    const asking = controller.ask('Can I use butter?', null, context, (event, id) => {
      const message = controller.getState().messages.find((item) => item.id === id);
      watched.push({ type: event.type, ...(event.type === 'text' ? { text: event.text, say: event.say } : {}), id, phase: message?.phase ?? 'gone' });
    });
    await flush();
    stream.send([{ type: 'text', text: 'Yes. ', say: 'pass-1' }]);
    await flush();
    // The first sentence is known while the answer is still being written, and the message already shows it.
    const id = controller.getState().messages[0]!.id;
    expect(watched).toEqual([{ type: 'text', text: 'Yes. ', say: 'pass-1', id, phase: 'answering' }]);

    stream.send([{ type: 'text', text: 'Same amount.' }, DONE]);
    stream.end();
    expect(await asking).toBe('sent');
    expect(watched.map((event) => [event.type, event.say])).toEqual([['text', 'pass-1'], ['text', undefined], ['done', undefined]]);
    // A pass is for now: it is not kept with the conversation.
    expect([...storage.data.values()].join('')).not.toContain('pass-1');
  });

  it('a watcher that throws does not break the answer', async () => {
    const controller = controllerWith((body) => opens(body) ?? { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Yes.' }, DONE]) });
    await controller.open(context);
    expect(
      await controller.ask('Can I use butter?', null, context, () => {
        throw new Error('watcher broke');
      }),
    ).toBe('sent');
    expect(controller.getState().messages[0]).toMatchObject({ text: 'Yes.', phase: 'done' });
  });

  it('sends earlier answers as history, and a photo only with its own question', async () => {
    const controller = controllerWith((body) => opens(body) ?? { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Looks done.' }, DONE]) });
    await controller.open(context);
    await controller.ask('Is it done?', { base64: 'PHOTO', thumbnail: 'data:image/jpeg;base64,AAAA' }, context);
    await controller.ask('And now?', null, context);
    expect(calls[1].body.photo).toBe('PHOTO');
    expect(calls[2].body.photo).toBeNull();
    expect(calls[2].body.history).toEqual([{ question: 'Is it done?', answer: 'Looks done.' }]);
    // The photo itself is never written to the device.
    expect([...storage.data.values()].join('')).not.toContain('PHOTO');
    expect([...storage.data.values()].join('')).toContain('data:image/jpeg;base64,AAAA');
  });

  it('refuses a second question while one is on its way', async () => {
    let stream: ReturnType<typeof liveStream> | null = null;
    const controller = controllerWith((body, signal) => opens(body) ?? (stream = liveStream(signal)).response);
    await controller.open(context);
    const first = controller.ask('One?', null, context);
    await flush();
    expect(await controller.ask('Two?', null, context)).toBe('busy');
    stream!.send([{ type: 'text', text: 'Yes.' }, DONE]);
    stream!.end();
    expect(await first).toBe('sent');
    expect(controller.getState().messages).toHaveLength(1);
  });

  it('Stop before a word drops the question; after a word it keeps what was said', async () => {
    let stream: ReturnType<typeof liveStream> | null = null;
    const controller = controllerWith((body, signal) => opens(body) ?? (stream = liveStream(signal)).response);
    await controller.open(context);

    const early = controller.ask('One?', null, context);
    await flush();
    controller.stop();
    expect(await early).toBe('dropped');
    expect(controller.getState().messages).toEqual([]);

    const late = controller.ask('Two?', null, context);
    await flush();
    stream!.send([{ type: 'text', text: 'Start with the onions. ' }]);
    await flush();
    controller.stop();
    expect(await late).toBe('sent');
    expect(controller.getState().messages[0]).toMatchObject({ text: 'Start with the onions.', cut: true, phase: 'done', ticket: null });
  });

  it('a connection that drops mid-answer keeps the answer as cut short; with nothing back it failed', async () => {
    let stream: ReturnType<typeof liveStream> | null = null;
    const controller = controllerWith((body, signal) => opens(body) ?? (stream = liveStream(signal)).response);
    await controller.open(context);

    const first = controller.ask('One?', null, context);
    await flush();
    stream!.end();
    await first;
    expect(controller.getState().messages[0]).toMatchObject({ phase: 'failed', problem: 'failed' });

    const second = controller.ask('Two?', null, context);
    await flush();
    stream!.send([{ type: 'text', text: 'Stir it. ' }]);
    stream!.end();
    await second;
    expect(controller.getState().messages[1]).toMatchObject({ phase: 'done', cut: true, text: 'Stir it.', ticket: null });
  });

  it('fails a question the server is silent on', async () => {
    const controller = controllerWith((body, signal) => opens(body) ?? liveStream(signal).response, { silenceMs: 20 });
    await controller.open(context);
    expect(await controller.ask('Hello?', null, context)).toBe('sent');
    expect(controller.getState().messages[0]).toMatchObject({ phase: 'failed', problem: 'failed' });
  });

  it("shows today's limit and when it starts again", async () => {
    const controller = controllerWith(
      (body) => opens(body) ?? json({ status: 'failed', code: 'daily_limit', left: { questions: 0, photos: 0 }, resets_at: '2026-12-21T00:00:00.000Z' }, 429),
    );
    await controller.open(context);
    await controller.ask('One more?', null, context);
    expect(controller.getState()).toMatchObject({ left: { questions: 0, photos: 0 }, resetsAt: '2026-12-21T00:00:00.000Z' });
    expect(controller.getState().messages[0]).toMatchObject({ phase: 'failed', problem: 'daily_limit' });
  });

  it('asks a failed question again with its photo', async () => {
    let fail = true;
    const controller = controllerWith((body) => {
      const open = opens(body);
      if (open) return open;
      if (fail) return { ok: true, status: 200, text: async () => sse([{ type: 'error', code: 'photo_check_failed', left: null }]) };
      return { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Golden.' }, DONE]) };
    });
    await controller.open(context);
    await controller.ask('Done?', { base64: 'PHOTO', thumbnail: null }, context);
    const failed = controller.getState().messages[0];
    expect(failed).toMatchObject({ phase: 'failed', problem: 'photo_check_failed' });
    expect(controller.getState().left).toEqual({ questions: 20, photos: 10 });

    fail = false;
    expect(await controller.retry(failed.id, context)).toBe('sent');
    expect(calls[2].body.photo).toBe('PHOTO');
    expect(controller.getState().messages).toHaveLength(1);
    expect(controller.getState().messages[0]).toMatchObject({ text: 'Golden.', phase: 'done' });
  });

  it('votes at once, and puts the vote back when it was not saved', async () => {
    let voteOk = true;
    const controller = controllerWith((body) => {
      if (body.action === 'vote') return json({ status: voteOk ? 'ok' : 'failed' }, voteOk ? 200 : 500);
      return opens(body) ?? { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Yes.' }, DONE]) };
    });
    await controller.open(context);
    await controller.ask('One?', null, context);
    const id = controller.getState().messages[0].id;

    expect(await controller.vote(id, 'up')).toBe(true);
    expect(controller.getState().messages[0].vote).toBe('up');
    expect(calls.at(-1)?.body).toEqual({ action: 'vote', ticket: 'aaaaaaaaaaaaaaaa.bbbb', vote: 'up' });

    voteOk = false;
    expect(await controller.vote(id, 'down')).toBe(false);
    expect(controller.getState().messages[0].vote).toBe('up');
  });

  it('reports one question and answer, with the photo only when ticked', async () => {
    const controller = controllerWith((body) => {
      if (body.action === 'report') return json({ status: 'ok' });
      return opens(body) ?? { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Looks raw.' }, DONE]) };
    });
    await controller.open(context);
    await controller.ask('Earlier question', null, context);
    await controller.ask('Is it done?', { base64: 'PHOTO', thumbnail: null }, context);
    const id = controller.getState().messages[1].id;
    expect(controller.hasPhotoFor(id)).toBe(true);

    expect(await controller.report(id, { note: ' wrong ', includePhoto: false })).toBe(true);
    const sent = calls.at(-1)?.body;
    expect(sent).toEqual({ action: 'report', ticket: 'aaaaaaaaaaaaaaaa.bbbb', recipe, question: 'Is it done?', answer: 'Looks raw.', note: 'wrong', photo: null });
    expect(JSON.stringify(sent)).not.toContain('Earlier question');
    expect(controller.getState().messages[1].reported).toBe(true);
    // Once is enough.
    expect(await controller.report(id, { note: '', includePhoto: true })).toBe(false);
  });

  it('Start over clears the conversation here and on the device', async () => {
    const controller = controllerWith((body) => opens(body) ?? { ok: true, status: 200, text: async () => sse([{ type: 'text', text: 'Yes.' }, DONE]) });
    await controller.open(context);
    await controller.ask('One?', null, context);
    expect([...storage.data.keys()].some((key) => key.startsWith('pinch:chat:v1:'))).toBe(true);
    await controller.startOver();
    expect(controller.getState().messages).toEqual([]);
    expect([...storage.data.keys()].some((key) => key.startsWith('pinch:chat:v1:'))).toBe(false);
  });

  it('says so when Pinchat is not on for this cook', async () => {
    const controller = controllerWith(() => json({ status: 'failed', code: 'not_enabled' }, 404));
    await controller.open(context);
    expect(controller.getState().blocked).toBe('not_enabled');
  });
});
