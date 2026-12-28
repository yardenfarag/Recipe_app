import { assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1';

import { HttpError } from '../core/httpError.ts';
import { MAX_SEARCH_CHARS, parseLibrarySearchRequest, searchLibrary } from './librarySearch.ts';

Deno.test('parseLibrarySearchRequest tidies the text and refuses none or too much', () => {
  assertEquals(parseLibrarySearchRequest({ query: '  creamy \n with   chickpeas ' }), { query: 'creamy with chickpeas' });
  for (const body of [null, [], {}, { query: 4 }, { query: '  ' }, { query: 'a'.repeat(MAX_SEARCH_CHARS + 1) }]) {
    assertThrows(() => parseLibrarySearchRequest(body), HttpError);
  }
});

Deno.test('searchLibrary asks for the recipes nearest to the text, and keeps their order', async () => {
  const asked: unknown[] = [];
  const answer = await searchLibrary('soup', {
    embed: (text) => {
      asked.push(text);
      return Promise.resolve({ vectors: [[1, 2]], tokens: 3, costUsd: 0.000001 });
    },
    nearest: (vector) => {
      asked.push(vector);
      return Promise.resolve([{ id: 'a', score: 0.512345 }, { id: 'b', score: 0.3 }]);
    },
  });
  assertEquals(asked, ['soup', [1, 2]]);
  assertEquals(answer, [{ id: 'a', score: 0.5123 }, { id: 'b', score: 0.3 }]);
});

Deno.test('searchLibrary fails when the model does, without searching', async () => {
  await assertRejects(() =>
    searchLibrary('soup', {
      embed: () => Promise.reject(new Error('down')),
      nearest: () => {
        throw new Error('not reached');
      },
    }), Error, 'down');
});
