import { describe, expect, it } from 'vitest';

import { piecesAfter, piecesText, readPieces } from './pieces';

const names = { en: 'nuggets', he: 'נאגטס' };
const nuggets = { servings: 4, pieces: { min: 20, max: 25, names } };
const plain = (text: string | null) => text?.replace(/[\u2066\u2069]/g, '') ?? null;

describe('piecesText', () => {
  it('shows the range in the app language and follows the servings', () => {
    expect(plain(piecesText(nuggets, 4, 'en'))).toBe('20–25 nuggets');
    expect(plain(piecesText(nuggets, 8, 'he-IL'))).toBe('40–50 נאגטס');
    expect(plain(piecesText(nuggets, 2, 'en'))).toBe('10–13 nuggets');
  });

  it('shows one number when there is no range', () => {
    expect(piecesText({ servings: 6, pieces: { min: 24, max: 24, names } }, 6, 'en')).toBe('24 nuggets');
  });

  it('says nothing when a serving is one piece, or nothing is known', () => {
    expect(piecesText({ servings: 12, pieces: { min: 12, max: 12, names } }, 6, 'en')).toBeNull();
    expect(piecesText({ servings: 4, pieces: {} }, 4, 'en')).toBeNull();
    expect(piecesText({ servings: 4 }, 4, 'en')).toBeNull();
    expect(piecesText(nuggets, 4, 'ru')).toBeNull();
    expect(piecesText({ servings: 8, pieces: { min: 10, max: 10, names } }, 1, 'en')).toBeNull();
  });

  it('reads only well-formed pieces', () => {
    expect(readPieces({ min: 20, max: 25, names })).toEqual({ min: 20, max: 25, names });
    expect(readPieces({ min: 25, max: 20, names })).toBeNull();
    expect(readPieces({ min: 3, max: 3, names: {} })).toBeNull();
  });
});

describe('piecesAfter', () => {
  const before = { ...nuggets, ingredients: [{ name: 'chicken', quantity: 500, unit: 'g' }] };
  const doubled = [{ name: 'chicken', quantity: 1000, unit: 'g' }];

  it('follows a remix for more people, and nothing else', () => {
    expect(piecesAfter(before, { servings: 8, ingredients: doubled })).toEqual({ min: 40, max: 50, names });
    expect(piecesAfter(before, { servings: 8, ingredients: before.ingredients })).toBe(before.pieces);
    expect(piecesAfter(before, { servings: 4, ingredients: doubled })).toBe(before.pieces);
    expect(piecesAfter({ ...before, pieces: null }, { servings: 8, ingredients: doubled })).toBeNull();
  });
});
