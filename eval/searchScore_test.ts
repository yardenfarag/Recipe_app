import { assertAlmostEquals, assertEquals } from 'jsr:@std/assert@1';
import { cosine, differenceRange, fuse, mean, recallAt, reciprocalRank } from './searchScore.ts';

const twelve = Array.from({ length: 12 }, (_, i) => `r${i}`);

Deno.test('recall counts the right recipes among the first ten', () => {
  assertEquals(recallAt(['a', 'x', 'b'], ['a', 'b']), 1);
  assertEquals(recallAt(['a', 'x', 'y'], ['a', 'b']), 0.5);
  assertEquals(recallAt([...twelve, 'a'], ['a']), 0);
});

Deno.test('recall can reach 100% when more than ten recipes are right', () => {
  assertEquals(recallAt(twelve, twelve), 1);
});

Deno.test('a search with nothing to find has no score', () => {
  assertEquals(recallAt(['a'], []), null);
  assertEquals(reciprocalRank(['a'], []), null);
  assertEquals(mean([null, 1, 0]), 0.5);
  assertEquals(mean([null]), null);
});

Deno.test('reciprocal rank is about the first right recipe only', () => {
  assertEquals(reciprocalRank(['a', 'b'], ['a', 'b']), 1);
  assertEquals(reciprocalRank(['x', 'y', 'a'], ['a']), 1 / 3);
  assertEquals(reciprocalRank(['x'], ['a']), 0);
});

Deno.test('fusing puts a recipe that is in both lists first, and keeps the ones in either', () => {
  assertEquals(fuse([['a', 'b', 'c'], ['b']]), ['b', 'a', 'c']);
  assertEquals(fuse([['a', 'b'], []]), ['a', 'b']);
});

Deno.test('cosine is about direction, not length', () => {
  assertAlmostEquals(cosine([1, 2], [10, 20]), 1);
  assertAlmostEquals(cosine([1, 0], [0, 5]), 0);
  assertEquals(cosine([0, 0], [1, 1]), 0);
});

Deno.test('the difference range is steady, and holds the average', () => {
  const [low, high] = differenceRange([1, 1, 0, 1], [0, 1, 0, 1]);
  assertEquals(differenceRange([1, 1, 0, 1], [0, 1, 0, 1]), [low, high]);
  assertEquals(low <= 0.25 && high >= 0.25, true);
  assertEquals(differenceRange([1, 1], [1, 1]), [0, 0]);
});
