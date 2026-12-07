import { assertEquals, assertMatch } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { parseInventRequest } from './inventRequest.ts';

/** The exact status and body a request is turned away with. */
function rejection(body: unknown): [number, string] {
  try {
    parseInventRequest(body);
  } catch (err) {
    if (err instanceof HttpError) return [err.status, JSON.stringify(err.body)];
    throw err;
  }
  throw new Error('expected a rejection');
}

const error400 = (message: string): [number, string] => [400, JSON.stringify({ error: message })];
const MISSING = error400('Missing "url" or "image_base64" in request body');
const INVALID_JSON = error400('Invalid JSON body');
const PHOTO = 'a'.repeat(100);

Deno.test('a link is trimmed, with the defaults for everything else', () => {
  const parsed = parseInventRequest({ url: '  https://youtu.be/abc  ' });
  assertMatch(parsed.requestId, /^[0-9a-f-]{36}$/);
  assertEquals({ ...parsed, requestId: '' }, {
    url: 'https://youtu.be/abc',
    imageBase64: null,
    imageMime: 'image/jpeg',
    guestInstallId: null,
    requestId: '',
    language: 'en',
    alreadyGated: false,
    canClarify: false,
    clarificationReply: null,
    echoedDishGuess: '',
  });
});

Deno.test('ids are trimmed and capped, short ones ignored, camelCase accepted', () => {
  const parsed = parseInventRequest({
    url: 'https://example.com/x',
    guestInstallId: ` ${'g'.repeat(200)} `,
    request_id: ' req-12345 ',
    alreadyGated: true,
  });
  assertEquals(parsed.guestInstallId, 'g'.repeat(128));
  assertEquals(parsed.requestId, 'req-12345');
  assertEquals(parsed.alreadyGated, true);

  const short = parseInventRequest({ url: 'https://example.com/x', guest_install_id: 'short', requestId: 'tiny' });
  assertEquals(short.guestInstallId, null);
  assertMatch(short.requestId, /^[0-9a-f-]{36}$/);
});

Deno.test('a photo: a data URL gives its type, raw base64 loses its spaces and takes image_mime', () => {
  const dataUrl = parseInventRequest({ image_base64: `data:image/png;base64,${PHOTO}` });
  assertEquals([dataUrl.imageBase64, dataUrl.imageMime], [PHOTO, 'image/png']);

  const raw = parseInventRequest({ imageBase64: ` ${PHOTO.slice(0, 50)}\n${PHOTO.slice(50)} `, image_mime: 'image/webp' });
  assertEquals([raw.imageBase64, raw.imageMime], [PHOTO, 'image/webp']);

  const notImage = parseInventRequest({ image_base64: PHOTO, image_mime: 'text/plain' });
  assertEquals(notImage.imageMime, 'image/jpeg');
});

Deno.test('a photo of 80 characters or fewer is ignored', () => {
  assertEquals(rejection({ image_base64: 'a'.repeat(80) }), MISSING);
});

Deno.test('a photo over 2 MB gets the old 400', () => {
  assertEquals(rejection({ image_base64: 'a'.repeat(2_000_001) }), error400('Image is too large. Try a smaller photo.'));
});

Deno.test('language: two letters only, lower-cased', () => {
  assertEquals(parseInventRequest({ url: 'x', language: ' HE ' }).language, 'he');
  assertEquals(parseInventRequest({ url: 'x', language: 'heb' }).language, 'en');
  assertEquals(parseInventRequest({ url: 'x', language: 7 }).language, 'en');
});

Deno.test('clarification: can_clarify must be true, the reply and dish guess are sanitized', () => {
  const parsed = parseInventRequest({
    image_base64: PHOTO,
    can_clarify: true,
    already_gated: true,
    clarification: { answers: [{ question: 'Which meat?', answer: 'Beef' }], skipped: false },
    dish_guess: '  Beef stew  ',
  });
  assertEquals(parsed.canClarify, true);
  assertEquals(parsed.alreadyGated, true);
  assertEquals(parsed.clarificationReply?.answers.length, 1);
  assertEquals(parsed.echoedDishGuess, 'Beef stew');
  assertEquals(parseInventRequest({ url: 'x', can_clarify: 'yes' }).canClarify, false);
});

Deno.test('nothing to invent from is the old 400', () => {
  assertEquals(rejection({}), MISSING);
  assertEquals(rejection({ url: '   ' }), MISSING);
  assertEquals(rejection(42), MISSING);
});

Deno.test('a body that is not an object is invalid JSON, like the old req.json() code', () => {
  assertEquals(rejection(null), INVALID_JSON);
  assertEquals(rejection(undefined), INVALID_JSON);
});
