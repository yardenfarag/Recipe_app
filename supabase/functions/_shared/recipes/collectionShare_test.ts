import { assertEquals, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { freeName } from './collectionShare.ts';
import { parseCollectionShareRequest } from './collectionShareRequest.ts';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv_-';
const ID = '10000000-0000-4000-8000-0000000000d1';

const refusal = (body: unknown) => assertThrows(() => parseCollectionShareRequest(body), HttpError).status;

Deno.test('reads each action', () => {
  assertEquals(parseCollectionShareRequest({ action: 'share', collection_id: ID }), { action: 'share', collectionId: ID });
  assertEquals(parseCollectionShareRequest({ action: 'get', token: ` ${TOKEN} ` }), { action: 'get', token: TOKEN });
  assertEquals(parseCollectionShareRequest({ action: 'recipe', token: TOKEN, recipe_id: ID }), { action: 'recipe', token: TOKEN, recipeId: ID });
  assertEquals(parseCollectionShareRequest({ action: 'save', token: TOKEN, recipe_id: ID }), { action: 'save', token: TOKEN, recipeId: ID });
  assertEquals(parseCollectionShareRequest({ action: 'save', token: TOKEN }), { action: 'save', token: TOKEN, recipeId: null });
});

Deno.test('a link that cannot be one is a link that is gone; anything else is a bad request', () => {
  assertEquals(refusal({ action: 'get', token: 'short' }), 404);
  assertEquals(refusal({ action: 'get' }), 404);
  // Never read as "all of them".
  assertEquals(refusal({ action: 'save', token: TOKEN, recipe_id: 'nope' }), 404);
  assertEquals(refusal({ action: 'recipe', token: TOKEN }), 404);
  assertEquals(refusal({ action: 'share', collection_id: 'nope' }), 400);
  assertEquals(refusal({ action: 'delete', token: TOKEN }), 400);
  assertEquals(refusal(null), 400);
  assertEquals(refusal([]), 400);
});

Deno.test('a taken name gets the next free number, whatever its case', () => {
  assertEquals(freeName(' Shabbat ', []), 'Shabbat');
  assertEquals(freeName('Shabbat', ['shabbat ', 'Soups']), 'Shabbat (2)');
  assertEquals(freeName('Shabbat', ['Shabbat', 'SHABBAT (2)']), 'Shabbat (3)');
});
