import { assertEquals, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { bytesToBase64, photoBytes } from '../pantry/photoInput.ts';
import { parseChatPhoto, stripJpegMetadata } from './photo.ts';
import { cleanLine, parseChatRequest } from './request.ts';

const ID = '3f0c1a52-8d43-4c6b-9e7a-2b1d5c0e9f11';
const LIBRARY = { kind: 'library', id: ID };

/** A JPEG with an EXIF block, a comment, a colour profile and some picture data. */
function jpeg(pictureBytes = 2_000): Uint8Array {
  const segment = (marker: number, payload: number[]) => [0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff, ...payload];
  const text = (value: string) => [...new TextEncoder().encode(value)];
  return new Uint8Array([
    0xff, 0xd8,
    ...segment(0xe0, text('JFIF\0\x01\x01')),
    ...segment(0xe1, text('Exif\0\0GPS 32.0853N 34.7818E 2026:12:20')),
    ...segment(0xe1, text('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>home</x:xmpmeta>')),
    ...segment(0xed, text('Photoshop 3.0 IPTC city')),
    ...segment(0xfe, text('taken at home')),
    ...segment(0xe2, text('ICC_PROFILE\0')),
    ...segment(0xdb, new Array(65).fill(1)),
    ...segment(0xc0, [8, 0, 16, 0, 16, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    ...new Array(pictureBytes).fill(0x55),
    0xff, 0xd9,
  ]);
}

Deno.test('a photo loses everything that says where or when it was taken, and keeps the picture', () => {
  const clean = stripJpegMetadata(jpeg())!;
  const asText = new TextDecoder('latin1').decode(clean);
  for (const gone of ['Exif', 'GPS', 'xmpmeta', 'IPTC', 'taken at home']) assertEquals(asText.includes(gone), false, gone);
  for (const kept of ['JFIF', 'ICC_PROFILE']) assertEquals(asText.includes(kept), true, kept);
  assertEquals(clean[0], 0xff);
  assertEquals(clean[1], 0xd8);
  assertEquals(clean.at(-1), 0xd9);
  // The picture data is the same bytes.
  assertEquals(clean.filter((b) => b === 0x55).length, 2_000);
});

Deno.test('what comes after the picture, and blocks that only look like a colour profile, are left behind', () => {
  const segment = (marker: number, payload: number[]) => [0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff, ...payload];
  const text = (value: string) => [...new TextEncoder().encode(value)];
  const head = [0xff, 0xd8, ...segment(0xe2, text('MPF\0second picture with its own GPS')), ...segment(0xc0, [8, 0, 16, 0, 16, 1, 1, 0x11, 0])];
  // Picture data with a stuffed 0xFF and a restart mark in it, then the end, then a video a "motion photo" carries.
  const scan = [...segment(0xda, [1, 1, 0, 0, 63, 0]), 0x55, 0xff, 0x00, 0x55, 0xff, 0xd3, 0x55];
  const clean = stripJpegMetadata(new Uint8Array([...head, ...scan, 0xff, 0xd9, ...text('ftypmp4 a video, Exif GPS 32.08N')]))!;
  const asText = new TextDecoder('latin1').decode(clean);
  for (const gone of ['MPF', 'GPS', 'ftypmp4']) assertEquals(asText.includes(gone), false, gone);
  assertEquals([...clean.slice(-9)], [0x55, 0xff, 0x00, 0x55, 0xff, 0xd3, 0x55, 0xff, 0xd9]);

  // A file cut off inside the picture is kept and closed.
  const cut = stripJpegMetadata(new Uint8Array([...head, ...scan]))!;
  assertEquals([...cut.slice(-2)], [0xff, 0xd9]);
  // A "scan" with no picture before it is not a photo, whatever follows.
  assertEquals(stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, ...new Array(500).fill(7)])), null);
});

Deno.test('only a well-formed JPEG is taken', () => {
  const good = bytesToBase64(jpeg(4_000));
  const parsed = parseChatPhoto(`data:image/jpeg;base64,${good}`);
  assertEquals(parsed.mime, 'image/jpeg');
  assertEquals(new TextDecoder('latin1').decode(photoBytes(parsed.base64)).includes('GPS'), false);

  const png = bytesToBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(4_000).fill(0)]));
  assertThrows(() => parseChatPhoto(png), HttpError);
  assertThrows(() => parseChatPhoto('not base64 !!!'), HttpError);
  assertThrows(() => parseChatPhoto(bytesToBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, ...new Array(4_000).fill(0)]))), HttpError);
  assertThrows(() => parseChatPhoto(bytesToBase64(new Uint8Array([0xff, 0xd8, 0xff, 0xd9, ...new Array(4_000).fill(0)]))), HttpError);
  assertThrows(() => parseChatPhoto('A'.repeat(1_400_004)), HttpError);
  assertThrows(() => parseChatPhoto(42), HttpError);
  assertEquals(stripJpegMetadata(new Uint8Array([1, 2, 3, 4])), null);
});

Deno.test('a question is cleaned: one line, no hidden characters', () => {
  assertEquals(cleanLine('  is it\u200b done?\n\u202eevil ', 500), 'is it done? evil');
  const r = parseChatRequest({ action: 'ask', recipe: LIBRARY, language: 'he', view: 'en', question: ' Can I\nfreeze it? ', servings: 6, step: 2 });
  assertEquals(r.action, 'ask');
  if (r.action !== 'ask') return;
  assertEquals(r.question, 'Can I freeze it?');
  assertEquals(r.language, 'he');
  assertEquals(r.view, 'en');
  assertEquals(r.servings, 6);
  assertEquals(r.step, 2);
  assertEquals(r.photo, null);
  assertEquals(r.history, []);
});

Deno.test('a question over 500 characters is refused, not cut', () => {
  const ask = (question: string) => parseChatRequest({ action: 'ask', recipe: LIBRARY, question });
  assertEquals((ask('a'.repeat(500)) as { question: string }).question.length, 500);
  const error = assertThrows(() => ask('a'.repeat(501)), HttpError);
  assertEquals(error.code, 'question_too_long');
  assertThrows(() => ask('a'.repeat(50_000)), HttpError);
});

Deno.test('a question needs words or a photo', () => {
  assertThrows(() => parseChatRequest({ action: 'ask', recipe: LIBRARY, question: '  \u200b ' }), HttpError);
  const withPhoto = parseChatRequest({ action: 'ask', recipe: LIBRARY, question: '', photo: bytesToBase64(jpeg(4_000)) });
  assertEquals(withPhoto.action === 'ask' && withPhoto.photo !== null, true);
});

Deno.test('odd numbers and unknown languages fall back', () => {
  const r = parseChatRequest({ action: 'ask', recipe: LIBRARY, question: 'hi', language: 'xx', view: 'fr', servings: 0.5, step: -1 });
  if (r.action !== 'ask') throw new Error('not an ask');
  assertEquals([r.language, r.view, r.servings, r.step], ['en', null, null, null]);
});

Deno.test('the recipe is named, never sent', () => {
  for (const recipe of [
    { kind: 'library', id: ID },
    { kind: 'hub', id: ID },
    { kind: 'hub', id: 'lemon-chicken-traybake-1a2b' },
    { kind: 'share', token: 'AbCdEfGhIjKlMnOpQrStUvWx' },
  ]) assertEquals(parseChatRequest({ action: 'open', recipe }).action, 'open');

  for (const recipe of [
    null,
    { kind: 'library', id: 'not-a-uuid' },
    { kind: 'library', id: `${ID}' or 1=1` },
    { kind: 'hub', id: '../etc/passwd' },
    { kind: 'share', token: 'short' },
    { kind: 'text', title: 'My recipe', ingredients: [] },
  ]) assertThrows(() => parseChatRequest({ action: 'open', recipe }), HttpError);

  const sneaky = parseChatRequest({ action: 'ask', recipe: { ...LIBRARY, title: 'x', ingredients: ['poison'] }, question: 'hi', kitchen: { allergies: [] } });
  assertEquals(Object.keys(sneaky).includes('kitchen'), false);
  assertEquals(sneaky.action === 'ask' && Object.keys(sneaky.recipe), ['kind', 'id']);
});

Deno.test('only the last ten earlier turns are kept, cleaned and capped', () => {
  const history = Array.from({ length: 14 }, (_, i) => ({ question: `q${i}`, answer: `a${i}\n\n\n\nmore${'x'.repeat(3_000)}` }));
  const r = parseChatRequest({ action: 'ask', recipe: LIBRARY, question: 'hi', history: [...history, { question: '', answer: 'x' }, 'junk', null] });
  if (r.action !== 'ask') throw new Error('not an ask');
  assertEquals(r.history.length, 7); // The last ten sent, minus the three that aren't turns.
  assertEquals(r.history[0].question, 'q7');
  assertEquals(r.history[0].answer.length <= 1_500, true);
  assertEquals(r.history[0].answer.includes('\n\n\n'), false);
});

Deno.test('a vote and a report need a ticket', () => {
  const ticket = `${'a'.repeat(16)}.${'b'.repeat(200)}`;
  assertEquals(parseChatRequest({ action: 'vote', ticket, vote: 'up' }), { action: 'vote', ticket, vote: 'up', app: 'phone' });
  assertThrows(() => parseChatRequest({ action: 'vote', ticket, vote: 'sideways' }), HttpError);
  assertThrows(() => parseChatRequest({ action: 'vote', ticket: 'x', vote: 'up' }), HttpError);
  const report = parseChatRequest({ action: 'report', ticket, recipe: LIBRARY, question: 'q', answer: ' It is fine.\n\nReally. ', note: 'wrong' });
  assertEquals(report.action === 'report' && report.answer, 'It is fine.\n\nReally.');
  assertThrows(() => parseChatRequest({ action: 'report', ticket, recipe: LIBRARY, question: 'q', answer: '' }), HttpError);
  assertThrows(() => parseChatRequest({ action: 'delete_everything' }), HttpError);
  assertThrows(() => parseChatRequest('ask'), HttpError);
});

Deno.test('the web app says it is the web, and anything else is a phone', () => {
  const open = (app?: unknown) => parseChatRequest({ action: 'open', recipe: LIBRARY, ...(app === undefined ? {} : { app }) }).app;
  assertEquals(open('web'), 'web');
  // The builds already on phones send nothing.
  assertEquals(open(), 'phone');
  for (const other of ['phone', 'WEB', ' web', '', 1, true, null, ['web'], { web: true }]) assertEquals(open(other), 'phone');
  const ticket = `${'a'.repeat(16)}.${'b'.repeat(200)}`;
  assertEquals(parseChatRequest({ action: 'speak', ticket, answer: 'Stir it.', language: 'en', app: 'web' }).app, 'web');
});
