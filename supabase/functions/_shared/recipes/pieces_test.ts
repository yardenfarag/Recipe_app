import { assertEquals } from 'jsr:@std/assert@1';
import { piecesOf, readPieces } from './pieces.ts';

const names = { en: 'nuggets', he: 'נאגטס', es: 'nuggets', ru: 'наггетсов', ar: 'ناغتس' };
const answer = (min: unknown, max: unknown) => ({
  pieces_min: min,
  pieces_max: max,
  ...Object.fromEntries(Object.entries(names).map(([language, name]) => [`piece_name_${language}`, name])),
});

Deno.test('a range of pieces is stored with its name in every language', () => {
  assertEquals(piecesOf(answer(20, 25)), { min: 20, max: 25, names });
  assertEquals(piecesOf(answer(18, 0)), { min: 18, max: 18, names });
});

Deno.test('no number, one piece, or no name is stored as "looked, nothing said"', () => {
  assertEquals(piecesOf(answer(0, 0)), {});
  assertEquals(piecesOf(answer(1, 1)), {});
  assertEquals(piecesOf({ ...answer(4, 4), piece_name_en: 'portions' }), {});
  assertEquals(piecesOf({}), {});
  assertEquals(piecesOf({ pieces_min: 20, pieces_max: 25, piece_name_en: '' }), {});
});

Deno.test('stored pieces are read back, and anything else is nothing', () => {
  assertEquals(readPieces({ min: 20, max: 25, names }), { min: 20, max: 25, names });
  assertEquals(readPieces({ min: 5, max: 5, names: { en: '5 rolls', he: 'לחמניות' } }), { min: 5, max: 5, names: { he: 'לחמניות' } });
  for (const bad of [null, {}, [], 'x', { min: 2.5, max: 3, names }, { min: 5000, max: 5000, names }]) assertEquals(readPieces(bad), null);
});
