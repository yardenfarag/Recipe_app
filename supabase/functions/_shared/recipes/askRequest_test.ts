import { assertEquals, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { askAccess, isLinkOnly, parseAskRequest } from './askRequest.ts';

const ID = '3f0c1a52-8d43-4c6b-9e7a-2b1d5c0e9f11';

Deno.test('an ask is cleaned and capped at 500 characters, and needs a request id', () => {
  const r = parseAskRequest({ ask: ` ${'a'.repeat(600)}​ `, request_id: ID, language: 'HE-il' });
  assertEquals(r.ask.length, 500);
  assertEquals(r.language, 'he');
  assertEquals(r.clarification, null);
  assertThrows(() => parseAskRequest({ ask: 'soup' }), HttpError);
  assertThrows(() => parseAskRequest({ ask: '​', request_id: ID }), HttpError);
});

Deno.test('an unknown language is English, and a clarification is cleaned', () => {
  const r = parseAskRequest({
    ask: 'soup',
    request_id: ID,
    language: 'xx',
    clarification: { answers: [{ question: 'Hot?', answer: 'Yes', other: false }], skipped: false },
  });
  assertEquals(r.language, 'en');
  assertEquals(r.clarification?.answers.length, 1);
});

Deno.test('a link alone is an import, a link inside an ask is not', () => {
  assertEquals(isLinkOnly('https://example.com/shakshuka'), true);
  assertEquals(isLinkOnly('www.example.com'), true);
  assertEquals(isLinkOnly('shakshuka like https://example.com'), false);
});

Deno.test('Ask Pinch is for admins until the secret says everyone', () => {
  assertEquals(askAccess(undefined), 'admins');
  assertEquals(askAccess(' Everyone '), 'everyone');
  assertEquals(askAccess('off'), 'off');
  assertEquals(askAccess('yes'), 'admins');
});
