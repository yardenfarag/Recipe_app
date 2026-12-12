import { describe, expect, it } from 'vitest';

import { assertTranslationIdentity } from '../../supabase/functions/_shared/recipes/translationIntegrity';

const inOrder = [{ i: 0 }, { i: 1 }];

describe('assertTranslationIdentity', () => {
  it('accepts every line, in order', () => {
    expect(() => assertTranslationIdentity(2, 2, inOrder, inOrder)).not.toThrow();
    expect(() => assertTranslationIdentity(0, 2, [], inOrder)).not.toThrow();
  });

  it('rejects a dropped or an added line', () => {
    expect(() => assertTranslationIdentity(3, 2, inOrder, inOrder)).toThrow(/complete recipe/);
    expect(() => assertTranslationIdentity(2, 1, inOrder, inOrder)).toThrow(/complete recipe/);
  });

  it('rejects same-length reordered ingredients', () => {
    expect(() => assertTranslationIdentity(2, 2, [{ i: 1 }, { i: 0 }], inOrder)).toThrow(/ingredient identity/);
  });

  it('rejects reordered, doubled or unnumbered instructions', () => {
    expect(() => assertTranslationIdentity(2, 2, inOrder, [{ i: 1 }, { i: 0 }])).toThrow(/instruction identity/);
    expect(() => assertTranslationIdentity(2, 2, inOrder, [{ i: 0 }, { i: 0 }])).toThrow(/instruction identity/);
    expect(() => assertTranslationIdentity(2, 2, inOrder, [{ i: 0 }, {}])).toThrow(/instruction identity/);
  });
});
