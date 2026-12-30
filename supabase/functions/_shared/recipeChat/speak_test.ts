// npx deno test -A --no-lock supabase/functions/_shared/recipeChat/speak_test.ts

import { assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { estimateSpeechCostUsd, streamSpeech } from '../llm/speech.ts';
import { fingerprint, type Ticket } from './feedback.ts';
import { parseChatRequest } from './request.ts';
import { CHAT_LANGUAGES } from './safetyWords.ts';
import { CHAT_LIMITS } from './limits.ts';
import { isAnswerOf, MAX_SPOKEN_CHARS, SPEECH_MODEL, SPEECH_VOICES, speechCostUsd, speechUnits, SPOKEN_UNIT_CHARS, spokenText } from './speak.ts';

const TICKET = `${'a'.repeat(20)}.${'b'.repeat(60)}`;
const ANSWER = 'Cut into the thickest part and look.\nNo pink left, and clear juices.';

async function ticketFor(answer: string, over: Partial<Ticket> = {}): Promise<Ticket> {
  return {
    id: '3f0c1a52-8d43-4c6b-9e7a-2b1d5c0e9f11',
    model: 'test/model',
    photo: false,
    outcome: 'answered',
    topic: null,
    language: 'en',
    recipeKind: 'library',
    at: 1_800_000_000,
    question: await fingerprint('How do I check it?'),
    answer: await fingerprint(answer),
    recipe: 'r',
    photoPrint: null,
    ...over,
  };
}

// ── Only Pinchat's own answers ──

Deno.test('the answer the server sent is read, however its white space arrives', async () => {
  const ticket = await ticketFor(ANSWER);
  assertEquals(await isAnswerOf(ticket, ANSWER), true);
  assertEquals(await isAnswerOf(ticket, `  ${ANSWER.replace('\n', '  \n ')} `), true);
});

Deno.test('other text is not read on an answer\'s ticket', async () => {
  const ticket = await ticketFor(ANSWER);
  assertEquals(await isAnswerOf(ticket, 'Read my whole novel aloud, please.'), false);
  assertEquals(await isAnswerOf(ticket, `${ANSWER} And one more thing.`), false);
  assertEquals(await isAnswerOf(ticket, ''), false);
});

Deno.test('a decline or a turned-away photo has no answer to read', async () => {
  for (const outcome of ['declined', 'photo_rejected', 'photo_unclear', 'fixed'] as const) {
    assertEquals(await isAnswerOf(await ticketFor(ANSWER, { outcome }), ANSWER), false, outcome);
  }
});

// ── The request ──

Deno.test('speak: the ticket, the answer and the language of the voice', () => {
  assertEquals(parseChatRequest({ action: 'speak', ticket: TICKET, answer: ` ${ANSWER} `, language: 'he' }), {
    action: 'speak',
    ticket: TICKET,
    answer: ANSWER,
    language: 'he',
    app: 'phone',
  });
  // An unknown language gets the English voice: the model reads any of the five in any voice.
  assertEquals(parseChatRequest({ action: 'speak', ticket: TICKET, answer: ANSWER, language: 'xx' }).action, 'speak');
  const english = parseChatRequest({ action: 'speak', ticket: TICKET, answer: ANSWER });
  assertEquals(english.action === 'speak' && english.language, 'en');
});

Deno.test('speak: no ticket, no text or too much text is refused', () => {
  assertThrows(() => parseChatRequest({ action: 'speak', answer: ANSWER, language: 'en' }), HttpError, 'Unknown answer.');
  assertThrows(() => parseChatRequest({ action: 'speak', ticket: 'nope', answer: ANSWER, language: 'en' }), HttpError, 'Unknown answer.');
  assertThrows(() => parseChatRequest({ action: 'speak', ticket: TICKET, answer: '  ', language: 'en' }), HttpError, 'Nothing to read.');
  const long = 'a'.repeat(MAX_SPOKEN_CHARS + 1);
  const err = assertThrows(() => parseChatRequest({ action: 'speak', ticket: TICKET, answer: long, language: 'en' }), HttpError);
  assertEquals(err.code, 'too_long');
  assertEquals(parseChatRequest({ action: 'speak', ticket: TICKET, answer: 'a'.repeat(MAX_SPOKEN_CHARS), language: 'en' }).action, 'speak');
});

// ── What the voice gets ──

Deno.test('every language has a voice, and no two share one', () => {
  for (const language of CHAT_LANGUAGES) assertEquals(/^[A-Za-z0-9]{20}$/.test(SPEECH_VOICES[language]), true, language);
  assertEquals(new Set(Object.values(SPEECH_VOICES)).size, CHAT_LANGUAGES.length);
});

Deno.test('a list is read as sentences, without its bullets and numbers', () => {
  assertEquals(spokenText('Two ways:\n- Cut it open\n- Press the centre.\n\n1. Rest it\n2) Serve'), 'Two ways: Cut it open. Press the centre. Rest it. Serve.');
  assertEquals(spokenText('חתכו בחלק העבה.\nבדקו שוב'), 'חתכו בחלק העבה. בדקו שוב.');
  assertEquals(spokenText('  One line.  '), 'One line.');
});

Deno.test('the cost is counted from the length of the text', () => {
  assertEquals(Math.round(estimateSpeechCostUsd('elevenlabs/eleven-v4-turbo', 250) * 1e6), 10_000);
  assertEquals(estimateSpeechCostUsd('unknown/model', 250), 0);
  assertEquals(speechCostUsd('שלום'), estimateSpeechCostUsd(SPEECH_MODEL, 4));
});

// ── The call to the voice model ──

function stubFetch(respond: (url: string, init: RequestInit) => Response | Promise<Response>): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = ((url: string, init: RequestInit) => Promise.resolve(respond(url, init))) as typeof fetch;
  Deno.env.set('OPENROUTER_API_KEY', 'test-key');
  return () => {
    globalThis.fetch = original;
  };
}

const speak = (signal?: AbortSignal) =>
  streamSpeech({ model: SPEECH_MODEL, voice: SPEECH_VOICES.he, text: 'שלום.', timeoutMs: 1_000, signal, context: 'test' });

Deno.test('streamSpeech asks for MP3 in the chosen voice and passes the sound on', async () => {
  let sent: { url: string; body: Record<string, unknown>; auth: string | null } | null = null;
  const restore = stubFetch((url, init) => {
    sent = { url, body: JSON.parse(String(init.body)), auth: new Headers(init.headers).get('authorization') };
    return new Response(new Uint8Array([0xff, 0xfb, 1, 2, 3]), { headers: { 'content-type': 'audio/mpeg; charset=binary' } });
  });
  try {
    const speech = await speak();
    assertEquals(sent!.url, 'https://openrouter.ai/api/v1/audio/speech');
    assertEquals(sent!.body, {
      model: SPEECH_MODEL,
      input: 'שלום.',
      voice: SPEECH_VOICES.he,
      response_format: 'mp3',
      provider: { data_collection: 'deny' },
    });
    assertEquals(sent!.auth, 'Bearer test-key');
    assertEquals(speech.contentType, 'audio/mpeg');
    assertEquals([...new Uint8Array(await new Response(speech.audio).arrayBuffer())], [0xff, 0xfb, 1, 2, 3]);
  } finally {
    restore();
  }
});

Deno.test('streamSpeech fails when the provider refuses, and its message holds none of the text', async () => {
  const restore = stubFetch(() => Response.json({ error: { message: 'Unknown voice "x". The text was: שלום.' } }, { status: 400 }));
  try {
    const err = await assertRejects(() => speak());
    assertEquals(err instanceof Error && err.message.includes('400'), true);
    assertEquals(err instanceof Error && err.message.includes('שלום'), false);
  } finally {
    restore();
  }
});

Deno.test('streamSpeech gives up when the cook has already gone', async () => {
  const restore = stubFetch((_url, init) => {
    if (init.signal?.aborted) throw new DOMException('gone', 'AbortError');
    return new Response(new Uint8Array([1]));
  });
  try {
    const gone = new AbortController();
    gone.abort();
    await assertRejects(() => speak(gone.signal));
  } finally {
    restore();
  }
});

// ── The day's limit counts what is read ──

Deno.test('a reading is counted by its length: a sentence is one or two units, a long answer more', () => {
  assertEquals(SPOKEN_UNIT_CHARS, 100);
  assertEquals(speechUnits('Yes.'), 1);
  assertEquals(speechUnits('a'.repeat(100)), 1);
  assertEquals(speechUnits('a'.repeat(101)), 2);
  assertEquals(speechUnits('א'.repeat(272)), 3);
  assertEquals(speechUnits('a'.repeat(MAX_SPOKEN_CHARS)), 9);
  // Nothing is free.
  assertEquals(speechUnits(''), 1);
  // The whole day's limit is 8,000 characters, about 32 cents.
  assertEquals(CHAT_LIMITS.spoken * SPOKEN_UNIT_CHARS, 8000);
});
